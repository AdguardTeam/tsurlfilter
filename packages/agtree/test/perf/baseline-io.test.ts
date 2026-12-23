import {
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    symlinkSync,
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
import { BaselineInputLoader } from '../../scripts/perf/baseline-input';
import { BaselineArtifactKind } from '../../scripts/perf/baseline-manifest';
import {
    BaselineCellCategory,
    BaselineCellStatus,
    BaselineCommand,
    type BaselineEnvironmentMetadata,
    type BaselineInput,
    BaselineResults,
    PERFORMANCE_BASELINE_INPUT_SCHEMA,
} from '../../scripts/perf/baseline-result';
import { BaselineResultWriter } from '../../scripts/perf/baseline-writer';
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
    worktreePath: '/package/.perf/worktrees/commit',
    buildPath: '/package/.perf/builds/commit',
    entryPath: '/package/.perf/builds/commit/dist/index.js',
    distSha256: DIST_SHA256,
    artifactSha256: ARTIFACT_SHA256,
};

const environment: BaselineEnvironmentMetadata = {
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
    load: { before: [1, 2, 3], after: [1, 2, 3] },
};

const makeResult = () => BaselineResults.create({
    build,
    inputs: [],
    environment,
    label: 'rewrite-start',
    recordedAt: '2026-12-15T02:03:04.000Z',
});

const makeInput = (): BaselineInput => ({
    schema: PERFORMANCE_BASELINE_INPUT_SCHEMA,
    command: BaselineCommand.Cold,
    revision: 'HEAD',
    commit: COMMIT,
    distSha256: DIST_SHA256,
    artifactSha256: ARTIFACT_SHA256,
    referenceArtifactHashes: {},
    refs: {},
    corpus: [],
    ...environment,
    method: {
        procs: 5,
        rounds: 1,
        sampleMs: null,
        warmupMs: 0,
        statistic: 'cold-fresh-process',
    },
    recordedAt: '2026-12-15T01:02:03.000Z',
    warnings: [],
    cells: [{
        category: BaselineCellCategory.Cold,
        family: 'all',
        list: 'ag-base',
        workload: 'first-1k',
        impl: 'current',
        baselineImpl: null,
        ratio: null,
        nsPerLine: {
            min: 10,
            median: 12,
            max: 14,
            samples: 5,
        },
        bytesPerLine: null,
        retainedBytesPerLine: null,
        linesTotal: 1000,
        linesUsed: 1000,
        status: BaselineCellStatus.Ok,
        note: 'Measured cold input cell',
    }],
});

