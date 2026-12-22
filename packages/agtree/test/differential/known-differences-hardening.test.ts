import {
    mkdirSync,
    mkdtempSync,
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
    RegistryBaseline,
} from '../../scripts/differential/known-differences';

const REVISION = 'test@1';

const makeEntry = (overrides: Partial<KnownDifferenceEntry> = {}): KnownDifferenceEntry => ({
    id: 'UBO-D001',
    match: {
        field: CanonicalField.NetPattern,
        family: 'network/network',
        signature: '-a+a',
        inputPattern: '^\\|\\|example\\.',
    },
    class: DifferenceClass.NormalizationDifference,
    explanation: 'The implementations expose different raw values.',
    references: ['https://example.com/reference'],
    justification: 'The intentional representation retains all information.',
    regressionTest: 'test/differential/fixture.test.ts#keeps behavior',
    count: { [REVISION]: 1 },
    owner: 'test-owner',
    review: { before: '7.0.0' },
    ...overrides,
});

const makeRegistry = (reference = ReferenceKind.Ubo): KnownDifferenceRegistryData => ({
    reference,
    baseline: reference === ReferenceKind.Released ? RegistryBaseline.V5 : undefined,
    lock: 'test.lock.json',
    entries: [makeEntry()],
});

const directories: string[] = [];
const makeDirectory = (prefix: string): string => {
    const directory = mkdtempSync(path.join(tmpdir(), prefix));
    directories.push(directory);
    return directory;
};

const makePackageRoot = (): string => {
    const root = makeDirectory('agtree-registry-evidence-');
    mkdirSync(path.join(root, 'test', 'differential'), { recursive: true });
    writeFileSync(
        path.join(root, 'test', 'differential', 'fixture.test.ts'),
        "import { it } from 'vitest';\nit('keeps behavior', () => {});\n",
    );
    writeFileSync(path.join(root, 'package.json'), '{"name":"not-a-test"}\n');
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

/**
 * Returns the single match of the first registry entry.
 *
 * @param registry Registry with one single-match entry.
 *
 * @returns Mutable match.
 */
const matchOf = (registry: KnownDifferenceRegistryData): KnownDifferenceMatch => (
    registry.entries[0].match as KnownDifferenceMatch
);

const makeReleasedRegistry = (): KnownDifferenceRegistryData => {
    const registry = makeRegistry(ReferenceKind.Released);
    matchOf(registry).aspect = AdapterAspect.Text;
    registry.entries[0].example = { input: '! example', old: 'old', new: 'new' };
    registry.entries[0].changelog = 'CHANGELOG.md#Keep raw cosmetic action representations.';
    return registry;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('registry evidence validation', () => {
    it('requires a .test.ts file and a fragment naming a declared test', () => {
        const packageRoot = makePackageRoot();
        const registry = makeRegistry();

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();

        registry.entries[0].regressionTest = 'package.json#keeps behavior';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/\.test\.ts/i);

        registry.entries[0].regressionTest = 'test/differential/fixture.test.ts';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/fragment|test name/i);

        registry.entries[0].regressionTest = 'test/differential/fixture.test.ts#missing test';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/test name|declared test/i);

        writeFileSync(
            path.join(packageRoot, 'test', 'differential', 'comment.test.ts'),
            '// keeps behavior\nexport const value = 1;\n',
        );
        registry.entries[0].regressionTest = 'test/differential/comment.test.ts#keeps behavior';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/declared test|test name/i);
    });

    it('requires a complete changelog bullet and rejects headings and substrings', () => {
        const packageRoot = makePackageRoot();
        const registry = makeReleasedRegistry();

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();
        registry.entries[0].changelog = 'CHANGELOG.md#- Keep raw cosmetic action representations.';
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();

        for (const evidence of ['#Changelog', '6.0.0', 'Keep raw cosmetic']) {
            registry.entries[0].changelog = `CHANGELOG.md#${evidence}`;
            expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
                .toThrow(/bullet|changelog/i);
        }
    });

    it('rejects a regression-test symlink that leaves the package root', () => {
        const packageRoot = makePackageRoot();
        const outsideRoot = makeDirectory('agtree-registry-outside-');
        const outsideTest = path.join(outsideRoot, 'outside.test.ts');
        writeFileSync(outsideTest, "it('keeps behavior', () => {});\n");
        symlinkSync(outsideTest, path.join(packageRoot, 'test', 'differential', 'linked.test.ts'));
        const registry = makeRegistry();
        registry.entries[0].regressionTest = 'test/differential/linked.test.ts#keeps behavior';

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/escape|symlink/i);
    });
});

