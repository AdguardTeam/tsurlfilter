import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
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

import { AdapterAspect } from '../../scripts/differential/adapter';
import { CanonicalField } from '../../scripts/differential/canon';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import {
    type KnownDifferenceEntry,
    KnownDifferenceLifecycle,
    type KnownDifferenceMatch,
    KnownDifferenceRegistry,
    KnownDifferenceRegistryAssertions,
    KnownDifferenceRegistryCounts,
    type KnownDifferenceRegistryData,
    LISTS_REVISION,
    RegistryBaseline,
    RegistryIssueKind,
} from '../../scripts/differential/known-differences';
import { UpdateCountsCli } from '../../scripts/differential/update-counts-cli';
import { OperationStatus } from '../../scripts/shared/status';

const REVISION = 'uassets@52470d6a';
const OTHER_REVISION = 'uassets@new-revision';

const makeEntry = (overrides: Partial<KnownDifferenceEntry> = {}): KnownDifferenceEntry => ({
    id: 'UBO-D001',
    match: {
        field: CanonicalField.CosStyle,
        family: 'elemhide',
        signature: 'remove-attr',
        inputPattern: ':remove-attr\\(',
    },
    class: DifferenceClass.AdguardSpecific,
    explanation: 'The implementations expose different action representations.',
    references: ['https://github.com/gorhill/uBlock/wiki/Procedural-cosmetic-filters'],
    justification: 'The representation keeps the complete selector and action.',
    regressionTest: 'test/differential/fixture.test.ts#keeps the action representation',
    count: { [REVISION]: 1 },
    owner: 'test-owner',
    review: { before: '7.0.0' },
    ...overrides,
});

const makeRegistry = (entries: KnownDifferenceEntry[] = [makeEntry()]): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Ubo,
    lock: 'ubo-differential.lock.json',
    entries,
});

const makeObservation = (overrides: Record<string, unknown> = {}) => ({
    observationId: 'observation-1',
    key: `${CanonicalField.CosStyle} :: elemhide :: remove-attr`,
    field: CanonicalField.CosStyle,
    family: 'elemhide',
    signature: 'remove-attr',
    input: 'example.com##.advert:remove-attr()',
    corpusRevision: REVISION,
    count: 1,
    ...overrides,
});