const makePackageRoot = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-io-'));
    temporaryDirectories.push(directory);
    return directory;
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('performance baseline input and output', () => {
    it('selects validated normalized result files without importing runtime commands', async () => {
        const packageRoot = makePackageRoot();
        const inputPath = path.join(packageRoot, 'cold.json');
        writeFileSync(inputPath, JSON.stringify(makeInput()));

        const inputs = await BaselineInputLoader.load([inputPath]);

        expect(inputs).toHaveLength(1);
        expect(inputs[0].command).toBe(BaselineCommand.Cold);
        expect(inputs[0].cells[0].nsPerLine?.samples).toBe(5);
    });

    it('rejects malformed and duplicate selected inputs', async () => {
        const packageRoot = makePackageRoot();
        const malformed = path.join(packageRoot, 'malformed.json');
        const first = path.join(packageRoot, 'first.json');
        const second = path.join(packageRoot, 'second.json');
        writeFileSync(malformed, '{}\n');
        writeFileSync(first, JSON.stringify(makeInput()));
        writeFileSync(second, JSON.stringify(makeInput()));

        await expect(BaselineInputLoader.load([malformed])).rejects.toThrow(/schema|required|input/i);
        await expect(BaselineInputLoader.load([first, second])).rejects.toThrow(/duplicate|already/i);
    });

    it('refuses a symlinked selected input', async () => {
        const packageRoot = makePackageRoot();
        const external = path.join(packageRoot, 'external.json');
        const input = path.join(packageRoot, 'input.json');
        writeFileSync(external, JSON.stringify(makeInput()));
        symlinkSync(external, input);

        await expect(BaselineInputLoader.load([input])).rejects.toThrow(/symlink|regular file/i);
    });

    it('writes deterministic baseline JSON atomically in the C6 baseline directory', async () => {
        const packageRoot = makePackageRoot();
        const result = makeResult();

        const written = await BaselineResultWriter.write(packageRoot, result);

        expect(written.path).toBe(path.join(packageRoot, 'test', 'benchmarks', 'baselines', 'rewrite-start.json'));
        expect(readFileSync(written.path, 'utf8')).toBe(BaselineResults.serialize(result));
        expect(readdirSync(path.dirname(written.path))).toEqual(['rewrite-start.json']);
    });

    it('refuses overwrite by default and replaces only with force', async () => {
        const packageRoot = makePackageRoot();
        const result = makeResult();
        const written = await BaselineResultWriter.write(packageRoot, result);

        await expect(BaselineResultWriter.write(packageRoot, result)).rejects.toThrow(/exists|overwrite|force/i);
        expect(readFileSync(written.path, 'utf8')).toBe(BaselineResults.serialize(result));
        await expect(BaselineResultWriter.write(packageRoot, result, { force: true })).resolves.toEqual(written);
    });

    it('locks concurrent writes to one label and releases the lock', async () => {
        const packageRoot = makePackageRoot();
        const result = makeResult();
        let started = false;
        let finish = async (): Promise<void> => {
            throw new Error('Rename did not start');
        };
        const first = BaselineResultWriter.write(packageRoot, result, {
            rename: async (oldPath, newPath) => new Promise<void>((resolve) => {
                started = true;
                finish = async () => {
                    const { rename } = await import('node:fs/promises');
                    await rename(oldPath, newPath);
                    resolve();
                };
            }),
        });
        await vi.waitFor(() => expect(started).toBe(true));

        await expect(BaselineResultWriter.write(packageRoot, result)).rejects.toThrow(/in progress|lock|exists/i);
        await finish();
        const written = await first;
        expect(readdirSync(path.dirname(written.path))).toEqual(['rewrite-start.json']);
    });

    it('names the stale writer lock and recovery command', async () => {
        const packageRoot = makePackageRoot();
        const directory = path.join(packageRoot, 'test', 'benchmarks', 'baselines');
        mkdirSync(directory, { recursive: true });
        const lockPath = path.join(directory, '.rewrite-start.lock');
        writeFileSync(lockPath, 'stale\n');

        await expect(BaselineResultWriter.write(packageRoot, makeResult())).rejects.toThrow(lockPath);
        await expect(BaselineResultWriter.write(packageRoot, makeResult())).rejects.toThrow(/--cleanup/);
    });

    it('keeps the previous output and removes staging files when rename fails', async () => {
        const packageRoot = makePackageRoot();
        const result = makeResult();
        const written = await BaselineResultWriter.write(packageRoot, result);
        const previous = readFileSync(written.path, 'utf8');

        await expect(BaselineResultWriter.write(packageRoot, result, {
            force: true,
            rename: async () => {
                throw new Error('injected rename failure');
            },
        })).rejects.toThrow('injected rename failure');

        expect(readFileSync(written.path, 'utf8')).toBe(previous);
        expect(readdirSync(path.dirname(written.path))).toEqual(['rewrite-start.json']);
    });

    it('refuses a symlinked baseline directory', async () => {
        const packageRoot = makePackageRoot();
        const external = path.join(packageRoot, 'external');
        mkdirSync(external);
        mkdirSync(path.join(packageRoot, 'test', 'benchmarks'), { recursive: true });
        symlinkSync(external, path.join(packageRoot, 'test', 'benchmarks', 'baselines'), 'dir');

        await expect(BaselineResultWriter.write(packageRoot, makeResult())).rejects.toThrow(/symlink/i);
        expect(readdirSync(external)).toEqual([]);
    });

    it('refuses to replace a symlinked output target', async () => {
        const packageRoot = makePackageRoot();
        const directory = path.join(packageRoot, 'test', 'benchmarks', 'baselines');
        mkdirSync(directory, { recursive: true });
        const external = path.join(packageRoot, 'external.json');
        writeFileSync(external, 'external must not change\n');
        symlinkSync(external, path.join(directory, 'rewrite-start.json'));

        await expect(BaselineResultWriter.write(packageRoot, makeResult())).rejects.toThrow(/symlink|regular file/i);
        expect(readFileSync(external, 'utf8')).toBe('external must not change\n');
    });
});
