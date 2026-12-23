import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    benchmarkDatasetManifestSchema,
    DatasetBuilder,
    type DatasetRecord,
    DatasetSource,
    DatasetSourceKind,
} from '../../scripts/perf/dataset-builder';
import { DATASET_SCHEMA, RARE_THRESHOLD, SELECTION_LIMIT } from '../../scripts/perf/dataset-constants';
import { FrozenDatasetGenerator } from '../../scripts/perf/dataset-generator';
import { DatasetManifest } from '../../scripts/perf/dataset-manifest';
import {
    BENCHMARK_DATASET_FAMILIES,
    BENCHMARK_OVERLAY_FAMILIES,
    BENCHMARK_PRIMARY_FAMILIES,
    BenchmarkFamily,
} from '../../scripts/perf/families';
import { SuiteDefinitions } from '../../scripts/perf/suites';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Creates one corpus record for dataset tests.
 *
 * @param text Exact rule text.
 * @param family Consensus family.
 * @param line Source line number.
 * @param overlays Consensus overlays.
 *
 * @returns Corpus dataset record.
 */
function corpusRecord(
    text: string,
    family: BenchmarkFamily | null,
    line: number,
    overlays: BenchmarkFamily[] = [],
): DatasetRecord {
    return {
        text,
        family,
        overlays,
        source: DatasetSource.corpus(0, line),
    };
}

/**
 * Creates one generated record for dataset tests.
 *
 * @param text Exact rule text.
 * @param family Consensus family.
 * @param line Source line number.
 *
 * @returns Generated dataset record.
 */
function generatedRecord(text: string, family: BenchmarkFamily, line: number): DatasetRecord {
    return {
        text,
        family,
        overlays: [],
        source: DatasetSource.generated(0, line),
    };
}