const directories: string[] = [];
const makePackageRoot = (): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-known-differences-'));
    directories.push(root);
    mkdirSync(path.join(root, 'test', 'differential'), { recursive: true });
    writeFileSync(
        path.join(root, 'test', 'differential', 'fixture.test.ts'),
        "import { it } from 'vitest';\nit('keeps the action representation', () => {});\n",
    );
    writeFileSync(path.join(root, 'CHANGELOG.md'), [
        '# Changelog',
        '',
        '## 6.0.0',
        '',
        '### Changed',
        '',
        '- Keep raw cosmetic action representations.',
        '',
    ].join('\n'));
    return root;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('known-difference schema', () => {
    it('requires a narrow field, family, and signature match', () => {
        const fieldOnly = makeRegistry([makeEntry({
            match: { field: CanonicalField.CosStyle } as KnownDifferenceEntry['match'],
        })]);

        expect(() => KnownDifferenceRegistry.parse(fieldOnly)).toThrow(/family|signature/i);
    });

    it.each([
        '.*',
        '^.*$',
        '[\\s\\S]*',
        '^',
    ])('rejects broad input pattern %s', (inputPattern) => {
        const registry = makeRegistry([makeEntry({
            match: { ...makeEntry().match, inputPattern },
        })]);

        expect(() => KnownDifferenceRegistry.parse(registry)).toThrow(/broad|inputPattern/i);
    });

    it('rejects duplicate identifiers and filter-list defects in the registry', () => {
        expect(() => KnownDifferenceRegistry.parse(makeRegistry([makeEntry(), makeEntry()]))).toThrow(/duplicate/i);
        expect(() => KnownDifferenceRegistry.parse(makeRegistry([
            makeEntry({ class: DifferenceClass.ListDefect }),
        ]))).toThrow(/filter-list|list-defect/i);
    });

    it('accepts every declared adapter aspect and rejects aspect typos', () => {
        const releasedRegistry = (aspect: unknown): KnownDifferenceRegistryData => ({
            reference: ReferenceKind.Released,
            baseline: RegistryBaseline.V5,
            lock: 'corpus.lock.json',
            entries: [{
                ...makeEntry({
                    match: { ...makeEntry().match, aspect } as never,
                    example: { input: '||example.com^', old: 1, new: 2 },
                    changelog: 'CHANGELOG.md#aspect',
                }),
            }],
        });

        for (const aspect of Object.values(AdapterAspect)) {
            expect(() => KnownDifferenceRegistry.parse(releasedRegistry(aspect))).not.toThrow();
        }
        expect(() => KnownDifferenceRegistry.parse(releasedRegistry('verdict-typo'))).toThrow(/aspect/i);
        expect(() => KnownDifferenceRegistry.parse(releasedRegistry('canonical-typo'))).toThrow(/aspect/i);
    });

    it('requires input evidence when a registered cluster comes from a fixture', () => {
        const entry = makeEntry({
            match: {
                field: CanonicalField.CosStyle,
                family: 'elemhide',
                signature: 'remove-attr',
            },
        });
        const result = KnownDifferenceLifecycle.evaluate(makeRegistry([entry]), [
            makeObservation({ fixture: true }),
        ]);

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.issues).toEqual(expect.arrayContaining([
            expect.objectContaining({ kind: RegistryIssueKind.Drift, entryId: entry.id }),
        ]));
        expect(result.issues.map((issue) => issue.message).join('\n')).toMatch(/fixture.*input/i);
    });

    it('requires released baselines, aspects, examples, and changelog pointers', () => {
        const released = {
            reference: ReferenceKind.Released,
            baseline: RegistryBaseline.V5,
            lock: 'corpus.lock.json',
            entries: [makeEntry()],
        };

        expect(() => KnownDifferenceRegistry.parse(released)).toThrow(/aspect|example|changelog/i);

        const entry = makeEntry({
            match: { ...makeEntry().match, aspect: AdapterAspect.Text },
            example: { input: '! example', old: 'comment', new: 'comment' },
            changelog: 'CHANGELOG.md#Keep raw cosmetic action representations.',
        });
        expect(KnownDifferenceRegistry.parse({
            ...released,
            entries: [entry],
        }).baseline).toBe(RegistryBaseline.V5);
    });

    it('rejects CoreLibs identifiers and private paths in public prose', () => {
        const registry = makeRegistry([makeEntry({
            explanation: 'CoreLibs uses a private parser structure.',
        })]);
        registry.reference = ReferenceKind.CoreLibs;

        expect(() => KnownDifferenceRegistry.parse(registry)).toThrow(/behavior-only|private|CoreLibs/i);

        const privateReference = makeRegistry([makeEntry({ references: ['/Volumes/private/output.json'] })]);
        privateReference.reference = ReferenceKind.CoreLibs;
        expect(() => KnownDifferenceRegistry.parse(privateReference)).toThrow(/private|path/i);
    });
});

