import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

type Literal = string | number | boolean | null | Literal[] | { [key: string]: Literal };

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
 * Converts a TypeScript literal expression to plain data.
 *
 * @param expression Expression to convert.
 *
 * @returns Plain literal data.
 */
function readLiteral(expression: ts.Expression): Literal {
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
    if (value.kind === ts.SyntaxKind.NullKeyword) {
        return null;
    }
    if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken) {
        return -Number(readLiteral(value.operand));
    }
    if (ts.isArrayLiteralExpression(value)) {
        return value.elements.map(readLiteral);
    }
    if (ts.isObjectLiteralExpression(value)) {
        const result: { [key: string]: Literal } = {};
        for (const property of value.properties) {
            if (!ts.isPropertyAssignment(property)) {
                throw new Error(`Unsupported case property: ${property.getText()}`);
            }
            result[propertyName(property.name)] = readLiteral(property.initializer);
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
            if (key !== 'id' && key !== 'known' && key !== 'refs' && key !== 'origin') {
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
        const value = readLiteral(element);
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
 * Compares existing case expectations across file boundaries. Added cases are exempt.
 *
 * @param baseCases Cases at the merge base.
 * @param currentCases Cases at HEAD.
 *
 * @returns Changed or removed case ids.
 */
function compareParsedCases(baseCases: readonly ParsedCase[], currentCases: readonly ParsedCase[]): string[] {
    const current = new Map(currentCases.map((testCase) => [testCase.id, testCase]));
    const changed: string[] = [];
    for (const baseCase of baseCases) {
        const currentCase = current.get(baseCase.id);
        if (!currentCase || JSON.stringify(baseCase.expectation) !== JSON.stringify(currentCase.expectation)) {
            changed.push(baseCase.id);
        }
    }
    return changed;
}

/**
 * Compares existing case expectations. Added cases are exempt.
 *
 * @param baseSource Case file at the merge base.
 * @param currentSource Case file at HEAD.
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
 * Checks whether the package changelog differs at HEAD.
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
        'HEAD',
        '--',
        'packages/agtree/CHANGELOG.md',
    ], { cwd });
    return result.status === 1;
}

/**
 * Finds existing case expectation changes in the current PR.
 *
 * @param cwd Repository directory.
 * @param mergeBase Merge-base commit.
 *
 * @returns Changed or removed case ids.
 */
function changedExpectations(cwd: string, mergeBase: string): string[] {
    const output = git(cwd, [
        'diff',
        '--name-status',
        mergeBase,
        'HEAD',
        '--',
        'packages/agtree/test/cases',
    ]);
    const baseCases: ParsedCase[] = [];
    const currentCases: ParsedCase[] = [];
    for (const line of output.split('\n').filter(Boolean)) {
        const [status, oldPath, newPath] = line.split('\t');
        if (!oldPath.endsWith('.cases.ts') && !newPath?.endsWith('.cases.ts')) {
            continue;
        }
        const baseSource = status === 'A'
            ? 'const cases = [] satisfies Case[];'
            : git(cwd, ['show', `${mergeBase}:${oldPath}`]);
        const currentSource = status === 'D'
            ? 'const cases = [] satisfies Case[];'
            : git(cwd, ['show', `HEAD:${newPath ?? oldPath}`]);
        baseCases.push(...parseCases(baseSource));
        currentCases.push(...parseCases(currentSource));
    }
    return compareParsedCases(baseCases, currentCases);
}

/**
 * Parses the optional base CLI argument.
 *
 * @param args CLI arguments after the script name.
 *
 * @returns Explicit base, if supplied.
 */
function parseBaseArgument(args: readonly string[]): string | undefined {
    const separate = args.indexOf('--base');
    if (separate >= 0) {
        return args[separate + 1];
    }
    return args.find((arg) => arg.startsWith('--base='))?.slice('--base='.length);
}

/**
 * Runs the PR-only guard.
 */
function main(): void {
    const base = resolveBase(parseBaseArgument(process.argv.slice(2)), process.env);
    const cwd = git(process.cwd(), ['rev-parse', '--show-toplevel']);
    const mergeBase = git(cwd, ['merge-base', base, 'HEAD']);
    const changed = changedExpectations(cwd, mergeBase);
    if (changed.length > 0 && !changelogChanged(cwd, mergeBase)) {
        console.error(formatChangelogFailure(changed));
        process.exitCode = 1;
        return;
    }
    console.log(`Changelog guard passed against ${mergeBase} (${base}).`);
    console.log(changed.length === 0
        ? 'No existing case expectation changes.'
        : `${changed.length} changed cases have a CHANGELOG diff.`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    main();
}
