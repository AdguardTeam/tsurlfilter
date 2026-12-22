import {
    mkdirSync,
    mkdtempSync,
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
} from 'vitest';

import {
    type ConsumerApi,
    ConsumerApis,
    ConsumerCursor,
    ConsumerEntry,
} from '../../scripts/perf/consumer-api';
import { ConsumerEntries } from '../../scripts/perf/consumer-entries';
import { ConsumerInputFactory, ConsumerInputName, type ConsumerInputs } from '../../scripts/perf/consumer-input';
import { ConsumerLoopFactory } from '../../scripts/perf/consumer-loops';
import { ConsumerRunner, type ConsumerRuntime } from '../../scripts/perf/consumer-runner';
import { CONSUMER_ROWS, ConsumerScenario, ConsumerWorkload } from '../../scripts/perf/consumer-scenarios';
import { PerformanceCellStatus } from '../../scripts/perf/report';
// The development rows need the whole public root entry.
// eslint-disable-next-line boundaries/element-types
import * as currentSource from '../../src';

import { ADGUARD_LINES, createContractApi, UBO_LINES } from './consumer-fixture';

const SCENARIOS = Object.values(ConsumerScenario);
const CONTRACT_ROWS = CONSUMER_ROWS.filter((row) => !row.workload.includes('/'));
const DEVELOPMENT_ROWS = CONSUMER_ROWS.filter((row) => row.workload.includes('/'));
const MEBIBYTE = 1024 * 1024;
const directories: string[] = [];

const prepare = (): ConsumerInputs => ConsumerInputFactory.create(ADGUARD_LINES, UBO_LINES, 100, 7);

/**
 * Creates a runtime with a fixed clock step and scripted heap sizes. One row reads
 * the heap before and after allocation, then twice with results alive and dropped.
 * The first retained sample is deficient, because the runner must drop it.
 *
 * @param alive Heap size with results alive, including the known 1 MiB buffer.
 *
 * @returns Deterministic runtime.
 */
const makeRuntime = (alive = MEBIBYTE + 700): ConsumerRuntime => {
    const heap = [0, 4000, 0, 0, alive, 0];
    let reads = 0;
    let time = 0n;
    return {
        environment: {
            heapUsed: () => {
                reads += 1;
                return heap[(reads - 1) % heap.length];
            },
            collectGarbage: () => {},
            resetGcCount: () => {},
            gcCount: () => 0,
            settle: async () => {},
        },
        timing: {
            now: () => {
                time += 1_000_000n;
                return time;
            },
            warmupPasses: 1,
            warmupNs: 1,
        },
    };
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

/**
 * Writes a built artifact with an export map.
 *
 * @param exportMap Package export map.
 * @param files Built files relative to `dist`.
 *
 * @returns Root entry path.
 */
const writeArtifact = (exportMap: Record<string, unknown>, files: Record<string, string>): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-consumer-'));
    directories.push(root);
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ type: 'module', exports: exportMap }));
    for (const [file, content] of Object.entries(files)) {
        const target = path.join(root, 'dist', file);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, content);
    }
    return path.join(root, 'dist', 'index.js');
};

describe('consumer public entries', () => {
    it('loads only published entries whose file exists', async () => {
        const entry = writeArtifact({
            '.': { import: './dist/index.js' },
            './cursor': { types: './dist/types/cursor/index.d.ts', default: './dist/cursor/index.js' },
            './values': { default: './dist/values/index.js' },
        }, {
            'index.js': 'export const root = 1;',
            'cursor/index.js': 'export const cursor = 2;',
            'converter/index.js': 'export const internal = 3;',
        });

        const api = await ConsumerEntries.load(entry);

        expect(Object.keys(api).sort()).toEqual([ConsumerEntry.Root, ConsumerEntry.Cursor]);
        expect(api[ConsumerEntry.Cursor]).toMatchObject({ cursor: 2 });
    });
});

