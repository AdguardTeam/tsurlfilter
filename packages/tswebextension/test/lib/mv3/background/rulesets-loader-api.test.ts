import { createHash } from 'node:crypto';

import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import browser from 'webextension-polyfill';

import { AGTREE_VERSION } from '@adguard/agtree';
import { CSS_TOKENIZER_VERSION } from '@adguard/css-tokenizer';
import {
    type CompactRulesetContent,
    DNR_CONVERTER_VERSION,
    Filter,
    FilterConverter,
    getRulesetId,
    getRulesetPath,
    type IFilter,
    InvalidMetadataChunksError,
    type IRulesetWithSourceMap,
    isSafeRule,
    METADATA_RULESET_ID,
    MetadataRuleset,
    parseCompactRuleset,
    RulesetWithSourceMap,
} from '@adguard/dnr-converter';
import { fetchExtensionResourceText, FilterList, TSURLFILTER_VERSION } from '@adguard/tsurlfilter';

import { IdbSingleton } from '../../../../src/lib/common/idb-singleton';
import { FiltersStorage } from '../../../../src/lib/common/storage/filters';
import { TsWebExtension } from '../../../../src/lib/mv3/background/app';
import { RulesetsLoaderApi } from '../../../../src/lib/mv3/background/rulesets-loader-api';

vi.mock('@adguard/tsurlfilter', async (importOriginal) => {
    const actual = await importOriginal() as Record<string, unknown>;

    return {
        ...actual,
        fetchExtensionResourceText: vi.fn(),
    };
});

const RULESETS_STORE = 'rulesets';
const FILTERS_STORE = 'filters';
const FILTER_ID = 1;
const RULESET_ID = getRulesetId(FILTER_ID);
const LARGE_FILTER_ID = 2;
const LARGE_RULESET_ID = getRulesetId(LARGE_FILTER_ID);
const METADATA_RULESET = getRulesetId(METADATA_RULESET_ID);

/**
 * Version of the libraries that prepared a cached filter list, as stored by
 * the loader.
 */
const FILTER_LIST_VERSION = [
    TSURLFILTER_VERSION,
    AGTREE_VERSION,
    CSS_TOKENIZER_VERSION,
    DNR_CONVERTER_VERSION,
].join('/');

/**
 * Prefixes of the keys the loader writes to the rulesets store. They are
 * spelled out here on purpose: they are the persisted format.
 */
type RulesetKeyPrefix =
    | 'checksum'
    | 'metadata'
    | 'lazyMetadata'
    | 'declarativeRules'
    | 'metadataRulesCount'
    | 'filterListVersion'
    | 'sourceMapsOmitted'
    | 'sourceMapsConverterVersion'
    | 'sourceMapsChecksum'
    | 'sourceMapRaw'
    | 'rulesetHashMapRaw';

/**
 * Ruleset files served by the mocked `fetchExtensionResourceText`, by their
 * path inside the rulesets directory.
 */
const files = new Map<string, string>();

/**
 * Directory of the rulesets. Every test starts with a new one, so the static
 * in-memory caches of {@link RulesetsLoaderApi}, which are keyed by this
 * path, start empty while IndexedDB keeps its data.
 */
let rulesetsPath = '';
let rulesetsPathCounter = 0;

/**
 * Serves the same files from a new rulesets directory, as after a service
 * worker restart.
 */
const useNewRulesetsPath = (): void => {
    rulesetsPathCounter += 1;
    rulesetsPath = `rulesets-${rulesetsPathCounter}`;
};

/**
 * Returns the rules of a filter list with enough distinct rules for its
 * metadata to span several metadata rules.
 *
 * @param count Number of blocking rules.
 *
 * @returns Filter list rules.
 */
const getLargeFilterRules = (count: number): string[] => {
    return Array.from({ length: count }, (_, i) => `||example-${i}.org^`);
};

/**
 * Filter list with a `$badfilter` rule, an allowlist rule and an unsafe rule.
 */
const SMALL_FILTER_RULES = [
    '||example.org^',
    '||example.org^$badfilter',
    '@@||example.com^',
    '||example.net^$removeparam=utm_source',
];

/**
 * Returns the source filter of {@link SMALL_FILTER_RULES}.
 *
 * @returns Filter with id {@link FILTER_ID}.
 */
const createSmallFilter = (): Filter => {
    return new Filter(FILTER_ID, SMALL_FILTER_RULES.join('\n'));
};

/**
 * Converts a filter list to a ruleset file the way the rulesets build does:
 * conversion, then, when `excludeUnsafe` is set, the unsafe-rule post-pass
 * that moves unsafe rules into the metadata.
 *
 * @param filterId Filter id.
 * @param rules Filter list rules.
 * @param excludeUnsafe Whether to move unsafe rules into the metadata.
 * @param omitSourceMaps Whether to write the file without its source tables.
 *
 * @returns Content of the ruleset file.
 */
