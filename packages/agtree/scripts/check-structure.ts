import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { KnownIssue, KnownIssues } from '../test/known-issues';

import {
    ENTRY_FORBIDDEN,
    ENTRY_ONLY_FILES,
    isGeneratedVocabularyPath,
    layerOf,
    LAYERS,
    MODULE_LEVEL_CONSTRUCTORS,
    ONE_SHOT_FILE,
} from './structure-config';

const PKG = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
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
const ACTIONS = new Set(['add', 'keep', 'rename', 'move', 'merge', 'split', 'replace', 'remove']);

/**
 * Actions of files that no entry has to reach: `add` is a new file that a later change will use, and `remove` is a
 * file that a later change will delete.
 */
const UNREACHED_ACTIONS = new Set(['add', 'remove']);

/**
 * Source text keyed by package-relative path.
 */
type SourceFiles = Map<string, string>;

/**
 * Import targets keyed by the importing file or directory.
 */
type ImportGraph = Map<string, string[]>;

/**
 * Planned location of a source file.
 */
interface PathMapping {
    /**
     * Target path, or null when the file will be removed.
     */
    target: string | null;

    /**
     * Planned action.
     */
    action: string;

    /**
     * Issue that covers the action.
     */
    issue: KnownIssue;
}

/**
 * Planned locations keyed by current path.
 */
type PathMap = Map<string, PathMapping>;

/**
 * One import or re-export of a module.
 */
interface ModuleImport {
    /**
     * Module specifier as written.
     */
    specifier: string;

    /**
     * Resolved source file, or null for an external module.
     */
    target: string | null;

    /**
     * Whether the import is erased at build time.
     */
    typeOnly: boolean;
}

/**
 * One constructor call that runs when the module loads.
 */
interface ModuleConstruction {
    /**
     * Variable or class member that holds the instance.
     */
    name: string;

    /**
     * Constructor name.
     */
    constructorName: string;
}

/**
 * Parsed module data.
 */
interface ModuleFacts {
    /**
     * Imports and re-exports.
     */
    imports: ModuleImport[];

    /**
     * Specifiers of `export *` statements.
     */
    exportStars: string[];

    /**
     * Module-level constructor calls.
     */
    moduleLevelNews: ModuleConstruction[];
}

/**
 * One structure rule violation.
 */
interface Violation {
    /**
     * Rule name.
     */
    rule: string;

    /**
     * File or directory that breaks the rule.
     */
    file: string;

    /**
     * What breaks the rule.
     */
    detail: string;

    /**
     * Issue behind a known violation.
     */
    issue?: KnownIssue;
}

/**
 * Known violation stored in the baseline.
 */
type BaselineEntry = Violation & Required<Pick<Violation, 'issue'>>;

/**
 * Violations compared with the baseline.
 */
interface BaselineComparison {
    /**
     * Violations listed in the baseline.
     */
    known: Violation[];

    /**
     * Violations missing from the baseline.
     */
    novel: Violation[];

    /**
     * Baseline entries without a violation.
     */
    stale: BaselineEntry[];
}

/**
 * Source files that no public entry reaches.
 */
interface OrphanReport {
    /**
     * Existing public entries.
     */
    entries: string[];

    /**
     * Barrel files used only by tests.
     */
    testOnly: string[];

    /**
     * Files that a later issue removes or starts to use.
     */
    later: { file: string; issue: KnownIssue }[];

    /**
     * Files without a known reason.
     */
    novel: string[];
}

/**
 * Self-test result.
 */
interface SelfTestResult {
    /**
     * Whether each rule found its seeded violations.
     */
    found: Record<string, boolean>;

    /**
     * Rules that missed a seeded violation.
     */
    missing: string[];

    /**
     * Whether the baseline comparison works.
     */
    lifecycle: boolean;

    /**
     * Whether the orphan scan works.
     */
    orphans: boolean;

    /**
     * Whether every check passed.
     */
    passed: boolean;
}
/**
 * Converts a path to the repository's portable format.
 *
 * @param value Path to convert.
 *
 * @returns POSIX path.
 */
function portable(value: string): string {
    return value.split(path.sep).join('/');
}