describe('consumer API detection', () => {
    it('finds every contract API and names each removed one', () => {
        const api = createContractApi();
        const row = CONTRACT_ROWS.find(({ workload }) => workload === ConsumerWorkload.DomainLists)!;
        expect(ConsumerApis.missing(api, row.requires)).toEqual([]);

        const { ValueListReader, ...cursor } = api[ConsumerEntry.Cursor];
        expect(ValueListReader).toBeDefined();
        const { getValueGrammar, ...vocabulary } = api[ConsumerEntry.Vocabulary];
        expect(getValueGrammar).toBeDefined();

        expect(ConsumerApis.missing({
            ...api,
            [ConsumerEntry.Cursor]: cursor,
            [ConsumerEntry.Vocabulary]: vocabulary,
        }, row.requires)).toEqual([
            './vocabulary getValueGrammar',
            './cursor ValueListReader.readDomainList',
        ]);
    });

    it('checks cursor members on scanned rules and does not call accessors', () => {
        const api = createContractApi();
        const requires = [
            { entry: ConsumerEntry.Cursor, member: 'modifierCount', cursor: ConsumerCursor.Network },
            { entry: ConsumerEntry.Cursor, member: 'argumentCount', cursor: ConsumerCursor.Cosmetic },
        ];

        expect(ConsumerApis.missing(api, requires)).toEqual(['./cursor CosmeticCursor.argumentCount']);

        const prototype = Object.defineProperty({}, 'size', {
            get: () => {
                throw new TypeError('no current value');
            },
        });
        expect(ConsumerApis.missing(
            { [ConsumerEntry.Cursor]: { Reader: { prototype } } },
            [{ entry: ConsumerEntry.Cursor, member: 'Reader.prototype.size' }],
        )).toEqual([]);
    });
});

describe('consumer inputs', () => {
    it('selects one value per rule and covers the source evenly', () => {
        const { inputs, selections } = prepare();

        expect(inputs[ConsumerInputName.AdvancedValues].items).toEqual([
            '||example.org^$replace=/a/b/\n||example.org^$removeparam=utm\n',
        ]);
        expect(inputs[ConsumerInputName.DomainValues].size).toBe(1);
        expect(inputs[ConsumerInputName.HtmlAndCss].size).toBe(2);
        expect(inputs[ConsumerInputName.Changed1].items).toHaveLength(1);
        expect(new Set(selections.map(({ name }) => name)).size).toBe(selections.length);
        expect(ConsumerInputFactory.sample(['a', 'b', 'c', 'd'], 2)).toEqual(['a', 'c']);
    });

    it('rejects a list that is too short for the incremental scenario', () => {
        expect(() => ConsumerInputFactory.create(ADGUARD_LINES, UBO_LINES, 100, 8)).toThrow(/list of 8 lines/);
    });
});

describe('consumer rows', () => {
    it('covers Scenarios A to G with unique report keys', () => {
        const keys = CONSUMER_ROWS.map((row) => `${row.scenario} ${row.input} ${row.workload}`);

        expect(new Set(keys).size).toBe(keys.length);
        for (const scenario of SCENARIOS) {
            expect(CONTRACT_ROWS.some((row) => row.scenario === scenario)).toBe(true);
        }
    });

    it.each(CONTRACT_ROWS)('runs $scenario $workload on $input through the contract API', (row) => {
        const api = createContractApi();
        const input = prepare().inputs[row.input];
        const loop = ConsumerLoopFactory.create(row.program, api, input);

        expect(ConsumerApis.missing(api, row.requires)).toEqual([]);
        const facts = loop.inspect();
        expect(facts.reads).toBeGreaterThan(0);
        expect(facts.errors).toBe(0);
        const sink = loop.run(0, input.size);
        expect(sink).toBeGreaterThan(0);
        expect(loop.run(0, input.size)).toBe(sink);
        expect(loop.retain()).toBe(sink);
        loop.drop();
        expect(loop.prepareRetention()).toBe(true);
    });

    it.each(DEVELOPMENT_ROWS)('runs $scenario $workload on $input through the current source', (row) => {
        const api: ConsumerApi = { [ConsumerEntry.Root]: currentSource };
        const input = prepare().inputs[row.input];
        const loop = ConsumerLoopFactory.create(row.program, api, input);

        expect(ConsumerApis.missing(api, row.requires)).toEqual([]);
        expect(loop.inspect()).toMatchObject({ errors: 0 });
        const sink = loop.run(0, input.size);
        expect(sink).toBeGreaterThan(0);
        expect(loop.run(0, input.size)).toBe(sink);
    });

    it('counts converted lines', () => {
        const row = CONTRACT_ROWS.find(({ workload, input }) => workload === ConsumerWorkload.Convert
            && input === ConsumerInputName.UboFilters)!;
        const loop = ConsumerLoopFactory.create(row.program, createContractApi(), prepare().inputs[row.input]);

        expect(loop.inspect()).toEqual({ reads: 1, errors: 0, converted: 1 });
    });
});

