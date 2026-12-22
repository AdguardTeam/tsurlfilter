import { createHash } from 'node:crypto';
import {
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';

import { AdapterAspect, ValidatorProduct } from '../../scripts/differential/adapter';
import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { CandidateAdapterName } from '../../scripts/differential/commands/options';
import { compare } from '../../scripts/differential/compare';
import { ReferenceKind } from '../../scripts/differential/explainers';
import { ListDifferentialCli } from '../../scripts/differential/lists/cli';
import { type ListComparison, ListComparisons } from '../../scripts/differential/lists/comparison';
import { FilterListCorpus } from '../../scripts/differential/lists/corpus';
import type { ListReportData } from '../../scripts/differential/lists/report';
import type { ListDifferentialOptions } from '../../scripts/differential/lists/run';
import { ListTallies } from '../../scripts/differential/lists/tally';
import {
    type ListEntry,
    type ListJob,
    ListJobKind,
    type ListJobOutput,
    ListReference,
} from '../../scripts/differential/lists/types';
import { ListWorker } from '../../scripts/differential/lists/worker';
import { CorpusAcquisition } from '../../scripts/shared/acquisition';
import { type FilterListsLock, LockFile, LockSchema } from '../../scripts/shared/lock';
import { FilterListRepository } from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';

import { TestPackageRoot } from './fixtures/package-root';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Rule for which the fake uBO comparison reports another exception flag.
 */
const DIFFERING_RULE = '||differs.example.com^';

const LISTS: Record<FilterListRepository, Record<string, string>> = {
    [FilterListRepository.FiltersRegistry]: {
        'filters/filter_2_Base/filter.txt': [
            '! Title: Base', '||example.com^', '', '||example.org^$third-party', '||example.com^', '',
        ].join('\n'),
        'filters/filter_3_Spyware/filter.txt': '||example.com^\nexample.net##.ad\n',
    },
    [FilterListRepository.AdguardFilters]: {
        'BaseFilter/sections/adservers.txt': '||example.com^\n||example.com^ \n',
    },
    [FilterListRepository.UAssets]: {
        'filters/filters.txt': [
            '!#if env_mobile', '!#include mobile.txt', '||inactive.example.com^', '!#endif',
            'example.org##.a, \\', '    .b', DIFFERING_RULE, '||example.com^',
        ].join('\n'),
        'filters/mobile.txt': '||mobile.example.com^\n',
    },
};

const RULES_REGISTRY = {
    ubo: ReferenceKind.Ubo,
    'agtree-v4': ReferenceKind.Released,
    'agtree-v5': ReferenceKind.Released,
    corelibs: ReferenceKind.CoreLibs,
};

let root = '';
let cacheRoot = '';
let lock: FilterListsLock;

/**
 * Fake uBO preparser that drops the `!#if` block of the test list.
 */
const evaluator = {
    keptRanges: async (source: string) => {
        const start = source.indexOf('!#if');
        const end = source.indexOf('!#endif');
        return {
            status: OperationStatus.Passed,
            keptRanges: start === -1 ? [0, source.length] : [0, start, end, source.length],
        };
    },
    close: async () => {},
};

// Comparison that agrees with AGTree on every line except `DIFFERING_RULE`.
const agreeing = (reference: ReferenceKind): ListComparison => {
    const adapter = new AgTreeAstAdapter();
    return {
        batchLines: 2,
        compare: async (lines) => ({
            observations: [CandidateAdapterName.Ast, CandidateAdapterName.Validator].flatMap((name) => (
                adapter.toCanonical(lines).map((candidate, index) => {
                    const leftRecord = lines[index].includes('differs')
                        ? { ...candidate, exception: true }
                        : candidate;
                    return {
                        input: lines[index],
                        reference,
                        adapter: name,
                        leftRecord,
                        rightRecord: candidate,
                        comparison: compare(leftRecord, candidate),
                        provenance: { file: 'lists', line: index + 1, text: lines[index] },
                        corpusRevision: 'lists',
                        aspect: AdapterAspect.Canonical,
                    };
                })
            )),
            excluded: {},
        }),
        minimize: async () => '||differs^',
    };
};

const open = async (job: ListJob): Promise<ListComparison> => (
    job.reference === ListReference.Ubo ? agreeing(ReferenceKind.Ubo) : ListComparisons.open(job)
);

const execute = async (job: ListJob): Promise<ListJobOutput> => ({
    result: await ListWorker.run(job, open),
    peakRssBytes: 1024 ** 2,
});

const writeRegistry = (name: keyof typeof RULES_REGISTRY, entries: object[] = []): void => {
    writeFileSync(path.join(root, 'test', 'differential', 'known-differences', `${name}.json`), JSON.stringify({
        reference: RULES_REGISTRY[name],
        ...(name.startsWith('agtree') ? { baseline: name } : {}),
        lock: 'filter-lists.lock.json',
        entries,
    }));
};

const run = async (argv: string[], options: ListDifferentialOptions = {}) => {
    let output = '';
    const code = await ListDifferentialCli.main(argv, {
        packageRoot: root,
        cacheRoot,
        environment: {},
        execute,
        openUbo: async () => evaluator,
        progress: () => {},
        write: (text) => {
            output += text;
        },
        ...options,
    });
    const summary = JSON.parse(output) as {
        status: OperationStatus;
        error?: string;
        references: { reference: ListReference; status: OperationStatus; message: string; report?: string }[];
    };
    return { code, summary };
};

const readReport = (markdownPath: string): { report: ListReportData; markdown: string } => ({
    report: JSON.parse(
        readFileSync(path.join(root, path.dirname(markdownPath), 'report.json'), 'utf8'),
    ) as ListReportData,
    markdown: readFileSync(path.join(root, markdownPath), 'utf8'),
});

describe('list differential', () => {
    beforeAll(async () => {
        root = TestPackageRoot.create();
        cacheRoot = path.join(root, 'cache');
        mkdirSync(path.join(root, 'test', 'differential', 'known-differences'), { recursive: true });
        lock = {
            schema: LockSchema.FilterLists,
            repositories: Object.fromEntries(Object.entries(LISTS).map(([name, files]) => [name, {
                url: `https://example.com/${name}.git`,
                rawUrl: `https://example.com/${name}`,
                commit: 'a'.repeat(40),
                files: Object.entries(files).map(([filePath, text]) => ({
                    path: filePath,
                    bytes: Buffer.byteLength(text),
                    sha256: createHash('sha256').update(text).digest('hex'),
                })),
            }])),
        };
        writeFileSync(path.join(root, 'test', 'differential', 'filter-lists.lock.json'), LockFile.stringify(lock));
        await CorpusAcquisition.acquire({
            lock,
            cacheRoot,
            transport: {
                request: async (url) => {
                    const [, name, filePath] = /^https:\/\/example\.com\/([^/]+)\/a{40}\/(.+)$/.exec(url)!;
                    return { status: 200, body: Buffer.from(LISTS[name as FilterListRepository][filePath]) };
                },
            },
        });
    });

    beforeEach(() => {
        (Object.keys(RULES_REGISTRY) as (keyof typeof RULES_REGISTRY)[]).forEach((name) => writeRegistry(name));
    });

    afterAll(() => {
        rmSync(root, { recursive: true, force: true });
    });

    describe('corpus', () => {
        const build = async (name: string, options: Partial<Parameters<typeof FilterListCorpus.build>[0]> = {}) => {
            const directory = path.join(root, name);
            mkdirSync(directory);
            const corpora = await FilterListCorpus.build({
                lock, cacheRoot, directory, shardLines: 3, evaluator, ...options,
            });
            const entries = (corpus: typeof corpora.all): ListEntry[] => corpus.shards.flatMap((shard) => (
                readFileSync(shard.path, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line) as ListEntry)
            ));
            return { corpora, entries };
        };

        it('keeps the first source and the number of occurrences of every unique line', async () => {
            const { corpora, entries } = await build('sources');

            expect(corpora.all.lines).toEqual({
                physical: 18, joined: 1, blank: 1, inactive: 0, duplicate: 4, unique: 12, selected: 12,
            });
            expect(entries(corpora.all)).toContainEqual({
                text: '||example.com^', file: 'FiltersRegistry/filters/filter_2_Base/filter.txt', line: 2, count: 5,
            });
            // Lines that differ only in whitespace are different inputs.
            expect(entries(corpora.all)).toContainEqual({
                text: '||example.com^ ',
                file: 'AdguardFilters/BaseFilter/sections/adservers.txt',
                line: 2,
                count: 1,
            });
            expect(corpora.all.shards.every((shard) => shard.lines <= 3)).toBe(true);
            expect(new Set(corpora.all.shards.map((shard) => shard.product))).toEqual(new Set([
                ValidatorProduct.AdguardForWindows, ValidatorProduct.UboForFirefox,
            ]));
        });

        it('compares active logical lines of uAssets with uBO', async () => {
            const { corpora, entries } = await build('ubo');

            expect(corpora.ubo!.lines).toEqual({
                physical: 9, joined: 1, blank: 0, inactive: 4, duplicate: 0, unique: 4, selected: 4,
            });
            expect(entries(corpora.ubo!).map(({ text, line }) => [text, line])).toEqual([
                ['!#endif', 4], ['example.org##.a,.b', 5], [DIFFERING_RULE, 7], ['||example.com^', 8],
            ]);
        });

        it('selects lists by name and takes a limited run from the whole corpus', async () => {
            const selected = await build('names', { names: ['filter_3', 'AdguardFilters'], evaluator: undefined });
            expect(selected.corpora.all.lists.map(({ name }) => name)).toEqual([
                'FiltersRegistry/filters/filter_3_Spyware/filter.txt',
                'AdguardFilters/BaseFilter/sections/adservers.txt',
            ]);
            expect(selected.corpora.ubo).toBeUndefined();

            const limited = await build('limit', { limit: 4 });
            const files = limited.entries(limited.corpora.all).map(({ file }) => file.split('/')[0]);
            expect(limited.corpora.all.lines).toMatchObject({ unique: 12, selected: 4 });
            expect(files).toHaveLength(4);
            expect(new Set(files).size).toBeGreaterThan(1);
        });
    });

    it('fails while a difference has no registry entry, and skips an unset CoreLibs adapter', async () => {
        const { code, summary } = await run([]);

        expect(code).toBe(1);
        expect(summary.status).toBe(OperationStatus.Failed);
        expect(summary.references.map(({ reference, status }) => [reference, status])).toEqual([
            // The registries of the test are empty, so the preprocessor directives are not explained.
            [ListReference.V5, OperationStatus.Failed],
            [ListReference.V4, OperationStatus.Failed],
            [ListReference.Ubo, OperationStatus.Failed],
            [ListReference.CoreLibs, OperationStatus.Skipped],
        ]);
        const ubo = summary.references.find(({ reference }) => reference === ListReference.Ubo)!;
        expect(ubo.message).toBe('1 rules in 1 clusters differ without an explanation (4 unique lines)');
        const { report, markdown } = readReport(ubo.report!);
        expect(report.rules).toEqual({
            matching: 3, differing: 1, notComparable: 0, excluded: {}, unexplained: 1,
        });
        expect(report.partial).toBe(false);
        expect(report.clusters).toHaveLength(1);
        expect(report.clusters[0]).toMatchObject({
            field: 'exception',
            entry: null,
            // Both adapters find it, but it is one rule.
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
            rules: 1,
            occurrences: 1,
            minimized: '||differs^',
            examples: [{
                input: DIFFERING_RULE,
                file: 'uAssets/filters/filters.txt',
                line: 7,
                reference: 'true',
                candidate: 'false',
            }],
        });
        expect(markdown).toContain(`**failed** — ${ubo.message}`);
        expect(markdown).toContain('uAssets/filters/filters.txt:7');
    });

    it('passes only when registry entries explain every difference', async () => {
        writeFileSync(
            path.join(root, 'test', 'differential', 'known.test.ts'),
            "import { it } from 'vitest';\n\nit('is known', () => {});\n",
        );
        writeRegistry('ubo', [{
            id: 'UBO-D001',
            match: { field: 'exception', family: 'network/network', signature: 'true->false' },
            class: 'reference-defect',
            explanation: 'The fake reference reports an exception.',
            references: ['https://example.com'],
            justification: 'Test entry.',
            regressionTest: 'test/differential/known.test.ts#is known',
            count: { 'other@1': 1 },
            owner: 'test',
            review: { before: 'test' },
        }]);

        const { code, summary } = await run(['--references', 'ubo', '--limit', '4']);

        expect(summary.references[0].message)
            .toBe('Every difference is explained: 1 rules in 1 clusters (partial run, 4 unique lines)');
        expect(code).toBe(0);
        const { report, markdown } = readReport(summary.references[0].report!);
        expect(report.clusters[0].entry).toBe('UBO-D001');
        expect(markdown).toContain('| UBO-D001 | reference-defect | 1 | 1 | The fake reference reports');
    });

    it('returns skipped when CoreLibs is the only reference and has no adapter', async () => {
        const { code, summary } = await run(['--references', 'corelibs']);

        expect(code).toBe(3);
        expect(summary.status).toBe(OperationStatus.Skipped);
    });

    const incompleteOutputs: [string, (output: ListJobOutput) => ListJobOutput, RegExp][] = [
        ['reads fewer lines', ({ result, ...output }) => ({
            ...output,
            result: result?.kind === ListJobKind.Compare ? { ...result, lines: result.lines - 1 } : result,
        }), /not compared completely/],
        ['loses a line of the tally', ({ result, ...output }) => ({
            ...output,
            result: result?.kind === ListJobKind.Compare
                ? { ...result, tally: { ...result.tally, matching: result.tally.matching - 1 } }
                : result,
        }), /not compared completely/],
        ['returns no result', ({ peakRssBytes }) => ({ peakRssBytes }), /returned no result/],
        ['fails', () => ({
            failure: { status: OperationStatus.InfraUnavailable, message: 'no sandbox' }, peakRssBytes: 0,
        }), /ubo: no sandbox/],
    ];

    it.each(incompleteOutputs)('has no result when a child process %s', async (_name, change, message) => {
        const reports = path.join(root, '.differential', 'lists-ubo');
        const before = readdirSync(path.dirname(reports), { recursive: true });
        const { code, summary } = await run(['--references', 'ubo'], {
            execute: async (job) => change(await execute(job)),
        });

        expect(code).toBeGreaterThan(0);
        expect(summary.error).toMatch(message);
        expect(summary.references).toBeUndefined();
        expect(readdirSync(path.dirname(reports), { recursive: true })).toEqual(before);
    });

    it('fails for a list filter without a match and for a cold cache', async () => {
        const unknown = await run(['--lists', 'missing']);
        expect(unknown.code).toBe(1);
        expect(unknown.summary.error).toBe('No list matches the --lists option');

        const cold = await run([], { cacheRoot: path.join(root, 'cold-cache') });
        expect(cold.code).toBe(2);
        expect(cold.summary.error).toMatch(/pinned lists are not available/);
    });

    it('rejects a batch with lines that no adapter compared', () => {
        const entry: ListEntry = {
            text: '||example.com^', file: 'list', line: 1, count: 1,
        };

        expect(() => ListTallies.create({
            entries: [entry], product: ValidatorProduct.AdguardForWindows, observations: [], excluded: {},
        }, {
            reference: ReferenceKind.Ubo, lock: 'lock.json', entries: [],
        }, [CandidateAdapterName.Ast])).toThrow(/not compared/);
    });

    it('compares a shard in a real child process', async () => {
        symlinkSync(path.join(PACKAGE_ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir');
        const { code, summary } = await run(
            ['--references', 'agtree-v5', '--lists', 'filter_2_Base'],
            { execute: undefined },
        );

        expect(summary.references?.[0].message, summary.error)
            .toBe('Every difference is explained: 0 rules in 0 clusters (partial run, 3 unique lines)');
        expect(code).toBe(0);
    }, 60_000);
});