/**
 * Lists TypeScript source files below a directory.
 *
 * @param directory Directory to scan.
 *
 * @returns Absolute file paths.
 */
function listTypeScriptFiles(directory: string): string[] {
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
function readSourceDirectory(directory: string): SourceFiles {
    const files: SourceFiles = new Map();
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
function readPathMap(file: string): PathMap {
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as {
        format: string;
        entries: (PathMapping & { current: string })[];
    };
    if (data.format !== 'agtree-structure-path-map/1' || !Array.isArray(data.entries)) {
        throw new Error('Invalid structure path-map format');
    }
    const mapping: PathMap = new Map();
    for (const entry of data.entries) {
        if (typeof entry.current !== 'string'
            || (entry.target !== null && typeof entry.target !== 'string')
            || !ACTIONS.has(entry.action)
            || !KnownIssues.isKnownIssue(entry.issue)) {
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
function resolveImport(from: string, specifier: string, files: SourceFiles): string | null {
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
 * Reads the text of a module specifier.
 *
 * @param node Specifier expression.
 *
 * @returns Specifier text.
 */
function specifierText(node: ts.Expression): string {
    return (node as ts.StringLiteral).text;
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
function parseModule(file: string, code: string, files: SourceFiles): ModuleFacts {
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const imports: ModuleImport[] = [];
    const exportStars: string[] = [];
    const moduleLevelNews: ModuleConstruction[] = [];

    const addImport = (specifier: string, typeOnly: boolean): void => {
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
     */
    const collectConstructions = (node: ts.Node, name: string): void => {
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
                constructorName: node.expression.getText(source).split('.').at(-1)!,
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
            addImport(specifierText(statement.moduleSpecifier), Boolean(clause?.isTypeOnly || allNamedTypes));
        } else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
            const clause = statement.exportClause;
            if (!clause || ts.isNamespaceExport(clause)) {
                exportStars.push(specifierText(statement.moduleSpecifier));
            }
            const allNamedTypes = clause && ts.isNamedExports(clause)
                && clause.elements.length > 0
                && clause.elements.every((element) => element.isTypeOnly);
            addImport(specifierText(statement.moduleSpecifier), Boolean(statement.isTypeOnly || allNamedTypes));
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
                if (ts.isPropertyDeclaration(member)
                    && member.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword)
                    && member.initializer) {
                    const memberName = `${className}.${member.name.getText(source)}`;
                    collectConstructions(member.initializer, memberName);
                } else if (ts.isClassStaticBlockDeclaration(member)) {
                    collectConstructions(member.body, `${className}.<static>`);
                }
            }
        }
    }

    const visit = (node: ts.Node): void => {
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
 * Finds groups of nodes that can reach each other, and nodes that import
 * themselves.
 *
 * @param graph Import graph.
 *
 * @returns Sorted cyclic components.
 */
function findCyclicComponents(graph: ImportGraph): string[][] {
    let index = 0;
    const stack: string[] = [];
    const onStack = new Set<string>();
    const indices = new Map<string, number>();
    const lowLinks = new Map<string, number>();
    const cycles: string[][] = [];

    const visit = (node: string): void => {
        indices.set(node, index);
        lowLinks.set(node, index);
        index += 1;
        stack.push(node);
        onStack.add(node);
        for (const target of graph.get(node) ?? []) {
            if (!indices.has(target)) {
                visit(target);
                lowLinks.set(node, Math.min(lowLinks.get(node)!, lowLinks.get(target)!));
            } else if (onStack.has(target)) {
                lowLinks.set(node, Math.min(lowLinks.get(node)!, indices.get(target)!));
            }
        }
        if (lowLinks.get(node) === indices.get(node)) {
            const component: string[] = [];
            let member: string;
            do {
                member = stack.pop()!;
                onStack.delete(member);
                component.push(member);
            } while (member !== node);
            if (component.length > 1) {
                cycles.push(component.sort());
            }
        }
    };

    for (const node of [...graph.keys()].sort()) {
        if (graph.get(node)?.includes(node)) {
            cycles.push([node]);
        }
        if (!indices.has(node)) {
            visit(node);
        }
    }
    return cycles.sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * Gets the first directory level of a source file.
 *
 * @param file Current source path.
 *
 * @returns Directory name, or `(root)/<name>` for a file directly in `src`.
 */
function currentDirectory(file: string): string {
    const parts = file.split('/');
    return parts.length === 2 ? `(root)/${parts[1].replace(/\.ts$/, '')}` : parts[1];
}

/**
 * Finds every import between two directories that is part of a directory cycle
 * of any length. Reporting imports instead of whole cycles means that a new
 * import is always a new violation, even between directories that already form
 * a cycle.
 *
 * @param graph File import graph.
 *
 * @returns Directory pairs.
 */
function findDirectoryCycleEdges(graph: ImportGraph): { from: string; to: string }[] {
    const targets = new Map<string, Set<string>>();
    for (const [file, imported] of graph) {
        const from = currentDirectory(file);
        const directories = targets.get(from) ?? new Set<string>();
        targets.set(from, directories);
        for (const to of imported.map(currentDirectory)) {
            if (to !== from) {
                directories.add(to);
            }
        }
    }
    const directoryGraph: ImportGraph = new Map(
        [...targets].map(([from, directories]) => [from, [...directories].sort()]),
    );

    return findCyclicComponents(directoryGraph).flatMap((component) => (
        component.flatMap((from) => directoryGraph.get(from)!
            .filter((to) => component.includes(to))
            .map((to) => ({ from, to })))
    ));
}

/**
 * Gets a mapped target layer without treating a future removal as a violation.
 *
 * @param file Current file path.
 * @param pathMap Current-to-target mapping.
 *
 * @returns Target layer, or null when unavailable.
 */
function targetLayer(file: string, pathMap: PathMap): string | null {
    const target = pathMap.get(file)?.target;
    return target ? layerOf(target) : null;
}

/**
 * Runs all structure rules over current source files.
 *
 * @param files Current source text keyed by path.
 * @param pathMap Current-to-target mapping.
 *
 * @returns Sorted violations.
 */
function analyze(files: SourceFiles, pathMap: PathMap): Violation[] {
    const violations: Violation[] = [];
    const graph: ImportGraph = new Map();
    const runtimeGraph: ImportGraph = new Map();
    const modules = new Map<string, ModuleFacts>();
    const add = (rule: string, file: string, detail: string): void => {
        violations.push({ rule, file, detail });
    };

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

        let hasOneShot = false;
        for (const construction of module.moduleLevelNews) {
            const { constructorName } = construction;
            if (!MODULE_LEVEL_CONSTRUCTORS.test(constructorName)) {
                continue;
            }
            if (file === ONE_SHOT_FILE && !hasOneShot && /(?:Parser|Pipeline)$/.test(constructorName)) {
                hasOneShot = true;
                continue;
            }
            add('L6', file, `module-level ${construction.name} = new ${constructorName}`);
        }

        for (const dependency of module.imports) {
            if (!dependency.target) {
                continue;
            }
            graph.get(file)!.push(dependency.target);
            if (!dependency.typeOnly) {
                runtimeGraph.get(file)!.push(dependency.target);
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
            const allowed = LAYERS[fromLayer];
            if (allowed && allowed !== '*' && toLayer in LAYERS && !allowed.includes(toLayer)) {
                add('L2', file, `${fromLayer} -> ${toLayer} (${dependency.target})`);
            }
        }
    }

    for (const cycle of findCyclicComponents(graph)) {
        add('L4', cycle[0], `file cycle: ${cycle.join(' -> ')}`);
    }
    for (const { from, to } of findDirectoryCycleEdges(runtimeGraph)) {
        add('L4', from, `directory cycle edge: ${from} -> ${to}`);
    }

    for (const [entry, restriction] of Object.entries(ENTRY_FORBIDDEN)) {
        if (!files.has(entry)) {
            continue;
        }
        const seen = new Set<string>();
        const queue = [entry];
        const externals = new Set<string>();
        while (queue.length > 0) {
            const file = queue.pop()!;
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
                add(
                    'L7',
                    entry,
                    `runtime closure loads ${matches.length} file(s) of forbidden layer "${layer}", e.g. ${matches[0]}`,
                );
            }
        }
        for (const external of restriction.externals ?? []) {
            const imported = [...externals].some((specifier) => (
                specifier === external || specifier.startsWith(`${external}/`)
            ));
            if (imported) {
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
    return violations;
}

/**
 * Builds the stable identity of a violation.
 *
 * @param violation Violation to identify.
 *
 * @returns Stable key.
 */
function violationKey(violation: Violation): string {
    return JSON.stringify([violation.rule, violation.file, violation.detail]);
}

/**
 * Reads and validates the exact baseline.
 *
 * @param file Baseline file path.
 *
 * @returns Baseline entries.
 */
function readBaseline(file: string): BaselineEntry[] {
    if (!fs.existsSync(file)) {
        return [];
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { format: string; entries: BaselineEntry[] };
    if (data.format !== 'agtree-structure-baseline/1' || !Array.isArray(data.entries)) {
        throw new Error('Invalid structure baseline format');
    }
    const seen = new Set<string>();
    for (const entry of data.entries) {
        if (!RULES.includes(entry.rule)
            || typeof entry.file !== 'string'
            || typeof entry.detail !== 'string'
            || !KnownIssues.isKnownIssue(entry.issue)) {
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
 * Separates known violations from new violations and stale baseline entries.
 *
 * @param violations Current violations.
 * @param baseline Exact current baseline.
 *
 * @returns Comparison result.
 */
function compareBaseline(violations: Violation[], baseline: BaselineEntry[]): BaselineComparison {
    const baselineByKey = new Map(baseline.map((entry) => [violationKey(entry), entry]));
    const currentKeys = new Set(violations.map(violationKey));
    const known: Violation[] = [];
    const novel: Violation[] = [];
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
function formatViolation(violation: Violation): string {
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
function countByRule(violations: Violation[]): Record<string, number> {
    const counts: Record<string, number> = {};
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
function scanOrphans(files: SourceFiles, references: SourceFiles, pathMap: PathMap): OrphanReport {
    const allFiles = new Map([...files, ...references]);
    const modules = new Map([...allFiles].map(([file, code]) => [file, parseModule(file, code, allFiles)]));
    const entryReachable = new Set<string>();
    const queue = PUBLIC_ENTRIES.filter((entry) => files.has(entry));
    while (queue.length > 0) {
        const file = queue.pop()!;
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

    const referencedByTests = new Set<string>();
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
        const file = testQueue.pop()!;
        for (const dependency of modules.get(file)?.imports ?? []) {
            if (dependency.target && files.has(dependency.target) && !testReachable.has(dependency.target)) {
                testReachable.add(dependency.target);
                testQueue.push(dependency.target);
            }
        }
    }

    const entries = PUBLIC_ENTRIES.filter((entry) => files.has(entry));
    const testOnly: string[] = [];
    const later: OrphanReport['later'] = [];
    const novel: string[] = [];
    for (const file of [...files.keys()].sort()) {
        if (entryReachable.has(file)) {
            continue;
        }
        const mapping = pathMap.get(file);
        if (mapping && UNREACHED_ACTIONS.has(mapping.action)) {
            later.push({ file, issue: mapping.issue });
        } else if (testReachable.has(file) && file.endsWith('/index.ts')) {
            testOnly.push(file);
        } else {
            novel.push(file);
        }
    }
    return {
        entries, testOnly, later, novel,
    };
}

/**
 * Creates a path map for self-test source files.
 *
 * @param targets Target paths keyed by current path.
 *
 * @returns Path mapping.
 */
function selfTestMap(targets: Record<string, string | null>): PathMap {
    return new Map(Object.entries(targets).map(([current, target]) => [current, {
        target,
        action: target === null ? 'remove' : 'keep',
        issue: KnownIssue.V6Architecture,
    }]));
}

/**
 * Checks one seeded violation for every rule and the baseline lifecycle.
 *
 * @returns Self-test result.
 */
function runSelfTest(): SelfTestResult {
    const cases: Record<string, { files: SourceFiles; targets: Record<string, string | null> }> = {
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
    const found: Record<string, boolean> = {};
    for (const [rule, fixture] of Object.entries(cases)) {
        found[rule] = analyze(fixture.files, selfTestMap(fixture.targets)).some((violation) => violation.rule === rule);
    }
    const l3Violations = analyze(cases.L3.files, selfTestMap(cases.L3.targets))
        .filter((violation) => violation.rule === 'L3');
    found.L3 = l3Violations.length === 3;
    const l4Violations = analyze(cases.L4.files, selfTestMap(cases.L4.targets))
        .filter((violation) => violation.rule === 'L4' && violation.detail.startsWith('file cycle:'));
    // `c -> a` extends the existing cycle of `a` and `b`; `d` to `g` form a cycle of four directories
    const directoryEdges = findDirectoryCycleEdges(new Map([
        ['src/a/index.ts', ['src/b/index.ts']],
        ['src/b/index.ts', ['src/a/index.ts', 'src/c/index.ts']],
        ['src/c/index.ts', ['src/a/index.ts', 'src/d/index.ts']],
        ['src/d/index.ts', ['src/e/index.ts']],
        ['src/e/index.ts', ['src/f/index.ts']],
        ['src/f/index.ts', ['src/g/index.ts']],
        ['src/g/index.ts', ['src/d/index.ts']],
    ])).map(({ from, to }) => `${from}${to}`);
    found.L4 = l4Violations.length === 2 && directoryEdges.join(' ') === 'ab ba bc ca de ef fg gd';
    const l6Violations = analyze(cases.L6.files, selfTestMap(cases.L6.targets))
        .filter((violation) => violation.rule === 'L6');
    found.L6 = l6Violations.length === 3;
    const missing = RULES.filter((rule) => !found[rule]);

    const baselineViolation: BaselineEntry = {
        rule: 'L5',
        file: 'src/shared/a.ts',
        detail: "export * from './b'",
        issue: KnownIssue.PublicApi,
    };
    const seeded = analyze(cases.L5.files, selfTestMap(cases.L5.targets));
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
        ['src/shared/added.ts', 'export const added = 1;'],
    ]);
    const orphanMap = selfTestMap({
        'src/index.ts': 'src/index.ts',
        'src/shared/used.ts': 'src/shared/used.ts',
        'src/shared/tested/index.ts': 'src/shared/tested/index.ts',
        'src/shared/later.ts': null,
        'src/shared/new.ts': 'src/shared/new.ts',
    });
    orphanMap.set('src/shared/added.ts', {
        target: 'src/shared/added.ts',
        action: 'add',
        issue: KnownIssue.V6Architecture,
    });
    const orphanReport = scanOrphans(
        orphanFiles,
        new Map([['test/orphan.test.ts', "import { tested } from '../src/shared/tested';"]]),
        orphanMap,
    );
    const orphans = orphanReport.entries.length === 1
        && orphanReport.testOnly.length === 1
        && orphanReport.testOnly[0] === 'src/shared/tested/index.ts'
        && orphanReport.later.map(({ file }) => file).sort().join() === 'src/shared/added.ts,src/shared/later.ts'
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
        const references = new Map([...readSourceDirectory('test'), ...readSourceDirectory('scripts')]);
        const report = scanOrphans(files, references, pathMap);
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
        console.log([
            `orphan-summary entries=${report.entries.length}`,
            `test-only-barrels=${report.testOnly.length}`,
            `later=${report.later.length}`,
            `novel=${report.novel.length}`,
        ].join(' '));
        if (report.novel.length > 0) {
            process.exitCode = 1;
        }
    } else {
        const violations = analyze(files, pathMap);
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
            console.log([
                `structure-summary files=${files.size}`,
                `violations=${violations.length}`,
                `known=${comparison.known.length}`,
                `new=${comparison.novel.length}`,
                `stale=${comparison.stale.length}`,
                JSON.stringify(countByRule(violations)),
            ].join(' '));
        }
        if (comparison.novel.length > 0 || comparison.stale.length > 0) {
            process.exitCode = 1;
        }
    }
}
