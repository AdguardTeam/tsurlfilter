import {
    mkdirSync,
    mkdtempSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import type { BuiltRevision } from '../../scripts/perf/baseline-builder';
import { BaselineCli } from '../../scripts/perf/baseline-cli';
import { BaselineArtifactKind } from '../../scripts/perf/baseline-manifest';
import type { BaselineEnvironmentMetadata, BaselineResult } from '../../scripts/perf/baseline-result';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';

const COMMIT = 'c'.repeat(40);
const DIST_SHA256 = 'd'.repeat(64);
const ARTIFACT_SHA256 = 'e'.repeat(64);
const temporaryDirectories: string[] = [];

const build: BuiltRevision = {
    revision: 'HEAD',
    commit: COMMIT,
    apiKind: BaselineArtifactKind.Current,
    sourceMtimeMs: 0,
    worktreePath: '/caller/package/.perf/worktrees/commit',
    buildPath: '/caller/package/.perf/builds/commit',
    entryPath: '/caller/package/.perf/builds/commit/dist/index.js',
    distSha256: DIST_SHA256,
    artifactSha256: ARTIFACT_SHA256,
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

const makeEnvironment = (load: number[]): BaselineEnvironmentMetadata => ({
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        v8: 'test-v8',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test-release', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: load, after: load },
});

describe('performance baseline command', () => {
    it('parses labels, inputs, and policies', () => {
        expect(BaselineCli.parseArgs([
            'HEAD~1',
            '--input',
            'ab.json',
            '--input=cold.json',
            '--label',
            'rewrite-start',
            '--force',
            '--reuse-build',
        ])).toEqual({
            revision: 'HEAD~1',
            inputs: ['ab.json', 'cold.json'],
            label: 'rewrite-start',
            force: true,
            cleanup: false,
            reuseBuild: true,
            help: false,
        });
        expect(BaselineCli.parseArgs(['HEAD'])).toEqual({
            revision: 'HEAD',
            inputs: [],
            label: null,
            force: false,
            cleanup: false,
            reuseBuild: true,
            help: false,
        });
        expect(BaselineCli.parseArgs(['HEAD', '--no-reuse-build']).reuseBuild).toBe(false);
        expect(BaselineCli.parseArgs(['--input', 'ab.json', 'HEAD'])).toMatchObject({
            revision: 'HEAD',
            inputs: ['ab.json'],
        });
        expect(BaselineCli.parseArgs(['--help'])).toEqual({
            revision: null,
            inputs: [],
            label: null,
            force: false,
            cleanup: false,
            reuseBuild: true,
            help: true,
        });
    });

    it.each([
        { argv: [] },
        { argv: ['HEAD', 'main'] },
        { argv: ['HEAD', '--unknown', 'value'] },
        { argv: ['HEAD', '--input'] },
        { argv: ['HEAD', '--input', 'ab.json', 'cold.json'] },
        { argv: ['HEAD', '--input', '--force'] },
        { argv: ['../outside'] },
        { argv: ['HEAD', '--label', '../escape'] },
        { argv: ['HEAD', '--label', 'not/a-file'] },
        { argv: ['HEAD', '--label', 'white space'] },
    ])('rejects invalid arguments $argv', ({ argv }) => {
        expect(() => BaselineCli.parseArgs(argv)).toThrow(/revision|argument|option|input|label/i);
    });

    it('builds, condenses, and writes through injected adapters with a described label', async () => {
        const buildAdapter = vi.fn(async () => build);
        const loadInputs = vi.fn(async () => []);
        const describeRevision = vi.fn(() => 'agtree-v6.0.0-1-gdeadbeef');
        let writtenResult: BaselineResult | undefined;
        const write = vi.fn(async (_packageRoot: string, result: BaselineResult) => {
            writtenResult = result;
            return { path: '/caller/package/test/benchmarks/baselines/agtree-v6.0.0-1-gdeadbeef.json' };
        });
        const environments = [makeEnvironment([1, 2, 3]), makeEnvironment([2, 3, 4])];

        const executed = await BaselineCli.run(['HEAD', '--input', 'ab.json'], {
            packageRoot: '/caller/package',
            build: buildAdapter,
            loadInputs,
            write,
            describe: describeRevision,
            collectEnvironment: () => environments.shift()!,
            now: () => new Date('2026-12-15T02:03:04.000Z'),
        });

        expect(buildAdapter).toHaveBeenCalledWith({
            packageRoot: '/caller/package',
            revision: 'HEAD',
            reuseBuild: true,
        });
        expect(describeRevision).toHaveBeenCalledWith('/caller/package');
        expect(loadInputs).toHaveBeenCalledWith(['ab.json']);
        expect(write).toHaveBeenCalledOnce();
        expect(writtenResult).toEqual(executed.result);
        expect(executed.result.label).toBe('agtree-v6.0.0-1-gdeadbeef');
        expect(executed.result.meta.load).toEqual({ before: [1, 2, 3], after: [2, 3, 4] });
        expect(executed.result.meta.recordedAt).toBe('2026-12-15T02:03:04.000Z');
        expect(executed.result.cells.every((cell) => cell.status === 'unavailable')).toBe(true);
    });

    it('forwards the disabled build reuse policy', async () => {
        const buildAdapter = vi.fn(async () => build);

        await BaselineCli.run(['HEAD', '--no-reuse-build', '--label', 'rewrite-start'], {
            packageRoot: '/caller/package',
            build: buildAdapter,
            loadInputs: async () => [],
            write: async () => ({ path: '/tmp/rewrite-start.json' }),
            collectEnvironment: () => makeEnvironment([1, 2, 3]),
            now: () => new Date('2026-12-15T02:03:04.000Z'),
        });

        expect(buildAdapter).toHaveBeenCalledWith({
            packageRoot: '/caller/package',
            revision: 'HEAD',
            reuseBuild: false,
        });
    });

    it('passes an explicit label and force policy without calling git describe', async () => {
        const describeRevision = vi.fn(() => 'must-not-be-used');
        const write = vi.fn(async () => ({ path: '/tmp/rewrite-start.json' }));

        await BaselineCli.run(['HEAD', '--label', 'rewrite-start', '--force'], {
            packageRoot: '/caller/package',
            build: async () => build,
            loadInputs: async () => [],
            write,
            describe: describeRevision,
            collectEnvironment: () => makeEnvironment([1, 2, 3]),
            now: () => new Date('2026-12-15T02:03:04.000Z'),
        });

        expect(describeRevision).not.toHaveBeenCalled();
        expect(write).toHaveBeenCalledWith(
            '/caller/package',
            expect.objectContaining({ label: 'rewrite-start' }),
            expect.objectContaining({ force: true }),
        );
    });

    it('accepts cleanup only without a revision', async () => {
        const cleanup = vi.fn(async () => {});
        const operations = { cleanup, cleanupWriter: cleanup, cleanupInputs: cleanup };
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        try {
            expect(await BaselineCli.main(['--cleanup'], operations)).toBe(0);
            expect(cleanup).toHaveBeenCalledTimes(3);
            expect(await BaselineCli.main(['HEAD', '--cleanup'], operations)).not.toBe(0);
            expect(cleanup).toHaveBeenCalledTimes(3);
        } finally {
            stderr.mockRestore();
        }
    });

    it('routes recovery through the injected cleanup operation', async () => {
        const cleanup = vi.fn(async () => {});

        await BaselineCli.cleanup({
            packageRoot: '/caller/package',
            cleanup,
        });

        expect(cleanup).toHaveBeenCalledWith('/caller/package');
    });

    it('sweeps stale writer and input locks and staging during recovery', async () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-cleanup-'));
        temporaryDirectories.push(packageRoot);
        const baselineDirectory = path.join(packageRoot, 'test', 'benchmarks', 'baselines');
        const inputDirectory = path.join(packageRoot, '.perf', 'inputs');
        mkdirSync(baselineDirectory, { recursive: true });
        mkdirSync(inputDirectory, { recursive: true });
        writeFileSync(path.join(baselineDirectory, 'rewrite-start.json'), '{}\n');
        writeFileSync(path.join(baselineDirectory, '.rewrite-start.lock'), 'stale\n');
        mkdirSync(path.join(baselineDirectory, '.baseline-interrupted'));
        writeFileSync(path.join(baselineDirectory, '.baseline-interrupted', 'result.json'), '{}\n');
        writeFileSync(path.join(inputDirectory, `cold-${COMMIT}.json`), '{}\n');
        writeFileSync(path.join(inputDirectory, `.cold-${COMMIT}.lock`), 'stale\n');
        writeFileSync(path.join(inputDirectory, `.consumer-${COMMIT}.lock`), 'stale\n');
        mkdirSync(path.join(inputDirectory, '.input-interrupted'));
        writeFileSync(path.join(inputDirectory, '.input-interrupted', 'result.json'), '{}\n');

        await BaselineCli.cleanup({
            packageRoot,
            cleanup: async () => {},
        });

        expect(readdirSync(baselineDirectory)).toEqual(['rewrite-start.json']);
        expect(readdirSync(inputDirectory)).toEqual([`cold-${COMMIT}.json`]);
    });

    it('prints help without starting a build', async () => {
        const buildAdapter = vi.fn();
        const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
        try {
            expect(await BaselineCli.main(['--help'], { build: buildAdapter })).toBe(0);
            expect(stdout).toHaveBeenCalledWith(expect.stringContaining('--label'));
            expect(buildAdapter).not.toHaveBeenCalled();
        } finally {
            stdout.mockRestore();
        }
    });

    it('does not write a baseline when machine load is excessive', async () => {
        const write = vi.fn();

        await expect(BaselineCli.run(['HEAD', '--label', 'rewrite-start'], {
            packageRoot: '/caller/package',
            build: async () => build,
            loadInputs: async () => [],
            write,
            collectEnvironment: () => makeEnvironment([17, 2, 3]),
            now: () => new Date('2026-12-15T02:03:04.000Z'),
        })).rejects.toThrow(/load|core/i);
        expect(write).not.toHaveBeenCalled();
    });
});
