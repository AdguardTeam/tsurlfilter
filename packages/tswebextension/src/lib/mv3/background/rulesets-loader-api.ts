import { type IDBPDatabase } from 'idb';
import browser from 'webextension-polyfill';

import { AGTREE_VERSION } from '@adguard/agtree';
import { CSS_TOKENIZER_VERSION } from '@adguard/css-tokenizer';
import {
    DNR_CONVERTER_VERSION,
    extractRulesetId,
    getRulesetId,
    getRulesetPath,
    type IFilter,
    InvalidMetadataChunksError,
    type IRulesetWithSourceMap,
    METADATA_RULESET_ID,
    MetadataRuleset,
    parseCompactRuleset,
    RulesetWithSourceMap,
    type SerializedSourceMaps,
    type SourceMapsOptions,
} from '@adguard/dnr-converter';
import { fetchExtensionResourceText, FilterList, TSURLFILTER_VERSION } from '@adguard/tsurlfilter';

import { IdbSingleton } from '../../common/idb-singleton';
import { FiltersStorage } from '../../common/storage/filters';
import { logger } from '../../common/utils/logger';

/**
 * RulesetsLoaderApi is responsible for creating {@link IRulesetWithSourceMap} instances
 * from provided rule set IDs and paths.
 * It supports lazy loading, meaning the rule set contents are loaded only upon request.
 * This class implements a two-layer caching strategy to optimize performance:
 * ## Caching Architecture:
 * 1. **IDB (IndexedDB) Cache**: Persistent storage that survives service worker restarts
 *    - Stores checksums, metadata, lazy metadata, declarative rules, the
 *      number of metadata rules of each rule set file and the version of the
 *      libraries that prepared the cached filter list
 *    - Keys format: `<prefix>_<rulesetId>` (e.g., `checksum_ruleset_123`).
 *    - Nothing clears it; entries are overwritten when the checksum of the
 *      rule set file or the version of the libraries that prepared the cached
 *      filter list changes, e.g. after an extension update.
 *
 * 2. **In-Memory Cache**: Fast access layer for frequently accessed data within a session
 *    - `idbChecksumsCache`: Caches checksums from IDB with composite keys `<rulesetsPath>_<rulesetId>`
 *    - `idbFilterListVersionsCache`: Caches the versions of the libraries that
 *      prepared the cached filter lists with the same composite keys
 *    - `rulesetsCache`: Caches fully created IRulesetWithSourceMap instances
 *    - `metadataRulesetsCache`: Caches metadata rule sets by path
 *    - It is empty after every service worker restart.
 *
 * ## Cache Synchronization:
 * The source of truth for data freshness is the checksum of the rule set file
 * stored in the metadata rule set (`ruleset_0`) together with the version of
 * the libraries that prepared the cached filter list.
 * When the checksum in IDB differs, or the cached filter list was prepared by
 * another version of the libraries, the rule set file is read again: the
 * preprocessed filter list is written to {@link FiltersStorage} first, then the
 * rule set data together with the new checksum and filter list version in one
 * IDB transaction. If any step fails, the `rulesets` store keeps the previous
 * checksum (the `filters` store may already hold the new filter list) and the
 * next start syncs again.
 *
 * The main functionalities include:
 * - Initializing the rule sets loader to prepare it for fetching rule sets.
 * - Fetching checksums of rule sets from disk.
 * - Synchronizing rule sets with IDB when checksums change.
 * - Creating new {@link IRulesetWithSourceMap} instances with lazy loading capabilities.
 *
 * @example
 * ```typescript
 * const loader = new RulesetsLoaderApi('/path/to/rulesets');
 * const ruleset = await loader.createRuleset('ruleset_123', filters);
 * ```
 */
export class RulesetsLoaderApi {
    /**
     * Database store name.
     */
    private static readonly DB_STORE_NAME = 'rulesets';

    /**
     * Combiner for key prefix and rule set id.
     */
    private static readonly KEY_COMBINER = '_';

    /**
     * Prefix for checksum key.
     */
    private static readonly KEY_PREFIX_CHECKSUM = 'checksum';

