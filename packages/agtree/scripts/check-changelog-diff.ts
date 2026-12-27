import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

type Literal = string | number | boolean | null | Literal[] | { [key: string]: Literal };

/**
 * Case file source with no cases, used for added or removed case files.
 */
const EMPTY_CASE_SOURCE = 'const cases = [] satisfies Case[];';

/**
 * File with functions that create expectations. The case files contain only the calls, so a change of a function does
 * not change them.
 */
const HELPER_FILE = 'packages/agtree/test/cases/dialects/_sets.ts';

/**
 * Case data extracted from a literal case file.
 */
interface ParsedCase {
    /**
     * Unique case identifier.
     */
    id: string;

    /**
     * Literal expectation data compared between revisions.
     */
    expectation: Literal;
}

/**
 * Removes wrappers which do not change literal case data.
 *
 * @param expression Expression to unwrap.
 *
 * @returns Unwrapped expression.
 */
function unwrap(expression: ts.Expression): ts.Expression {
    if (ts.isParenthesizedExpression(expression)
        || ts.isSatisfiesExpression(expression)
        || ts.isAsExpression(expression)) {
        return unwrap(expression.expression);
    }
    return expression;
}

/**
 * Reads a property name from literal case data.
 *
 * @param name Property name node.
 *
 * @returns Property name.
 */
function propertyName(name: ts.PropertyName): string {
    if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
        return name.text;
    }
    throw new Error(`Unsupported computed case property: ${name.getText()}`);
}

/**
 * Converts an expression of a case to plain data that can be compared.
 *
 * @param expression Expression to convert.
 * @param constants Initializers of the constants in the file, by name.
 *
 * @returns Data of a literal, the data of its value for a constant, the text of an enum member, and an array with the
 * name and the arguments for a call.
 *
 * @throws If the expression has another form.
 */
function readLiteral(expression: ts.Expression, constants: ReadonlyMap<string, ts.Expression>): Literal {
    const value = unwrap(expression);
    if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
        return value.text;
    }
    if (ts.isNumericLiteral(value)) {
        return Number(value.text);
    }
    if (value.kind === ts.SyntaxKind.TrueKeyword) {
        return true;
    }
    if (value.kind === ts.SyntaxKind.FalseKeyword) {
        return false;
    }
    if (
        ts.isTaggedTemplateExpression(value)
        && value.tag.getText() === 'String.raw'
        && ts.isNoSubstitutionTemplateLiteral(value.template)
    ) {
        return value.template.getText().slice(1, -1);
    }
    if (value.kind === ts.SyntaxKind.NullKeyword) {
        return null;
    }
    if (ts.isPropertyAccessExpression(value) && ts.isIdentifier(value.expression)) {
        return value.getText();
    }
    // A helper such as `DialectSets.withoutUbo(result)` is compared by its name and its arguments.
    if (ts.isCallExpression(value)) {
        return [value.expression.getText(), ...value.arguments.map((argument) => readLiteral(argument, constants))];
    }
    // A constant is compared by its value, so a changed constant changes every case that uses it.
    const constant = ts.isIdentifier(value) ? constants.get(value.text) : undefined;
    if (constant) {
        return readLiteral(constant, constants);
    }
    if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken) {
        return -Number(readLiteral(value.operand, constants));
    }
    if (ts.isArrayLiteralExpression(value)) {
        return value.elements.map((element) => readLiteral(element, constants));
    }
    if (ts.isObjectLiteralExpression(value)) {
        const result: { [key: string]: Literal } = {};
        for (const property of value.properties) {
            if (!ts.isPropertyAssignment(property)) {
                throw new Error(`Unsupported case property: ${property.getText()}`);
            }
            result[propertyName(property.name)] = readLiteral(property.initializer, constants);
        }
        return result;
    }
    throw new Error(`Unsupported case expression: ${value.getText()}`);
}

/**
 * Removes metadata which is not a behavior expectation.
 *
 * @param value Literal case data.
 *
 * @returns Comparable expectation data.
 */
function expectationOnly(value: Literal): Literal {
    if (Array.isArray(value)) {
        return value.map(expectationOnly);
    }
    if (value && typeof value === 'object') {
        const result: { [key: string]: Literal } = {};
        for (const [key, item] of Object.entries(value)) {
            if (!['id', 'spec', 'known', 'factsKnown', 'roundTripKnown', 'refs', 'origin'].includes(key)) {
                result[key] = expectationOnly(item);
            }
        }
        return result;
    }
    return value;
}

/**
 * Extracts literal cases from a TypeScript case file.
 *
 * @param source Case file source.
 *
 * @returns Parsed cases.
 */