const buildRulesetFile = async (
    filterId: number,
    rules: string[],
    excludeUnsafe = false,
    omitSourceMaps = false,
): Promise<string> => {
    const [{ ruleset }] = await new FilterConverter().convert(
        [new Filter(filterId, rules.join('\n'))],
        { resourcesPath: '/war/redirects', withSourceMap: true },
    );

    const unsafeRules = excludeUnsafe
        ? (await ruleset.getDeclarativeRules()).filter((rule) => !isSafeRule(rule))
        : [];

    return ruleset.serializeCompact(unsafeRules, false, { omitSourceMaps });
};

/**
 * Serves ruleset files and a `ruleset_0` with their checksums.
 *
 * @param rulesets Ruleset file contents by ruleset id.
 *
 * @returns Checksums written to `ruleset_0`, by ruleset id.
 */
const serveRulesets = (rulesets: Record<string, string>): Record<string, string> => {
    const checksums: Record<string, string> = {};

    for (const [rulesetId, content] of Object.entries(rulesets)) {
        files.set(getRulesetPath(rulesetId), content);
        checksums[rulesetId] = createHash('md5').update(content).digest('hex');
    }

    files.set(getRulesetPath(METADATA_RULESET_ID), new MetadataRuleset(checksums).serialize());

    return checksums;
};

/**
 * Returns the content of a served ruleset file as read by the converter.
 *
 * @param rulesetId Ruleset id.
 *
 * @returns Parsed ruleset file.
 */
const readServedRuleset = (rulesetId = RULESET_ID): CompactRulesetContent => {
    return parseCompactRuleset(rulesetId, JSON.parse(files.get(getRulesetPath(rulesetId))!));
};

/**
 * Returns how many times the ruleset file was fetched from the current
 * rulesets directory.
 *
 * @param rulesetId Ruleset id.
 *
 * @returns Number of fetches.
 */
const countFetches = (rulesetId: string): number => {
    const path = getRulesetPath(rulesetId, rulesetsPath);

    return vi.mocked(fetchExtensionResourceText).mock.calls.filter(([url]) => url === path).length;
};

/**
 * Returns the key of a rulesets store entry.
 *
 * @param prefix Key prefix.
 * @param rulesetId Ruleset id.
 *
 * @returns Key.
 */
const rulesetKey = (prefix: RulesetKeyPrefix, rulesetId = RULESET_ID): string => {
    return `${prefix}_${rulesetId}`;
};

/**
 * Reads a value from a store of the tswebextension IndexedDB.
 *
 * @param store Store name.
 * @param key Key.
 *
 * @returns Stored value or `undefined`.
 */
const readIdb = async (store: string, key: string): Promise<unknown> => {
    const db = await IdbSingleton.getOpenedDb(store);

    return db.get(store, key);
};

/**
 * Writes a value to a store of the tswebextension IndexedDB.
 *
 * @param store Store name.
 * @param key Key.
 * @param value Value.
 */
const writeIdb = async (store: string, key: string, value: unknown): Promise<void> => {
    const db = await IdbSingleton.getOpenedDb(store);

    await db.put(store, value, key);
};

/**
 * Reads a rulesets store entry that the loader writes as a JSON string.
 *
 * @param prefix Key prefix.
 *
 * @returns Parsed value.
 */
const readRulesetJson = async (prefix: RulesetKeyPrefix): Promise<unknown> => {
    return JSON.parse(await readIdb(RULESETS_STORE, rulesetKey(prefix)) as string);
};

/**
 * Checks that IndexedDB holds the ruleset data and the filter list of the
 * served ruleset file.
 *
 * @param checksum Checksum of the file.
 */
const expectCachedRuleset = async (checksum: string): Promise<void> => {
    const content = readServedRuleset();

    expect(await readRulesetJson('declarativeRules')).toEqual(content.declarativeRules);
    expect(await readRulesetJson('metadata')).toEqual(content.metadata);
    expect(await readRulesetJson('lazyMetadata')).toEqual(content.lazyMetadata);
    expect(await readIdb(RULESETS_STORE, rulesetKey('metadataRulesCount'))).toBe(content.metadataRulesCount);
    expect(await readIdb(RULESETS_STORE, rulesetKey('checksum'))).toBe(checksum);
    expect(await readIdb(RULESETS_STORE, rulesetKey('filterListVersion'))).toBe(FILTER_LIST_VERSION);

    const filterList = new FilterList(content.filterContent);
    expect(await FiltersStorage.get(FILTER_ID)).toEqual({
        rawFilterList: filterList.getContent(),
        conversionData: filterList.getConversionData(),
        checksum,
    });
};

