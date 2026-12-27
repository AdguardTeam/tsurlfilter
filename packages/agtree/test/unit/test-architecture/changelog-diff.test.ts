import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    compareCaseSources,
    formatChangelogFailure,
    isSameCode,
    parseBaseArgument,
    resolveBase,
} from '../../../scripts/check-changelog-diff';

const baseSource = `
    const cases = [{
        id: 'net-basic-001',
        input: '||example.com^',
        spec: ['NET-1'],
        facts: { kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: '||example.com^' },
    }] satisfies Case[];
    export default defineCases('network/basic', cases);
`;

const CASE_DIRECTORY = fileURLToPath(new URL('../../cases', import.meta.url));
const CASE_FILES = readdirSync(CASE_DIRECTORY, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.cases.ts'));

/**
 * File with the functions that create expectations.
 */
const HELPER_FILE = 'packages/agtree/test/cases/dialects/_sets.ts';

const HELPER_SOURCE = 'export const SETS = [1, 2];\n';

const tsxBinary = fileURLToPath(new URL('../../../node_modules/.bin/tsx', import.meta.url));
const guardScript = fileURLToPath(new URL('../../../scripts/check-changelog-diff.ts', import.meta.url));

/**
 * Time limit in milliseconds for the guard process and the tests that start it.
 * The process starts slowly on a busy CI machine.
 */
const GUARD_TIMEOUT_MS = 300_000;

/**
 * Runs git in a temporary repository. Global signing and hooks configuration
 * are ignored so the fixture works on machines with strict global hooks or no
 * usable signing key.
 *
 * @param cwd Repository directory.
 * @param args Git arguments.
 */
function fixtureGit(cwd: string, args: string[]): void {
    const hooksDirectory = mkdtempSync(path.join(tmpdir(), 'agtree-empty-hooks-'));
    try {
        const result = spawnSync('git', [
            '-c',
            'commit.gpgsign=false',
            '-c',
            `core.hooksPath=${hooksDirectory}`,
            ...args,
        ], { cwd, encoding: 'utf8' });
        expect(result.status, result.stderr).toBe(0);
    } finally {
        rmSync(hooksDirectory, { recursive: true, force: true });
    }
}

/**
 * Returns a literal case file for the move fixture.
 *
 * @param cases Case ids and expected network patterns.
 *
 * @returns Case file source.
 */
function moveCasesSource(cases: readonly (readonly [string, string])[]): string {
    const literals = cases.map(([id, pattern]) => `{
    id: '${id}',
    input: '||example.com^',
    spec: ['NET-1'],
    facts: { kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: '${pattern}' },
}`).join(',\n');
    return `const cases = [${literals}] satisfies Case[];
export default defineCases('network/basic', cases);
`;
}

/**
 * Writes a fixture file and creates its parent directory.
 *
 * @param cwd Repository directory.
 * @param relativePath Repository-relative file path.
 * @param source File contents.
 */
function writeFixture(cwd: string, relativePath: string, source: string): void {
    const file = path.join(cwd, relativePath);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, source);
}

/**
 * Creates a repository with one case in each of two files, and a helper file.
 *
 * @returns Repository directory.
 */
function createMoveRepository(): string {
    const cwd = mkdtempSync(path.join(tmpdir(), 'agtree-case-move-'));
    try {
        fixtureGit(cwd, ['init', '--quiet']);
        fixtureGit(cwd, ['config', 'user.email', 'agtree@example.com']);
        fixtureGit(cwd, ['config', 'user.name', 'AGTree Test']);
        writeFixture(
            cwd,
            'packages/agtree/test/cases/network/first.cases.ts',
            moveCasesSource([['net-basic-001', '||example.com^']]),
        );
        writeFixture(
            cwd,
            'packages/agtree/test/cases/network/second.cases.ts',
            moveCasesSource([['net-other-001', '||example.org^']]),
        );
        writeFixture(cwd, HELPER_FILE, HELPER_SOURCE);
        writeFixture(cwd, 'packages/agtree/CHANGELOG.md', '# Changelog\n');
        fixtureGit(cwd, ['add', '.']);
        fixtureGit(cwd, ['commit', '--quiet', '-m', 'base']);
        return cwd;
    } catch (error: unknown) {
        rmSync(cwd, { recursive: true, force: true });
        throw error;
    }
}