describe('known-difference lifecycle', () => {
    it('fails an unexplained cluster', () => {
        const result = KnownDifferenceLifecycle.evaluate(makeRegistry([]), [makeObservation()]);

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.issues).toEqual([
            expect.objectContaining({ kind: RegistryIssueKind.Unexplained, clusterKey: makeObservation().key }),
        ]);
    });

    it('fails a stale entry that matches no observed cluster', () => {
        const result = KnownDifferenceLifecycle.evaluate(makeRegistry(), []);

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.issues).toEqual([
            expect.objectContaining({ kind: RegistryIssueKind.Stale, entryId: 'UBO-D001' }),
        ]);
    });

    it.each([
        [{ [REVISION]: 2 }, [makeObservation()]],
        [{ [REVISION]: 1 }, [makeObservation({ count: 2 })]],
        [{ [REVISION]: 1, [OTHER_REVISION]: 1 }, [makeObservation()]],
    ])('fails exact-count drift', (count, observations) => {
        const result = KnownDifferenceLifecycle.evaluate(makeRegistry([
            makeEntry({ count: count as Record<string, number> }),
        ]), observations as ReturnType<typeof makeObservation>[]);

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.issues).toEqual([
            expect.objectContaining({ kind: RegistryIssueKind.Drift, entryId: 'UBO-D001' }),
        ]);
    });

    it('passes only exact observed counts across corpus revisions', () => {
        const entry = makeEntry({ count: { [REVISION]: 2, [OTHER_REVISION]: 1 } });
        const result = KnownDifferenceLifecycle.evaluate(makeRegistry([entry]), [
            makeObservation(),
            makeObservation({ observationId: 'observation-2', input: 'example.org##.advert:remove-attr()' }),
            makeObservation({ observationId: 'observation-3', corpusRevision: OTHER_REVISION }),
        ]);

        expect(result).toMatchObject({ status: OperationStatus.Passed, issues: [] });
        expect(result.observedCounts).toEqual({
            'UBO-D001': { [REVISION]: 2, [OTHER_REVISION]: 1 },
        });
    });

    it('does not require an entry of the public lists in another complete run', () => {
        const listOnly = makeRegistry([makeEntry({ count: { [LISTS_REVISION]: 1 } })]);
        expect(KnownDifferenceLifecycle.evaluate(listOnly, []).status).toBe(OperationStatus.Passed);
        // A difference that also appears in another corpus needs a count for that corpus.
        expect(KnownDifferenceLifecycle.evaluate(listOnly, [makeObservation()]).issues).toMatchObject([
            { kind: RegistryIssueKind.Drift, expected: {}, observed: { [REVISION]: 1 } },
        ]);

        const both = makeRegistry([makeEntry({
            match: [makeEntry().match, { ...makeEntry().match, signature: 'only-in-lists' }] as KnownDifferenceMatch[],
            count: { [REVISION]: 1, [LISTS_REVISION]: 5 },
        })]);
        expect(KnownDifferenceLifecycle.evaluate(both, [makeObservation()]).status).toBe(OperationStatus.Passed);
        expect(KnownDifferenceLifecycle.evaluate(both, []).issues).toMatchObject([
            { kind: RegistryIssueKind.Stale },
        ]);
    });

    it('checks only unexplained clusters and exceeded counts in a partial run', () => {
        const registry = makeRegistry([makeEntry({ count: { [REVISION]: 2 } })]);
        const evaluate = (
            observations: ReturnType<typeof makeObservation>[],
            unregisteredRevisions?: string[],
        ) => KnownDifferenceLifecycle.evaluate(registry, observations, { partial: true, unregisteredRevisions });

        expect(evaluate([]).status).toBe(OperationStatus.Passed);
        expect(evaluate([makeObservation({ count: 1 })]).status).toBe(OperationStatus.Passed);
        expect(evaluate([makeObservation({ count: 3 })]).issues).toMatchObject([{ kind: RegistryIssueKind.Drift }]);
        expect(evaluate([makeObservation({ signature: 'other' })]).issues).toMatchObject([
            { kind: RegistryIssueKind.Unexplained },
        ]);

        const other = makeObservation({ corpusRevision: OTHER_REVISION });
        expect(evaluate([other]).issues).toMatchObject([
            { kind: RegistryIssueKind.Drift, observed: { [OTHER_REVISION]: 1 } },
        ]);
        expect(evaluate([other], [OTHER_REVISION]).status).toBe(OperationStatus.Passed);
        const excess = makeObservation({ observationId: 'observation-2', count: 3 });
        expect(evaluate([other, excess], [OTHER_REVISION]).status).toBe(OperationStatus.Failed);
    });

    it('groups several narrow matches of one cause in one entry', () => {
        const first = makeEntry().match as KnownDifferenceMatch;
        const second = { ...first, signature: 'remove-class', inputPattern: ':remove-class\\(' };
        const registry = makeRegistry([makeEntry({ match: [first, second], count: { [REVISION]: 2 } })]);
        const observations = [makeObservation(), makeObservation({
            observationId: 'observation-2',
            signature: 'remove-class',
            input: 'example.com##.advert:remove-class(ad)',
        })];

        const result = KnownDifferenceLifecycle.evaluate(registry, observations);

        expect(result.issues).toEqual([]);
        expect(result.explanations).toEqual({ 'observation-1': 'UBO-D001', 'observation-2': 'UBO-D001' });
    });

    it('fails when one match of a grouped entry is no longer observed', () => {
        const first = makeEntry().match as KnownDifferenceMatch;
        const second = { ...first, signature: 'remove-class', inputPattern: ':remove-class\\(' };
        const registry = makeRegistry([makeEntry({ match: [first, second] })]);

        const result = KnownDifferenceLifecycle.evaluate(registry, [makeObservation()]);

        expect(result.issues).toEqual([expect.objectContaining({
            kind: RegistryIssueKind.Stale,
            entryId: 'UBO-D001',
            message: expect.stringContaining('remove-class'),
        })]);
    });

    it('rejects empty and duplicate match lists', () => {
        const match = makeEntry().match as KnownDifferenceMatch;

        expect(() => KnownDifferenceRegistry.parse(makeRegistry([makeEntry({ match: [] })]))).toThrow();
        expect(() => KnownDifferenceRegistry.parse(makeRegistry([makeEntry({ match: [match, { ...match }] })])))
            .toThrow(/duplicate match/i);
    });

    it('validates regression test paths and test names', () => {
        const packageRoot = makePackageRoot();
        const registry = makeRegistry();

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();
        registry.entries[0].regressionTest = 'test/differential/missing.test.ts#missing';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(
            registry,
            packageRoot,
        )).toThrow(/regressionTest/i);
        registry.entries[0].regressionTest = 'test/differential/fixture.test.ts#missing test name';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(
            registry,
            packageRoot,
        )).toThrow(/test name|text/i);
    });

    it('accepts a syntax case of the catalog as the regression test', () => {
        const root = makePackageRoot();
        mkdirSync(path.join(root, 'test', 'cases', 'network'), { recursive: true });
        writeFileSync(path.join(root, 'test', 'cases', 'index.ts'), [
            "import basic from './network/basic.cases';",
            "const catalog = defineCaseCatalog({ 'network/basic': basic });\n",
        ].join('\n'));
        const source = "export default defineCases('network/basic', [{ id: 'net-basic-001' }]);\n";
        writeFileSync(path.join(root, 'test', 'cases', 'network', 'basic.cases.ts'), source);
        writeFileSync(path.join(root, 'test', 'cases', 'network', 'unused.cases.ts'), source);
        const validate = (regressionTest: string) => () => KnownDifferenceRegistryAssertions.validateReferences(
            makeRegistry([makeEntry({ regressionTest })]),
            root,
        );

        expect(validate('test/cases/network/basic.cases.ts#net-basic-001')).not.toThrow();
        expect(validate('test/cases/network/basic.cases.ts#net-basic-002')).toThrow(/no declared test/i);
        expect(validate('test/cases/network/unused.cases.ts#net-basic-001')).toThrow(/no declared test/i);
        expect(validate('test/other/basic.cases.ts#net-basic-001')).toThrow(/syntax case path/i);
    });

    it('requires a changelog pointer whose text exists', () => {
        const packageRoot = makePackageRoot();
        const entry = makeEntry({
            match: { ...makeEntry().match, aspect: AdapterAspect.Text },
            example: { input: '! example', old: 'old', new: 'new' },
            changelog: 'CHANGELOG.md#Keep raw cosmetic action representations.',
        });
        const registry = KnownDifferenceRegistry.parse({
            reference: ReferenceKind.Released,
            baseline: RegistryBaseline.V5,
            lock: 'corpus.lock.json',
            entries: [entry],
        });

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();
        registry.entries[0].changelog = 'CHANGELOG.md#A missing change.';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(
            registry,
            packageRoot,
        )).toThrow(/changelog|entry/i);
    });
});