/**
 * Builds the ruleset straight from its served file, for comparison with the
 * ruleset from the loader.
 *
 * @param filter Source filter of the ruleset.
 *
 * @returns Expected ruleset.
 */
const rulesetFromFile = (filter: Filter): RulesetWithSourceMap => {
    return RulesetWithSourceMap.fromCompact(RULESET_ID, readServedRuleset(), [filter]);
};

/**
 * Checks that a ruleset from the loader behaves like the expected ruleset
 * built straight from the file.
 *
 * @param actual Ruleset from the loader.
 * @param expected Expected ruleset.
 */
const expectSameRuleset = async (
    actual: IRulesetWithSourceMap,
    expected: IRulesetWithSourceMap,
): Promise<void> => {
    expect(actual.getSafeRulesCount()).toBe(expected.getSafeRulesCount());
    expect(actual.getUnsafeRulesCount()).toBe(expected.getUnsafeRulesCount());
    expect(actual.getRegexpRulesCount()).toBe(expected.getRegexpRulesCount());
    expect(actual.getMetadataRulesCount()).toBe(expected.getMetadataRulesCount());
    expect(await actual.getUnsafeRules()).toEqual(await expected.getUnsafeRules());
    expect(actual.getBadFilterRules().map((rule) => rule.getText()))
        .toEqual(expected.getBadFilterRules().map((rule) => rule.getText()));

    const declarativeRules = await actual.getDeclarativeRules();
    expect(declarativeRules).toEqual(await expected.getDeclarativeRules());

    for (const { id } of declarativeRules) {
        // eslint-disable-next-line no-await-in-loop
        expect(await actual.getRulesById(id)).toEqual(await expected.getRulesById(id));
    }
};

/**
 * Checks that reading a ruleset failed on its metadata: the message names the
 * ruleset, asks to update the rule sets and repeats the converter's reason,
 * which is also kept as `cause`.
 *
 * @param reading Promise of the read that must fail.
 * @param rulesetId Id of the ruleset that could not be read.
 */
const expectMetadataReadError = async (reading: Promise<unknown>, rulesetId: string): Promise<void> => {
    const error = await reading.then(() => null, (e: Error) => e);

    const hint = `Rule set ${rulesetId} has invalid or unsupported metadata, update the rule sets`;

    expect(error?.cause).toBeInstanceOf(InvalidMetadataChunksError);
    expect(error?.message).toBe(`${hint}: ${(error?.cause as Error).message}`);
};

/**
 * Returns a ruleset file in the old format with one metadata rule that
 * carries the whole metadata.
 *
 * @param content Content of a ruleset in the current format.
 *
 * @returns Content of the old-format file.
 */
const toLegacyRulesetFile = (content: CompactRulesetContent): string => {
    return JSON.stringify([
        {
            id: 1,
            action: { type: 'block' },
            condition: { urlFilter: 'dummy.rule.adguard.com', resourceTypes: ['xmlhttprequest'] },
            metadata: {
                metadata: content.metadata,
                lazyMetadata: content.lazyMetadata,
                filterContent: content.filterContent,
            },
        },
        ...content.declarativeRules,
    ]);
};

beforeEach(async () => {
    vi.restoreAllMocks();
    files.clear();
    useNewRulesetsPath();

    vi.mocked(fetchExtensionResourceText).mockReset();
    vi.mocked(fetchExtensionResourceText).mockImplementation(async (url: string) => {
        // Drop the rulesets directory: the same files are served from any.
        const content = files.get(url.slice(url.indexOf('/') + 1));
        if (content === undefined) {
            throw new Error(`No file at ${url}`);
        }

        return content;
    });
    vi.spyOn(browser.runtime, 'getURL').mockImplementation((path: string) => path);

    for (const store of [RULESETS_STORE, FILTERS_STORE]) {
        // eslint-disable-next-line no-await-in-loop
        const db = await IdbSingleton.getOpenedDb(store);
        // eslint-disable-next-line no-await-in-loop
        await db.clear(store);
    }
});