function parseCases(source: string): ParsedCase[] {
    const sourceFile = ts.createSourceFile('cases.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const variables = new Map<string, ts.Expression>();
    let directArray: ts.ArrayLiteralExpression | undefined;
    const visit = (node: ts.Node): void => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
            variables.set(node.name.text, node.initializer);
        }
        if (ts.isCallExpression(node)
            && ts.isIdentifier(node.expression)
            && node.expression.text === 'defineCases') {
            const argument = unwrap(node.arguments[1]);
            if (ts.isArrayLiteralExpression(argument)) {
                directArray = argument;
            } else if (ts.isIdentifier(argument)) {
                const initializer = variables.get(argument.text);
                if (initializer && ts.isArrayLiteralExpression(unwrap(initializer))) {
                    directArray = unwrap(initializer) as ts.ArrayLiteralExpression;
                }
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    if (!directArray) {
        const fallback = variables.get('cases');
        if (fallback && ts.isArrayLiteralExpression(unwrap(fallback))) {
            directArray = unwrap(fallback) as ts.ArrayLiteralExpression;
        }
    }
    if (!directArray) {
        throw new Error('No literal defineCases array found');
    }
    return directArray.elements.map((element) => {
        const value = readLiteral(element, variables);
        if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.id !== 'string') {
            throw new Error('Every case must be an object with a string id');
        }
        return {
            id: value.id,
            expectation: expectationOnly(value),
        };
    });
}

/**
 * Serializes literal data with sorted object keys.
 *
 * Case files are compared as data, so reordering the fields of an existing
 * case must not look like a changed expectation.
 *
 * @param value Literal data to serialize.
 *
 * @returns Canonical serialization.
 */
function stableStringify(value: Literal): string {
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`;
    }
    if (value && typeof value === 'object') {
        const entries = Object.keys(value)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${stableStringify((value as { [key: string]: Literal })[key])}`);
        return `{${entries.join(',')}}`;
    }
    return JSON.stringify(value);
}

/**
 * Compares existing case expectations across file boundaries. Added cases are exempt.
 *
 * @param baseCases Cases at the merge base.
 * @param currentCases Cases in the working tree.
 *
 * @returns Changed or removed case ids.
 */
function compareParsedCases(baseCases: readonly ParsedCase[], currentCases: readonly ParsedCase[]): string[] {
    const current = new Map(currentCases.map((testCase) => [testCase.id, testCase]));
    const changed: string[] = [];
    for (const baseCase of baseCases) {
        const currentCase = current.get(baseCase.id);
        if (!currentCase || stableStringify(baseCase.expectation) !== stableStringify(currentCase.expectation)) {
            changed.push(baseCase.id);
        }
    }
    return changed;
}

/**
 * Compares existing case expectations. Added cases are exempt.
 *
 * @param baseSource Case file at the merge base.
 * @param currentSource Case file in the working tree.
 *
 * @returns Changed or removed case ids.
 */
export function compareCaseSources(baseSource: string, currentSource: string): string[] {
    return compareParsedCases(parseCases(baseSource), parseCases(currentSource));
}

/**
 * Resolves the comparison base from CLI and GitHub values.
 *
 * @param explicitBase Value supplied with `--base`.
 * @param environment Process environment.
 *
 * @returns Git base reference.
 */
export function resolveBase(explicitBase: string | undefined, environment: NodeJS.ProcessEnv): string {
    if (explicitBase) {
        return explicitBase;
    }
    if (environment.GITHUB_BASE_REF) {
        return environment.GITHUB_BASE_REF.startsWith('origin/')
            ? environment.GITHUB_BASE_REF
            : `origin/${environment.GITHUB_BASE_REF}`;
    }
    return 'origin/release-wip/agtree-v6';
}

/**
 * Formats a failed guard result.
 *
 * @param ids Changed or removed case ids.
 *
 * @returns Error message.
 */
export function formatChangelogFailure(ids: readonly string[]): string {
    return [
        'Existing case expectations changed without a CHANGELOG diff:',
        ...ids.map((id) => `- ${id}`),
        'Update packages/agtree/CHANGELOG.md in the same PR.',
        'If the behavior of the package stays the same, name the changes in the PR description instead.',
    ].join('\n');
}

/**
 * Runs git with arguments and returns stdout.
 *
 * @param cwd Repository directory.
 * @param args Git arguments.
 *
 * @returns Standard output.
 */
function git(cwd: string, args: string[]): string {
    const result = spawnSync('git', args, {
        cwd,
        encoding: 'utf8',
    });
    if (result.status !== 0) {
        throw new Error(result.stderr || `git ${args.join(' ')} failed`);
    }
    return result.stdout.trim();
}

/**
 * Checks whether the package changelog differs in the working tree.
 *
 * @param cwd Repository directory.
 * @param mergeBase Merge-base commit.
 *
 * @returns True when the changelog changed.
 */
