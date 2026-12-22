#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
    ENTRY_FORBIDDEN,
    ENTRY_ONLY_FILES,
    LAYERS,
    MODULE_LEVEL_CONSTRUCTORS,
    ONE_SHOT_FILE,
    isGeneratedVocabularyPath,
    layerOf,
} from '../structure.config.mjs';

import { KnownIssueNames } from './shared/known-issue-names.mjs';

const PKG = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(PKG, 'package.json'));
const ts = require('typescript');
const PATH_MAP_FILE = path.join(PKG, 'scripts/structure-path-map.json');
const BASELINE_FILE = path.join(PKG, 'scripts/structure-baseline.json');
const PUBLIC_ENTRIES = [
    'src/index.ts',
    'src/parser/index.ts',
    'src/generator/index.ts',
    'src/converter/index.ts',
    'src/utils/index.ts',
    'src/walker/index.ts',
    'src/compat/index.ts',
];
const RULES = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7'];
const ACTIONS = new Set(['keep', 'rename', 'move', 'merge', 'split', 'replace', 'remove']);
const PUBLIC_API = KnownIssueNames.check('public-api');
const TEST_ARCHITECTURE = KnownIssueNames.check('test-architecture');
const V6_ARCHITECTURE = KnownIssueNames.check('v6-architecture');

/**
 * Converts a path to the repository's portable format.
 *
 * @param value Path to convert.
 *
 * @returns POSIX path.
 */
function portable(value) {
    return value.split(path.sep).join('/');
}

/**
 * Lists TypeScript source files below a directory.
 *
 * @param directory Directory to scan.
 *
 * @returns Absolute file paths.
 */
function listTypeScriptFiles(directory) {
    if (!fs.existsSync(directory)) {
        return [];
    }
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return listTypeScriptFiles(absolute);
        }
        return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [absolute] : [];
    }).sort();
}

/**
 * Reads source text into the analyzer's virtual file format.
 *
 * @param directory Package-relative directory.
 *
 * @returns Map of package-relative paths to source text.
 */
function readSourceDirectory(directory) {
    const files = new Map();
    for (const absolute of listTypeScriptFiles(path.join(PKG, directory))) {
        files.set(portable(path.relative(PKG, absolute)), fs.readFileSync(absolute, 'utf8'));
    }
    return files;
}

/**
 * Validates and reads the current-to-target path mapping.
 *
 * @param file Mapping file path.
 *
 * @returns Path mapping keyed by current path.
 */
function readPathMap(file) {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data.format !== 'agtree-structure-path-map/1' || !Array.isArray(data.entries)) {
        throw new Error('Invalid structure path-map format');
    }
    const mapping = new Map();
    for (const entry of data.entries) {
        if (typeof entry.current !== 'string'
            || (entry.target !== null && typeof entry.target !== 'string')
            || !ACTIONS.has(entry.action)
            || !KnownIssueNames.has(entry.issue)) {
            throw new Error(`Invalid structure path-map entry: ${JSON.stringify(entry)}`);
        }
        if (mapping.has(entry.current)) {
            throw new Error(`Duplicate structure path-map entry: ${entry.current}`);
        }
        mapping.set(entry.current, {
            target: entry.target,
            action: entry.action,
            issue: entry.issue,
        });
    }
    return mapping;
}

/**
 * Resolves a relative module specifier to a current source file.
 *
 * @param from Importer path.
 * @param specifier Module specifier.
 * @param files Current source files.
 *
 * @returns Resolved current path, or null for an external or unresolved import.
 */
function resolveImport(from, specifier, files) {
    if (!specifier.startsWith('.')) {
        return null;
    }
    const base = portable(path.join(path.dirname(from), specifier.split('?')[0]));
    const candidates = [
        base,
        `${base}.ts`,
        `${base}/index.ts`,
        base.replace(/\.js$/, '.ts'),
    ];
    return candidates.find((candidate) => files.has(candidate)) ?? null;
}

/**
 * Parses imports and module-level constructions with the TypeScript syntax API.
 *
 * @param file Current source path.
 * @param code Source text.
 * @param files Current source files.
 *
 * @returns Parsed module data.
 */