describe('RulesetsLoaderApi', () => {
    describe('syncRulesetWithIdb', () => {
        it('caches a multi-chunk ruleset without its metadata rules', async () => {
            const checksums = serveRulesets({
                [RULESET_ID]: await buildRulesetFile(FILTER_ID, getLargeFilterRules(3000)),
            });
            expect(readServedRuleset().metadataRulesCount).toBeGreaterThan(1);

            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);

            await expectCachedRuleset(checksums[RULESET_ID]);
        });

        it('re-prepares the cached filter list when its library version changes', async () => {
            const checksums = serveRulesets({
                [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
            });
            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);
            // Keep the checksum but mark the cached filter list as prepared by
            // another version, as after an extension update.
            await writeIdb(RULESETS_STORE, rulesetKey('filterListVersion'), 'old-version');
            await FiltersStorage.setMultiple({
                [FILTER_ID]: {
                    rawFilterList: '||stale.example^',
                    conversionData: FilterList.createEmptyConversionData(),
                    checksum: checksums[RULESET_ID],
                },
            });
            useNewRulesetsPath();

            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);

            expect(countFetches(RULESET_ID)).toBe(1);
            await expectCachedRuleset(checksums[RULESET_ID]);
        });

        it('re-prepares a cached filter list stored without a library version', async () => {
            const checksums = serveRulesets({
                [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
            });
            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);
            const db = await IdbSingleton.getOpenedDb(RULESETS_STORE);
            await db.delete(RULESETS_STORE, rulesetKey('filterListVersion'));
            useNewRulesetsPath();

            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);

            expect(countFetches(RULESET_ID)).toBe(1);
            await expectCachedRuleset(checksums[RULESET_ID]);
        });

        it('keeps the old checksum when writing the filter data fails and syncs again later', async () => {
            await writeIdb(RULESETS_STORE, rulesetKey('checksum'), 'old-checksum');
            const checksums = serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES) });
            const loader = new RulesetsLoaderApi(rulesetsPath);
            vi.spyOn(FiltersStorage, 'setMultiple').mockRejectedValueOnce(new Error('QuotaExceededError'));

            await expect(loader.syncRulesetWithIdb(RULESET_ID)).rejects.toThrow('QuotaExceededError');

            expect(await readIdb(RULESETS_STORE, rulesetKey('checksum'))).toBe('old-checksum');
            expect(await readIdb(RULESETS_STORE, rulesetKey('metadataRulesCount'))).toBeUndefined();

            await loader.syncRulesetWithIdb(RULESET_ID);

            expect(countFetches(RULESET_ID)).toBe(2);
            await expectCachedRuleset(checksums[RULESET_ID]);
        });

        it('rejects a filter ruleset in the old format and writes nothing', async () => {
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES) });
            serveRulesets({ [RULESET_ID]: toLegacyRulesetFile(readServedRuleset()) });

            await expectMetadataReadError(
                new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID),
                RULESET_ID,
            );
            expect(await readIdb(RULESETS_STORE, rulesetKey('checksum'))).toBeUndefined();
            expect(await readIdb(RULESETS_STORE, rulesetKey('metadataRulesCount'))).toBeUndefined();
            expect(await FiltersStorage.get(FILTER_ID)).toBeUndefined();
        });

        it('rejects a ruleset_0 in the old format', async () => {
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES) });
            files.set(getRulesetPath(METADATA_RULESET_ID), JSON.stringify([{
                id: 1,
                action: { type: 'block' },
                condition: { urlFilter: 'dummy.rule.adguard.com', resourceTypes: ['xmlhttprequest'] },
                metadata: { checksums: {}, additionalProperties: {} },
            }]));

            await expectMetadataReadError(
                new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID),
                METADATA_RULESET,
            );
        });
    });

    describe('createRuleset', () => {
        it('creates a ruleset that behaves like the one built from the file', async () => {
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES, true) });
            const filter = createSmallFilter();
            const expected = rulesetFromFile(filter);

            const actual = await new RulesetsLoaderApi(rulesetsPath).createRuleset(RULESET_ID, [filter]);

            expect(expected.getUnsafeRulesCount()).toBeGreaterThan(0);
            expect(expected.getBadFilterRules()).toHaveLength(1);
            expect(actual.getMetadataRulesCount()).toBe(1);
            await expectSameRuleset(actual, expected);
        });

        it('reports the number of metadata rules of a multi-chunk ruleset', async () => {
            const rules = getLargeFilterRules(3000);
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, rules) });
            const filter = new Filter(FILTER_ID, rules.join('\n'));
            const { metadataRulesCount } = readServedRuleset();
            const expected = rulesetFromFile(filter);

            const actual = await new RulesetsLoaderApi(rulesetsPath).createRuleset(RULESET_ID, [filter]);

            expect(metadataRulesCount).toBeGreaterThan(1);
            expect(actual.getMetadataRulesCount()).toBe(metadataRulesCount);
            expect(actual.getSafeRulesCount()).toBe(rules.length);
            await expectSameRuleset(actual, expected);
        });

        it('creates a ruleset without ordinary rules', async () => {
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, ['! comment only']) });

            const ruleset = await new RulesetsLoaderApi(rulesetsPath).createRuleset(
                RULESET_ID,
                [new Filter(FILTER_ID, '! comment only')],
            );

            expect(ruleset.getMetadataRulesCount()).toBe(1);
            expect(await ruleset.getDeclarativeRules()).toEqual([]);
        });

        it('rebuilds data cached by an older version and keeps unrelated data', async () => {
            const oldFilterList = new FilterList('||old.example^');
            await writeIdb(RULESETS_STORE, rulesetKey('checksum'), 'old-checksum');
            await writeIdb(RULESETS_STORE, rulesetKey('metadata'), '{"old":true}');
            await writeIdb(RULESETS_STORE, rulesetKey('lazyMetadata'), '{"old":true}');
            await writeIdb(RULESETS_STORE, rulesetKey('declarativeRules'), '[{"id":1,"metadata":{}}]');
            await writeIdb(RULESETS_STORE, 'unrelated_key', 'unrelated value');
            await FiltersStorage.setMultiple({
                [FILTER_ID]: {
                    rawFilterList: oldFilterList.getContent(),
                    conversionData: oldFilterList.getConversionData(),
                    checksum: 'old-checksum',
                },
            });
            await writeIdb('unrelated_store', 'key', 'unrelated value');
            const checksums = serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES) });

            const ruleset = await new RulesetsLoaderApi(rulesetsPath).createRuleset(
                RULESET_ID,
                [createSmallFilter()],
            );

            expect(ruleset.getMetadataRulesCount()).toBe(readServedRuleset().metadataRulesCount);
            await expectCachedRuleset(checksums[RULESET_ID]);
            expect(await readIdb(RULESETS_STORE, 'unrelated_key')).toBe('unrelated value');
            expect(await readIdb('unrelated_store', 'key')).toBe('unrelated value');
        });

        it('creates the ruleset from IndexedDB after a service worker restart', async () => {
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES, true) });
            const filter = createSmallFilter();
            await new RulesetsLoaderApi(rulesetsPath).createRuleset(RULESET_ID, [filter]);

            useNewRulesetsPath();
            const actual = await new RulesetsLoaderApi(rulesetsPath).createRuleset(RULESET_ID, [filter]);

            expect(countFetches(RULESET_ID)).toBe(0);
            expect(actual.getMetadataRulesCount()).toBe(1);
            await expectSameRuleset(actual, rulesetFromFile(filter));
        });

        it('fails when the metadata rules count is missing', async () => {
            serveRulesets({ [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES) });
            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);
            const db = await IdbSingleton.getOpenedDb(RULESETS_STORE);
            await db.delete(RULESETS_STORE, rulesetKey('metadataRulesCount'));

            useNewRulesetsPath();

            await expect(new RulesetsLoaderApi(rulesetsPath).createRuleset(RULESET_ID, [createSmallFilter()]))
                .rejects.toThrow(
                    `Metadata rules count of rule set ${RULESET_ID} is missing in IDB, `
                    + 'the cache may be built from rule sets with metadata in an old format, update the rule sets',
                );
        });
    });
});