describe('frozen dataset selection', () => {
    it('uses the prototype FNV-1a hash and deterministic text tie-breaking', () => {
        expect(DatasetBuilder.fnv1a('20261211', BenchmarkFamily.Comment, '! a')).toBe(0xEA9F5393);
        expect(DatasetBuilder.fnv1a('20261211', BenchmarkFamily.Comment, '! b')).toBe(0xEB9F5526);
        expect(DatasetBuilder.fnv1a('20261211', BenchmarkFamily.NetworkPlain, '||example.com^'))
            .toBe(0x30B46878);

        const built = DatasetBuilder.build({
            real: [
                corpusRecord('! c', BenchmarkFamily.Comment, 1),
                corpusRecord('! a', BenchmarkFamily.Comment, 2),
                corpusRecord('! b', BenchmarkFamily.Comment, 3),
                corpusRecord('! b', BenchmarkFamily.Comment, 4),
            ],
            synthetic: [],
            families: [BenchmarkFamily.Comment],
            seed: '20261211',
            cap: 2,
        });
        const dataset = built.datasets[BenchmarkFamily.Comment];

        expect(dataset.records.map((record) => record.text)).toEqual(['! a', '! b']);
        expect(dataset.entry).toMatchObject({
            population: 4,
            unique: 3,
            selected: 2,
            bytes: 8,
            rare: true,
            supplemented: 0,
        });
        expect(dataset.entry.sha256).toBe(createHash('sha256').update('! a\n! b\n').digest('hex'));
    });

    it('supplements only rare families and never duplicates corpus text', () => {
        const built = DatasetBuilder.build({
            real: [corpusRecord('! real', BenchmarkFamily.Comment, 1)],
            synthetic: [
                generatedRecord('! real', BenchmarkFamily.Comment, 1),
                generatedRecord('! synthetic', BenchmarkFamily.Comment, 2),
                generatedRecord('||example.com^', BenchmarkFamily.NetworkPlain, 3),
            ],
            families: [BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain],
            seed: '20261211',
            cap: 2000,
        });

        expect(built.datasets[BenchmarkFamily.Comment].entry).toMatchObject({
            population: 1,
            unique: 1,
            selected: 2,
            rare: true,
            syntheticPopulation: 2,
            syntheticUnique: 1,
            supplemented: 1,
        });
        expect(built.datasets[BenchmarkFamily.Comment].records.map((record) => record.text).sort())
            .toEqual(['! real', '! synthetic']);
        expect(built.datasets[BenchmarkFamily.NetworkPlain].entry).toMatchObject({
            population: 0,
            unique: 0,
            selected: 1,
            rare: true,
            supplemented: 1,
        });
        expect(DatasetSource.parse(built.datasets[BenchmarkFamily.NetworkPlain].records[0].source).kind)
            .toBe(DatasetSourceKind.Generated);
    });

    it('keeps disputed lines out of every family dataset', () => {
        const built = DatasetBuilder.build({
            real: [
                corpusRecord(' disputed ', null, 1),
                corpusRecord(' disputed ', null, 2),
                corpusRecord('! real', BenchmarkFamily.Comment, 3),
            ],
            synthetic: [],
            families: BENCHMARK_DATASET_FAMILIES,
            seed: '20261211',
            cap: 2000,
        });

        expect(built.disputed).toEqual({ population: 2, unique: 1 });
        expect(Object.values(built.datasets).flatMap((dataset) => dataset.records))
            .toHaveLength(1);
        expect(built.datasets[BenchmarkFamily.Comment].records[0].text).toBe('! real');
    });

    it('creates every requested family, including empty real families', () => {
        const built = DatasetBuilder.build({
            real: [],
            synthetic: [],
            families: BENCHMARK_DATASET_FAMILIES,
            seed: '20261211',
            cap: 2000,
        });

        expect(Object.keys(built.datasets)).toHaveLength(47);
        expect(built.datasets[BenchmarkFamily.ConfigComment].entry).toMatchObject({
            population: 0,
            unique: 0,
            selected: 0,
            bytes: 0,
            rare: true,
            availability: 'expected-unavailable',
        });
        expect(built.datasets[BenchmarkFamily.ConfigComment].entry.sha256)
            .toBe(createHash('sha256').update('').digest('hex'));
    });

    it('marks a non-empty config-comment population as available', () => {
        const built = DatasetBuilder.build({
            real: [corpusRecord('! aglint-disable', BenchmarkFamily.ConfigComment, 1)],
            synthetic: [],
            families: [BenchmarkFamily.ConfigComment],
            seed: '20261211',
            cap: 2000,
        });

        expect(built.datasets[BenchmarkFamily.ConfigComment].entry).toMatchObject({
            population: 1,
            selected: 1,
            availability: 'available',
        });
    });
});

describe('compact source references', () => {
    it('retains non-negative file indices and positive safe line numbers', () => {
        expect(DatasetSource.schema.safeParse('c:0:1').success).toBe(true);
        expect(DatasetSource.schema.safeParse('g:2:3').success).toBe(true);
        expect(DatasetSource.parse('c:0:1')).toEqual({ kind: DatasetSourceKind.Corpus, file: 0, line: 1 });
        expect(DatasetSource.parse('g:2:3')).toEqual({ kind: DatasetSourceKind.Generated, document: 2, line: 3 });

        for (const source of ['c:0:0', 'g:0:0', 'c:-1:1', 'c:0:1:2', 'c:9007199254740992:1']) {
            expect(DatasetSource.schema.safeParse(source).success).toBe(false);
            expect(() => DatasetSource.parse(source)).toThrow(/invalid compact dataset source/i);
        }
    });
});