describe('consumer measurement', () => {
    const options = { scenarios: SCENARIOS, rounds: 1, passes: 1 };

    it('measures contract rows and marks missing development APIs unavailable', async () => {
        const cells = await ConsumerRunner.measure(createContractApi(), prepare(), options, makeRuntime());

        expect(cells).toHaveLength(CONSUMER_ROWS.length);
        const measured = cells.filter((cell) => cell.status === PerformanceCellStatus.Ok);
        expect(measured).toHaveLength(CONTRACT_ROWS.length);
        for (const cell of measured) {
            expect(cell.nsPerLine.median).toBeGreaterThan(0);
            expect(cell.allocation?.bytesPerLine.samples).toHaveLength(1);
            expect(cell.allocation?.retainedBytesPerLine?.median).toBeCloseTo(700 / cell.linesUsed);
            expect(cell.note).toMatch(/^per (?:rule|value|line); /);
        }
        const unavailable = cells.filter((cell) => cell.status === PerformanceCellStatus.Unavailable);
        expect(unavailable).toHaveLength(DEVELOPMENT_ROWS.length);
        expect(unavailable.every((cell) => cell.note.startsWith('missing public API: . ')
            && cell.allocation === undefined)).toBe(true);
    });

    it('reports only the requested scenarios and names every missing entry', async () => {
        const cells = await ConsumerRunner.measure(
            { [ConsumerEntry.Root]: {} },
            prepare(),
            { ...options, scenarios: [ConsumerScenario.Selectors] },
            makeRuntime(),
        );

        expect(cells.map((cell) => cell.status)).toEqual([
            PerformanceCellStatus.Unavailable,
            PerformanceCellStatus.Unavailable,
            PerformanceCellStatus.Unavailable,
        ]);
        expect(cells[0].note).toContain('./cursor FilterListScanner.open');
        expect(cells[0].note).toContain('./cursor SelectorReader.read');
    });

    it('reports heap noise as zero retention and rejects a larger deficit', async () => {
        const scan = { ...options, scenarios: [ConsumerScenario.Compile] };
        const [noise] = await ConsumerRunner.measure(createContractApi(), prepare(), scan, makeRuntime(MEBIBYTE - 10));
        const [deficit] = await ConsumerRunner.measure(createContractApi(), prepare(), scan, makeRuntime(1000));

        expect(noise.allocation?.retainedBytesPerLine?.samples).toEqual([0]);
        expect(deficit.status).toBe(PerformanceCellStatus.Invalid);
        expect(deficit.note).toMatch(/below the known buffer/);
    });

    it('marks a throwing API and a row without target reads invalid', async () => {
        const api = createContractApi();
        const failing = {
            ...api,
            [ConsumerEntry.Vocabulary]: {
                ...api[ConsumerEntry.Vocabulary],
                checkModifierAt: () => {
                    throw new Error('not implemented');
                },
            },
        };

        const structural = await ConsumerRunner.measure(
            failing,
            prepare(),
            { ...options, scenarios: [ConsumerScenario.Structural] },
            makeRuntime(),
        );
        const check = structural.find((cell) => cell.workload === ConsumerWorkload.CheckModifier)!;
        expect(check.status).toBe(PerformanceCellStatus.Invalid);
        expect(check.note).toBe('not implemented');
        expect(structural.find((cell) => cell.workload === ConsumerWorkload.ScanKind)?.status)
            .toBe(PerformanceCellStatus.Ok);

        const [values] = await ConsumerRunner.measure(
            {
                ...api,
                [ConsumerEntry.Vocabulary]: { ...api[ConsumerEntry.Vocabulary], getValueGrammar: () => 'None' },
            },
            prepare(),
            { ...options, scenarios: [ConsumerScenario.Values] },
            makeRuntime(),
        );
        expect(values.status).toBe(PerformanceCellStatus.Invalid);
        expect(values.note).toMatch(/none of its target reads/);
    });
});

describe('AST builder reachability', () => {
    it('counts only builder modules that a named export keeps', async () => {
        const entry = writeArtifact({}, {
            'index.js': '',
            'converter/index.js': 'export { structural } from "./structural.js"; export { ast } from "./ast.js";',
            'converter/structural.js': 'export const structural = () => 1;',
            'converter/ast.js': 'import { node } from "../ast-builder/node.js"; export const ast = () => node();',
            'ast-builder/node.js': 'export const node = () => ({});',
        });
        const converter = path.join(path.dirname(entry), 'converter', 'index.js');

        await expect(ConsumerRunner.countAstModules(converter, ['structural'])).resolves.toBe(0);
        await expect(ConsumerRunner.countAstModules(converter, ['ast'])).resolves.toBe(1);
    });
});