// Tested here because it reuses the ruleset files and IndexedDB setup above.
describe('TsWebExtension.loadStaticRulesets', () => {
    /**
     * Mocks a manifest with the metadata ruleset and the given rulesets.
     *
     * @param rulesetsIds Ids of rulesets to add to the manifest.
     */
    const mockManifest = (rulesetsIds: string[]): void => {
        vi.mocked(browser.runtime.getManifest).mockReturnValueOnce({
            manifest_version: 3,
            name: 'test',
            version: '1.0.0',
            declarative_net_request: {
                rule_resources: [METADATA_RULESET, ...rulesetsIds].map((id) => ({
                    id,
                    enabled: false,
                    path: getRulesetPath(id, rulesetsPath),
                })),
            },
        });
    };

    /**
     * Calls the private `loadStaticRulesets` with the small filter.
     *
     * @param enabledRulesetsIds Ids of rulesets enabled in the browser.
     *
     * @returns Created enabled rulesets, a loader of a single disabled
     * ruleset, and a loader of all disabled rulesets.
     */
    const loadStaticRulesets = (enabledRulesetsIds: string[]): Promise<{
        enabled: IRulesetWithSourceMap[];
        loadDisabledFilter: (filterId: number) => Promise<IRulesetWithSourceMap | undefined>;
        loadDisabled: () => Promise<IRulesetWithSourceMap[]>;
    }> => {
        // `loadStaticRulesets` is private: `configure()` would need the whole
        // MV3 runtime just to reach it.
        // eslint-disable-next-line @typescript-eslint/dot-notation
        return TsWebExtension['loadStaticRulesets'](rulesetsPath, [createSmallFilter()], enabledRulesetsIds);
    };

    it('creates only enabled rulesets and creates the disabled ones on demand', async () => {
        const largeRules = getLargeFilterRules(3000);
        serveRulesets({
            [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
            [LARGE_RULESET_ID]: await buildRulesetFile(LARGE_FILTER_ID, largeRules),
        });
        mockManifest([RULESET_ID, LARGE_RULESET_ID]);

        // Only filter 1 is enabled; the large ruleset is not created until
        // requested to keep the runtime filter list preparation off the
        // startup path.
        const { enabled, loadDisabledFilter, loadDisabled } = await loadStaticRulesets([RULESET_ID]);

        expect(enabled.map((ruleset) => ruleset.getId())).toEqual([RULESET_ID]);
        expect(countFetches(LARGE_RULESET_ID)).toBe(0);

        // Start the batch while the per-filter creation is still in flight, so
        // the test pins that both share the same pending creation.
        const perFilterPromise = loadDisabledFilter(LARGE_FILTER_ID);
        const batchPromise = loadDisabled();

        const deferredRuleset = await perFilterPromise;

        expect(deferredRuleset?.getId()).toBe(LARGE_RULESET_ID);
        expect(deferredRuleset?.getMetadataRulesCount())
            .toBe(readServedRuleset(LARGE_RULESET_ID).metadataRulesCount);
        expect(deferredRuleset?.getSafeRulesCount()).toBe(largeRules.length);
        expect(countFetches(LARGE_RULESET_ID)).toBe(1);

        // The batch reuses the per-filter promise instead of creating the
        // ruleset again.
        const deferredRulesets = await batchPromise;

        expect(deferredRulesets).toHaveLength(1);
        expect(deferredRulesets[0]).toBe(deferredRuleset);
        expect(countFetches(LARGE_RULESET_ID)).toBe(1);

        // Repeated calls share the result instead of creating rulesets again.
        expect(loadDisabled()).toBe(loadDisabled());
        expect(await loadDisabled()).toBe(deferredRulesets);

        // An enabled filter has no disabled ruleset.
        expect(await loadDisabledFilter(FILTER_ID)).toBeUndefined();
    });

    it('returns nothing when there are no disabled rulesets', async () => {
        serveRulesets({
            [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
        });
        mockManifest([RULESET_ID]);

        const { enabled, loadDisabledFilter, loadDisabled } = await loadStaticRulesets([RULESET_ID]);

        expect(enabled.map((ruleset) => ruleset.getId())).toEqual([RULESET_ID]);
        expect(await loadDisabledFilter(FILTER_ID)).toBeUndefined();
        expect(await loadDisabled()).toEqual([]);
    });

    it('skips a disabled ruleset that failed to sync and returns the rest', async () => {
        serveRulesets({
            [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
            [LARGE_RULESET_ID]: await buildRulesetFile(LARGE_FILTER_ID, getLargeFilterRules(10)),
        });
        // Replace the large ruleset with a file in the old format, which the
        // loader rejects.
        serveRulesets({
            [RULESET_ID]: files.get(getRulesetPath(RULESET_ID))!,
            [LARGE_RULESET_ID]: toLegacyRulesetFile(readServedRuleset(LARGE_RULESET_ID)),
        });
        mockManifest([RULESET_ID, LARGE_RULESET_ID]);

        // Nothing is enabled, so both rulesets are created on demand.
        const { enabled, loadDisabledFilter, loadDisabled } = await loadStaticRulesets([]);

        expect(enabled).toEqual([]);

        // The failed ruleset resolves with undefined, while the rest are
        // created.
        expect(await loadDisabledFilter(LARGE_FILTER_ID)).toBeUndefined();
        expect((await loadDisabledFilter(FILTER_ID))?.getId()).toBe(RULESET_ID);

        const deferredRulesets = await loadDisabled();

        expect(deferredRulesets.map((ruleset) => ruleset.getId())).toEqual([RULESET_ID]);
    });

    it('retries a disabled ruleset after a failed creation', async () => {
        serveRulesets({
            [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
            [LARGE_RULESET_ID]: await buildRulesetFile(LARGE_FILTER_ID, getLargeFilterRules(10)),
        });
        serveRulesets({
            [RULESET_ID]: files.get(getRulesetPath(RULESET_ID))!,
            [LARGE_RULESET_ID]: toLegacyRulesetFile(readServedRuleset(LARGE_RULESET_ID)),
        });
        mockManifest([RULESET_ID, LARGE_RULESET_ID]);

        const { loadDisabledFilter } = await loadStaticRulesets([]);

        expect(await loadDisabledFilter(LARGE_FILTER_ID)).toBeUndefined();

        // Replace the failed ruleset with a valid one and retry the same
        // filter: the failed creation must not be cached.
        serveRulesets({
            [RULESET_ID]: files.get(getRulesetPath(RULESET_ID))!,
            [LARGE_RULESET_ID]: await buildRulesetFile(LARGE_FILTER_ID, getLargeFilterRules(10)),
        });

        expect((await loadDisabledFilter(LARGE_FILTER_ID))?.getId()).toBe(LARGE_RULESET_ID);
    });

    it('creates per-filter rulesets one at a time', async () => {
        serveRulesets({
            [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES),
            [LARGE_RULESET_ID]: await buildRulesetFile(LARGE_FILTER_ID, getLargeFilterRules(10)),
        });
        mockManifest([RULESET_ID, LARGE_RULESET_ID]);

        const { loadDisabledFilter } = await loadStaticRulesets([]);
        const originalCreateRuleset = RulesetsLoaderApi.prototype.createRuleset;
        let active = 0;
        let maxActive = 0;
        const createRulesetSpy = vi.spyOn(RulesetsLoaderApi.prototype, 'createRuleset')
            .mockImplementation(function createRuleset(
                this: RulesetsLoaderApi,
                rulesetId: string,
                filterList: IFilter[],
            ) {
                active += 1;
                maxActive = Math.max(maxActive, active);

                return originalCreateRuleset.call(this, rulesetId, filterList)
                    .finally(() => {
                        active -= 1;
                    });
            });

        await Promise.all([
            loadDisabledFilter(FILTER_ID),
            loadDisabledFilter(LARGE_FILTER_ID),
        ]);

        expect(maxActive).toBe(1);
        createRulesetSpy.mockRestore();
    });

    describe('rule sets written without the source tables', () => {
        /**
         * Serves a ruleset file of the rules without the source tables, and
         * creates a lazy filter that counts its content reads.
         *
         * @param rules Rules of the filter.
         * @param excludeUnsafe Whether to move unsafe rules into the metadata.
         *
         * @returns The filter and the mock of its content reads.
         */
        const serveMapLessRuleset = async (
            rules = SMALL_FILTER_RULES,
            excludeUnsafe = false,
        ): Promise<{ filter: Filter; getContent: ReturnType<typeof vi.fn> }> => {
            serveRulesets({
                [RULESET_ID]: await buildRulesetFile(FILTER_ID, rules, excludeUnsafe, true),
            });

            const getContent = vi.fn(async () => rules.join('\n'));

            return {
                filter: new Filter(FILTER_ID, getContent),
                getContent,
            };
        };

        it('stores the marker with the cached data and no tables until a rebuild', async () => {
            serveRulesets({
                [RULESET_ID]: await buildRulesetFile(FILTER_ID, SMALL_FILTER_RULES, false, true),
            });
            const content = readServedRuleset();

            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);

            // The file carries placeholders and the marker instead of the tables.
            expect(content.sourceMapsOmitted).toBe(true);
            expect(content.lazyMetadata.sourceMapRaw).toBe('');
            expect(content.metadata.rulesetHashMapRaw).toBe('[]');
            expect(content.converterVersion).toBe(DNR_CONVERTER_VERSION);

            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsOmitted'))).toBe(true);
            // The converter version is written together with cached tables by
            // the rebuild only, never at sync time.
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsConverterVersion')))
                .toBeUndefined();
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapRaw'))).toBeUndefined();
        });

        it('does not rebuild the tables before a feature asks for them', async () => {
            const { filter, getContent } = await serveMapLessRuleset();

            const ruleset = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);

            expect(ruleset.isSourceMapsOmitted()).toBe(true);
            expect(getContent).not.toHaveBeenCalled();
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapRaw'))).toBeUndefined();
        });

        it('rebuilds the tables from the filter text on first use and caches them', async () => {
            const { filter, getContent } = await serveMapLessRuleset();
            const ruleset = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);

            const [ruleId] = (await ruleset.getDeclarativeRules()).map((rule) => rule.id);
            const sources = await ruleset.getSourceRuleIndexes(ruleId);

            expect(getContent).toHaveBeenCalled();
            expect(sources.length).toBeGreaterThan(0);

            // The source text of a matched rule is available for the log.
            const sourceRules = await ruleset.getRulesById(ruleId);
            expect(SMALL_FILTER_RULES).toContain(sourceRules[0].sourceRule);

            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapRaw')))
                .toEqual(expect.any(String));
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapRaw'))).not.toBe('');
            expect(await readIdb(RULESETS_STORE, rulesetKey('rulesetHashMapRaw'))).not.toBe('[]');
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsConverterVersion')))
                .toBe(DNR_CONVERTER_VERSION);
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsChecksum')))
                .toBe(await readIdb(RULESETS_STORE, rulesetKey('checksum')));
        });

        it('reads the cached tables instead of rebuilding after a restart', async () => {
            const { filter, getContent } = await serveMapLessRuleset();
            const first = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            const [ruleId] = (await first.getDeclarativeRules()).map((rule) => rule.id);

            await first.getSourceRuleIndexes(ruleId);
            expect(getContent).toHaveBeenCalledTimes(1);

            getContent.mockClear();
            // A new service worker: the in-memory caches are gone, IndexedDB
            // keeps the rebuilt tables. The filter keeps no content either, so
            // any rebuild would read it again.
            filter.unloadContent();
            useNewRulesetsPath();

            const second = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            const sources = await second.getSourceRuleIndexes(ruleId);

            expect(sources.length).toBeGreaterThan(0);
            expect(getContent).not.toHaveBeenCalled();
        });

        it('rebuilds when the cached tables came from another converter version', async () => {
            const { filter, getContent } = await serveMapLessRuleset();
            const first = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            const [ruleId] = (await first.getDeclarativeRules()).map((rule) => rule.id);

            await first.getSourceRuleIndexes(ruleId);
            await writeIdb(RULESETS_STORE, rulesetKey('sourceMapsConverterVersion'), 'another-converter');

            getContent.mockClear();
            filter.unloadContent();
            useNewRulesetsPath();

            const second = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            await second.getSourceRuleIndexes(ruleId);

            expect(getContent).toHaveBeenCalled();
        });

        it('rebuilds when the cached tables belong to another ruleset checksum', async () => {
            const { filter, getContent } = await serveMapLessRuleset();
            const first = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            const [ruleId] = (await first.getDeclarativeRules()).map((rule) => rule.id);

            await first.getSourceRuleIndexes(ruleId);
            await writeIdb(RULESETS_STORE, rulesetKey('sourceMapsChecksum'), 'another-checksum');

            getContent.mockClear();
            filter.unloadContent();
            useNewRulesetsPath();

            const second = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            await second.getSourceRuleIndexes(ruleId);

            expect(getContent).toHaveBeenCalled();
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsChecksum')))
                .toBe(await readIdb(RULESETS_STORE, rulesetKey('checksum')));
        });

        it('drops the cached tables when the ruleset file changes', async () => {
            const { filter } = await serveMapLessRuleset();
            const ruleset = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);
            const [ruleId] = (await ruleset.getDeclarativeRules()).map((rule) => rule.id);
            await ruleset.getSourceRuleIndexes(ruleId);

            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapRaw')))
                .toEqual(expect.any(String));

            // Another version of the same filter list, with another checksum.
            serveRulesets({
                [RULESET_ID]: await buildRulesetFile(
                    FILTER_ID,
                    [...SMALL_FILTER_RULES, '||extra.example.com^'],
                    false,
                    true,
                ),
            });
            useNewRulesetsPath();

            await new RulesetsLoaderApi(rulesetsPath).syncRulesetWithIdb(RULESET_ID);

            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapRaw'))).toBeUndefined();
            expect(await readIdb(RULESETS_STORE, rulesetKey('rulesetHashMapRaw'))).toBeUndefined();
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsChecksum'))).toBeUndefined();
            expect(await readIdb(RULESETS_STORE, rulesetKey('sourceMapsConverterVersion')))
                .toBeUndefined();
        });

        it('returns the source text of an unsafe rule stored in the metadata', async () => {
            const rules = ['||example.org^', '||unsafe.example.com^$redirect=noopjs'];
            const { filter } = await serveMapLessRuleset(rules, true);
            const ruleset = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);

            const unsafeRules = await ruleset.getUnsafeRules();
            expect(unsafeRules.length).toBeGreaterThan(0);

            const sourceRules = (await Promise.all(
                unsafeRules.map((rule) => ruleset.getRulesById(rule.id)),
            )).flat();

            expect(sourceRules.some(({ sourceRule }) => sourceRule.includes('unsafe.example.com')))
                .toBe(true);
        });

        it('lets a user $badfilter rule cancel a rule of a map-less ruleset', async () => {
            const rules = ['||target.example.com^', '||other.example.org^'];
            const { filter } = await serveMapLessRuleset(rules);
            const staticRuleset = await new RulesetsLoaderApi(rulesetsPath, '/war/redirects')
                .createRuleset(RULESET_ID, [filter]);

            const [dynamicResult] = await new FilterConverter().convert(
                [new Filter(2, '||target.example.com^$badfilter')],
                { withSourceMap: true, resourcesPath: '/war/redirects' },
            );
            const declarativeRulesToCancel = await new FilterConverter()
                .computeRulesToDisable([dynamicResult.ruleset], [staticRuleset]);

            expect(declarativeRulesToCancel).toHaveLength(1);
            expect(declarativeRulesToCancel[0].rulesetId).toBe(RULESET_ID);
            expect(declarativeRulesToCancel[0].disableRuleIds).toHaveLength(1);
        });
    });
});