function changelogChanged(cwd: string, mergeBase: string): boolean {
    const result = spawnSync('git', [
        'diff',
        '--quiet',
        mergeBase,
        '--',
        'packages/agtree/CHANGELOG.md',
    ], { cwd });
    return result.status === 1;
}

/**
 * Reads a case file from the working tree.
 *
 * @param cwd Repository directory.
 * @param relativePath Repository-relative file path.
 *
 * @returns Case file source, or an empty catalog when the file is absent.
 */
function readWorkingTreeCase(cwd: string, relativePath: string): string {
    const file = path.join(cwd, relativePath);
    return existsSync(file) ? readFileSync(file, 'utf8') : EMPTY_CASE_SOURCE;
}

/**
 * Compares the code of two versions of a file, without comments.
 *
 * @param baseSource Code at the merge base.
 * @param currentSource Code in the working tree.
 *
 * @returns Whether the code is the same.
 */
export function isSameCode(baseSource: string, currentSource: string): boolean {
    const [base, current] = [baseSource, currentSource].map((source) => (
        ts.createPrinter({ removeComments: true })
            .printFile(ts.createSourceFile('helpers.ts', source, ts.ScriptTarget.Latest))
    ));
    return base === current;
}

/**
 * Finds existing case expectation changes between the merge base and the
 * working tree, so uncommitted edits are checked too.
 *
 * @param cwd Repository directory.
 * @param mergeBase Merge-base commit.
 *
 * @returns Changed or removed case ids, and the path of the helper file if its code changed.
 */
function changedExpectations(cwd: string, mergeBase: string): string[] {
    const output = git(cwd, [
        'diff',
        '--name-status',
        mergeBase,
        '--',
        'packages/agtree/test/cases',
    ]);
    const changedHelpers: string[] = [];
    const baseCases: ParsedCase[] = [];
    const currentCases: ParsedCase[] = [];
    for (const line of output.split('\n').filter(Boolean)) {
        const [status, oldPath, newPath] = line.split('\t');
        if (oldPath === HELPER_FILE && status !== 'A') {
            const file = path.join(cwd, HELPER_FILE);
            // A deleted or moved file has no code here
            const source = existsSync(file) ? readFileSync(file, 'utf8') : '';
            if (!isSameCode(git(cwd, ['show', `${mergeBase}:${oldPath}`]), source)) {
                changedHelpers.push(oldPath);
            }
        }
        if (!oldPath.endsWith('.cases.ts') && !newPath?.endsWith('.cases.ts')) {
            continue;
        }
        const baseSource = status === 'A'
            ? EMPTY_CASE_SOURCE
            : git(cwd, ['show', `${mergeBase}:${oldPath}`]);
        const currentSource = status === 'D'
            ? EMPTY_CASE_SOURCE
            : readWorkingTreeCase(cwd, newPath ?? oldPath);
        baseCases.push(...parseCases(baseSource));
        currentCases.push(...parseCases(currentSource));
    }
    return [...changedHelpers, ...compareParsedCases(baseCases, currentCases)];
}

/**
 * Parses the optional base CLI argument.
 *
 * @param args CLI arguments after the script name.
 *
 * @returns Explicit base, if supplied.
 *
 * @throws If `--base` has no value.
 */
export function parseBaseArgument(args: readonly string[]): string | undefined {
    const index = args.findIndex((arg) => arg === '--base' || arg.startsWith('--base='));
    if (index < 0) {
        return undefined;
    }
    const base = args[index] === '--base' ? args[index + 1] : args[index].slice('--base='.length);
    if (!base || base.startsWith('-')) {
        throw new Error('`--base` needs a Git reference: `--base <ref>`.');
    }
    return base;
}

/**
 * Runs the PR-only guard.
 */
function main(): void {
    let base: string;
    try {
        base = resolveBase(parseBaseArgument(process.argv.slice(2)), process.env);
    } catch (error) {
        console.error((error as Error).message);
        process.exitCode = 1;
        return;
    }
    const cwd = git(process.cwd(), ['rev-parse', '--show-toplevel']);
    let mergeBase: string;
    try {
        mergeBase = git(cwd, ['merge-base', base, 'HEAD']);
    } catch {
        console.error(`Could not resolve the merge base for "${base}".`);
        console.error('Fetch the base branch first, e.g. `git fetch origin`, or pass `--base <ref>`.');
        process.exitCode = 1;
        return;
    }
    const changed = changedExpectations(cwd, mergeBase);
    if (changed.length > 0 && !changelogChanged(cwd, mergeBase)) {
        console.error(formatChangelogFailure(changed));
        process.exitCode = 1;
        return;
    }
    console.log(`Changelog guard passed against ${mergeBase} (${base}).`);
    console.log(changed.length === 0
        ? 'No existing case expectation changes.'
        : `${changed.length} changed expectations have a CHANGELOG diff.`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    main();
}