describe('condition overlay semantics', () => {
    it.each([
        BenchmarkFamily.Comment,
        BenchmarkFamily.Metadata,
        BenchmarkFamily.ConfigComment,
        BenchmarkFamily.Hint,
        BenchmarkFamily.Preprocessor,
        BenchmarkFamily.Agent,
        BenchmarkFamily.Empty,
    ])('excludes non-rule family %s from ov.in-condition', (family) => {
        expect(FrozenDatasetGenerator.hasConditionOverlay(family, true)).toBe(false);
        expect(FrozenDatasetGenerator.hasConditionOverlay(family, false)).toBe(false);
    });

    it.each([
        BenchmarkFamily.NetworkPlain,
        BenchmarkFamily.CosmeticElementHidingGeneric,
        BenchmarkFamily.ScriptletAdg,
    ])('includes rule family %s only inside a condition', (family) => {
        expect(FrozenDatasetGenerator.hasConditionOverlay(family, true)).toBe(true);
        expect(FrozenDatasetGenerator.hasConditionOverlay(family, false)).toBe(false);
    });
});

describe('complete-list suite overlap', () => {
    it('refuses list 14 with any split annoyance list', () => {
        expect(() => SuiteDefinitions.assertNoOverlap([14, 18])).toThrow(/14.*18/);
        expect(() => SuiteDefinitions.assertNoOverlap([14, 19])).toThrow(/14.*19/);
        expect(() => SuiteDefinitions.assertNoOverlap([14, 21])).toThrow(/14.*21/);
        expect(() => SuiteDefinitions.assertNoOverlap([14, 22])).toThrow(/14.*22/);
        expect(() => SuiteDefinitions.assertNoOverlap([14, 17])).not.toThrow();
        expect(() => SuiteDefinitions.assertNoOverlap([18, 19, 21, 22])).not.toThrow();
    });

    it('keeps the prototype targets explicit while excluding overlapping list 14', () => {
        expect(SuiteDefinitions.small).toHaveLength(6);
        expect(SuiteDefinitions.standard).toHaveLength(14);
        expect(SuiteDefinitions.comprehensive).toHaveLength(45);
        expect(SuiteDefinitions.standard).not.toContain('ag-windows/Annoyances');
        expect(SuiteDefinitions.comprehensive).not.toContain('ag-windows/Annoyances');
        expect(SuiteDefinitions.comprehensive).toEqual(expect.arrayContaining([
            'ag-windows/Cookies',
            'ag-windows/Popups',
            'ag-windows/AnnoyancesOther',
            'ag-windows/Widgets',
        ]));
        expect(BENCHMARK_PRIMARY_FAMILIES).toHaveLength(26);
        expect(BENCHMARK_OVERLAY_FAMILIES).toHaveLength(21);
        expect(BENCHMARK_PRIMARY_FAMILIES).not.toContain(BenchmarkFamily.NetworkDomains10);
    });
});

/**
 * Checks values as well as keys for accidental filter-list content.
 *
 * @param value Parsed JSON value.
 */
function expectNoFilterSyntax(value: unknown): void {
    if (typeof value === 'string') {
        expect(value).not.toMatch(/(?:^|\s)(?:@@|\|\|)|##|#%#|#\$#|\$domain=|\$replace=/);
        expect(value).not.toMatch(/^!\s*(?:Title|Description|Version):/);
    } else if (Array.isArray(value)) {
        for (const item of value) {
            expectNoFilterSyntax(item);
        }
    } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
            expectNoFilterSyntax(key);
            expectNoFilterSyntax(item);
        }
    }
}

