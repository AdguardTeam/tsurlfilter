import { describe, expect, it } from 'vitest';

import type { BuiltRevision } from '../../scripts/perf/baseline-builder';
import { BaselineArtifactKind } from '../../scripts/perf/baseline-manifest';
import {
    type BaselineCell,
    BaselineCellCategory,
    BaselineCellStatus,
    BaselineCommand,
    type BaselineEnvironmentMetadata,
    type BaselineInput,
    BaselineResults,
    PERFORMANCE_BASELINE_INPUT_SCHEMA,
    PERFORMANCE_BASELINE_SCHEMA,
} from '../../scripts/perf/baseline-result';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';

const COMMIT = 'c'.repeat(40);
const DIST_SHA256 = 'd'.repeat(64);
const ARTIFACT_SHA256 = 'e'.repeat(64);
const REFERENCE_SHA256 = 'f'.repeat(64);

const build: BuiltRevision = {
    revision: 'HEAD~1',
    commit: COMMIT,
    apiKind: BaselineArtifactKind.Current,
    sourceMtimeMs: 0,
    worktreePath: '/package/.perf/worktrees/commit',
    buildPath: '/package/.perf/builds/commit',
    entryPath: '/package/.perf/builds/commit/dist/index.js',
    distSha256: DIST_SHA256,
    artifactSha256: ARTIFACT_SHA256,
};

const makeEnvironment = (): BaselineEnvironmentMetadata => ({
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
    load: { before: [1, 2, 3], after: [1.5, 2.5, 3.5] },
});

const summary = (offset = 0) => ({
    min: 10 + offset,
    median: 12 + offset,
    max: 14 + offset,
    samples: 5,
});

const makeCell = (category = BaselineCellCategory.Runtime): BaselineCell => ({
    category,
    family: category === BaselineCellCategory.Runtime ? 'net.plain' : 'all',
    list: 'ag-base',
    workload: category === BaselineCellCategory.Runtime ? 'parse' : category,
    impl: category === BaselineCellCategory.Runtime ? 'head' : 'current',
    baselineImpl: category === BaselineCellCategory.Runtime ? 'base' : null,
    ratio: category === BaselineCellCategory.Runtime
        ? {
            min: 1.1,
            median: 1.2,
            max: 1.3,
            samples: 5,
        }
        : null,
    nsPerLine: category === BaselineCellCategory.Allocation || category === BaselineCellCategory.Retained
        ? null
        : summary(),
    bytesPerLine: category === BaselineCellCategory.Allocation ? summary() : null,
    retainedBytesPerLine: category === BaselineCellCategory.Retained ? summary() : null,
    linesTotal: 100,
    linesUsed: 90,
    status: BaselineCellStatus.Ok,
    note: 'Measured input cell',
});

const makeInput = (command = BaselineCommand.Ab): BaselineInput => {
    const category = {
        [BaselineCommand.Ab]: BaselineCellCategory.Runtime,
        [BaselineCommand.Alloc]: BaselineCellCategory.Allocation,
        [BaselineCommand.Cold]: BaselineCellCategory.Cold,
        [BaselineCommand.Pipeline]: BaselineCellCategory.Layer,
        [BaselineCommand.Downstream]: BaselineCellCategory.Downstream,
        [BaselineCommand.Consumer]: BaselineCellCategory.Consumer,
    }[command];
    const environment = makeEnvironment();
    return {
        schema: PERFORMANCE_BASELINE_INPUT_SCHEMA,
        command,
        revision: 'HEAD~1',
        commit: COMMIT,
        distSha256: DIST_SHA256,
        artifactSha256: ARTIFACT_SHA256,
        referenceArtifactHashes: command === BaselineCommand.Ab ? { v4: REFERENCE_SHA256 } : {},
        refs: command === BaselineCommand.Ab ? { base: '4.2.1' } : {},
        corpus: [{ name: 'ag-base', sha256: 'a'.repeat(64), lines: 100 }],
        ...environment,
        method: {
            procs: 5,
            rounds: 25,
            sampleMs: command === BaselineCommand.Alloc ? null : 0.4,
            warmupMs: 300,
            statistic: command === BaselineCommand.Alloc ? 'gc-free-heap-delta' : 'chunk-minimum',
        },
        recordedAt: '2026-12-15T01:02:03.000Z',
        warnings: [],
        cells: [makeCell(category)],
    };
};

const createResult = (inputs: BaselineInput[] = []) => BaselineResults.create({
    build,
    inputs,
    environment: makeEnvironment(),
    label: 'rewrite-start',
    recordedAt: '2026-12-15T02:03:04.000Z',
});