/**
 * Runs the real guard against a fixture base.
 *
 * @param cwd Repository directory.
 * @param base Git base reference.
 *
 * @returns Guard process result.
 */
function runMoveGuard(cwd: string, base = 'HEAD~1'): ReturnType<typeof spawnSync> {
    return spawnSync(tsxBinary, [guardScript, '--base', base], {
        cwd,
        encoding: 'utf8',
        timeout: GUARD_TIMEOUT_MS,
    });
}

describe('changelog diff guard', () => {
    it('exempts added cases', () => {
        const currentSource = baseSource.replace('    }] satisfies Case[];', `    }, {
        id: 'net-basic-002',
        input: '@@||example.org^',
        spec: ['NET-2'],
        facts: { kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: '||example.org^' },
    }] satisfies Case[];`);

        expect(compareCaseSources(baseSource, currentSource)).toEqual([]);
    });

    it('detects changed expectations in an existing case', () => {
        const currentSource = baseSource.replace("pattern: '||example.com^'", "pattern: 'example.com'");

        expect(compareCaseSources(baseSource, currentSource)).toEqual(['net-basic-001']);
    });

    it('detects removed cases', () => {
        expect(compareCaseSources(baseSource, 'const cases = [] satisfies Case[];')).toEqual(['net-basic-001']);
    });

    it('reads a raw string as its text', () => {
        const withInput = (input: string): string => baseSource.replace("input: '||example.com^'", `input: ${input}`);
        const raw = withInput('String.raw`\\/a\\n/`');

        expect(raw).toContain('String.raw');
        expect(compareCaseSources(raw, withInput("'\\\\/a\\\\n/'"))).toEqual([]);
        expect(compareCaseSources(raw, withInput("'/a\\n/'"))).toEqual(['net-basic-001']);
    });

    it('compares enum values in expectations', () => {
        const withValidation = baseSource.replace(
            "        facts: { kind: 'Network',",
            '        validation: [{ kind: ValidationKind.Rule, verdict: ValidationVerdict.Ok }],\n'
                + "        facts: { kind: 'Network',",
        );

        expect(compareCaseSources(withValidation, withValidation)).toEqual([]);
        expect(compareCaseSources(
            withValidation,
            withValidation.replace('ValidationVerdict.Ok', 'ValidationVerdict.Error'),
        )).toEqual(['net-basic-001']);
    });

    it('compares the helper and its result in expectations', () => {
        const withHelper = (helper: string, at: string): string => baseSource.replace(
            "spec: ['NET-1'],",
            `spec: ['NET-1'], dialects: DialectSets.${helper}({ error: { code: 'DialectNotAccepted', at: '${at}' } }),`,
        );
        const source = withHelper('withoutUbo', '^');

        expect(compareCaseSources(source, source)).toEqual([]);
        expect(compareCaseSources(source, withHelper('withoutAbp', '^'))).toEqual(['net-basic-001']);
        expect(compareCaseSources(source, withHelper('withoutUbo', '|'))).toEqual(['net-basic-001']);
    });

    it('compares the value of a constant in expectations', () => {
        const withConstant = (at: string): string => `
            const NOT_ACCEPTED = DialectSets.withoutUbo({ error: { code: 'DialectNotAccepted', at: '${at}' } });
            ${baseSource.replace("spec: ['NET-1'],", "spec: ['NET-1'], dialects: NOT_ACCEPTED,")}
        `;

        expect(compareCaseSources(withConstant('^'), withConstant('^'))).toEqual([]);
        expect(compareCaseSources(withConstant('^'), withConstant('|'))).toEqual(['net-basic-001']);
    });

    it.each(CASE_FILES)('reads %s', (file) => {
        const source = readFileSync(path.join(CASE_DIRECTORY, file), 'utf8');

        expect(compareCaseSources(source, source)).toEqual([]);
    });

    it('compares the code of the helpers without comments', () => {
        const helper = '/** Text. */\nexport const SETS = [1, 2]; // Text\n';

        expect(isSameCode(helper, 'export const SETS = [1, 2];')).toBe(true);
        expect(isSameCode(helper, helper.replace('[1, 2]', '[1]'))).toBe(false);
    });

    it('treats spec-only reference remaps as metadata without hiding expectation changes', () => {
        const remapped = baseSource.replace("spec: ['NET-1']", "spec: ['NET-2']");
        expect(compareCaseSources(baseSource, remapped)).toEqual([]);

        const changedExpectation = remapped.replace("pattern: '||example.com^'", "pattern: 'example.com'");
        expect(compareCaseSources(baseSource, changedExpectation)).toEqual(['net-basic-001']);
    });

    it('does not require a changelog for metadata-only changes', () => {
        const withMetadata = baseSource.replace(
            "spec: ['NET-1'],",
            "spec: ['NET-1'], refs: [KnownIssue.LibraryDefect], known: KnownIssue.V6Architecture,"
                + ' factsKnown: KnownIssue.LibraryDefect, roundTripKnown: KnownIssue.LibraryDefect,',
        );
        const changedMetadata = withMetadata.replaceAll('KnownIssue.LibraryDefect', 'KnownIssue.PublicApi');

        expect(compareCaseSources(withMetadata, changedMetadata)).toEqual([]);
    });

    it('ignores reordered fields in an existing case', () => {
        const reorderedSource = `const cases = [{
    facts: { pattern: '||example.com^', syntax: 'Common', type: 'NetworkRule', kind: 'Network' },
    spec: ['NET-1'],
    input: '||example.com^',
    id: 'net-basic-001',
}] satisfies Case[];
export default defineCases('network/basic', cases);
`;

        expect(compareCaseSources(baseSource, reorderedSource)).toEqual([]);
    });

    it('resolves the default, explicit and GitHub base refs', () => {
        expect(resolveBase(undefined, {})).toBe('origin/release-wip/agtree-v6');
        expect(resolveBase('HEAD~2', { GITHUB_BASE_REF: 'ignored' })).toBe('HEAD~2');
        expect(resolveBase(undefined, { GITHUB_BASE_REF: 'release-wip/agtree-v6' }))
            .toBe('origin/release-wip/agtree-v6');
        expect(resolveBase(undefined, { GITHUB_BASE_REF: 'origin/custom' })).toBe('origin/custom');
    });

    it('reads the base from both forms of the argument', () => {
        expect(parseBaseArgument([])).toBeUndefined();
        expect(parseBaseArgument(['--', '--base', 'HEAD~2'])).toBe('HEAD~2');
        expect(parseBaseArgument(['--base=HEAD~2'])).toBe('HEAD~2');
    });

    it.each([[['--base']], [['--base=']], [['--base', '']], [['--base', '--other']]])('rejects %j', (args) => {
        expect(() => parseBaseArgument(args)).toThrow('`--base` needs a Git reference');
    });

    it('prints each changed id, the changelog path and the exception', () => {
        expect(formatChangelogFailure(['net-basic-001', 'cos-basic-002'])).toMatch(
            /net-basic-001[\s\S]*cos-basic-002[\s\S]*packages\/agtree\/CHANGELOG.md[\s\S]*PR description/,
        );
    });

    it('accepts an unchanged case moved between tracked files', () => {
        const cwd = createMoveRepository();
        try {
            const first = 'packages/agtree/test/cases/network/first.cases.ts';
            const second = 'packages/agtree/test/cases/network/second.cases.ts';
            writeFixture(cwd, first, [
                'const cases = [] satisfies Case[];',
                "export default defineCases('network/first', cases);",
                '',
            ].join('\n'));
            writeFixture(cwd, second, moveCasesSource([
                ['net-other-001', '||example.org^'],
                ['net-basic-001', '||example.com^'],
            ]));
            fixtureGit(cwd, ['add', '.']);
            fixtureGit(cwd, ['commit', '--quiet', '-m', 'move case']);

            const result = runMoveGuard(cwd);
            expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
        } finally {
            rmSync(cwd, { recursive: true, force: true });
        }
    }, GUARD_TIMEOUT_MS);

    it('detects an uncommitted expectation change', () => {
        const cwd = createMoveRepository();
        try {
            writeFixture(
                cwd,
                'packages/agtree/test/cases/network/first.cases.ts',
                moveCasesSource([['net-basic-001', 'changed']]),
            );

            const result = runMoveGuard(cwd, 'HEAD');
            expect(result.status, `${result.stdout}${result.stderr}`).toBe(1);
            expect(`${result.stdout}${result.stderr}`).toContain('net-basic-001');
        } finally {
            rmSync(cwd, { recursive: true, force: true });
        }
    }, GUARD_TIMEOUT_MS);

    it.each([
        ['reports changed code of', (cwd: string) => writeFixture(cwd, HELPER_FILE, 'export const SETS = [1];\n'), 1],
        ['ignores a new comment in', (cwd: string) => writeFixture(cwd, HELPER_FILE, `// a\n${HELPER_SOURCE}`), 0],
        ['accepts, with a changelog entry, changed code of', (cwd: string) => {
            writeFixture(cwd, HELPER_FILE, 'export const SETS = [1];\n');
            writeFixture(cwd, 'packages/agtree/CHANGELOG.md', '- Entry.\n');
            fixtureGit(cwd, ['add', '.']);
        }, 0],
        ['reports a deleted', (cwd: string) => fixtureGit(cwd, ['rm', '--quiet', HELPER_FILE]), 1],
        ['reports a moved', (cwd: string) => fixtureGit(cwd, ['mv', HELPER_FILE, `${HELPER_FILE}.moved.ts`]), 1],
        ['ignores an added', (cwd: string) => {
            fixtureGit(cwd, ['rm', '--quiet', HELPER_FILE]);
            fixtureGit(cwd, ['commit', '--quiet', '-m', 'remove helper']);
            writeFixture(cwd, HELPER_FILE, HELPER_SOURCE);
            fixtureGit(cwd, ['add', '.']);
        }, 0],
    ] as const)('%s helper file', (_, change, status) => {
        const cwd = createMoveRepository();
        try {
            change(cwd);

            const result = runMoveGuard(cwd, 'HEAD');
            const output = `${result.stdout}${result.stderr}`;
            expect(result.status, output).toBe(status);
            expect(output.includes(`\n- ${HELPER_FILE}\n`), output).toBe(status === 1);
        } finally {
            rmSync(cwd, { recursive: true, force: true });
        }
    }, GUARD_TIMEOUT_MS);

    it('prints one line for an argument without a value', () => {
        const result = spawnSync(tsxBinary, [guardScript, '--base'], { encoding: 'utf8', timeout: GUARD_TIMEOUT_MS });

        expect(result.status).toBe(1);
        expect(result.stderr).toBe('`--base` needs a Git reference: `--base <ref>`.\n');
    }, GUARD_TIMEOUT_MS);

    it('rejects an expectation changed while moving a case', () => {
        const cwd = createMoveRepository();
        try {
            const first = 'packages/agtree/test/cases/network/first.cases.ts';
            const second = 'packages/agtree/test/cases/network/second.cases.ts';
            writeFixture(cwd, first, [
                'const cases = [] satisfies Case[];',
                "export default defineCases('network/first', cases);",
                '',
            ].join('\n'));
            writeFixture(cwd, second, moveCasesSource([
                ['net-other-001', '||example.org^'],
                ['net-basic-001', 'changed'],
            ]));
            fixtureGit(cwd, ['add', '.']);
            fixtureGit(cwd, ['commit', '--quiet', '-m', 'change moved case']);

            const result = runMoveGuard(cwd);
            expect(result.status).toBe(1);
            expect(`${result.stdout}${result.stderr}`).toContain('net-basic-001');
        } finally {
            rmSync(cwd, { recursive: true, force: true });
        }
    }, GUARD_TIMEOUT_MS);
});