    /**
     * Prefix for metadata rule set key.
     */
    private static readonly KEY_PREFIX_RULESET_METADATA = 'metadata';

    /**
     * Prefix for lazy metadata rule set key.
     */
    private static readonly KEY_PREFIX_RULESET_LAZY_METADATA = 'lazyMetadata';

    /**
     * Prefix for declarative rules key.
     */
    private static readonly KEY_PREFIX_RULESET_DECLARATIVE_RULES = 'declarativeRules';

    /**
     * Prefix for the key of the number of metadata rules in the rule set file.
     */
    private static readonly KEY_PREFIX_METADATA_RULES_COUNT = 'metadataRulesCount';

    /**
     * Prefix for the key of the version of the libraries that prepared the
     * cached filter list.
     */
    private static readonly KEY_PREFIX_FILTER_LIST_VERSION = 'filterListVersion';

    /**
     * Prefix for the key of the flag telling that the rule set file was written
     * without the source map and the rules hash map.
     */
    private static readonly KEY_PREFIX_SOURCE_MAPS_OMITTED = 'sourceMapsOmitted';

    /**
     * Prefix for the key of the converter version that wrote the rule set file.
     */
    private static readonly KEY_PREFIX_SOURCE_MAPS_CONVERTER_VERSION = 'sourceMapsConverterVersion';

    /**
     * Prefix for the key of the checksum of the rule set file the rebuilt
     * source tables belong to.
     */
    private static readonly KEY_PREFIX_SOURCE_MAPS_CHECKSUM = 'sourceMapsChecksum';

    /**
     * Prefix for the key of the rebuilt source map of a rule set that was
     * written without it.
     */
    private static readonly KEY_PREFIX_SOURCE_MAP_RAW = 'sourceMapRaw';

    /**
     * Prefix for the key of the rebuilt rules hash map of a rule set that was
     * written without it.
     */
    private static readonly KEY_PREFIX_RULESET_HASH_MAP_RAW = 'rulesetHashMapRaw';

    /**
     * Version of the libraries that prepare cached filter lists. When it
     * differs from the stored one, the filter list is prepared again even if
     * the rule set file did not change, because the conversion output and the
     * source tables rebuilt from it may differ between library releases.
     */
    private static readonly FILTER_LIST_VERSION = [
        TSURLFILTER_VERSION,
        AGTREE_VERSION,
        CSS_TOKENIZER_VERSION,
        DNR_CONVERTER_VERSION,
    ].join('/');

    /**
     * Cache of metadata rule sets.
     */
    private static metadataRulesetsCache: Record<string, MetadataRuleset> = {};

    /**
     * Cache for already created rulesets. Needed to avoid multiple loading
     * of the same ruleset.
     */
    private static rulesetsCache: Map<string, IRulesetWithSourceMap>;

    /**
     * Path to rule sets cache directory to invalidate it when path changes.
     */
    private static rulesetsCachePath: string;

    /**
     * Path to rule sets directory.
     */
    private rulesetsPath: string;

    /**
     * Path to web-accessible resources used at build time. A rule set that was
     * written without the source tables is reconverted with it, so redirect
     * rules convert the same way and their ids match the rule set.
     */
    private resourcesPath: string | undefined;

    /**
     * Indicates whether the rule sets loader is initialized.
     */
    private isInitialized: boolean;

    /**
     * Promise that resolves when the initialization is complete.
     * This helps prevent multiple fetches by ensuring {@link RulesetsLoaderApi.initialize}
     * is only called once, even if invoked multiple times in quick succession.
     */
    private initializerPromise: Promise<void> | undefined;

    /**
     * Cache of checksums retrieved from IDB to avoid repeated database queries.
     * Key format: `<rulesetsPath>_<rulesetId>` (e.g., `/path/to/rules_123`)
     * Only stores actual checksum values found in IDB, never undefined.
     * This cache is shared across all instances of the class.
     */
    private static idbChecksumsCache = new Map<string, string>();