function parseModule(file, code, files) {
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const imports = [];
    const exportStars = [];
    const moduleLevelNews = [];

    const addImport = (specifier, typeOnly) => {
        imports.push({
            specifier,
            target: resolveImport(file, specifier, files),
            typeOnly,
        });
    };

    /**
     * Collects constructors evaluated during module initialization.
     *
     * @param node Syntax node to inspect.
     * @param name Owner name for the diagnostic.
     *
     * @returns Nothing.
     */
    const collectConstructions = (node, name) => {
        if (ts.isArrowFunction(node)
            || ts.isFunctionExpression(node)
            || ts.isFunctionDeclaration(node)
            || ts.isMethodDeclaration(node)
            || ts.isGetAccessorDeclaration(node)
            || ts.isSetAccessorDeclaration(node)) {
            return;
        }
        if (ts.isNewExpression(node)) {
            moduleLevelNews.push({
                name,
                constructor: node.expression.getText(source).split('.').at(-1),
            });
        }
        ts.forEachChild(node, (child) => collectConstructions(child, name));
    };

    for (const statement of source.statements) {
        if (ts.isImportDeclaration(statement)) {
            const clause = statement.importClause;
            const bindings = clause?.namedBindings;
            const allNamedTypes = bindings && ts.isNamedImports(bindings)
                && bindings.elements.length > 0
                && bindings.elements.every((element) => element.isTypeOnly)
                && !clause.name;
            addImport(statement.moduleSpecifier.text, Boolean(clause?.isTypeOnly || allNamedTypes));
        } else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
            const clause = statement.exportClause;
            if (!clause || ts.isNamespaceExport(clause)) {
                exportStars.push(statement.moduleSpecifier.text);
            }
            const allNamedTypes = clause && ts.isNamedExports(clause)
                && clause.elements.length > 0
                && clause.elements.every((element) => element.isTypeOnly);
            addImport(statement.moduleSpecifier.text, Boolean(statement.isTypeOnly || allNamedTypes));
        }

        if (ts.isVariableStatement(statement)) {
            for (const declaration of statement.declarationList.declarations) {
                if (declaration.initializer) {
                    collectConstructions(declaration.initializer, declaration.name.getText(source));
                }
            }
        } else if (ts.isClassDeclaration(statement)) {
            const className = statement.name?.getText(source) ?? '(anonymous class)';
            for (const member of statement.members) {
                const isStatic = member.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword);
                if (ts.isPropertyDeclaration(member) && isStatic && member.initializer) {
                    const memberName = `${className}.${member.name.getText(source)}`;
                    collectConstructions(member.initializer, memberName);
                } else if (ts.isClassStaticBlockDeclaration(member)) {
                    collectConstructions(member.body, `${className}.<static>`);
                }
            }
        }
    }

    const visit = (node) => {
        if (ts.isCallExpression(node)
            && node.expression.kind === ts.SyntaxKind.ImportKeyword
            && node.arguments.length > 0
            && ts.isStringLiteral(node.arguments[0])) {
            addImport(node.arguments[0].text, false);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);

    return { imports, exportStars, moduleLevelNews };
}

/**
 * Finds file-level strongly connected components.
 *
 * @param graph Import graph.
 *
 * @returns Cyclic components with more than one file.
 */