describe('condensed performance baseline results', () => {
    it('marks every measurement family unavailable without fake zero values or verdicts', () => {
        const result = createResult();

        expect(result).toMatchObject({
            schema: PERFORMANCE_BASELINE_SCHEMA,
            label: 'rewrite-start',
            revision: 'HEAD~1',
            commit: COMMIT,
            meta: {
                agtreeRev: COMMIT,
                distSha256: DIST_SHA256,
                artifactHashes: { dist: DIST_SHA256, moduleGraph: ARTIFACT_SHA256 },
                method: {
                    procs: null,
                    rounds: null,
                    sampleMs: null,
                    warmupMs: null,
                    statistic: null,
                },
                recordedAt: '2026-12-15T02:03:04.000Z',
            },
        });
        expect(result.meta).not.toHaveProperty('dirty');
        expect(result.meta.warnings.join(' ')).toMatch(/build date|build-date|vary/i);
        expect(result.cells.map((cell) => cell.category).sort()).toEqual([
            BaselineCellCategory.Runtime,
            BaselineCellCategory.Allocation,
            BaselineCellCategory.Retained,
            BaselineCellCategory.Cold,
            BaselineCellCategory.Layer,
            BaselineCellCategory.Downstream,
            BaselineCellCategory.Consumer,
        ].sort());
        for (const cell of result.cells) {
            expect(cell.status).toBe(BaselineCellStatus.Unavailable);
            expect(cell.family).toBe('__baseline_unavailable__');
            expect(cell.list).toBe('__baseline_unavailable__');
            expect(cell.impl).toBe('__baseline_unavailable__');
            expect(cell.baselineImpl).toBeNull();
            expect(cell.ratio).toBeNull();
            expect(cell.nsPerLine).toBeNull();
            expect(cell.bytesPerLine).toBeNull();
            expect(cell.retainedBytesPerLine).toBeNull();
            expect(cell.linesTotal).toBeNull();
            expect(cell.linesUsed).toBeNull();
            expect(cell).not.toHaveProperty('verdict');
        }
        expect(JSON.stringify(result.cells)).not.toContain('0');
    });

    it('condenses selected normalized results and preserves ranges and sample counts', () => {
        const allocation = makeInput(BaselineCommand.Alloc);
        allocation.cells.push(makeCell(BaselineCellCategory.Retained));
        const result = createResult([makeInput(), allocation]);

        expect(result.meta.method).toEqual(makeInput().method);
        expect(result.meta.methods[BaselineCommand.Alloc]).toEqual(allocation.method);
        expect(result.meta.artifactHashes).toMatchObject({
            dist: DIST_SHA256,
            moduleGraph: ARTIFACT_SHA256,
            'ab:v4': REFERENCE_SHA256,
        });
        expect(result.meta.refs).toMatchObject({ current: COMMIT, base: '4.2.1' });
        const runtime = result.cells.find((cell) => cell.category === BaselineCellCategory.Runtime);
        expect(runtime?.ratio).toEqual({
            min: 1.1,
            median: 1.2,
            max: 1.3,
            samples: 5,
        });
        expect(runtime?.nsPerLine).toEqual(summary());
        expect(runtime).not.toHaveProperty('verdict');
        expect(result.cells.find((cell) => cell.category === BaselineCellCategory.Allocation)?.bytesPerLine)
            .toEqual(summary());
        expect(result.cells.find((cell) => cell.category === BaselineCellCategory.Retained)?.retainedBytesPerLine)
            .toEqual(summary());
        expect(result.cells.find((cell) => cell.category === BaselineCellCategory.Cold)?.status)
            .toBe(BaselineCellStatus.Unavailable);
        expect(result.meta.corpus).toHaveLength(1);
        expect(result.meta.load).toEqual(makeInput().load);
    });

    it('rejects inputs from another artifact or duplicate command', () => {
        const otherArtifact = makeInput();
        otherArtifact.distSha256 = '0'.repeat(64);
        expect(() => createResult([otherArtifact])).toThrow(/artifact|sha256|dist/i);
        expect(() => createResult([makeInput(), makeInput()])).toThrow(/duplicate|already/i);
    });

    it('rejects conflicting corpus and machine metadata', () => {
        const corpusConflict = makeInput(BaselineCommand.Cold);
        corpusConflict.corpus[0].sha256 = 'b'.repeat(64);
        expect(() => createResult([makeInput(), corpusConflict])).toThrow(/corpus/i);

        const machineConflict = makeInput(BaselineCommand.Cold);
        machineConflict.runtime.version = 'v26.12.1';
        expect(() => createResult([makeInput(), machineConflict])).toThrow(/runtime|machine|metadata/i);
    });

    it('rejects fake measured cells and unavailable cells with numeric claims', () => {
        const noMetrics = makeInput();
        noMetrics.cells[0].nsPerLine = null;
        noMetrics.cells[0].ratio = null;
        expect(() => createResult([noMetrics])).toThrow(/metric|measurement|cell/i);

        const unavailableClaim = makeInput();
        unavailableClaim.cells[0].status = BaselineCellStatus.Unavailable;
        expect(() => createResult([unavailableClaim])).toThrow(/unavailable|metric|cell/i);

        const ratioWithoutReference = makeInput();
        ratioWithoutReference.cells[0].baselineImpl = null;
        expect(() => createResult([ratioWithoutReference])).toThrow(/baseline|reference|ratio/i);
    });

    it('refuses a load above twice the logical core count', () => {
        const environment = makeEnvironment();
        environment.load.before[0] = environment.cpu.cores * 2 + 0.1;

        expect(() => BaselineResults.create({
            build,
            inputs: [],
            environment,
            label: 'rewrite-start',
            recordedAt: '2026-12-15T02:03:04.000Z',
        })).toThrow(/load|core/i);
    });

    it('checks the final load of every selected input', () => {
        const loaded = makeInput(BaselineCommand.Cold);
        loaded.load.after[0] = loaded.cpu.cores * 2 + 0.1;

        expect(() => createResult([makeInput(), loaded])).toThrow(/load|core/i);
    });

    it('rejects a comparative reference on an unavailable cell without metrics', () => {
        const input = makeInput();
        input.cells[0].ratio = null;
        input.cells[0].nsPerLine = null;
        input.cells[0].status = BaselineCellStatus.Unavailable;

        expect(() => createResult([input])).toThrow(/unavailable.*baseline|baseline.*unavailable/i);
    });

    it('rejects prototype keys and preserves safe constructor reference names', () => {
        const input = makeInput();
        input.refs = JSON.parse('{"__proto__":"4.2.1","constructor":"5.0.1"}');
        expect(() => createResult([input])).toThrow(/reference|key|identifier/i);
        input.refs = JSON.parse('{"constructor":"5.0.1"}');

        const result = createResult([input]);

        expect(result.meta.refs.constructor).toBe('5.0.1');
    });

    it('rejects reserved unavailable identities in supplied cells', () => {
        const input = makeInput();
        input.cells[0].family = '__baseline_unavailable__';

        expect(() => createResult([input])).toThrow(/reserved|unavailable|identity/i);
    });

    it('rejects confidential, multiline, list-like, and unbounded text', () => {
        const attacks = [
            'safe first line\n||example.com^',
            '| metric | value |',
            '- list item',
            '||example.com^',
            'CoreLibs adapter output',
            'x'.repeat(241),
        ];
        for (const attack of attacks) {
            const noted = makeInput();
            noted.cells[0].note = attack;
            expect(() => createResult([noted])).toThrow(/text|note|multiline|list|corelibs|length/i);
            const warned = makeInput();
            warned.warnings = [attack];
            expect(() => createResult([warned])).toThrow(/text|warning|multiline|list|corelibs|length/i);
        }
        const referenced = makeInput();
        referenced.refs.private = '../../secret';
        expect(() => createResult([referenced])).toThrow(/reference|identifier|url|revision/i);
        referenced.refs.private = 'CoreLibs internal revision';
        expect(() => createResult([referenced])).toThrow(/reference|corelibs|revision/i);
    });

    it('keeps the maximum selected warnings within the output bound', () => {
        const input = makeInput();
        input.warnings = Array.from({ length: 15 }, (_, index) => `Selected warning ${index}`);

        const result = createResult([input]);

        expect(result.meta.warnings).toHaveLength(16);
    });

    it('sorts and caps merged warnings without dropping generated warnings', () => {
        const runtime = makeInput();
        runtime.warnings = Array.from({ length: 15 }, (_, index) => `A runtime warning ${index}`);
        const cold = makeInput(BaselineCommand.Cold);
        cold.warnings = Array.from({ length: 15 }, (_, index) => `Z cold warning ${index}`);
        cold.load.after[0] = cold.cpu.cores;

        const result = createResult([cold, runtime]);

        expect(result.meta.warnings).toHaveLength(16);
        expect(result.meta.warnings).toEqual([...result.meta.warnings].sort());
        expect(result.meta.warnings).toContain('Dist hashes may vary because Rollup embeds the build date');
        expect(result.meta.warnings).toContain('Load average met or exceeded the logical core count');
        expect(result.meta.warnings).toContain('Omitted 17 additional warnings beyond the 16-warning limit');
    });

    it('rejects an unsafe label before it can become a filename', () => {
        const result = createResult();
        result.label = '../escape';

        expect(() => BaselineResults.serialize(result)).toThrow(/label/i);
    });

    it('serializes sorted pretty JSON with one cell per line deterministically', () => {
        const allocation = makeInput(BaselineCommand.Alloc);
        allocation.cells.push(makeCell(BaselineCellCategory.Retained));
        const first = createResult([makeInput(), allocation]);
        const second = createResult([allocation, makeInput()]);

        const firstText = BaselineResults.serialize(first);
        const secondText = BaselineResults.serialize(second);
        expect(secondText).toBe(firstText);
        expect(firstText.endsWith('\n')).toBe(true);
        expect(firstText).not.toContain('procMin');
        const cellLines = firstText.split('\n').filter((line) => line.includes('"family"'));
        expect(cellLines).toHaveLength(first.cells.length);
        for (const line of cellLines) {
            expect(() => JSON.parse(line.trim().replace(/,$/, ''))).not.toThrow();
            expect(line.trim()).not.toContain(': {');
        }
        expect(JSON.parse(firstText)).toEqual(first);
    });
});