    /**
     * Cache of versions of the libraries that prepared the cached filter
     * lists, retrieved from IDB to avoid repeated database queries.
     * Key format: `<rulesetsPath>_<rulesetId>`.
     * This cache is shared across all instances of the class.
     */
    private static idbFilterListVersionsCache = new Map<string, string>();

    /**
     * Race condition lock map per rulesetId.
     * Made static to prevent concurrent syncs across different instances.
     */
    private static syncLocks = new Map<string, Promise<void>>();

    /**
     * Creates new {@link RulesetsLoaderApi}.
     *
     * @param rulesetsPath Path to rule sets directory.
     * @param resourcesPath Path to web-accessible resources used at build time,
     * needed to rebuild the source tables of a rule set written without them.
     */
    constructor(rulesetsPath: string, resourcesPath?: string) {
        this.rulesetsPath = rulesetsPath;
        this.resourcesPath = resourcesPath;
        this.isInitialized = false;

        if (RulesetsLoaderApi.rulesetsCachePath !== rulesetsPath) {
            RulesetsLoaderApi.rulesetsCachePath = rulesetsPath;
            RulesetsLoaderApi.rulesetsCache = new Map();
        }
    }

    /**
     * Returns key with prefix.
     * Key format: <prefix>_<rulesetId>, e.g. `metadata_ruleset_123`.
     *
     * @param keyPrefix Key prefix.
     * @param rulesetId Rule set id.
     *
     * @returns Key with prefix.
     */
    private static getKey(keyPrefix: string, rulesetId: number | string): string {
        return `${keyPrefix}${RulesetsLoaderApi.KEY_COMBINER}${rulesetId}`;
    }

    /**
     * Parses a rule set file and rethrows the error of a file whose metadata
     * cannot be read, e.g. written by `@adguard/dnr-converter` 1.x, with the
     * rule set id, a hint to update the rule sets and the reason. The reason
     * is repeated in the message because the logger does not print `cause`.
     *
     * @param rulesetId Rule set id.
     * @param parse Parses the rule set file.
     *
     * @returns Result of `parse`.
     *
     * @throws Error with {@link InvalidMetadataChunksError} as `cause` if the
     * metadata of the file cannot be read, or the error of `parse` as is.
     */
    private static parseRulesetFile<T>(rulesetId: string, parse: () => T): T {
        try {
            return parse();
        } catch (e) {
            if (e instanceof InvalidMetadataChunksError) {
                const hint = `Rule set ${rulesetId} has invalid or unsupported metadata, update the rule sets`;

                throw new Error(`${hint}: ${e.message}`, { cause: e });
            }

            throw e;
        }
    }

    /**
     * Returns opened database.
     *
     * @param store Database store name.
     *
     * @returns Promise, resolved with opened database.
     */
    private static async getOpenedDb(store: string): Promise<IDBPDatabase> {
        return IdbSingleton.getOpenedDb(store, () => {
            RulesetsLoaderApi.idbChecksumsCache.clear();
            RulesetsLoaderApi.idbFilterListVersionsCache.clear();
        });
    }

    /**
     * Gets the value from the IDB database.
     *
     * @param key The key to look up.
     *
     * @returns The value associated with the key, or undefined if the key is not found.
     */
    private static async getValueFromIdb(key: string): Promise<any | undefined> {
        const db = await RulesetsLoaderApi.getOpenedDb(RulesetsLoaderApi.DB_STORE_NAME);
        const tx = db.transaction(RulesetsLoaderApi.DB_STORE_NAME, 'readonly');
        const store = tx.objectStore(RulesetsLoaderApi.DB_STORE_NAME);

        const value = await store.get(key);

        await tx.done;

        return value;
    }

    /**
     * Gets the checksums of the rule sets.
     *
     * @param rulesetId Rule set id.
     *
     * @returns Checksums of the rule sets.
     *
     * @throws If the rule sets loader is not initialized or the checksum for the specified rule set is not found.
     */
    private async getChecksum(rulesetId: string | number): Promise<string | undefined> {
        if (!this.isInitialized) {
            await this.initialize();
        }

        const rulesetIdWithPrefix = getRulesetId(rulesetId);

        return RulesetsLoaderApi.metadataRulesetsCache[this.rulesetsPath]?.getChecksum(rulesetIdWithPrefix);
    }