describe('registry narrowing and count hardening', () => {
    it.each([
        '.+',
        '[\\s\\S]+',
        '^[\\s\\S]+$',
    ])('rejects universal nonempty input pattern %s', (inputPattern) => {
        const registry = makeRegistry();
        matchOf(registry).inputPattern = inputPattern;

        expect(() => KnownDifferenceRegistry.parse(registry)).toThrow(/broad|universal/i);
    });

    it('keeps narrow input patterns supported', () => {
        const registry = makeRegistry();
        matchOf(registry).inputPattern = ':remove-(?:attr|class)\\(';

        expect(() => KnownDifferenceRegistry.parse(registry)).not.toThrow();
    });

    it('requires positive registry, lifecycle, and update counts', () => {
        const registry = makeRegistry();
        registry.entries[0].count[REVISION] = 0;
        expect(() => KnownDifferenceRegistry.parse(registry)).toThrow(/positive|greater than 0/i);

        const valid = makeRegistry();
        expect(() => KnownDifferenceLifecycle.evaluate(valid, [{
            observationId: 'zero-observation',
            key: 'net.pattern :: network/network :: -a+a',
            field: CanonicalField.NetPattern,
            family: 'network/network',
            signature: '-a+a',
            input: '||example.net^',
            corpusRevision: REVISION,
            count: 0,
        }])).toThrow(/positive|greater than 0/i);

        expect(() => KnownDifferenceRegistryCounts.rewrite(`${JSON.stringify(valid, null, 4)}\n`, {
            'UBO-D001': { [REVISION]: 0 },
        })).toThrow(/positive|greater than 0|invalid/i);
    });
});

describe('registry count updates', () => {
    const source = (count: string): string => (
        `{\n    "entries": [\n        {\n            "id": "UBO-D001",\n            "count": ${count},\n`
        + '            "owner":   "kept spacing"\n        }\n    ]\n}\n'
    );

    it('replaces only the number when the revision is unchanged', () => {
        expect(KnownDifferenceRegistryCounts.rewrite(source('{"test@1":   3}'), { 'UBO-D001': { 'test@1': 12 } }))
            .toBe(source('{"test@1":   12}'));
    });

    it('replaces the revision of a single-line count', () => {
        const updated = KnownDifferenceRegistryCounts.rewrite(source('{ "test@1": 3 }'), {
            'UBO-D001': { 'test@2': 4 },
        });

        expect(updated).toBe(source('{ "test@2": 4 }'));
        expect(JSON.parse(updated).entries[0].count).toEqual({ 'test@2': 4 });
    });

    it('keeps the layout of a multi-line count and appends new revisions', () => {
        const updated = KnownDifferenceRegistryCounts.rewrite(
            source('{\n                "b@1": 3,\n                "c@1": 1\n            }'),
            { 'UBO-D001': { 'a@1': 2, 'b@1': 5 } },
        );

        expect(updated).toBe(source('{\n                "b@1": 5,\n                "a@1": 2\n            }'));
    });

    it('keeps the count of the public lists', () => {
        const updated = KnownDifferenceRegistryCounts.rewrite(source('{ "test@1": 3, "lists": 7 }'), {
            'UBO-D001': { 'test@2': 4 },
        });

        expect(JSON.parse(updated).entries[0].count).toEqual({ 'test@2': 4, lists: 7 });
    });

    it('rejects an empty count object, an unknown entry, and an entry without counts', () => {
        expect(() => KnownDifferenceRegistryCounts.rewrite(source('{ "test@1": 3 }'), { 'UBO-D001': {} }))
            .toThrow(/at least one corpus revision/i);
        expect(() => KnownDifferenceRegistryCounts.rewrite(source('{ "test@1": 3 }'), { 'UBO-D002': { a: 1 } }))
            .toThrow(/unknown registry entry/i);
        expect(() => KnownDifferenceRegistryCounts.rewrite(source('3'), { 'UBO-D001': { a: 1 } }))
            .toThrow(/no count object/i);
    });
});

describe('CoreLibs match confidentiality', () => {
    it.each([
        'field',
        'family',
        'signature',
        'input',
        'inputPattern',
    ] as const)('validates private paths in match.%s', (property) => {
        const registry = makeRegistry(ReferenceKind.CoreLibs);
        matchOf(registry)[property] = '/Volumes/private/parser.js' as never;

        expect(() => KnownDifferenceRegistry.parse(registry)).toThrow(/private|path/i);
    });

    it('rejects an unquoted private diagnostic in a derived signature', () => {
        const registry = makeRegistry(ReferenceKind.CoreLibs);
        matchOf(registry).signature = 'reference-rejects(err=SyntaxError: /Volumes/private/parser.js:1:2)';

        expect(() => KnownDifferenceRegistry.parse(registry)).toThrow(/private|path/i);
    });
});
