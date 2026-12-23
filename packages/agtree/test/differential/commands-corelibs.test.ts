import { spawnSync } from 'node:child_process';
import {
    chmodSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import {
    CanonicalClass,
    CanonicalField,
    CanonicalSentinel,
    CanonicalStyleAction,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import type { CoreLibsMetadataOptions } from '../../scripts/differential/commands/corelibs';
import { CoreLibsDifferential } from '../../scripts/differential/commands/corelibs';
import { CoreLibsDifferentialCli } from '../../scripts/differential/commands/corelibs-cli';
import { CoreLibsComparison } from '../../scripts/differential/commands/corelibs-comparison';
import { CoreLibsCorpus } from '../../scripts/differential/commands/corelibs-corpus';
import { OfflineCorpus, OfflineSuite } from '../../scripts/differential/commands/corpus';
import { CandidateAdapterName } from '../../scripts/differential/commands/options';
import { ReferenceKind } from '../../scripts/differential/explainers';
import type { KnownDifferenceRegistryData } from '../../scripts/differential/known-differences';
import type { FilterListDefect } from '../../scripts/differential/report';
import type { CoreLibsCanonicalRecord } from '../../scripts/shared/corelibs-schema';
import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI_CHILD = path.join(PACKAGE_ROOT, 'test', 'differential', 'fixtures', 'corelibs-cli-child.ts');

/**
 * Line number of the first rule in the AdGuard Base fixture. Only comments precede it.
 */
const FIRST_RULE_LINE = 18;

const METADATA: CoreLibsMetadataOptions = {
    now: () => new Date('2026-12-15T00:00:00.000Z'),
    git: (args: string[]) => (args[0] === 'rev-parse' ? '1'.repeat(40) : ''),
    environment: {
        nodeVersion: 'v22.23.5',
        v8Version: 'test-v8',
        platform: 'darwin',
        release: 'test',
        arch: 'arm64',
        cpuModel: 'Test CPU',
        cores: 8,
        totalMemoryBytes: 16 * 1024 ** 3,
    },
    load: { before: [1, 1, 1], after: [1, 1, 1] },
};

const documents = OfflineCorpus.fromFixtures([{
    name: 'fixtures/corelibs.txt',
    text: '||example.com^\n',
}], [OfflineSuite.Fixtures]);

const documentsFor = (rule: string) => OfflineCorpus.fromFixtures([{
    name: 'fixtures/corelibs.txt',
    text: `${rule}\n`,
}], [OfflineSuite.Fixtures]);

const emptyRegistry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.CoreLibs,
    lock: 'corpus.lock.json',
    entries: [],
});

const directories: string[] = [];
const makePackageRoot = (): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-corelibs-command-'));
    directories.push(root);
    writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
    writeFileSync(path.join(root, '.gitignore'), '.differential/\n');
    mkdirSync(path.join(root, 'src'));
    writeFileSync(path.join(root, 'src', 'index.ts'), 'export {};\n');
    mkdirSync(path.join(root, 'dist'));
    writeFileSync(path.join(root, 'dist', 'index.js'), 'export {};\n');
    const git = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
    if (git.status !== 0) {
        throw new Error(`Unable to initialize test Git repository: ${git.stderr}`);
    }
    return root;
};