    /**
     * Initializes the rule sets loader.
     * It loads the metadata ruleset which contains checksums and other metadata
     * needed for rule set management and caching.
     *
     * @throws Error if the metadata ruleset file is not found or its content is invalid.
     */
    private async initialize(): Promise<void> {
        if (this.isInitialized) {
            return;
        }

        if (this.initializerPromise) {
            await this.initializerPromise;
            return;
        }

        const initialize = async (): Promise<void> => {
            try {
                if (!RulesetsLoaderApi.metadataRulesetsCache[this.rulesetsPath]) {
                    const metadataRulesetPath = getRulesetPath(METADATA_RULESET_ID, this.rulesetsPath);
                    const rawMetadataRuleset = await fetchExtensionResourceText(
                        browser.runtime.getURL(metadataRulesetPath),
                    );
                    const metadataRuleset = RulesetsLoaderApi.parseRulesetFile(
                        getRulesetId(METADATA_RULESET_ID),
                        () => MetadataRuleset.deserialize(rawMetadataRuleset),
                    );
                    RulesetsLoaderApi.metadataRulesetsCache[this.rulesetsPath] = metadataRuleset;
                }

                this.isInitialized = true;
                this.initializerPromise = undefined;
            } catch (error) {
                logger.error('[tsweb.RulesetsLoaderApi.initialize]: failed to initialize. Got error: ', error);
                throw error;
            }
        };

        this.initializerPromise = initialize();

        await this.initializerPromise;
    }