describe('known-difference count updates', () => {
    it('rewrites only count numbers and preserves every other byte', () => {
        const source = `{
    "reference": "ubo",
    "lock": "ubo-differential.lock.json",
    "entries": [
        {
            "id": "UBO-D001",
            "match": {
                "field": "cos.style",
                "family": "elemhide",
                "signature": "remove-attr",
                "inputPattern": ":remove-attr\\\\("
            },
            "class": "adguard-specific",
            "explanation": "Keep this \\"count\\" text and spacing.",
            "references": ["https://example.com/reference"],
            "justification": "No information is lost.",
            "regressionTest": "test/differential/fixture.test.ts#keeps the action representation",
            "count": { "uassets@52470d6a": 1 },
            "owner": "test-owner",
            "review": { "before": "7.0.0" }
        }
    ]
}
`;

        const updated = KnownDifferenceRegistryCounts.rewrite(source, {
            'UBO-D001': { [REVISION]: 1 },
        });
        expect(updated).toBe(source);

        const changed = KnownDifferenceRegistryCounts.rewrite(source, {
            'UBO-D001': { [REVISION]: 42 },
        });
        expect(changed).toBe(source.replace('"uassets@52470d6a": 1', '"uassets@52470d6a": 42'));
        expect(KnownDifferenceRegistry.parse(JSON.parse(changed)).entries[0].count[REVISION]).toBe(42);
    });

    it('changes revision keys only inside the count object and never adds entries', () => {
        const registry = makeRegistry();
        const source = `${JSON.stringify(registry, null, 4)}\n`;
        const changed = KnownDifferenceRegistryCounts.rewrite(source, {
            'UBO-D001': { [OTHER_REVISION]: 3 },
        });
        const before = JSON.parse(source) as KnownDifferenceRegistryData;
        const after = KnownDifferenceRegistry.parse(JSON.parse(changed));

        expect(after.entries[0].count).toEqual({ [OTHER_REVISION]: 3 });
        expect({ ...after.entries[0], count: before.entries[0].count }).toEqual(before.entries[0]);
        expect(changed.slice(0, changed.indexOf('"count"'))).toBe(source.slice(0, source.indexOf('"count"')));
        expect(() => KnownDifferenceRegistryCounts.rewrite(source, {
            'UBO-D999': { [REVISION]: 1 },
        })).toThrow(/unknown|entry/i);
    });

    it('updates an existing registry through the explicit command', () => {
        const packageRoot = makePackageRoot();
        const registryPath = path.join(packageRoot, 'registry.json');
        const countsPath = path.join(packageRoot, 'counts.json');
        writeFileSync(registryPath, `${JSON.stringify(makeRegistry(), null, 4)}\n`);
        writeFileSync(countsPath, JSON.stringify({ 'UBO-D001': { [REVISION]: 7 } }));
        let output = '';

        expect(UpdateCountsCli.main([registryPath, countsPath], (text) => {
            output += text;
        })).toBe(0);

        expect(JSON.parse(output).status).toBe(OperationStatus.Passed);
        const registry = KnownDifferenceRegistry.parse(JSON.parse(readFileSync(registryPath, 'utf8')));
        expect(registry.entries[0].count).toEqual({ [REVISION]: 7 });
        expect(UpdateCountsCli.main([], () => undefined)).toBe(1);
    });
});