const makeAdapter = (directory: string): string => {
    const executable = path.join(directory, 'private-adapter.mjs');
    writeFileSync(executable, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
if (process.env.CORE_MARKER) appendFileSync(process.env.CORE_MARKER, 'launched');
let input = '';
for await (const chunk of process.stdin) input += chunk;
const rules = input === '' ? [] : input.trimEnd().split(/\\r?\\n/);
const mode = process.env.CORE_MODE ?? 'standard';
if (mode === 'exit3') process.exit(3);
if (mode === 'invalid-json') {
    process.stdout.write('not-json\\n');
    process.exit(0);
}
if (mode === 'single-invalid' && rules.length === 1) {
    process.stdout.write('not-json\\n');
    process.exit(0);
}
if (mode === 'unknown-value') {
    process.stdout.write(JSON.stringify({
        cls: 'network-plus', subtype: 'network', accepted: true, exception: false,
    }) + '\\n');
    process.exit(0);
}
const template = process.env.CORE_RECORD ? JSON.parse(process.env.CORE_RECORD) : undefined;
const sentinel = '\\u0000not-exposed';
for (const rule of rules) {
    const accepted = mode === 'batch-only'
        ? rules.length === 1
        : process.env.CORE_ACCEPT !== '0';
    const record = mode === 'all-sentinel'
        ? { cls: sentinel, subtype: sentinel, accepted: sentinel, exception: sentinel }
        : template ? { ...template } : {
            cls: 'network',
            subtype: 'network',
            accepted,
            exception: rule.startsWith('@@'),
        };
    if (process.env.CORE_PRIVATE_ERROR) record.error = process.env.CORE_PRIVATE_ERROR;
    process.stdout.write(JSON.stringify(record) + '\\n');
}
`);
    chmodSync(executable, 0o755);
    return executable;
};

const environmentFor = (executable: string, overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
    PATH: process.env.PATH,
    AGTREE_CORELIBS_ADAPTER: executable,
    ...overrides,
});

afterEach(() => {
    vi.restoreAllMocks();
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

const run = (
    environment: NodeJS.ProcessEnv,
    overrides: Record<string, unknown> = {},
) => {
    const root = (overrides.packageRoot as string | undefined) ?? makePackageRoot();
    return {
        root,
        result: CoreLibsDifferential.run({
            packageRoot: root,
            documents,
            suites: [OfflineSuite.Fixtures],
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            environment,
            writeReport: false,
            captureArtifacts: true,
            minimize: false,
            metadata: METADATA,
            ...overrides,
        }),
    };
};

const FIELD_MISMATCHES: readonly {
    field: CanonicalField;
    rule: string;
    value: unknown;
}[] = [
    { field: CanonicalField.Cls, rule: '||example.com^', value: CanonicalClass.Cosmetic },
    { field: CanonicalField.Subtype, rule: '||example.com^', value: CanonicalSubtype.Host },
    { field: CanonicalField.Accepted, rule: '||example.com^', value: false },
    { field: CanonicalField.Exception, rule: '||example.com^', value: true },
    { field: CanonicalField.NetPattern, rule: '||example.com^', value: '||changed.example^' },
    { field: CanonicalField.NetIsRegex, rule: '||example.com^', value: true },
    { field: CanonicalField.NetModifiers, rule: '||example.com^', value: [['third-party', false, null]] },
    {
        field: CanonicalField.NetDomainLists,
        rule: '||example.com^',
        value: [['domain', [['example.org', false]]]],
    },
    { field: CanonicalField.CosDomains, rule: 'example.com##.ad', value: [['example.org', false]] },
    { field: CanonicalField.CosSeparator, rule: 'example.com##.ad', value: '#?#' },
    { field: CanonicalField.CosBody, rule: 'example.com##.ad', value: '.banner' },
    {
        field: CanonicalField.CosStyle,
        rule: 'example.com#$#.ad { display: none }',
        value: ['.ad', CanonicalStyleAction.Style, 'display: block'],
    },
    {
        field: CanonicalField.ScrName,
        rule: "example.com#%#//scriptlet('abort-on-property-read', 'foo')",
        value: 'set-constant',
    },
    {
        field: CanonicalField.ScrArgsRaw,
        rule: "example.com#%#//scriptlet('abort-on-property-read', 'foo')",
        value: ["'other'", "'bar'"],
    },
    {
        field: CanonicalField.ScrArgs,
        rule: "example.com#%#//scriptlet('abort-on-property-read', 'foo')",
        value: ['other', 'bar'],
    },
    {
        field: CanonicalField.ScrQuotes,
        rule: "example.com#%#//scriptlet('abort-on-property-read', 'foo')",
        value: ['"', '"'],
    },
    { field: CanonicalField.HtmlBody, rule: 'example.com$$script', value: 'div' },
    { field: CanonicalField.RhHeader, rule: '||example.com^$script', value: 'X-Test' },
    { field: CanonicalField.PreDirective, rule: '!#if adguard', value: 'if-x' },
    { field: CanonicalField.PreValue, rule: '!#if adguard', value: 'other' },
];

describe('CoreLibs differential command', () => {
    it('returns skipped with the shared reason when the adapter is absent', async () => {
        const { root, result } = run({});
        const resolved = await result;

        expect(resolved.status).toBe(OperationStatus.Skipped);
        expect(resolved.reason).toBe('CoreLibs reference unavailable');
        expect(resolved.reports).toEqual([]);
        expect(existsSync(path.join(root, '.differential'))).toBe(false);
    });

    it('returns skipped when the adapter variable is empty', async () => {
        const { root, result } = run({ AGTREE_CORELIBS_ADAPTER: '' });
        const resolved = await result;

        expect(resolved.status).toBe(OperationStatus.Skipped);
        expect(resolved.reason).toBe('CoreLibs reference unavailable');
        expect(resolved.reports).toEqual([]);
        expect(existsSync(path.join(root, '.differential'))).toBe(false);
    });

    it('passes with matching behavior-only records and writes a report', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter), { writeReport: true }).result;

        expect(resolved.status).toBe(OperationStatus.Passed);
        expect(resolved.reports[0].paths?.json).toBeDefined();
    });

    it.each(FIELD_MISMATCHES)('compares the $field canonical field', async ({ field, rule, value }) => {
        const adapter = makeAdapter(makePackageRoot());
        const candidate = new AgTreeAstAdapter().toCanonical([rule])[0];
        const record = {
            ...candidate,
            exception: typeof candidate.exception === 'boolean' ? candidate.exception : false,
            [field]: value,
        };
        const resolved = await run(environmentFor(adapter, {
            CORE_RECORD: JSON.stringify(record),
        }), { documents: documentsFor(rule) }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        const rows = resolved.reports[0].artifacts!.discrepanciesJsonl
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as {
                field: CanonicalField;
                differingFields: CanonicalField[];
                comparison: Record<string, string>;
            });
        expect(rows).toHaveLength(1);
        expect(rows[0].differingFields).toContain(field);
        expect(rows[0].comparison[field]).toBe('differ');
    });

    it('covers every canonical field with a mismatch or a documented out-of-contract assertion', () => {
        const outOfContract = new Set<CanonicalField>([
            CanonicalField.NetAnchors,
            CanonicalField.NetTypes,
        ]);
        const covered = new Set(FIELD_MISMATCHES.map((entry) => entry.field));

        for (const field of Object.values(CanonicalField)) {
            expect(covered.has(field) || outOfContract.has(field), `field ${field} is not covered`).toBe(true);
        }
        expect(covered.size + outOfContract.size).toBe(Object.values(CanonicalField).length);
    });

    it('records anchors and content types as candidate out-of-contract not-exposed fields', () => {
        const adapter = new AgTreeAstAdapter();
        const records = adapter.toCanonical([
            '||example.com^$script',
            '||example.com^$responseheader=X-Test',
        ]);

        for (const record of records) {
            expect(record[CanonicalField.NetAnchors]).toBe(CanonicalSentinel.NotExposed);
            expect(record[CanonicalField.NetTypes]).toBe(CanonicalSentinel.NotExposed);
            expect(record[CanonicalField.RhHeader]).toBe(CanonicalSentinel.NotApplicable);
        }
    });

    it.each([
        [CanonicalField.NetAnchors, { leftHostname: true, left: true, right: false }],
        [CanonicalField.NetTypes, ['script']],
    ])('keeps a reference %s value not-exposed when the AST cannot expose it', async (field, value) => {
        const adapter = makeAdapter(makePackageRoot());
        const rule = '||example.com^$script';
        const candidate = new AgTreeAstAdapter().toCanonical([rule])[0];
        const record = { ...candidate, [field]: value };
        const resolved = await run(environmentFor(adapter, {
            CORE_RECORD: JSON.stringify(record),
        }), { documents: documentsFor(rule) }).result;

        expect(resolved.status).toBe(OperationStatus.Passed);
        expect(resolved.reports[0].report.fieldStates.ast[field]['not-exposed']).toBe(1);
    });

    it('maps every public canonical field without replacing values with not-exposed', () => {
        const record: CoreLibsCanonicalRecord = {
            cls: CanonicalClass.Cosmetic,
            subtype: CanonicalSubtype.Scriptlet,
            accepted: true,
            exception: false,
            [CanonicalField.NetPattern]: '||example.com^',
            [CanonicalField.NetIsRegex]: true,
            [CanonicalField.NetAnchors]: { leftHostname: true, left: true, right: false },
            [CanonicalField.NetModifiers]: [['script', false, null]],
            [CanonicalField.NetTypes]: ['script'],
            [CanonicalField.NetDomainLists]: [['domain', [['example.org', false]]]],
            [CanonicalField.CosDomains]: [['example.org', false]],
            [CanonicalField.CosSeparator]: '#%#',
            [CanonicalField.CosBody]: '.advert',
            [CanonicalField.CosStyle]: ['.advert', CanonicalStyleAction.Style, 'display: none'],
            [CanonicalField.ScrName]: 'abort-on-property-read',
            [CanonicalField.ScrArgsRaw]: ['"abort-on-property-read"', '"advert"'],
            [CanonicalField.ScrArgs]: ['abort-on-property-read', 'advert'],
            [CanonicalField.ScrQuotes]: ['"', '"'],
            [CanonicalField.HtmlBody]: 'script',
            [CanonicalField.RhHeader]: 'X-Test',
            [CanonicalField.PreDirective]: 'if',
            [CanonicalField.PreValue]: 'adguard',
        };

        const mapped = CoreLibsComparison.referenceRecord(record);

        for (const field of Object.values(CanonicalField)) {
            expect(mapped[field]).toEqual(record[field]);
        }
    });

    it.each([
        ['unknown canonical value', 'unknown-value'],
        ['invalid JSON output', 'invalid-json'],
        ['all-sentinel required fields', 'all-sentinel'],
    ])('fails instead of mapping %s to not-exposed', async (_label, mode) => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter, { CORE_MODE: mode })).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reason).toMatch(/invalid JSON canonical record/i);
        expect(resolved.reports).toEqual([]);
    });

    it('rejects zero comparable rules at the report boundary', () => {
        expect(() => CoreLibsDifferential.requireComparableRules(0))
            .toThrow(/no comparable rules/i);
        expect(() => CoreLibsDifferential.requireComparableRules(1)).not.toThrow();
    });

    it('fails a report that has no observable lines', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter), {
            documents: [{
                name: 'fixtures/empty.txt',
                file: 'fixtures/empty.txt',
                revision: 'test@1',
                fixture: true,
                text: '',
                lines: [],
            }],
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reason).toBe('CoreLibs comparison produced no comparable rules');
        expect(resolved.reports).toEqual([]);
    });

    it('reads the real corpus while using an injected stub dist in a temp package root', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const documentsFromRealCorpus = CoreLibsCorpus.load({
            packageRoot: PACKAGE_ROOT,
            suites: [],
            limit: FIRST_RULE_LINE,
        });
        const resolved = await run(environmentFor(adapter), {
            packageRoot: makePackageRoot(),
            documents: documentsFromRealCorpus,
            suites: [],
            limit: FIRST_RULE_LINE,
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        const { report } = resolved.reports[0];
        expect(report.meta.corpus).toEqual([
            expect.objectContaining({ name: 'ag-base', lines: FIRST_RULE_LINE }),
        ]);
        expect(report.meta.method.limit).toBe(FIRST_RULE_LINE);
        expect(report.meta.method.corpusRevisions).toEqual([
            expect.stringMatching(/^fixtures@[0-9a-f]{64}$/),
        ]);
    });

    it('minimizes the first unexplained example in the same direction and keeps it shorter', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const input = '||example.com^$third-party';
        const resolved = await run(environmentFor(adapter, { CORE_ACCEPT: '0' }), {
            documents: documentsFor(input),
            minimize: true,
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reports[0].report.meta.method.minimize).toBe(true);
        const row = JSON.parse(
            resolved.reports[0].artifacts!.discrepanciesJsonl.trim(),
        ) as { field: CanonicalField; minimizedInput?: string };
        expect(row.field).toBe(CanonicalField.Accepted);
        expect(row.minimizedInput).toBeDefined();
        expect(row.minimizedInput!.length).toBeLessThan(input.length);
    });

    it('fails instead of silently falling back when minimization cannot reproduce the target', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter, {
            CORE_ACCEPT: '0',
            CORE_MODE: 'single-invalid',
        }), {
            documents: OfflineCorpus.fromFixtures([{
                name: 'fixtures/corelibs.txt',
                text: '||example.com^\n||example.org^\n',
            }], [OfflineSuite.Fixtures]),
            minimize: true,
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reason).toBeUndefined();
        expect(resolved.reports).toHaveLength(1);
        expect(resolved.reports[0].report.lifecycle).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: 'minimization',
                message: expect.stringMatching(/minimization failed/i),
            }),
        ]));
    });

    it('fails with status one when a batch-only discrepancy cannot be reproduced', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter, {
            CORE_MODE: 'batch-only',
        }), {
            documents: OfflineCorpus.fromFixtures([{
                name: 'fixtures/corelibs.txt',
                text: '||example.com^\n||example.org^\n',
            }], [OfflineSuite.Fixtures]),
            minimize: true,
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.status).not.toBe(OperationStatus.InfraUnavailable);
        expect(resolved.reason).toBeUndefined();
        expect(resolved.reports).toHaveLength(1);
        expect(resolved.reports[0].report.lifecycle).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: 'minimization',
                message: expect.stringMatching(/minimization failed/i),
            }),
        ]));
    });

    it('detects list defects in every run and keeps them out of the registry checks', async () => {
        const defect: FilterListDefect = {
            text: '||example.com^',
            provenance: { file: 'ag-base', line: 1, text: '||example.com^' },
            explanation: 'The source list repeats a rule without effect.',
            references: ['https://example.org/list-issue'],
        };
        const resolved = await run(environmentFor(makeAdapter(makePackageRoot())), {
            documents: documentsFor('||192.0.2.10^$network'),
            filterListDefects: [defect],
        }).result;

        expect(resolved.status).toBe(OperationStatus.Passed);
        expect(resolved.reports[0].report.filterListDefects.map(({ text }) => text))
            .toEqual(['||192.0.2.10^$network', '||example.com^']);
        expect(resolved.reports[0].report.lifecycle).toEqual([]);
        expect(resolved.reports[0].artifacts!.discrepanciesJsonl).toBe('');
    });

    it('judges modifiers for an AdGuard product', async () => {
        const resolved = await run(environmentFor(makeAdapter(makePackageRoot())), {
            documents: documentsFor('||example.com^$removeheader=location'),
            adapters: [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
        }).result;

        expect(resolved.status).toBe(OperationStatus.Passed);
    });

    it('sends the corpus to the adapter in batches', async () => {
        const batchSize = 3;
        const count = batchSize + 1;
        const sizes: number[] = [];
        const runWith = (failingBatch?: number, missingRecords = 0) => {
            sizes.length = 0;
            return run(environmentFor('unused'), {
                documents: OfflineCorpus.fromFixtures([{
                    name: 'fixtures/batches.txt',
                    text: '||example.com^\n'.repeat(count),
                }], [OfflineSuite.Fixtures]),
                captureArtifacts: false,
                batchSize,
                runner: async ({ rules }: { rules: readonly string[] }) => {
                    sizes.push(rules.length);
                    const failed = sizes.length === failingBatch;
                    return {
                        status: failed ? OperationStatus.Failed : OperationStatus.Passed,
                        message: failed ? 'The adapter timed out' : undefined,
                        records: rules.slice(missingRecords).map(() => ({
                            cls: CanonicalClass.Network,
                            subtype: CanonicalSubtype.Network,
                            accepted: true,
                            exception: false,
                        })),
                    };
                },
            }).result;
        };

        const passed = await runWith();
        expect(passed.status, passed.reason).toBe(OperationStatus.Passed);
        expect(sizes).toEqual([batchSize, 1]);
        expect(passed.reports[0].totals.lines).toBe(count);

        expect(await runWith(2)).toEqual({
            status: OperationStatus.Failed,
            reason: 'The adapter timed out',
            reports: [],
        });
        expect((await runWith(undefined, 1)).reason).toMatch(/line count mismatch: expected 3, received 2/i);
    });

    it('compares comments and blank lines when the reference has no subtype or exception flag for them', async () => {
        const lines = ['! comment', '', '||example.com^'];
        const candidates = new AgTreeAstAdapter().toCanonical(lines);
        const runWith = (overrides: Partial<CoreLibsCanonicalRecord>) => run(environmentFor('unused'), {
            documents: documentsFor(lines.join('\n')),
            runner: async () => ({
                status: OperationStatus.Passed,
                records: candidates.map(({
                    cls, subtype, accepted, exception,
                }) => ({
                    cls, subtype, accepted, exception, ...overrides,
                })),
            }),
        }).result;

        const passed = await runWith({});
        expect(passed.status, passed.reason).toBe(OperationStatus.Passed);
        expect(passed.reports[0].report.fieldStates.ast.exception).toMatchObject({ 'not-applicable': 2, match: 1 });

        const notExposed = await runWith({ exception: CanonicalSentinel.NotExposed });
        expect(notExposed.status, notExposed.reason).toBe(OperationStatus.Passed);
        expect(notExposed.reports[0].report.fieldStates.ast.exception).toMatchObject({ 'not-exposed': 3 });

        expect((await runWith({ exception: true })).status).toBe(OperationStatus.Failed);
    });

    it('leaves out and counts rules that only uBlock Origin or Adblock Plus reads', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const sent: string[] = [];
        const rules = [
            'example.com##+js(set, foo, bar)',
            '||example.com^',
            'example.com#$#log foo',
            'example.com##^script',
            '||example.org^',
        ];
        const resolved = await run(environmentFor(adapter), {
            documents: documentsFor(rules.join('\n')),
            runner: async ({ rules: batch }: { rules: readonly string[] }) => {
                sent.push(...batch);
                return {
                    status: OperationStatus.Passed,
                    records: batch.map((rule) => ({
                        cls: CanonicalClass.Network,
                        subtype: CanonicalSubtype.Network,
                        accepted: rule !== '||example.org^',
                        exception: false,
                    })),
                };
            },
        }).result;

        expect(sent).toEqual(['||example.com^', '||example.org^']);
        // A difference in common syntax still fails and keeps its line number.
        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(JSON.parse(resolved.reports[0].artifacts!.discrepanciesJsonl)).toMatchObject({
            input: '||example.org^',
            provenance: { line: 5 },
        });
        expect(resolved.reports[0].excludedLines).toEqual({ ubo: 2, abp: 1 });
        expect(resolved.reports[0].report.meta.method).toMatchObject({
            comparedSyntaxes: ['adg', 'common'],
            excludedLines: { ubo: 2, abp: 1 },
        });
        expect(resolved.reports[0].artifacts!.reportMarkdown).toContain('"excludedLines":{"ubo":2,"abp":1}');
    });

    it.each([
        ['uBlock Origin rules', 'example.com##+js(set, foo, bar)'],
        ['comments', '! comment'],
    ])('fails when only %s remain', async (_label, text) => {
        const marker = path.join(makePackageRoot(), 'adapter-launched');
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter, { CORE_MARKER: marker }), {
            documents: documentsFor(text),
        }).result;

        expect(resolved).toEqual({
            status: OperationStatus.Failed,
            reason: 'CoreLibs comparison produced no comparable rules',
            reports: [],
        });
        expect(existsSync(marker)).toBe(false);
    });

    it('is partial without a default suite or adapter and with the uBO list', async () => {
        const root = makePackageRoot();
        mkdirSync(path.join(root, 'test', 'fixtures'), { recursive: true });
        writeFileSync(path.join(root, 'test', 'fixtures', 'ag-base.txt'), '||example.com^\n');
        writeFileSync(path.join(root, 'test', 'fixtures', 'ubo-filters.txt'), '||example.org^\n');
        const complete = {
            packageRoot: root,
            documents: undefined,
            suites: undefined,
            adapters: undefined,
        };
        const summary = async (overrides: Record<string, unknown>) => {
            const { reports } = await run(environmentFor(makeAdapter(makePackageRoot())), {
                ...complete,
                ...overrides,
            }).result;
            const { partial, unregisteredRevisions } = reports[0];
            expect(reports[0].report.meta.method).toMatchObject({ partial, unregisteredRevisions });
            return { partial, revisions: unregisteredRevisions.length };
        };

        expect(await summary({})).toEqual({ partial: false, revisions: 0 });
        expect(await summary({ limit: 1 })).toEqual({ partial: true, revisions: 0 });
        expect(await summary({ suites: [OfflineSuite.Fixtures] })).toEqual({ partial: true, revisions: 0 });
        expect(await summary({ adapters: [CandidateAdapterName.Ast] })).toEqual({ partial: true, revisions: 0 });
        expect(await summary({ uboList: true })).toEqual({ partial: true, revisions: 3 });
    });

    it('fails with a neutral reason for an invalid known-difference registry', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter), {
            registry: {
                reference: ReferenceKind.CoreLibs,
                lock: 'corpus.lock.json',
                entries: [{} as never],
            },
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reason).toBe('Invalid CoreLibs known-difference registry');
        expect(resolved.reports).toEqual([]);
    });

    it('fails with a neutral reason for an invalid registry file', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const root = makePackageRoot();
        mkdirSync(path.join(root, 'test', 'differential', 'known-differences'), { recursive: true });
        writeFileSync(
            path.join(root, 'test', 'differential', 'known-differences', 'corelibs.json'),
            '{"reference":"corelibs"}\n',
        );
        const resolved = await run(environmentFor(adapter), {
            packageRoot: root,
            registry: undefined,
        }).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reason).toBe('Invalid CoreLibs known-difference registry');
        expect(resolved.reports).toEqual([]);
    });

    it('fails with unexplained behavior differences and keeps private diagnostics out of reports', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        const resolved = await run(environmentFor(adapter, {
            CORE_ACCEPT: '0',
            CORE_PRIVATE_ERROR: 'PRIVATE-DIAGNOSTIC-TOKEN',
        })).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(fetchSpy).not.toHaveBeenCalled();
        const artifacts = resolved.reports[0].artifacts!;
        const serialized = artifacts.reportJson + artifacts.reportMarkdown + artifacts.discrepanciesJsonl;
        expect(serialized).not.toContain(adapter);
        expect(serialized).not.toContain('private-adapter');
        expect(serialized).not.toContain('PRIVATE-DIAGNOSTIC-TOKEN');
        expect(artifacts.reportJson).toContain('[redacted]');
        expect(resolved.reports[0].report?.lifecycle).toHaveLength(1);
    });

    it('returns unavailable infrastructure for a missing adapter executable', async () => {
        const resolved = await run({
            AGTREE_CORELIBS_ADAPTER: path.join(tmpdir(), 'missing-corelibs-adapter'),
        }).result;

        expect(resolved.status).toBe(OperationStatus.InfraUnavailable);
        expect(resolved.reason).not.toContain('missing-corelibs-adapter');
        expect(resolved.reports).toEqual([]);
    });

    it('returns failed when the adapter exits unsuccessfully', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter, { CORE_MODE: 'exit3' })).result;

        expect(resolved.status).toBe(OperationStatus.Failed);
        expect(resolved.reason).toMatch(/exited with code 3/i);
        expect(resolved.reports).toEqual([]);
    });

    it('returns unavailable infrastructure before reading a missing build', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const resolved = await run(environmentFor(adapter), {
            distPath: path.join(PACKAGE_ROOT, 'missing', 'index.js'),
        }).result;

        expect(resolved.status).toBe(OperationStatus.InfraUnavailable);
        expect(resolved.reports).toEqual([]);
    });

    it('returns unavailable infrastructure for a missing CoreLibs corpus', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const root = makePackageRoot();
        const resolved = await run(environmentFor(adapter), {
            packageRoot: root,
            documents: undefined,
            suites: [],
        }).result;

        expect(resolved.status).toBe(OperationStatus.InfraUnavailable);
        expect(resolved.reason).toBe('The CoreLibs corpus is unavailable');
        expect(resolved.reports).toEqual([]);
    });

    it('produces byte-identical reports for two deterministic runs', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const environment = environmentFor(adapter, { CORE_ACCEPT: '0' });
        const first = await run(environment).result;
        const second = await run(environment).result;

        expect(second.reports[0].artifacts!.reportJson).toBe(first.reports[0].artifacts!.reportJson);
        expect(second.reports[0].artifacts!.reportMarkdown).toBe(first.reports[0].artifacts!.reportMarkdown);
        expect(second.reports[0].artifacts!.discrepanciesJsonl)
            .toBe(first.reports[0].artifacts!.discrepanciesJsonl);
    });
});

describe('CoreLibs differential command line interface', () => {
    const main = (
        argv: string[],
        environment: NodeJS.ProcessEnv,
        overrides: Record<string, unknown> = {},
    ) => {
        const root = makePackageRoot();
        let output = '';
        return CoreLibsDifferentialCli.main(argv, {
            packageRoot: root,
            documents,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            environment,
            writeReport: false,
            minimize: false,
            metadata: METADATA,
            write: (text: string) => {
                output += text;
            },
            ...overrides,
        }).then((code) => ({ code, output, root }));
    };

    it('uses zero for passed runs', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const { code, output } = await main([], environmentFor(adapter));

        expect(code).toBe(0);
        expect(JSON.parse(output).status).toBe(OperationStatus.Passed);
    });

    it('uses one for failed runs', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const { code, output } = await main([], environmentFor(adapter, { CORE_ACCEPT: '0' }));

        expect(code).toBe(1);
        expect(JSON.parse(output).status).toBe(OperationStatus.Failed);
    });

    it('uses two for unavailable infrastructure', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const { code, output } = await main([], environmentFor(adapter), {
            distPath: path.join(PACKAGE_ROOT, 'missing', 'index.js'),
        });

        expect(code).toBe(2);
        expect(JSON.parse(output).status).toBe(OperationStatus.InfraUnavailable);
    });

    it('uses three when the adapter is absent', async () => {
        const { code, output } = await main(['--limit', '1'], {});

        expect(code).toBe(3);
        expect(JSON.parse(output).status).toBe(OperationStatus.Skipped);
    });

    it('uses three when the adapter variable is empty', async () => {
        const { code, output } = await main(['--limit', '1'], { AGTREE_CORELIBS_ADAPTER: '' });

        expect(code).toBe(3);
        expect(JSON.parse(output).status).toBe(OperationStatus.Skipped);
    });

    it('returns one and a neutral message for invalid options', async () => {
        const { code, output } = await main(['--suite', '../escape'], {});

        expect(code).toBe(1);
        expect(JSON.parse(output).status).toBe(OperationStatus.Failed);
        expect(JSON.parse(output).error).not.toContain('/Volumes');
    });

    it('records the actual options in report metadata', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const { root, output } = await main(
            ['--limit', '1', '--no-minimize'],
            environmentFor(adapter),
            { writeReport: true },
        );
        const summary = JSON.parse(output) as { reports: { paths: { json: string } }[] };
        const report = JSON.parse(readFileSync(path.join(root, summary.reports[0].paths.json), 'utf8')) as {
            meta: { commandLine: string[]; method: { limit: number; minimize: boolean } };
        };

        expect(report.meta.commandLine).toEqual([
            'tsx',
            'scripts/differential/commands/corelibs-cli.ts',
            '--limit',
            '1',
            '--no-minimize',
        ]);
        expect(report.meta.method.limit).toBe(1);
        expect(report.meta.method.minimize).toBe(false);
    });

    it('does not print the adapter path or private diagnostics', async () => {
        const adapter = makeAdapter(makePackageRoot());
        const { output } = await main([], environmentFor(adapter, {
            CORE_ACCEPT: '0',
            CORE_PRIVATE_ERROR: 'PRIVATE-DIAGNOSTIC-TOKEN',
        }));

        expect(output).not.toContain(adapter);
        expect(output).not.toContain('private-adapter');
        expect(output).not.toContain('PRIVATE-DIAGNOSTIC-TOKEN');
    });
});

describe('CoreLibs command process environment', () => {
    const runChild = (environment: NodeJS.ProcessEnv, args: string[] = []) => spawnSync(
        process.execPath,
        ['--no-warnings', '--import', 'tsx', CLI_CHILD, ...args],
        {
            cwd: PACKAGE_ROOT,
            encoding: 'utf8',
            env: { ...process.env, ...environment },
            timeout: 120_000,
        },
    );

    it('runs the configured adapter from the process environment', () => {
        const root = makePackageRoot();
        const adapter = makeAdapter(makePackageRoot());
        const marker = path.join(root, 'adapter-launched');
        const result = runChild({
            AGTREE_CORELIBS_TEST_ROOT: root,
            AGTREE_CORELIBS_ADAPTER: adapter,
            CORE_MARKER: marker,
        });

        expect(result.status).toBe(0);
        expect(existsSync(marker)).toBe(true);
        expect(JSON.parse(result.stdout)).toMatchObject({ status: OperationStatus.Passed });
    }, 120_000);

    it('returns three without launching an adapter when the variable is absent', () => {
        const root = makePackageRoot();
        const marker = path.join(root, 'adapter-launched');
        const environment = { ...process.env };
        delete environment.AGTREE_CORELIBS_ADAPTER;
        const result = spawnSync(
            process.execPath,
            ['--no-warnings', '--import', 'tsx', CLI_CHILD],
            {
                cwd: PACKAGE_ROOT,
                encoding: 'utf8',
                env: {
                    ...environment,
                    AGTREE_CORELIBS_TEST_ROOT: root,
                    CORE_MARKER: marker,
                },
                timeout: 120_000,
            },
        );

        expect(result.status).toBe(3);
        expect(existsSync(marker)).toBe(false);
        expect(JSON.parse(result.stdout)).toMatchObject({
            status: OperationStatus.Skipped,
            reason: 'CoreLibs reference unavailable',
        });
    }, 120_000);

    it('returns three when the adapter variable is empty', () => {
        const root = makePackageRoot();
        const result = runChild({
            AGTREE_CORELIBS_TEST_ROOT: root,
            AGTREE_CORELIBS_ADAPTER: '',
        });

        expect(result.status).toBe(3);
        expect(JSON.parse(result.stdout).status).toBe(OperationStatus.Skipped);
    }, 120_000);

    it('returns two when the configured adapter executable is missing', () => {
        const root = makePackageRoot();
        const result = runChild({
            AGTREE_CORELIBS_TEST_ROOT: root,
            AGTREE_CORELIBS_ADAPTER: path.join(tmpdir(), 'missing-process-adapter'),
        });

        expect(result.status).toBe(2);
        expect(JSON.parse(result.stdout).status).toBe(OperationStatus.InfraUnavailable);
        expect(result.stdout).not.toContain('missing-process-adapter');
    }, 120_000);

    it('returns one when the adapter exits unsuccessfully', () => {
        const root = makePackageRoot();
        const adapter = makeAdapter(makePackageRoot());
        const result = runChild({
            AGTREE_CORELIBS_TEST_ROOT: root,
            AGTREE_CORELIBS_ADAPTER: adapter,
            CORE_MODE: 'exit3',
        });

        expect(result.status).toBe(1);
        expect(JSON.parse(result.stdout).status).toBe(OperationStatus.Failed);
    }, 120_000);

    it('writes a redacted report with the actual command line', () => {
        const root = makePackageRoot();
        const adapter = makeAdapter(makePackageRoot());
        const result = runChild({
            AGTREE_CORELIBS_TEST_ROOT: root,
            AGTREE_CORELIBS_TEST_WRITE: '1',
            AGTREE_CORELIBS_ADAPTER: adapter,
            CORE_ACCEPT: '0',
            CORE_PRIVATE_ERROR: 'PRIVATE-DIAGNOSTIC-TOKEN',
        }, ['--no-minimize']);

        expect(result.status).toBe(1);
        const summary = JSON.parse(result.stdout) as {
            reports: { paths: { json: string; markdown: string; jsonl: string } }[];
        };
        const { paths } = summary.reports[0];
        const serialized = [
            readFileSync(path.join(root, paths.json), 'utf8'),
            readFileSync(path.join(root, paths.markdown), 'utf8'),
            readFileSync(path.join(root, paths.jsonl), 'utf8'),
        ].join('');
        expect(serialized).not.toContain(adapter);
        expect(serialized).not.toContain('private-adapter');
        expect(serialized).not.toContain('PRIVATE-DIAGNOSTIC-TOKEN');
        const report = JSON.parse(readFileSync(path.join(root, paths.json), 'utf8')) as {
            meta: { commandLine: string[]; method: { minimize: boolean } };
        };
        expect(report.meta.commandLine).toEqual([
            'tsx',
            'scripts/differential/commands/corelibs-cli.ts',
            '--no-minimize',
        ]);
        expect(report.meta.method.minimize).toBe(false);
    }, 120_000);
});