    /**
     * Synchronizes the rule set with the IDB database.
     * This method ensures that the rule set is up-to-date in the IDB database.
     * If the rule set is not found in the IDB database, it will be added.
     * If the rule set is found but its checksum or the version of the
     * libraries that prepared its cached filter list does not match, it will
     * be updated.
     *
     * @param rulesetId Rule set id.
     */
    public async syncRulesetWithIdb(rulesetId: string): Promise<void> {
        // Use a per-ruleset lock to avoid parallel syncs
        const existingLock = RulesetsLoaderApi.syncLocks.get(rulesetId);
        if (existingLock) {
            await existingLock;
            return;
        }

        const syncPromise = (async (): Promise<void> => {
            try {
                if (!this.isInitialized) {
                    await this.initialize();
                }

                const checksum = await this.getChecksum(rulesetId);
                if (!checksum) {
                    logger.error(`[tsweb.RulesetsLoaderApi.syncRulesetWithIdb]: Failed to get checksum for rule set: ${rulesetId}`);
                    return;
                }

                let idbChecksum: string | undefined;
                let idbFilterListVersion: string | undefined;

                const cacheKey = `${this.rulesetsPath}_${rulesetId}`;

                // Check cache first
                if (RulesetsLoaderApi.idbChecksumsCache.has(cacheKey)) {
                    idbChecksum = RulesetsLoaderApi.idbChecksumsCache.get(cacheKey);
                } else {
                    // Not in cache - go to database
                    idbChecksum = await RulesetsLoaderApi.getValueFromIdb(
                        RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_CHECKSUM, rulesetId),
                    );
                    // Only cache if we found a value to avoid storing undefined
                    if (idbChecksum) {
                        RulesetsLoaderApi.idbChecksumsCache.set(cacheKey, idbChecksum);
                    }
                }

                if (RulesetsLoaderApi.idbFilterListVersionsCache.has(cacheKey)) {
                    idbFilterListVersion = RulesetsLoaderApi.idbFilterListVersionsCache.get(cacheKey);
                } else {
                    idbFilterListVersion = await RulesetsLoaderApi.getValueFromIdb(
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_FILTER_LIST_VERSION,
                            rulesetId,
                        ),
                    );
                    if (idbFilterListVersion) {
                        RulesetsLoaderApi.idbFilterListVersionsCache.set(cacheKey, idbFilterListVersion);
                    }
                }

                const isFilterListVersionOutdated = idbFilterListVersion
                    !== RulesetsLoaderApi.FILTER_LIST_VERSION;

                if (idbChecksum === checksum && !isFilterListVersionOutdated) {
                    return;
                }

                const rulesetIdNumber = extractRulesetId(rulesetId);
                if (!rulesetIdNumber) {
                    throw new Error(`Invalid rule set id: ${rulesetId}`);
                }

                logger.info(`[tsweb.RulesetsLoaderApi.syncRulesetWithIdb]: Syncing rule set with IDB: ${rulesetId} (previous checksum: ${idbChecksum}, current checksum: ${checksum}, previous filter list version: ${idbFilterListVersion}, current filter list version: ${RulesetsLoaderApi.FILTER_LIST_VERSION})`);

                const rulesetPath = getRulesetPath(rulesetId, this.rulesetsPath);
                const rawRuleset = await fetchExtensionResourceText(browser.runtime.getURL(rulesetPath));

                const {
                    metadata,
                    lazyMetadata,
                    filterContent,
                    declarativeRules,
                    metadataRulesCount,
                    sourceMapsOmitted,
                } = RulesetsLoaderApi.parseRulesetFile(
                    rulesetId,
                    () => parseCompactRuleset(rulesetId, JSON.parse(rawRuleset)),
                );

                // TODO: AG-53262 — Measure cold start time after migration
                // from rawFilterList+conversionData → filterContent.
                // FilterList.prepare() now runs at runtime (was build-time).
                // Could add ~100-200ms per 100k+ line filter on first start.
                const filterList = new FilterList(filterContent);

                // The preprocessed filter list is written before the rule set
                // data, its checksum and its filter list version, so a failure
                // at any step leaves the previous checksum in the rulesets
                // store and the next start syncs again.
                await FiltersStorage.setMultiple({
                    [rulesetIdNumber]: {
                        rawFilterList: filterList.getContent(),
                        conversionData: filterList.getConversionData(),
                        checksum,
                    },
                });

                const db = await RulesetsLoaderApi.getOpenedDb(RulesetsLoaderApi.DB_STORE_NAME);
                const tx = db.transaction(RulesetsLoaderApi.DB_STORE_NAME, 'readwrite');
                const store = tx.objectStore(RulesetsLoaderApi.DB_STORE_NAME);

                const puts = [
                    store.put(
                        JSON.stringify(metadata),
                        RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_METADATA, rulesetId),
                    ),
                    store.put(
                        JSON.stringify(lazyMetadata),
                        RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_LAZY_METADATA, rulesetId),
                    ),
                    store.put(
                        JSON.stringify(declarativeRules),
                        RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_DECLARATIVE_RULES, rulesetId),
                    ),
                    store.put(
                        metadataRulesCount,
                        RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_METADATA_RULES_COUNT, rulesetId),
                    ),
                    store.put(
                        checksum,
                        RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_CHECKSUM, rulesetId),
                    ),
                    store.put(
                        RulesetsLoaderApi.FILTER_LIST_VERSION,
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_FILTER_LIST_VERSION,
                            rulesetId,
                        ),
                    ),
                    store.put(
                        sourceMapsOmitted === true,
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_OMITTED,
                            rulesetId,
                        ),
                    ),
                    // The cached tables, their converter version and the
                    // checksum they belong to are all tied to the previous
                    // content of the rule set file, so they are dropped
                    // together with it; `saveSourceMapsToCache()` writes them
                    // again for the rebuilt tables.
                    store.delete(
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_CONVERTER_VERSION,
                            rulesetId,
                        ),
                    ),
                    store.delete(
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_CHECKSUM,
                            rulesetId,
                        ),
                    ),
                    store.delete(
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAP_RAW,
                            rulesetId,
                        ),
                    ),
                    store.delete(
                        RulesetsLoaderApi.getKey(
                            RulesetsLoaderApi.KEY_PREFIX_RULESET_HASH_MAP_RAW,
                            rulesetId,
                        ),
                    ),
                ];

                await Promise.all([...puts, tx.done]);

                // After updating cache in db we should update it in memory cache
                RulesetsLoaderApi.idbChecksumsCache.set(cacheKey, checksum);
                RulesetsLoaderApi.idbFilterListVersionsCache.set(
                    cacheKey,
                    RulesetsLoaderApi.FILTER_LIST_VERSION,
                );

                // Invalidate the ruleset cache since the data has changed
                RulesetsLoaderApi.rulesetsCache.delete(rulesetId);

                logger.info(`[tsweb.RulesetsLoaderApi.syncRulesetWithIdb]: Synced rule set with IDB: ${rulesetId}, checksum: ${checksum}, filter list version: ${RulesetsLoaderApi.FILTER_LIST_VERSION}`);
            } catch (err) {
                logger.error(`[tsweb.RulesetsLoaderApi.syncRulesetWithIdb]: Failed to sync rule set ${rulesetId}:`, err);
                throw err;
            } finally {
                RulesetsLoaderApi.syncLocks.delete(rulesetId);
            }
        })();

        RulesetsLoaderApi.syncLocks.set(rulesetId, syncPromise);
        await syncPromise;
    }

    /**
     * Creates the options of rebuilding the source tables of a rule set that
     * was written without them.
     *
     * The rebuilt tables are cached in IDB and reused until the rule set file
     * or the converter changes, so a rule set is rebuilt at most once per file
     * and converter version. The cached tables are tagged with the checksum of
     * the rule set file they were built from, so a rebuild that finishes after
     * the file changed cannot be read as the tables of the new file.
     *
     * @param rulesetId Rule set id.
     * @param omitted Whether the rule set was written without the source
     * tables.
     * @param checksum Checksum of the rule set file the tables belong to; when
     * it is missing the cache is bypassed.
     *
     * @returns Options for {@link RulesetWithSourceMap.deserialize}.
     */
    private createSourceMapsOptions(
        rulesetId: string,
        omitted: boolean,
        checksum: string | undefined,
    ): SourceMapsOptions {
        const options: SourceMapsOptions = {
            omitted,
            resourcesPath: this.resourcesPath,
        };

        if (checksum === undefined) {
            return options;
        }

        options.loadFromCache = (): Promise<SerializedSourceMaps | undefined> => (
            RulesetsLoaderApi.loadSourceMapsFromCache(rulesetId, checksum)
        );
        options.saveToCache = (sourceMaps: SerializedSourceMaps): Promise<void> => (
            RulesetsLoaderApi.saveSourceMapsToCache(rulesetId, sourceMaps, checksum)
        );

        return options;
    }

    /**
     * Returns the rebuilt source tables of a rule set from the IDB cache.
     *
     * @param rulesetId Rule set id.
     * @param checksum Checksum of the rule set file the tables must belong to.
     *
     * @returns Cached tables, or `undefined` if they are missing or were
     * rebuilt by another converter version or from another rule set file.
     */
    private static async loadSourceMapsFromCache(
        rulesetId: string,
        checksum: string,
    ): Promise<SerializedSourceMaps | undefined> {
        const [converterVersion, cachedChecksum, sourceMapRaw, rulesetHashMapRaw] = await Promise.all([
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_CONVERTER_VERSION, rulesetId),
            ),
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_CHECKSUM, rulesetId),
            ),
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAP_RAW, rulesetId),
            ),
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_HASH_MAP_RAW, rulesetId),
            ),
        ]);

        // The ids and source indexes in the tables belong to the rules of the
        // file they were built from, and another converter version can produce
        // other ids, so both must match.
        if (
            converterVersion !== DNR_CONVERTER_VERSION
            || cachedChecksum !== checksum
            || typeof sourceMapRaw !== 'string'
            || typeof rulesetHashMapRaw !== 'string'
        ) {
            return undefined;
        }

        return {
            sourceMapRaw,
            rulesetHashMapRaw,
        };
    }

    /**
     * Stores the rebuilt source tables of a rule set in the IDB cache.
     *
     * @param rulesetId Rule set id.
     * @param sourceMaps Rebuilt tables.
     * @param checksum Checksum of the rule set file the tables belong to.
     *
     * @returns Promise resolved when the tables are stored.
     */
    private static async saveSourceMapsToCache(
        rulesetId: string,
        sourceMaps: SerializedSourceMaps,
        checksum: string,
    ): Promise<void> {
        const db = await RulesetsLoaderApi.getOpenedDb(RulesetsLoaderApi.DB_STORE_NAME);
        const tx = db.transaction(RulesetsLoaderApi.DB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(RulesetsLoaderApi.DB_STORE_NAME);

        await Promise.all([
            store.put(
                sourceMaps.sourceMapRaw,
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAP_RAW, rulesetId),
            ),
            store.put(
                sourceMaps.rulesetHashMapRaw,
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_HASH_MAP_RAW, rulesetId),
            ),
            store.put(
                checksum,
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_CHECKSUM, rulesetId),
            ),
            store.put(
                DNR_CONVERTER_VERSION,
                RulesetsLoaderApi.getKey(
                    RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_CONVERTER_VERSION,
                    rulesetId,
                ),
            ),
            tx.done,
        ]);
    }

    /**
     * If the rule set with the provided ID is already loaded, it will
     * be returned from the cache. Otherwise, it will create a new {@link IRulesetWithSourceMap}
     * from the provided ID and list of {@link IFilter|filters} with lazy
     * loading of this rule set contents.
     *
     * @param rulesetId Rule set id.
     * @param filterList List of all available {@link IFilter|filters}.
     *
     * @returns New {@link IRulesetWithSourceMap}.
     *
     * @throws If initialization fails, the rule set with the provided ID is not
     * found or invalid, or its number of metadata rules is missing in IDB.
     */
    public async createRuleset(
        rulesetId: string,
        filterList: IFilter[],
    ): Promise<IRulesetWithSourceMap> {
        const rulesetIdNumber = extractRulesetId(rulesetId);

        if (rulesetIdNumber === null) {
            throw new Error(`Invalid rule set id: ${rulesetId}`);
        }

        const rulesetCache = RulesetsLoaderApi.rulesetsCache.get(rulesetId);
        if (rulesetCache) {
            return rulesetCache;
        }

        if (!this.isInitialized) {
            await this.initialize();
        }

        await this.syncRulesetWithIdb(rulesetId);

        const [
            rawData,
            metadataRulesCount,
            sourceMapsOmitted,
            checksum,
        ]: [string, number | undefined, boolean | undefined, string | undefined] = await Promise.all([
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_METADATA, rulesetId),
            ),
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_METADATA_RULES_COUNT, rulesetId),
            ),
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_SOURCE_MAPS_OMITTED, rulesetId),
            ),
            RulesetsLoaderApi.getValueFromIdb(
                RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_CHECKSUM, rulesetId),
            ),
        ]);

        const loadLazyData = async (): Promise<string> => RulesetsLoaderApi.getValueFromIdb(
            RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_LAZY_METADATA, rulesetId),
        );

        const loadDeclarativeRules = (): Promise<string> => RulesetsLoaderApi.getValueFromIdb(
            RulesetsLoaderApi.getKey(RulesetsLoaderApi.KEY_PREFIX_RULESET_DECLARATIVE_RULES, rulesetId),
        );

        const deserialized = await RulesetWithSourceMap.deserialize(
            rulesetId,
            rawData,
            loadLazyData,
            loadDeclarativeRules,
            filterList,
            this.createSourceMapsOptions(rulesetId, sourceMapsOmitted === true, checksum),
        );

        // The count is written together with the checksum, so a missing count
        // means the cache was synced by a version that did not write it, from
        // a rule set file that has not changed since, i.e. in an old format.
        if (metadataRulesCount === undefined) {
            // eslint-disable-next-line max-len
            const message = `Metadata rules count of rule set ${rulesetId} is missing in IDB, the cache may be built from rule sets with metadata in an old format, update the rule sets`;

            throw new Error(message);
        }

        const ruleset = RulesetWithSourceMap.fromDeserialized(deserialized, metadataRulesCount);

        if (filterList.some((f) => f.getId() === rulesetIdNumber)) {
            // We save the rule set in the cache only if its filter is loaded.
            RulesetsLoaderApi.rulesetsCache.set(rulesetId, ruleset);
        }

        return ruleset;
    }
}