function findFileCycles(graph) {
    let index = 0;
    const stack = [];
    const onStack = new Set();
    const indices = new Map();
    const lowLinks = new Map();
    const cycles = [];

    const visit = (file) => {
        indices.set(file, index);
        lowLinks.set(file, index);
        index += 1;
        stack.push(file);
        onStack.add(file);
        for (const target of graph.get(file) ?? []) {
            if (!indices.has(target)) {
                visit(target);
                lowLinks.set(file, Math.min(lowLinks.get(file), lowLinks.get(target)));
            } else if (onStack.has(target)) {
                lowLinks.set(file, Math.min(lowLinks.get(file), indices.get(target)));
            }
        }
        if (lowLinks.get(file) === indices.get(file)) {
            const component = [];
            let member;
            do {
                member = stack.pop();
                onStack.delete(member);
                component.push(member);
            } while (member !== file);
            if (component.length > 1) {
                cycles.push(component.sort());
            }
        }
    };

    for (const file of [...graph.keys()].sort()) {
        if (graph.get(file)?.includes(file)) {
            cycles.push([file]);
        }
        if (!indices.has(file)) {
            visit(file);
        }
    }
    return cycles.sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * Canonicalizes a cycle so rotation does not change its identity.
 *
 * @param cycle Directory cycle.
 *
 * @returns Canonical cycle text.
 */
function canonicalCycle(cycle) {
    const candidates = cycle.map((_, offset) => [...cycle.slice(offset), ...cycle.slice(0, offset)]);
    const best = candidates.sort((a, b) => a.join(' -> ').localeCompare(b.join(' -> ')))[0];
    return `${best.join(' -> ')} -> ${best[0]}`;
}

/**
 * Finds simple directory cycles of at most three directories.
 *
 * @param graph File import graph.
 *
 * @returns Directory cycle strings.
 */
function findDirectoryCycles(graph) {
    const directories = new Map();
    const currentDirectory = (file) => {
        const parts = file.split('/');
        return parts.length === 2 ? `(root)/${parts[1].replace(/\.ts$/, '')}` : parts[1];
    };
    for (const [file, targets] of graph) {
        const from = currentDirectory(file);
        for (const target of targets) {
            const to = currentDirectory(target);
            if (from !== to) {
                if (!directories.has(from)) {
                    directories.set(from, new Set());
                }
                directories.get(from).add(to);
            }
        }
    }

    const cycles = new Set();
    for (const start of [...directories.keys()].sort()) {
        const visit = (current, route) => {
            for (const next of [...(directories.get(current) ?? [])].sort()) {
                if (next === start) {
                    cycles.add(canonicalCycle(route));
                } else if (!route.includes(next) && route.length < 3) {
                    visit(next, [...route, next]);
                }
            }
        };
        visit(start, [start]);
    }
    const independent = [...cycles].filter((cycle) => {
        const members = new Set(cycle.split(' -> ').slice(0, -1));
        return ![...cycles].some((other) => {
            if (other === cycle) {
                return false;
            }
            const otherMembers = new Set(other.split(' -> ').slice(0, -1));
            return otherMembers.size < members.size
                && [...otherMembers].every((member) => members.has(member));
        });
    });
    return independent.sort();
}

/**
 * Gets a mapped target layer without treating a future removal as a violation.
 *
 * @param file Current file path.
 * @param pathMap Current-to-target mapping.
 *
 * @returns Target layer, or null when unavailable.
 */
function targetLayer(file, pathMap) {
    const target = pathMap.get(file)?.target;
    return target ? layerOf(target) : null;
}

/**
 * Runs all structure rules over current source files.
 *
 * @param files Current source text keyed by path.
 * @param pathMap Current-to-target mapping.
 *
 * @returns Violations and import graphs.
 */
function analyze(files, pathMap) {
    const violations = [];
    const graph = new Map();
    const runtimeGraph = new Map();
    const modules = new Map();
    const add = (rule, file, detail) => violations.push({ rule, file, detail });

    for (const [file, code] of [...files.entries()].sort()) {
        const module = parseModule(file, code, files);
        modules.set(file, module);
        graph.set(file, []);
        runtimeGraph.set(file, []);
        const fromLayer = targetLayer(file, pathMap);
        const mapping = pathMap.get(file);
        if (!mapping) {
            add('L1', file, 'no current-to-target path mapping');
        } else if (mapping.target && (!fromLayer || !(fromLayer in LAYERS))) {
            add('L1', file, fromLayer ? `unknown layer "${fromLayer}"` : 'target path has no layer');
        }

        for (const specifier of module.exportStars) {
            add('L5', file, `export * from '${specifier}'`);
        }

        const oneShotNews = [];
        for (const construction of module.moduleLevelNews) {
            if (!MODULE_LEVEL_CONSTRUCTORS.test(construction.constructor)) {
                continue;
            }
            if (file === ONE_SHOT_FILE && /(?:Parser|Pipeline)$/.test(construction.constructor)) {
                oneShotNews.push(construction);
                if (oneShotNews.length === 1) {
                    continue;
                }
            }
            add('L6', file, `module-level ${construction.name} = new ${construction.constructor}`);
        }

        for (const dependency of module.imports) {
            if (!dependency.target) {
                continue;
            }
            graph.get(file).push(dependency.target);
            if (!dependency.typeOnly) {
                runtimeGraph.get(file).push(dependency.target);
            }
            const toLayer = targetLayer(dependency.target, pathMap);
            if (ENTRY_ONLY_FILES.has(dependency.target)) {
                add('L3', file, `imports entry-only ${dependency.target}`);
                continue;
            }
            if (fromLayer === toLayer) {
                continue;
            }
            if (!fromLayer || !toLayer) {
                continue;
            }
            const allowed = LAYERS[fromLayer] === '*' || (LAYERS[fromLayer] ?? []).includes(toLayer);
            if (!allowed && fromLayer in LAYERS && toLayer in LAYERS) {
                add('L2', file, `${fromLayer} -> ${toLayer} (${dependency.target})`);
            }
        }
    }

    for (const cycle of findFileCycles(graph)) {
        add('L4', cycle[0], `file cycle: ${cycle.join(' -> ')}`);
    }
    for (const cycle of findDirectoryCycles(runtimeGraph)) {
        const firstFile = cycle.split(' -> ')[0];
        add('L4', firstFile, `directory cycle: ${cycle}`);
    }

    for (const [entry, restriction] of Object.entries(ENTRY_FORBIDDEN)) {
        if (!files.has(entry)) {
            continue;
        }
        const seen = new Set();
        const queue = [entry];
        const externals = new Set();
        while (queue.length > 0) {
            const file = queue.pop();
            if (seen.has(file)) {
                continue;
            }
            seen.add(file);
            for (const dependency of modules.get(file)?.imports ?? []) {
                if (dependency.typeOnly) {
                    continue;
                }
                if (dependency.target) {
                    queue.push(dependency.target);
                } else if (!dependency.specifier.startsWith('.')) {
                    externals.add(dependency.specifier);
                }
            }
        }

        for (const layer of restriction.layers) {
            const matches = [...seen].filter((file) => targetLayer(file, pathMap) === layer).sort();
            if (matches.length > 0) {
                add('L7', entry, `runtime closure loads ${matches.length} file(s) of forbidden layer "${layer}", e.g. ${matches[0]}`);
            }
        }
        for (const external of restriction.externals ?? []) {
            const matches = [...externals].filter((specifier) => specifier === external || specifier.startsWith(`${external}/`));
            if (matches.length > 0) {
                add('L7', entry, `runtime closure imports forbidden package "${external}"`);
            }
        }
        if (restriction.generatedVocabulary) {
            const match = [...seen].find((file) => {
                const target = pathMap.get(file)?.target;
                return target && isGeneratedVocabularyPath(target);
            });
            if (match) {
                add('L7', entry, `runtime closure loads generated vocabulary data, e.g. ${match}`);
            }
        }
    }

    violations.sort((a, b) => a.rule.localeCompare(b.rule)
        || a.file.localeCompare(b.file)
        || a.detail.localeCompare(b.detail));
    return { violations, graph, runtimeGraph, modules };
}

/**
 * Reads and validates the exact baseline.
 *
 * @param file Baseline file path.
 *
 * @returns Baseline entries.
 */
function readBaseline(file) {
    if (!fs.existsSync(file)) {
        return [];
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data.format !== 'agtree-structure-baseline/1' || !Array.isArray(data.entries)) {
        throw new Error('Invalid structure baseline format');
    }
    const seen = new Set();
    for (const entry of data.entries) {
        if (!RULES.includes(entry.rule)
            || typeof entry.file !== 'string'
            || typeof entry.detail !== 'string'
            || !KnownIssueNames.has(entry.issue)) {
            throw new Error(`Invalid structure baseline entry: ${JSON.stringify(entry)}`);
        }
        const key = violationKey(entry);
        if (seen.has(key)) {
            throw new Error(`Duplicate structure baseline entry: ${key}`);
        }
        seen.add(key);
    }
    return data.entries;
}

/**
 * Builds the stable identity of a violation.
 *
 * @param violation Violation to identify.
 *
 * @returns Stable key.
 */
function violationKey(violation) {
    return JSON.stringify([violation.rule, violation.file, violation.detail]);
}

/**
 * Separates known violations from new violations and stale baseline entries.
 *
 * @param violations Current violations.
 * @param baseline Exact current baseline.
 *
 * @returns Comparison result.
 */
function compareBaseline(violations, baseline) {
    const baselineByKey = new Map(baseline.map((entry) => [violationKey(entry), entry]));
    const currentKeys = new Set(violations.map(violationKey));
    const known = [];
    const novel = [];
    for (const violation of violations) {
        const key = violationKey(violation);
        const entry = baselineByKey.get(key);
        if (entry) {
            known.push({ ...violation, issue: entry.issue });
        } else {
            novel.push(violation);
        }
    }
    const stale = baseline.filter((entry) => !currentKeys.has(violationKey(entry)));
    return { known, novel, stale };
}

/**
 * Formats one violation for text output.
 *
 * @param violation Violation to format.
 *
 * @returns Text line.
 */
function formatViolation(violation) {
    const owner = violation.issue ? ` [${violation.issue}]` : '';
    return `${violation.rule} ${violation.file}: ${violation.detail}${owner}`;
}

/**
 * Counts violations by rule.
 *
 * @param violations Violations to count.
 *
 * @returns Rule counts.
 */
function countByRule(violations) {
    const counts = {};
    for (const violation of violations) {
        counts[violation.rule] = (counts[violation.rule] ?? 0) + 1;
    }
    return counts;
}

/**
 * Finds unreachable source files and classifies permitted leftovers.
 *
 * @param files Current source files.
 * @param references Test and script source files.
 * @param pathMap Current-to-target mapping.
 *
 * @returns Orphan report.
 */
function scanOrphans(files, references, pathMap) {
    const allFiles = new Map([...files, ...references]);
    const modules = new Map([...allFiles].map(([file, code]) => [file, parseModule(file, code, allFiles)]));
    const entryReachable = new Set();
    const queue = PUBLIC_ENTRIES.filter((entry) => files.has(entry));
    while (queue.length > 0) {
        const file = queue.pop();
        if (entryReachable.has(file) || !files.has(file)) {
            continue;
        }
        entryReachable.add(file);
        for (const dependency of modules.get(file)?.imports ?? []) {
            if (dependency.target) {
                queue.push(dependency.target);
            }
        }
    }

    const referencedByTests = new Set();
    for (const [file, module] of modules) {
        if (files.has(file)) {
            continue;
        }
        for (const dependency of module.imports) {
            if (dependency.target && files.has(dependency.target)) {
                referencedByTests.add(dependency.target);
            }
        }
    }

    const testReachable = new Set(referencedByTests);
    const testQueue = [...referencedByTests];
    while (testQueue.length > 0) {
        const file = testQueue.pop();
        for (const dependency of modules.get(file)?.imports ?? []) {
            if (dependency.target && files.has(dependency.target) && !testReachable.has(dependency.target)) {
                testReachable.add(dependency.target);
                testQueue.push(dependency.target);
            }
        }
    }

    const entries = PUBLIC_ENTRIES.filter((entry) => files.has(entry));
    const testOnly = [];
    const later = [];
    const novel = [];
    for (const file of [...files.keys()].sort()) {
        if (entryReachable.has(file)) {
            continue;
        }
        const mapping = pathMap.get(file);
        if (mapping?.action === 'remove' && mapping.issue !== TEST_ARCHITECTURE) {
            later.push({ file, issue: mapping.issue });
        } else if (testReachable.has(file) && file.endsWith('/index.ts')) {
            testOnly.push(file);
        } else {
            novel.push(file);
        }
    }
    return { entries, testOnly, later, novel };
}

/**
 * Creates a path map for self-test source files.
 *
 * @param targets Target paths keyed by current path.
 *
 * @returns Path mapping.
 */
function selfTestMap(targets) {
    return new Map(Object.entries(targets).map(([current, target]) => [current, {
        target,
        action: target === null ? 'remove' : 'keep',
        issue: V6_ARCHITECTURE,
    }]));
}

/**
 * Checks one seeded violation for every rule and the baseline lifecycle.
 *
 * @returns Self-test result.
 */
function runSelfTest() {
    const cases = {
        L1: {
            files: new Map([['src/new/file.ts', 'export const value = 1;']]),
            targets: {},
        },
        L2: {
            files: new Map([
                ['src/shared/a.ts', "import type { B } from '../parser/b'; export type A = B;"],
                ['src/parser/b.ts', 'export interface B { value: number }'],
            ]),
            targets: { 'src/shared/a.ts': 'src/shared/a.ts', 'src/parser/b.ts': 'src/parser/b.ts' },
        },
        L3: {
            files: new Map([
                ['src/shared/a.ts', "import { value } from '../index'; export { value };"],
                ['src/shared/b.ts', "import { value } from '../utils/index'; export { value };"],
                ['src/index.ts', 'export const value = 1;'],
                ['src/utils/helper.ts', "import { value } from './index'; export { value };"],
                ['src/utils/index.ts', 'export const value = 1;'],
            ]),
            targets: {
                'src/shared/a.ts': 'src/shared/a.ts',
                'src/shared/b.ts': 'src/shared/b.ts',
                'src/index.ts': 'src/index.ts',
                'src/utils/helper.ts': 'src/utils/helper.ts',
                'src/utils/index.ts': 'src/utils/index.ts',
            },
        },
        L4: {
            files: new Map([
                ['src/shared/a.ts', "import './b'; export const a = 1;"],
                ['src/shared/b.ts', "import './a'; export const b = 1;"],
                ['src/shared/c.ts', "import './c'; export const c = 1;"],
            ]),
            targets: {
                'src/shared/a.ts': 'src/shared/a.ts',
                'src/shared/b.ts': 'src/shared/b.ts',
                'src/shared/c.ts': 'src/shared/c.ts',
            },
        },
        L5: {
            files: new Map([
                ['src/shared/a.ts', "export * from './b';"],
                ['src/shared/b.ts', 'export const b = 1;'],
            ]),
            targets: { 'src/shared/a.ts': 'src/shared/a.ts', 'src/shared/b.ts': 'src/shared/b.ts' },
        },
        L6: {
            files: new Map([['src/shared/a.ts', `
                export const parser = Object.freeze(new RuleParserPipeline());
                export class Singleton {
                    private static readonly pipeline = new RuleParserPipeline();
                    private readonly instance = new RuleParserPipeline();
                    private static tokenizer;
                    static {
                        this.tokenizer = new Tokenizer();
                    }
                }
            `]]),
            targets: { 'src/shared/a.ts': 'src/shared/a.ts' },
        },
        L7: {
            files: new Map([
                ['src/utils/index.ts', "export { categorize } from './categorizer';"],
                ['src/utils/categorizer.ts', "import { parse } from '../parser/rule'; export { parse };"],
                ['src/parser/rule.ts', 'export const parse = () => 1;'],
            ]),
            targets: {
                'src/utils/index.ts': 'src/utils/index.ts',
                'src/utils/categorizer.ts': null,
                'src/parser/rule.ts': 'src/structural/rule.ts',
            },
        },
    };
    const found = {};
    for (const [rule, fixture] of Object.entries(cases)) {
        const result = analyze(fixture.files, selfTestMap(fixture.targets));
        found[rule] = result.violations.some((violation) => violation.rule === rule);
    }
    const l3Violations = analyze(cases.L3.files, selfTestMap(cases.L3.targets)).violations
        .filter((violation) => violation.rule === 'L3');
    found.L3 = l3Violations.length === 3;
    const l4Violations = analyze(cases.L4.files, selfTestMap(cases.L4.targets)).violations
        .filter((violation) => violation.rule === 'L4' && violation.detail.startsWith('file cycle:'));
    found.L4 = l4Violations.length === 2;
    const l6Violations = analyze(cases.L6.files, selfTestMap(cases.L6.targets)).violations
        .filter((violation) => violation.rule === 'L6');
    found.L6 = l6Violations.length === 3;
    const missing = RULES.filter((rule) => !found[rule]);

    const baselineViolation = { rule: 'L5', file: 'src/shared/a.ts', detail: "export * from './b'", issue: PUBLIC_API };
    const seeded = analyze(cases.L5.files, selfTestMap(cases.L5.targets)).violations;
    const novelComparison = compareBaseline(seeded, []);
    const knownComparison = compareBaseline(seeded, [baselineViolation]);
    const staleComparison = compareBaseline([], [baselineViolation]);
    const lifecycle = novelComparison.novel.length === 1
        && knownComparison.known.length === 1
        && knownComparison.novel.length === 0
        && staleComparison.stale.length === 1;

    const orphanFiles = new Map([
        ['src/index.ts', "export { used } from './shared/used';"],
        ['src/shared/used.ts', 'export const used = 1;'],
        ['src/shared/tested/index.ts', 'export const tested = 1;'],
        ['src/shared/later.ts', 'export const later = 1;'],
        ['src/shared/new.ts', 'export const value = 1;'],
    ]);
    const orphanMap = selfTestMap({
        'src/index.ts': 'src/index.ts',
        'src/shared/used.ts': 'src/shared/used.ts',
        'src/shared/tested/index.ts': 'src/shared/tested/index.ts',
        'src/shared/later.ts': null,
        'src/shared/new.ts': 'src/shared/new.ts',
    });
    orphanMap.get('src/shared/later.ts').issue = PUBLIC_API;
    const orphanReport = scanOrphans(
        orphanFiles,
        new Map([['test/orphan.test.ts', "import { tested } from '../src/shared/tested';"]]),
        orphanMap,
    );
    const orphans = orphanReport.entries.length === 1
        && orphanReport.testOnly.length === 1
        && orphanReport.testOnly[0] === 'src/shared/tested/index.ts'
        && orphanReport.later.length === 1
        && orphanReport.later[0].file === 'src/shared/later.ts'
        && orphanReport.novel.length === 1
        && orphanReport.novel[0] === 'src/shared/new.ts';

    return {
        found,
        missing,
        lifecycle,
        orphans,
        passed: missing.length === 0 && lifecycle && orphans,
    };
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
    const result = runSelfTest();
    console.log(JSON.stringify(result, null, 4));
    if (!result.passed) {
        process.exitCode = 1;
    }
} else {
    const files = readSourceDirectory('src');
    const pathMap = readPathMap(PATH_MAP_FILE);
    for (const file of pathMap.keys()) {
        if (!files.has(file)) {
            throw new Error(`Stale structure path-map entry: ${file}`);
        }
    }
    if (args.includes('--orphans')) {
        const report = scanOrphans(files, new Map([...readSourceDirectory('test'), ...readSourceDirectory('scripts')]), pathMap);
        for (const entry of report.entries) {
            console.log(`ENTRY ${entry}`);
        }
        for (const file of report.testOnly) {
            console.log(`TEST-ONLY-BARREL ${file}`);
        }
        for (const item of report.later) {
            console.log(`LATER ${item.file} [${item.issue}]`);
        }
        for (const file of report.novel) {
            console.log(`NOVEL-ORPHAN ${file}`);
        }
        console.log(`orphan-summary entries=${report.entries.length} test-only-barrels=${report.testOnly.length} later=${report.later.length} novel=${report.novel.length}`);
        if (report.novel.length > 0) {
            process.exitCode = 1;
        }
    } else {
        const { violations } = analyze(files, pathMap);
        const baseline = readBaseline(BASELINE_FILE);
        const comparison = compareBaseline(violations, baseline);
        if (args.includes('--json')) {
            console.log(JSON.stringify({
                files: files.size,
                ...comparison,
                counts: countByRule(violations),
            }, null, 4));
        } else {
            for (const violation of comparison.known) {
                console.log(`KNOWN ${formatViolation(violation)}`);
            }
            for (const violation of comparison.novel) {
                console.log(`NEW ${formatViolation(violation)}`);
            }
            for (const violation of comparison.stale) {
                console.log(`STALE ${formatViolation(violation)}`);
            }
            console.log(`structure-summary files=${files.size} violations=${violations.length} known=${comparison.known.length} new=${comparison.novel.length} stale=${comparison.stale.length} ${JSON.stringify(countByRule(violations))}`);
        }
        if (comparison.novel.length > 0 || comparison.stale.length > 0) {
            process.exitCode = 1;
        }
    }
}