describe('committed frozen manifest', () => {
    it('pins exact taxonomy, corpus, suite, and exclusion metadata', () => {
        const manifestPath = path.join(PACKAGE_ROOT, 'test', 'benchmarks', 'datasets.manifest.json');
        const serialized = readFileSync(manifestPath, 'utf8');
        const manifest = benchmarkDatasetManifestSchema.parse(JSON.parse(serialized));

        expect(DatasetManifest.stringify(manifest)).toBe(serialized);
        expect(createHash('sha256').update(serialized).digest('hex'))
            .toBe('7e7d8fa4b299911ef147219736e038ccc37ebd4e6dec8a1c1a4024e0b9ee2fc7');
        expect(manifest.schema).toBe(DATASET_SCHEMA);
        expect(manifest.cap).toBe(SELECTION_LIMIT);
        expect(manifest.rareThreshold).toBe(RARE_THRESHOLD);
        expect(Object.keys(manifest.datasets)).toHaveLength(47);
        expect(manifest.classification).toMatchObject({
            population: 1_302_713,
            disputed: 274,
            disputedUnique: 242,
            overlayDisputed: 697,
            uboTieRecords: 64_655,
            uboTieScope: 'benchmark-corpus-intersection',
        });
        expect(manifest).not.toHaveProperty('disputed');
        expect(manifest.corpus.sha256).toBe('e2b34a33f68655e82a18c8b674300a3a3dc7329a1f3aa6d0c6e0e95f2196cd93');
        expect(manifest.generated.sha256).toBe('86e5c399944f1ff0986da8e7c627a68c9525f8d2490c90e199e92cc87a09c646');
        expect(manifest.suites.small).toMatchObject({
            lines: 43_194,
            bytes: 2_372_233,
            sha256: '62cf18b8468f7bfb58b27779886a6214fda64ce549584db1160042f9e0ca7d28',
        });
        expect(manifest.suites.standard).toMatchObject({
            lines: 585_004,
            bytes: 25_990_061,
            sha256: '8b39b98336740524cf166f4ea76c04b4f58429ef1f32602bd6335a173d50dc33',
        });
        expect(manifest.suites.comprehensive).toMatchObject({
            lines: 1_302_713,
            bytes: 53_707_057,
            sha256: 'e2b34a33f68655e82a18c8b674300a3a3dc7329a1f3aa6d0c6e0e95f2196cd93',
        });
        expect(manifest.suites.small.lists).toHaveLength(6);
        expect(manifest.suites.standard.lists).toHaveLength(14);
        expect(manifest.suites.comprehensive.lists).toHaveLength(45);
    });

    it('enforces disputed counts and availability derived from empty populations', () => {
        const manifestPath = path.join(PACKAGE_ROOT, 'test', 'benchmarks', 'datasets.manifest.json');
        const manifest = benchmarkDatasetManifestSchema.parse(JSON.parse(readFileSync(manifestPath, 'utf8')));
        manifest.classification.disputedUnique = manifest.classification.disputed + 1;
        expect(() => benchmarkDatasetManifestSchema.parse(manifest)).toThrow(/disputedUnique/i);

        manifest.classification.disputedUnique = manifest.classification.disputed;
        manifest.datasets[BenchmarkFamily.ConfigComment].population = 1;
        expect(() => benchmarkDatasetManifestSchema.parse(manifest)).toThrow(/availability/i);
    });

    it('marks config-comment expected-unavailable and uses compact content-free references', () => {
        const manifestPath = path.join(PACKAGE_ROOT, 'test', 'benchmarks', 'datasets.manifest.json');
        const serialized = readFileSync(manifestPath, 'utf8');
        const manifest = benchmarkDatasetManifestSchema.parse(JSON.parse(serialized));

        expect(manifest.datasets[BenchmarkFamily.ConfigComment]).toMatchObject({
            selected: 0,
            availability: 'expected-unavailable',
        });
        for (const [family, dataset] of Object.entries(manifest.datasets)) {
            if (family !== BenchmarkFamily.ConfigComment) {
                expect(dataset.availability).toBe('available');
            }
            for (const source of dataset.sources) {
                expect(source).toMatch(/^[cg]:\d+:\d+$/);
            }
        }
        expect(manifest.generated.documents.every((document) => (
            document.provenance.source && document.provenance.generator && document.provenance.seed
        ))).toBe(true);
        expect(Buffer.byteLength(serialized)).toBeLessThan(3_000_000);
    });

    it('contains no filter syntax in keys or values', () => {
        const manifestPath = path.join(PACKAGE_ROOT, 'test', 'benchmarks', 'datasets.manifest.json');
        const serialized = readFileSync(manifestPath, 'utf8');
        const manifest = JSON.parse(serialized) as unknown;

        expect(serialized).not.toMatch(/"text"\s*:/);
        expect(serialized).not.toMatch(/"rules"\s*:/);
        expectNoFilterSyntax(manifest);
    });
});
