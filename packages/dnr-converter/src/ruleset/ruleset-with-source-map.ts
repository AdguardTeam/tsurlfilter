/**
 * @file Contains the RulesetWithSourceMap class and IRulesetWithSourceMap
 * interface for managing converted declarative rules with source maps,
 * hash maps, lazy loading, and full serialization.
 */

import * as v from 'valibot';

import { ConversionPipeline } from '../conversion-pipeline';
import { type DeclarativeRule, DeclarativeRuleValidator } from '../declarative-rule';
import { UnavailableFilterSourceError, UnavailableRulesetSourceError } from '../errors/unavailable-sources-errors';
import { type IFilter } from '../filter/types';
import { Rule } from '../rule/rule';
import { getErrorMessage } from '../utils/error';
import { LazyLoader } from '../utils/lazy-loader';
import { logger } from '../utils/logger';
import { serializeJson } from '../utils/string';
import { strictObjectByType } from '../utils/valibot';
import { DNR_CONVERTER_VERSION } from '../version';

import { MetadataRules } from './metadata-rule';
import { type HashWithSource, type IRulesHashMap, RulesHashMap } from './rules-hash-map';
import { type ISourceMap, SourceMap, type SourceRuleIdxAndFilterId } from './source-map';
import { type IBaseRuleset, type SourceRuleAndFilterId } from './types';

/**
 * Extended rule set interface for the advanced conversion flow
 * ({@link FilterConverter} with `withSourceMap: true`) with source-map support,
 * hash maps, lazy loading, and full serialization.
 */
export interface IRulesetWithSourceMap extends IBaseRuleset {
    /**
     * Returns a list of pairs of source text rules and their filter identifiers
     * for a given declarative rule identifier.
     *
     * @param declarativeRuleId {@link DeclarativeRule|declarative rule} Id.
     *
     * @returns Promise with list of source rules.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if rule set source
     * is not available.
     */
    getRulesById(declarativeRuleId: number): Promise<SourceRuleAndFilterId[]>;

    /**
     * Returns source rule indexes and their filter identifiers for a given
     * declarative rule identifier.
     *
     * Unlike {@link getRulesById}, it does not read source rule texts, so it
     * works even when the filter list content is not available.
     *
     * @param declarativeRuleId {@link DeclarativeRule|declarative rule} Id.
     *
     * @returns Promise with list of filter ids and source rule indexes.
     */
    getSourceRuleIndexes(declarativeRuleId: number): Promise<SourceRuleIdxAndFilterId[]>;

    /**
     * Returns list of network rules with `$badfilter` option.
     *
     * @returns List of network rules with `$badfilter` option.
     */
    getBadFilterRules(): Rule[];

    /**
     * Returns dictionary with hashes of all ruleset's source rules.
     *
     * For a rule set that was read without the source tables, the hash map is
     * rebuilt from the filter text on the first call of
     * {@link loadRulesHashMap}, and this method throws before that.
     *
     * @returns Dictionary with hashes of all ruleset's source rules.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the rule set was
     * read without the source tables and they have not been loaded yet.
     *
     * @deprecated Use {@link loadRulesHashMap} instead: it also works for a
     * rule set that was read without the source tables.
     */
    getRulesHashMap(): IRulesHashMap;

    /**
     * Returns dictionary with hashes of all ruleset's source rules.
     *
     * When the rule set was read without the source tables, they are rebuilt
     * from its own filter text on the first call, either from the cache
     * provided to the reader or by reconverting the text. Subsequent calls
     * return the same map until {@link unloadContent} is called.
     *
     * @returns Dictionary with hashes of all ruleset's source rules.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the source tables
     * cannot be read or rebuilt.
     */
    loadRulesHashMap(): Promise<IRulesHashMap>;

    /**
     * Tells whether the rule set was read without the source map and the rules
     * hash map, so both tables are rebuilt from the filter text on demand.
     *
     * @returns `true` if the source tables were omitted when the rule set was
     * written.
     */
    isSourceMapsOmitted(): boolean;

    /**
     * Returns the raw text of the filters of the rule set.
     *
     * The filters may be shared with the caller, e.g. with its filter cache,
     * so their content is not unloaded after it is read.
     *
     * @returns Promise with the filter texts, one per filter.
     *
     * @throws Error {@link UnavailableFilterSourceError} if the content of a
     * filter cannot be read.
     */
    getFilterTexts(): Promise<string[]>;

    /**
     * Returns the source map and the rules hash map of the rule set.
     *
     * When the rule set was read without the source tables, they are rebuilt
     * from its own filter text first.
     *
     * @returns Promise with the serialized source tables.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the source tables
     * cannot be read or rebuilt.
     */
    getSerializedSourceMaps(): Promise<SerializedSourceMaps>;

    /**
     * Returns the number of metadata rules at the beginning of the ruleset
     * file the rule set was read from. They are static DNR rules too and take
     * static rules quota, but are not counted by
     * {@link IBaseRuleset.getSafeRulesCount}. 0 for a rule set that was not
     * read from a file, e.g. right after conversion.
     *
     * @returns Number of metadata rules.
     */
    getMetadataRulesCount(): number;

    /**
     * For provided source returns list of ids of converted declarative rule.
     *
     * @param source Source rule index and filter id.
     *
     * @returns List of ids of converted declarative rule.
     */
    getDeclarativeRulesIdsBySourceRuleIndex(
        source: SourceRuleIdxAndFilterId,
    ): Promise<number[]>;

    /**
     * Returns list of ruleset's declarative rules (async, lazy loaded).
     *
     * @returns List of ruleset's declarative rules.
     */
    getDeclarativeRules(): Promise<DeclarativeRule[]>;

    /**
     * Contains unsafe declarative rules which is separate from ruleset
     * (async, lazy loaded).
     *
     * @returns List of unsafe declarative rules.
     */
    getUnsafeRules(): Promise<DeclarativeRule[]>;

    /**
     * Unload ruleset content.
     * This method can be used to free memory until the content is needed again.
     */
    unloadContent(): void;

    /**
     * Serializes rule set to a single file: a JSON array that starts with
     * metadata rules carrying the serialized {@link CompactRulesetEnvelope}
     * in `metadata.chunk` fragments (each `metadata` value at most 64 KiB),
     * followed by the ordinary declarative rules. Metadata rules take the
     * smallest ids not used by ordinary rules or by `unsafeRules`.
     *
     * @param unsafeRules List of unsafe rules to add to the serialized output.
     * Number of unsafe rules will be excluded from the counter of declarative
     * rules in the serialized metadata.
     * IMPORTANT: currently multiple filters in a single ruleset are not supported.
     * @param prettyPrint Whether to pretty print the output. Default is `true`.
     * @param options Options of serialization, see {@link SerializeCompactOptions}.
     *
     * @returns Serialized rule set.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if rule set source is not available.
     * @throws Error if counter of unsafe rules is not equal to the length of
     * the provided `unsafeRules` array.
     * @throws Error if the source tables are omitted for a rule set whose
     * conversion options a rebuild cannot replay, see
     * {@link SerializeCompactOptions.omitSourceMaps}.
     */
    serializeCompact(
        unsafeRules: DeclarativeRule[],
        prettyPrint?: boolean,
        options?: SerializeCompactOptions,
    ): Promise<string>;
}

/**
 * Rule set content's provider for lazy load data.
 */
export type RulesetContentProvider = {
    loadSourceMap: () => Promise<ISourceMap>;
    loadFilterList: () => Promise<IFilter[]>;
    loadDeclarativeRules: () => Promise<DeclarativeRule[]>;
};

/**
 * Valibot validator for {@link SerializedRulesetLazyData}.
 */
const serializedRulesetLazyDataValidator = strictObjectByType<SerializedRulesetLazyData>({
    sourceMapRaw: v.string(),
    filterIds: v.array(v.number()),
});

/**
 * Serialized lazy data for a rule set.
 */
export type SerializedRulesetLazyData = {
    sourceMapRaw: string;
    filterIds: number[];
};

/**
 * Valibot validator for {@link SerializedRulesetData}.
 */
const serializedRulesetDataValidator = strictObjectByType<SerializedRulesetData>({
    regexpRulesCount: v.number(),
    unsafeRulesCount: v.number(),
    safeRulesCount: v.number(),
    rulesetHashMapRaw: v.string(),
    badFilterRulesRaw: v.array(v.string()),
    unsafeRules: v.array(DeclarativeRuleValidator),
});

/**
 * Serialized data for a rule set.
 */
export type SerializedRulesetData = {
    regexpRulesCount: number;
    unsafeRulesCount: number;
    safeRulesCount: number;
    rulesetHashMapRaw: string;
    badFilterRulesRaw: string[];
    unsafeRules: DeclarativeRule[];
};

/**
 * Payload of a filter ruleset file written by
 * {@link RulesetWithSourceMap.serializeCompact}: it is serialized to JSON,
 * split into fragments and stored in the leading metadata rules of the file.
 */
export type CompactRulesetEnvelope = {
    /**
     * Data needed to create the ruleset instantly.
     */
    metadata: SerializedRulesetData;

    /**
     * Data needed only to find and show source rules.
     */
    lazyMetadata: SerializedRulesetLazyData;

    /**
     * Original filter text.
     */
    filterContent: string;

    /**
     * Set to `true` when the file was written without the source map and the
     * rules hash map: both tables are then rebuilt from {@link filterContent}
     * when a feature asks for them. The tables are replaced with placeholders,
     * so a reader that does not know this flag still loads and filters with the
     * rule set.
     *
     * @see {@link SerializeCompactOptions.omitSourceMaps}
     */
    sourceMapsOmitted?: boolean;

    /**
     * Set to `false` when the rule set's source tables cannot be rebuilt from
     * {@link filterContent}, because the conversion used options an on-demand
     * rebuild cannot replay. Absent when the tables can be rebuilt.
     *
     * @see {@link SerializeCompactOptions.omitSourceMaps}
     */
    sourceMapsRebuildable?: boolean;

    /**
     * Version of the converter that produced the rule set's rules, used to
     * match the rebuilt tables. Recorded when the source tables are omitted or
     * cannot be rebuilt, and preserved when the rule set is serialized again.
     */
    converterVersion?: string;
};

/**
 * Serialized source tables of a rule set: the lazy source map and the rules
 * hash map, as they are written to a ruleset file.
 */
export type SerializedSourceMaps = {
    /**
     * VLQ-encoded source map, see {@link SerializedRulesetLazyData.sourceMapRaw}.
     */
    sourceMapRaw: string;

    /**
     * Serialized rules hash map, see {@link SerializedRulesetData.rulesetHashMapRaw}.
     */
    rulesetHashMapRaw: string;
};

/**
 * Options of a rule set whose source tables may have been omitted from the
 * file, so they are rebuilt from the filter text on demand.
 */
export type SourceMapsOptions = {
    /**
     * Whether the rule set was read without the source map and the rules hash
     * map, see {@link CompactRulesetEnvelope.sourceMapsOmitted}.
     *
     * @default false
     */
    omitted?: boolean;

    /**
     * Path to web-accessible resources used when the rule set was converted.
     * The rebuild must use the same value to convert redirect rules the same
     * way, so their ids match the rule set.
     */
    resourcesPath?: string;

    /**
     * Version of the converter that produced the rule set. Recorded in the
     * envelope when the source tables are omitted or cannot be rebuilt;
     * defaults to the running converter version.
     */
    converterVersion?: string;

    /**
     * Whether the source tables can be rebuilt from the rule set's filter
     * text, see {@link CompactRulesetEnvelope.sourceMapsRebuildable}.
     *
     * @default true
     */
    rebuildable?: boolean;

    /**
     * Reads the rebuilt tables of a previous run, if they are still valid.
     * Tried before every rebuild, i.e. on the first use of the tables after
     * creation and after {@link IRulesetWithSourceMap.unloadContent}. A
     * rejected call, or tables that cannot be parsed, count as a miss and are
     * logged.
     *
     * @returns Promise with the serialized tables, or `undefined` on a miss.
     */
    loadFromCache?: () => Promise<SerializedSourceMaps | undefined>;

    /**
     * Stores the rebuilt tables, so the next start reads them instead of
     * rebuilding again. A rejected call is logged and does not fail the load:
     * the rebuilt tables are still used.
     *
     * @param maps Rebuilt tables.
     *
     * @returns Promise resolved when the tables are stored.
     */
    saveToCache?: (maps: SerializedSourceMaps) => Promise<void>;
};

/**
 * Options of {@link IRulesetWithSourceMap.serializeCompact}.
 */
export type SerializeCompactOptions = {
    /**
     * Writes the ruleset file without the source map and the rules hash map,
     * with placeholders and a {@link CompactRulesetEnvelope.sourceMapsOmitted}
     * marker instead.
     *
     * A rule set that was itself read without the tables is always written
     * without them: serialization never triggers a rebuild.
     *
     * Throws if the rule set was converted with options that an on-demand
     * rebuild cannot replay: external `$badfilter` rules, `excludeCspRules`, a
     * rule limit, the scoped CSP pass or a combined rule set of several
     * filters.
     *
     * @default false
     */
    omitSourceMaps?: boolean;
};

/**
 * Source map and rules hash map of a rule set after they have been loaded.
 */
type LoadedSourceMaps = {
    /**
     * Source map of the rule set.
     */
    sourceMap: ISourceMap | undefined;

    /**
     * Rules hash map of the rule set.
     */
    rulesHashMap: IRulesHashMap;
};

/**
 * A serialized rule set with primitive values separated into two parts: one is
 * needed for instant creating ruleset, while the other is needed only when
 * declarative filtering log is enabled - to find and display source rules from
 * raw filters.
 */
export type SerializedRuleset = {
    id: string;

    /**
     * Metadata needed for instant creating ruleset.
     */
    data: string;

    /**
     * Metadata needed for lazy load some data to ruleset to find and show
     * source rules when declarative filtering log is enabled.
     */
    lazyData: string;
};

/**
 * A deserialized rule set with loaded data and provider for lazy loading data.
 */
export type DeserializedRuleset = {
    id: string;

    /**
     * Metadata needed for instant creating ruleset.
     */
    data: SerializedRulesetData;

    /**
     * Metadata needed for lazy load some data to ruleset to find and show
     * source rules when declarative filtering log is enabled.
     */
    rulesetContentProvider: RulesetContentProvider;

    /**
     * Options of rebuilding the source tables, if the file was read without
     * them, see {@link SourceMapsOptions}.
     */
    sourceMapsOptions?: SourceMapsOptions;
};

/**
 * Keeps converted declarative rules, counters of rules and source map for them.
 */
export class RulesetWithSourceMap implements IRulesetWithSourceMap {
    /**
     * Id of rule set.
     */
    private readonly id: string;

    /**
     * Array of converted declarative rules.
     */
    private declarativeRules: DeclarativeRule[] = [];

    /**
     * Number of safe declarative rules (unsafe rules are stored separately
     * and not counted here).
     *
     * This is needed for the lazy version of the rule set,
     * when content not loaded.
     */
    private readonly safeRulesCount: number = 0;

    /**
     * Converted declarative unsafe rules.
     */
    private readonly unsafeRulesCount: number = 0;

    /**
     * Array with unsafe declarative rules stored in the serialized metadata.
     *
     * This can be used to store unsafe rules inside metadata rule to use
     * "skip review" feature in CWS.
     *
     * {@link https://developer.chrome.com/docs/webstore/skip-review/}.
     */
    private readonly unsafeRules: DeclarativeRule[];

    /**
     * Converted declarative regexp rules.
     */
    private readonly regexpRulesCount: number = 0;

    /**
     * Number of metadata rules in the ruleset file the rule set was read from.
     */
    private readonly metadataRulesCount: number;

    /**
     * Source map for declarative rules.
     */
    private sourceMap: ISourceMap | undefined;

    /**
     * Dictionary which helps to fast find rule by its hash.
     */
    private rulesHashMap: IRulesHashMap;

    /**
     * Whether {@link rulesHashMap} holds the real map: it is `false` until the
     * map is parsed from the file or rebuilt, when the file was written
     * without the source tables.
     */
    private rulesHashMapLoaded: boolean;

    /**
     * Options of rebuilding the source tables when the file was written
     * without them.
     */
    private readonly sourceMapsOptions: SourceMapsOptions;

    /**
     * Whether the source map and the rules hash map were omitted from the file
     * the rule set was read from, see {@link CompactRulesetEnvelope.sourceMapsOmitted}.
     */
    private readonly sourceMapsOmitted: boolean;

    /**
     * Version of the converter that produced the rule set's rules, written to
     * the envelope when the source tables are omitted.
     */
    private readonly converterVersion: string;

    /**
     * Whether the rule set's source tables can be rebuilt from its filter text.
     * `false` when the rule set was converted with options that a rebuild
     * cannot replay.
     */
    private readonly sourceMapsRebuildable: boolean;

    /**
     * List of network rules with $badfilter option.
     */
    private badFilterRules: Rule[];

    /**
     * Keeps array of source filter lists.
     */
    private filterList: Map<number, IFilter> = new Map();

    /**
     * The content provider of a rule set, is needed for lazy initialization.
     * If request the source rules from rule set, the content provider will be
     * called to load the source map, filter list and declarative rules list.
     */
    private readonly rulesetContentProvider: RulesetContentProvider;

    /**
     * Lazy loader wrapping the content-provider call. Handles caching,
     * concurrent-call coalescing, and safe unload-during-load.
     */
    private readonly contentLoader: LazyLoader<void>;

    /**
     * Lazy loader rebuilding the source map and the rules hash map of a rule
     * set that was read without them. Reads the cache provided in
     * {@link sourceMapsOptions} first. The loaded tables are returned to every
     * caller of {@link loadSourceMaps}, so an {@link unloadContent} that runs
     * after the load settles cannot take them away from in-flight callers.
     */
    private readonly sourceMapsLoader: LazyLoader<LoadedSourceMaps>;

    /**
     * Constructor of RulesetWithSourceMap.
     *
     * @param id Id of rule set.
     * @param safeRulesCount Number of safe declarative rules
     * (unsafe rules are tracked separately via {@link unsafeRulesCount}).
     * @param unsafeRulesCount Number of unsafe rules.
     * @param regexpRulesCount Number of regexp rules.
     * @param rulesetContentProvider Rule set content provider.
     * @param badFilterRules List of rules with $badfilter modifier.
     * @param rulesHashMap Dictionary with hashes for all source rules.
     * @param unsafeRules List of unsafe DNR rules.
     * @param metadataRulesCount Number of metadata rules in the ruleset file
     * the rule set was read from, 0 if it was not read from a file.
     * @param sourceMapsOptions Options of rebuilding the source tables, if the
     * file was read without them, and whether they can be rebuilt.
     */
    constructor(
        id: string,
        safeRulesCount: number,
        unsafeRulesCount: number,
        regexpRulesCount: number,
        rulesetContentProvider: RulesetContentProvider,
        badFilterRules: Rule[],
        rulesHashMap: IRulesHashMap,
        unsafeRules: DeclarativeRule[],
        metadataRulesCount = 0,
        sourceMapsOptions: SourceMapsOptions = {},
    ) {
        this.id = id;
        this.safeRulesCount = safeRulesCount;
        this.unsafeRulesCount = unsafeRulesCount;
        this.regexpRulesCount = regexpRulesCount;
        this.rulesetContentProvider = rulesetContentProvider;
        this.badFilterRules = badFilterRules;
        this.rulesHashMap = rulesHashMap;
        this.rulesHashMapLoaded = !sourceMapsOptions.omitted;
        this.sourceMapsOptions = sourceMapsOptions;
        this.sourceMapsOmitted = sourceMapsOptions.omitted === true;
        this.converterVersion = sourceMapsOptions.converterVersion ?? DNR_CONVERTER_VERSION;
        this.sourceMapsRebuildable = sourceMapsOptions.rebuildable !== false;
        this.unsafeRules = unsafeRules;
        this.metadataRulesCount = metadataRulesCount;
        this.sourceMapsLoader = new LazyLoader<LoadedSourceMaps>(async () => {
            // The cache is an optimization: a failing cache must never fail
            // the load, so a miss or a cache error falls through to the
            // rebuild and a failed save is only logged.
            const cachedSourceMaps = await this.loadCachedSourceMaps();

            if (cachedSourceMaps !== undefined) {
                try {
                    this.applySerializedSourceMaps(cachedSourceMaps);
                    return this.getLoadedSourceMaps();
                } catch (e) {
                    logger.warn(`[dnr-converter.RulesetWithSourceMap.constructor]: cannot parse the cached source tables of rule set '${this.id}', rebuilding: ${getErrorMessage(e)}`);
                }
            }

            const rebuiltSourceMaps = await this.rebuildSourceMaps();

            try {
                await this.sourceMapsOptions.saveToCache?.(rebuiltSourceMaps);
            } catch (e) {
                logger.warn(`[dnr-converter.RulesetWithSourceMap.constructor]: cannot cache the rebuilt source tables of rule set '${this.id}': ${getErrorMessage(e)}`);
            }

            return this.getLoadedSourceMaps();
        });
        this.contentLoader = new LazyLoader<void>(async () => {
            const {
                loadSourceMap,
                loadFilterList,
                loadDeclarativeRules,
            } = this.rulesetContentProvider;

            // A rule set written without the source map has no table to load:
            // its source map comes from the cache or the rebuild only, so the
            // loader must not overwrite it with an empty one.
            if (!this.sourceMapsOmitted) {
                this.sourceMap = await loadSourceMap();
            }
            this.declarativeRules = await loadDeclarativeRules();
            // TODO: Find a better method to load filters (AG-42364)
            const filtersList = await loadFilterList();
            filtersList.forEach((filter: IFilter) => {
                this.filterList.set(filter.getId(), filter);
            });
        });
    }

    /** @inheritdoc */
    public getUnsafeRules(): Promise<DeclarativeRule[]> {
        return Promise.resolve(this.unsafeRules);
    }

    /** @inheritdoc */
    public getSafeRulesCount(): number {
        return this.safeRulesCount;
    }

    /** @inheritdoc */
    public getUnsafeRulesCount(): number {
        return this.unsafeRulesCount;
    }

    /** @inheritdoc */
    public getRegexpRulesCount(): number {
        return this.regexpRulesCount;
    }

    /** @inheritdoc */
    public getMetadataRulesCount(): number {
        return this.metadataRulesCount;
    }

    /** @inheritdoc */
    public getId(): string {
        return this.id;
    }

    /**
     * Returns a list of pairs of source text rules and their filter identifiers
     * for a given declarative rule identifier.
     *
     * @param declarativeRuleId {@link DeclarativeRule|declarative rule} Id.
     * @param sourceMap Loaded source map to look the rule up in.
     *
     * @returns Promise with list of source rules.
     *
     * @throws An error when filter is not found or filter content is unavailable.
     */
    private async findSourceRules(
        declarativeRuleId: number,
        sourceMap: ISourceMap | undefined,
    ): Promise<SourceRuleAndFilterId[]> {
        if (!sourceMap) {
            return [];
        }

        const sourcePairs = sourceMap.getByDeclarativeRuleId(declarativeRuleId);
        const sourceRules = sourcePairs.map(async ({
            filterId,
            sourceRuleIndex,
        }) => {
            const filter = this.filterList.get(filterId);
            if (!filter) {
                throw new Error(`Not found filter list with id: ${filterId}`);
            }

            // `getRuleByIndex` is optional on IFilter — only filters used in
            // the source-map flow are expected to implement it. A filter
            // without it cannot resolve source rules by index, which is a
            // misconfiguration for this flow.
            if (!filter.getRuleByIndex) {
                // eslint-disable-next-line max-len
                const msg = `Filter with id ${filterId} does not implement getRuleByIndex and cannot be used in the source-map flow`;
                throw new UnavailableFilterSourceError(msg, filterId);
            }

            const sourceRule = await filter.getRuleByIndex(sourceRuleIndex);

            return {
                sourceRule,
                filterId,
            };
        });

        return Promise.all(sourceRules);
    }

    /**
     * Run inner lazy deserialization from rule set content provider to load
     * data which is not needed on the creation of rule set:
     * the source map, filter list and declarative rules list.
     *
     * @returns Promise resolving when the content has been loaded.
     */
    private loadContent(): Promise<void> {
        return this.contentLoader.get();
    }

    /**
     * Reads the cached source tables, treating a rejected cache read as a
     * miss, so a broken cache falls through to the rebuild.
     *
     * @returns Promise with the serialized tables, or `undefined` on a miss or
     * a cache error.
     */
    private async loadCachedSourceMaps(): Promise<SerializedSourceMaps | undefined> {
        try {
            return await this.sourceMapsOptions.loadFromCache?.();
        } catch (e) {
            logger.warn(`[dnr-converter.RulesetWithSourceMap.loadCachedSourceMaps]: cannot read the cached source tables of rule set '${this.id}': ${getErrorMessage(e)}`);
            return undefined;
        }
    }

    /**
     * Loads the source map of the rule set, rebuilding it from the filter text
     * when the file was written without the source tables.
     *
     * @returns Promise with the loaded source tables.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the tables cannot
     * be read or rebuilt.
     */
    private async loadSourceMaps(): Promise<LoadedSourceMaps> {
        if (!this.sourceMapsOmitted) {
            await this.loadContent();
            return this.getLoadedSourceMaps();
        }

        return this.sourceMapsLoader.get();
    }

    /**
     * Returns the currently loaded source tables.
     *
     * @returns Loaded source map and rules hash map.
     */
    private getLoadedSourceMaps(): LoadedSourceMaps {
        return {
            sourceMap: this.sourceMap,
            rulesHashMap: this.rulesHashMap,
        };
    }

    /**
     * Applies tables that were read from the cache to the rule set.
     *
     * @param sourceMaps Serialized source map and rules hash map.
     */
    private applySerializedSourceMaps(sourceMaps: SerializedSourceMaps): void {
        // Parse both tables before assigning them, so a malformed cache entry
        // cannot leave one table replaced and the other stale.
        const sourceMap = new SourceMap(SourceMap.deserializeSources(sourceMaps.sourceMapRaw));
        const rulesHashMap = new RulesHashMap(
            RulesHashMap.deserializeSources(sourceMaps.rulesetHashMapRaw),
        );

        this.sourceMap = sourceMap;
        this.rulesHashMap = rulesHashMap;
        this.rulesHashMapLoaded = true;
    }

    /**
     * Rebuilds the source map and the rules hash map from the rule set's own
     * filter text by converting it again with the current converter.
     *
     * Only entries whose declarative rule id is a rule of this rule set are
     * kept, so a different converter version, different conversion options or
     * a different filter text cannot produce a map that points to missing
     * rules. Both dropped entries and rules of the rule set left without a
     * source are logged, and a rule without a source behaves as a rule with an
     * unknown source, as it does today when a source is unavailable.
     *
     * @returns Promise with the serialized rebuilt tables.
     *
     * @throws Error {@link UnavailableFilterSourceError} if the filter text
     * cannot be read.
     */
    private async rebuildSourceMaps(): Promise<SerializedSourceMaps> {
        const filters = await this.rulesetContentProvider.loadFilterList();

        if (filters.length === 0) {
            // eslint-disable-next-line max-len
            const msg = `Cannot rebuild the source map of rule set '${this.id}' because its filters are not available`;
            throw new UnavailableRulesetSourceError(msg, this.id);
        }

        // The conversion runs through the same scan and convert step as the
        // build, including the regexp validation: a rule whose conversion
        // depends on it, e.g. a `$removeparam` rule that falls back to a URL
        // filter when its regexp is unsupported, must produce the id the file
        // contains.
        const { scannedFilters, convertedRules: converted } = await ConversionPipeline.scanAndConvert(
            filters,
            {},
            {
                withSourceMap: true,
                resourcesPath: this.sourceMapsOptions.resourcesPath,
            },
        );

        const ownIds = new Set((await this.getDeclarativeRules()).map((rule) => rule.id));
        this.unsafeRules.forEach((rule) => ownIds.add(rule.id));

        const keptSources = converted.sourceMapValues.filter(
            ({ declarativeRuleId }) => ownIds.has(declarativeRuleId),
        );

        const rulesHashMapEntries: HashWithSource[] = scannedFilters.flatMap(({ id, rules }) => (
            rules.map((rule) => ({
                hash: rule.hash,
                source: {
                    filterId: id,
                    sourceRuleIndex: rule.index,
                },
            }))
        ));

        // A rebuilt entry whose rule is not in the file points to a rule the
        // file does not have, and a rule of the file without an entry keeps no
        // source. Both mean the rebuild and the file disagree, e.g. because
        // another converter version or another regexp validator ran.
        const droppedSourcesCount = converted.sourceMapValues.length - keptSources.length;
        const coveredIds = new Set(keptSources.map(({ declarativeRuleId }) => declarativeRuleId));
        let missingSourcesCount = 0;
        ownIds.forEach((id) => {
            if (!coveredIds.has(id)) {
                missingSourcesCount += 1;
            }
        });

        if (droppedSourcesCount > 0 || missingSourcesCount > 0) {
            // eslint-disable-next-line max-len
            logger.warn(`[dnr-converter.RulesetWithSourceMap.rebuildSourceMaps]: rebuilt source map of rule set '${this.id}' with converter '${DNR_CONVERTER_VERSION}' does not match its rules: dropped ${droppedSourcesCount} entries of other rules and left ${missingSourcesCount} rules without a source (conversion errors: ${converted.errors.length}); the rule set was likely built by another converter version or some regexps were rejected`);
        }

        this.sourceMap = new SourceMap(keptSources);
        // The hash map keeps every scanned source, as the conversion does: a
        // rule cancelled by an in-list `$badfilter` has a hash but no source
        // map entry, and a hash of a source without an entry cancels nothing.
        this.rulesHashMap = new RulesHashMap(rulesHashMapEntries);
        this.rulesHashMapLoaded = true;

        return {
            sourceMapRaw: this.sourceMap.serialize(),
            rulesetHashMapRaw: this.rulesHashMap.serialize(),
        };
    }

    /**
     * Returns the source map and the rules hash map of the rule set,
     * rebuilding them from the filter text when the file was written without
     * them.
     *
     * @returns Promise with the serialized source tables.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the source tables
     * cannot be read or rebuilt.
     */
    public async getSerializedSourceMaps(): Promise<SerializedSourceMaps> {
        const { sourceMap, rulesHashMap } = await this.loadSourceMaps();

        return {
            sourceMapRaw: sourceMap?.serialize() ?? '',
            rulesetHashMapRaw: rulesHashMap.serialize(),
        };
    }

    /**
     * Releases the tables rebuilt from the filter text, so the next use reads
     * them from the cache or rebuilds them again.
     */
    private resetSourceMaps(): void {
        if (!this.sourceMapsOmitted) {
            return;
        }

        // The rebuilt tables are derived from the content, so they are
        // released with it. The cache, if any, keeps the next load cheap.
        this.sourceMap = undefined;
        this.rulesHashMap = new RulesHashMap([]);
        this.rulesHashMapLoaded = false;
        this.sourceMapsLoader.reset();
    }

    /** @inheritdoc */
    public unloadContent(): void {
        // A rebuild loads the content and writes the tables, so it must settle
        // before the state is cleared.
        if (this.sourceMapsOmitted && this.sourceMapsLoader.isLoading()) {
            this.sourceMapsLoader.get()
                .finally(() => {
                    this.unloadContent();
                })
                .catch(() => {
                    // Empty on purpose: the original error is delivered to the
                    // caller of the rebuild, see `LazyLoader.reset()`.
                });
            return;
        }

        const sourceMapsWereLoaded = this.sourceMapsOmitted && this.sourceMapsLoader.isLoaded();

        // Nothing to unload if content was never loaded and no load is pending.
        // Both checks are required: if we only checked `isLoaded()` we would
        // enter the clear branch below while a load is in flight and race
        // with the producer writing to `sourceMap`, `filterList`, and
        // `declarativeRules`.
        if (!this.contentLoader.isLoaded() && !this.contentLoader.isLoading()) {
            if (sourceMapsWereLoaded) {
                this.resetSourceMaps();
            }

            return;
        }

        // If a load is in flight, defer the full unload until it settles so
        // we don't race with the producer writing to `sourceMap`, `filterList`,
        // and `declarativeRules`.
        //
        // This defer-during-load dance is specific to `RulesetWithSourceMap`
        // because the producer writes to multiple external fields on `this`.
        // `Filter.unloadContent()` does not need it: `LazyLoader.reset()`
        // already handles defer-during-load for its own cached value, and
        // `Filter`'s only extra state (`ruleByOffset`) is rebuilt lazily on
        // the next `getRuleByIndex()` call, so clearing it is always safe.
        //
        // Fire-and-forget is acceptable because the deferred unload has no
        // observable consumers beyond ruleset state, and any producer error
        // is surfaced to the caller of `loadContent()`.
        if (this.contentLoader.isLoading()) {
            this.contentLoader.get()
                .finally(() => {
                    this.unloadContent();
                })
                .catch(() => {
                    // Empty on purpose. `.finally()` does not swallow
                    // rejections — it re-throws the producer error into this
                    // chain. Without `.catch()` that duplicate rejection
                    // would bubble up as an unhandled rejection, because
                    // nothing awaits this chain. The original error is still
                    // delivered to whoever awaited `loadContent()`.
                });
            return;
        }

        // Safely unload all filters in the filter list
        this.filterList.forEach((filter) => filter.unloadContent());

        // Clear loaded resources
        this.sourceMap = undefined;
        this.declarativeRules = [];
        this.filterList.clear();

        // Mark the content as unloaded
        this.contentLoader.reset();

        this.resetSourceMaps();
    }

    /** @inheritdoc */
    public async getRulesById(declarativeRuleId: number): Promise<SourceRuleAndFilterId[]> {
        try {
            // The tables may come from the cache, but the source text is read
            // from the filters, so the content is loaded as well.
            const { sourceMap } = await this.loadSourceMaps();
            await this.loadContent();

            const originalRules = await this.findSourceRules(declarativeRuleId, sourceMap);

            return originalRules;
        } catch (e) {
            const id = this.getId();
            // eslint-disable-next-line max-len
            const msg = `Cannot extract source rule for given declarativeRuleId ${declarativeRuleId} in rule set '${id}', got error: ${getErrorMessage(e)}`;
            throw new UnavailableRulesetSourceError(msg, id, e as Error);
        }
    }

    /** @inheritdoc */
    public async getSourceRuleIndexes(
        declarativeRuleId: number,
    ): Promise<SourceRuleIdxAndFilterId[]> {
        const { sourceMap } = await this.loadSourceMaps();

        return sourceMap?.getByDeclarativeRuleId(declarativeRuleId) ?? [];
    }

    /** @inheritdoc */
    public getBadFilterRules(): Rule[] {
        return this.badFilterRules;
    }

    /** @inheritdoc */
    public getRulesHashMap(): IRulesHashMap {
        if (!this.rulesHashMapLoaded) {
            // eslint-disable-next-line max-len
            const msg = `The rules hash map of rule set '${this.getId()}' was omitted from its file and is not loaded yet, use loadRulesHashMap() instead`;
            throw new UnavailableRulesetSourceError(msg, this.getId());
        }

        return this.rulesHashMap;
    }

    /** @inheritdoc */
    public async loadRulesHashMap(): Promise<IRulesHashMap> {
        // A rule set that ships its tables, or whose tables are already rebuilt
        // or read from the cache, answers without loading its content: a
        // `configure()` that only looks up one hash must not parse the source
        // map, the declarative rules and the filter text of every rule set.
        if (this.rulesHashMapLoaded) {
            return this.rulesHashMap;
        }

        const { rulesHashMap } = await this.loadSourceMaps();

        return rulesHashMap;
    }

    /** @inheritdoc */
    public isSourceMapsOmitted(): boolean {
        return this.sourceMapsOmitted;
    }

    /** @inheritdoc */
    public async getFilterTexts(): Promise<string[]> {
        const filters = await this.rulesetContentProvider.loadFilterList();

        return Promise.all(filters.map((filter) => filter.getContent()));
    }

    /** @inheritdoc */
    public async getDeclarativeRulesIdsBySourceRuleIndex(
        source: SourceRuleIdxAndFilterId,
    ): Promise<number[]> {
        const { sourceMap } = await this.loadSourceMaps();

        if (!sourceMap) {
            const { filterId, sourceRuleIndex } = source;
            // eslint-disable-next-line max-len
            throw new Error(`Cannot find declarative rules for filter id - ${filterId}, rule index - ${sourceRuleIndex} because source map is undefined in ruleset: ${this.getId()}`);
        }

        return sourceMap.getBySourceRuleIndex(source);
    }

    /** @inheritdoc */
    public async getDeclarativeRules(): Promise<DeclarativeRule[]> {
        await this.loadContent();

        return this.declarativeRules;
    }

    /**
     * For provided source rule and filter id return network rule.
     * This method is needed for checking the applicability of $badfilter after
     * a fast-check of rules by comparing only hashes. Afterward, we should
     * build the 'full' Network rule from provided source, not just the hash,
     * to determine the applicability of $badfilter.
     *
     * The rule is read back from the filter list, so it may come from a
     * ruleset that an older converter built. Such a rule may contain a value
     * that the current parser rejects, e.g. a wildcard that DNR cannot
     * represent. The domain value checks are skipped for it, because only the
     * written text and the domain lists are used to match `$badfilter` rules
     * and the rule is never converted again.
     *
     * @param source Source rule and filter id.
     *
     * @returns List of {@link Rule | network rules}.
     */
    public static getRuleBySourceRule(
        source: SourceRuleAndFilterId,
    ): Rule[] {
        const { sourceRule, filterId } = source;

        try {
            return Rule.createFromText(
                filterId,
                // We don't need line index because this rule
                // will be used only for matching $badfilter rules.
                0,
                sourceRule,
                { skipDomainValueValidation: true },
            );
        } catch (e) {
            logger.warn(`[dnr-converter.RulesetWithSourceMap.getRuleBySourceRule]: cannot parse the source rule of filter "${filterId}" for $badfilter matching: ${getErrorMessage(e)}`);
            return [];
        }
    }

    /**
     * Deserializes rule set to primitives values with lazy load.
     *
     * @param id Id of rule set.
     * @param rawData An item of {@link SerializedRulesetData} for instant
     * creating ruleset. It contains counters for regular declarative and regexp
     * declarative rules, a map of hashes for all rules, and a list of rules
     * with the `$badfilter` modifier. In a file written without the source
     * tables the hash map is the `"[]"` placeholder.
     * @param loadLazyData An item of {@link SerializedRulesetLazyData} for lazy
     * loading ruleset data to find and display source rules when declarative
     * filtering log is enabled: the map of sources and the list of source
     * filter IDs.
     * @param loadDeclarativeRules Loader for ruleset's declarative rules from
     * raw file as a string.
     * @param filterList List of {@link IFilter}.
     * @param sourceMapsOptions Options of rebuilding the source tables, if the
     * file was read without them, see {@link SourceMapsOptions}.
     *
     * @returns Deserialized rule set.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if rule set source
     * is not available.
     */
    public static async deserialize(
        id: string,
        rawData: string,
        loadLazyData: () => Promise<string>,
        loadDeclarativeRules: () => Promise<string>,
        filterList: IFilter[],
        sourceMapsOptions?: SourceMapsOptions,
    ): Promise<DeserializedRuleset> {
        const data = RulesetWithSourceMap.parseData(id, () => JSON.parse(rawData));

        const rulesetContentProvider = RulesetWithSourceMap.createContentProvider(
            id,
            async () => JSON.parse(await loadLazyData()),
            async () => JSON.parse(await loadDeclarativeRules()),
            filterList,
        );

        return {
            id,
            data,
            rulesetContentProvider,
            sourceMapsOptions,
        };
    }

    /**
     * Creates a rule set from the content of a compact ruleset file read by
     * {@link parseCompactRuleset}, without serializing its parts back to
     * strings. The metadata is validated at once with the same schema as in
     * {@link RulesetWithSourceMap.deserialize}; the lazy metadata and the
     * declarative rules are validated when the content is first loaded.
     *
     * The rule set keeps references to `content.lazyMetadata` and
     * `content.declarativeRules` for its whole lifetime, so the parsed file
     * stays in memory. Calling {@link RulesetWithSourceMap.unloadContent}
     * releases only the validated copies made on load, not this content. When
     * the content must be released, for example in a long-running extension,
     * keep it in storage and use {@link RulesetWithSourceMap.deserialize} with
     * loaders instead.
     *
     * @param rulesetId Id of rule set.
     * @param content Parsed content of the ruleset file: `metadata`,
     * `lazyMetadata`, ordinary `declarativeRules` and `metadataRulesCount`, as
     * returned by {@link parseCompactRuleset}. Its `sourceMapsOmitted` flag,
     * when set, tells that the source tables must be rebuilt; its
     * `converterVersion` and `sourceMapsRebuildable` are written back when the
     * rule set is serialized again.
     * @param filterList List of {@link IFilter} the rule set was converted from.
     * @param sourceMapsOptions Options of rebuilding the source tables, if the
     * file was read without them, see {@link SourceMapsOptions}. Its `omitted`
     * and `rebuildable` options default to `content.sourceMapsOmitted` and
     * `content.sourceMapsRebuildable`.
     *
     * @returns Rule set ready to use.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the metadata does
     * not match {@link SerializedRulesetData}. Errors of
     * {@link RulesetWithSourceMap.fromDeserialized} come unwrapped.
     */
    public static fromCompact(
        rulesetId: string,
        content: Pick<
        CompactRulesetEnvelope,
        'metadata' | 'lazyMetadata' | 'sourceMapsOmitted' | 'sourceMapsRebuildable' | 'converterVersion'
        > & {
            declarativeRules: DeclarativeRule[];
            metadataRulesCount: number;
        },
        filterList: IFilter[],
        sourceMapsOptions: SourceMapsOptions = {},
    ): RulesetWithSourceMap {
        const data = RulesetWithSourceMap.parseData(rulesetId, () => content.metadata);

        const rulesetContentProvider = RulesetWithSourceMap.createContentProvider(
            rulesetId,
            async () => content.lazyMetadata,
            async () => content.declarativeRules,
            filterList,
        );

        return RulesetWithSourceMap.fromDeserialized({
            id: rulesetId,
            data,
            rulesetContentProvider,
            sourceMapsOptions: {
                ...sourceMapsOptions,
                omitted: sourceMapsOptions.omitted ?? content.sourceMapsOmitted === true,
                converterVersion: sourceMapsOptions.converterVersion ?? content.converterVersion,
                rebuildable: sourceMapsOptions.rebuildable ?? (content.sourceMapsRebuildable !== false),
            },
        }, content.metadataRulesCount);
    }

    /**
     * Creates a rule set from the result of
     * {@link RulesetWithSourceMap.deserialize}: builds the `$badfilter` rules
     * and the rules hash map from the serialized data and calls the
     * constructor.
     *
     * @param deserialized Deserialized rule set data and content provider.
     * @param metadataRulesCount Number of metadata rules in the ruleset file
     * the data was read from, `metadataRulesCount` of
     * {@link parseCompactRuleset}.
     *
     * @returns Rule set ready to use.
     *
     * @throws SyntaxError if the serialized rules hash map is not valid JSON
     * ({@link RulesHashMap.deserializeSources}). It comes unwrapped: the data
     * is produced by this converter, so such an error is a producer bug, not
     * an unavailable source.
     */
    public static fromDeserialized(
        deserialized: DeserializedRuleset,
        metadataRulesCount: number,
    ): RulesetWithSourceMap {
        const {
            id,
            data,
            rulesetContentProvider,
            sourceMapsOptions,
        } = deserialized;

        // Rules with `$badfilter` are used only for matching, not for source
        // attribution, so filter id and rule index are not needed.
        const badFilterRules = data.badFilterRulesRaw.flatMap((rawRule) => {
            try {
                return Rule.createFromText(0, 0, rawRule, {
                    // The ruleset may have been built by an older converter
                    // whose parser accepted a domain value the current one
                    // rejects, e.g. a wildcard DNR cannot represent. The rule
                    // is never converted again, so only its text matters.
                    skipDomainValueValidation: true,
                });
            } catch (e) {
                // A value that still cannot be parsed is a corrupted row, not
                // a stale value from an older converter. Skipping the rule
                // keeps the rest of the ruleset loadable; failing the whole
                // ruleset would turn one stale `$badfilter` into disabled
                // filtering.
                logger.warn(`[dnr-converter.RulesetWithSourceMap.fromDeserialized]: skipping an unparseable $badfilter rule of ruleset "${id}": ${getErrorMessage(e)}`);
                return [];
            }
        });

        // The hash map of a file written without the source tables is a
        // placeholder, so it is parsed only for a file that has the real one.
        const rulesHashMap = sourceMapsOptions?.omitted
            ? new RulesHashMap([])
            : new RulesHashMap(RulesHashMap.deserializeSources(data.rulesetHashMapRaw));

        return new RulesetWithSourceMap(
            id,
            data.safeRulesCount,
            data.unsafeRulesCount,
            data.regexpRulesCount,
            rulesetContentProvider,
            badFilterRules,
            rulesHashMap,
            data.unsafeRules,
            metadataRulesCount,
            sourceMapsOptions,
        );
    }

    /**
     * Validates serialized rule set data.
     *
     * @param id Id of rule set.
     * @param getData Returns the data to validate; parsing errors thrown by it
     * are wrapped as well.
     *
     * @returns Validated rule set data.
     *
     * @throws Error {@link UnavailableRulesetSourceError} if the data cannot be
     * obtained or does not match {@link SerializedRulesetData}.
     */
    private static parseData(id: string, getData: () => unknown): SerializedRulesetData {
        try {
            return v.parse(serializedRulesetDataValidator, getData());
        } catch (e) {
            // eslint-disable-next-line max-len
            const msg = `Cannot parse serialized ruleset's data with id "${id}", got error: ${getErrorMessage(e)}`;

            throw new UnavailableRulesetSourceError(msg, id, e as Error);
        }
    }

    /**
     * Creates a content provider that loads and validates the lazy metadata
     * once and validates declarative rules on each load.
     *
     * @param id Id of rule set.
     * @param loadLazyData Loads the parsed {@link SerializedRulesetLazyData}.
     * @param loadDeclarativeRules Loads the parsed list of declarative rules.
     * @param filterList List of {@link IFilter}.
     *
     * @returns Rule set content provider.
     */
    private static createContentProvider(
        id: string,
        loadLazyData: () => Promise<unknown>,
        loadDeclarativeRules: () => Promise<unknown>,
        filterList: IFilter[],
    ): RulesetContentProvider {
        /**
         * This variable is used as a singleton for all three functions
         * (`loadSourceMap`, `loadFilterList`, `loadDeclarativeRules`) to load
         * data only once.
         */
        let deserializedLazyData: SerializedRulesetLazyData | undefined;

        const getLazyData = async (): Promise<SerializedRulesetLazyData> => {
            if (deserializedLazyData !== undefined) {
                return deserializedLazyData;
            }

            try {
                const parsed = v.parse(serializedRulesetLazyDataValidator, await loadLazyData());
                deserializedLazyData = parsed;

                return parsed;
            } catch (e) {
                // eslint-disable-next-line max-len
                const msg = `Cannot parse or load data for lazy metadata for rule set with id "${id}": ${getErrorMessage(e)}`;

                throw new UnavailableRulesetSourceError(msg, id, e as Error);
            }
        };

        return {
            loadSourceMap: async () => {
                const { sourceMapRaw } = await getLazyData();
                const sources = SourceMap.deserializeSources(sourceMapRaw);

                return new SourceMap(sources);
            },
            loadFilterList: async () => {
                const { filterIds } = await getLazyData();

                return filterList.filter((filter: IFilter) => filterIds.includes(filter.getId()));
            },
            loadDeclarativeRules: async () => {
                return v.parse(v.array(DeclarativeRuleValidator), await loadDeclarativeRules());
            },
        };
    }

    /**
     * Helper method to get serialized rule set data.
     *
     * @param unsafeRules List of unsafe rules to add to the serialized output.
     * @param omitSourceMaps Whether the source tables are replaced with
     * placeholders.
     *
     * @returns Serialized rule set data.
     */
    private getSerializedRulesetData(
        unsafeRules: DeclarativeRule[],
        omitSourceMaps: boolean,
    ): SerializedRulesetData {
        return {
            regexpRulesCount: this.regexpRulesCount,
            unsafeRulesCount: this.unsafeRulesCount,
            // `safeRulesCount` in serialized data represents safe declarative
            // rules only — unsafe rules are tracked in `unsafeRulesCount`
            // and stored in the `unsafeRules` array (metadata).
            safeRulesCount: this.safeRulesCount,
            rulesetHashMapRaw: omitSourceMaps ? '[]' : this.rulesHashMap.serialize(),
            badFilterRulesRaw: this.badFilterRules.map((r) => r.originalText),
            unsafeRules,
        };
    }

    /**
     * Helper method to get serialized rule set lazy data.
     *
     * @param omitSourceMaps Whether the source map is replaced with an empty
     * string.
     *
     * @returns Serialized rule set lazy data.
     */
    private getSerializedRulesetLazyData(omitSourceMaps: boolean): SerializedRulesetLazyData {
        return {
            sourceMapRaw: omitSourceMaps ? '' : this.sourceMap?.serialize() || '',
            filterIds: Array.from(this.filterList.keys()),
        };
    }

    /** @inheritdoc */
    public async serializeCompact(
        unsafeRules: DeclarativeRule[],
        prettyPrint = true,
        options: SerializeCompactOptions = {},
    ): Promise<string> {
        // A rule set written without the source tables stays without them, so
        // serialization never triggers a rebuild.
        const omitSourceMaps = options.omitSourceMaps === true || this.sourceMapsOmitted;

        if (omitSourceMaps && !this.sourceMapsRebuildable) {
            const id = this.getId();
            // eslint-disable-next-line max-len
            const msg = `Cannot write ruleset '${id}' without the source tables: it was converted with options that an on-demand rebuild cannot replay (external $badfilter rules, excludeCspRules, rule limits, a scoped pass or a combined rule set of several filters); serialize it with its tables or convert it with default options`;
            throw new Error(msg);
        }

        try {
            await this.loadContent();
        } catch (e) {
            const id = this.getId();
            // eslint-disable-next-line max-len
            const msg = `Cannot serialize ruleset '${id}' because of not available source, got error: ${getErrorMessage(e)}`;
            throw new UnavailableRulesetSourceError(msg, id, e as Error);
        }

        // TODO: Improve this code once we introduce multiple filters within a single ruleset.
        // Also, do not forget to change metadata rule's structure to store preprocessed
        // filter lists in an array.
        // Currently, we expect that there is only one filter within a single rule set.
        const filter = this.filterList.values().next().value;

        if (!filter) {
            const id = this.getId();
            const msg = `Cannot serialize ruleset '${id}' because of not available filter list`;
            throw new UnavailableRulesetSourceError(msg, id);
        }

        const content = await filter.getContent();

        // Validate the provided unsafe rules against the stored count.
        //
        // Two valid states are intentionally supported:
        //  - Non-empty `unsafeRules`: used by the unsafe-rule post-pass (see
        //    `@adguard/dnr-rulesets`) which moves unsafe rules out of the
        //    declarative list into metadata. Here the length MUST equal
        //    `unsafeRulesCount`.
        //  - Empty `unsafeRules` (`[]`): used at the initial CLI conversion
        //    stage, where no unsafe rules are excluded yet — the count is still
        //    recorded in `unsafeRulesCount` for capacity tracking, but the
        //    metadata stores an empty set until the post-pass runs.
        //
        // The check therefore only rejects a mismatch when a non-empty array is
        // provided; an empty array is always allowed (initial conversion).
        if (unsafeRules.length > 0 && unsafeRules.length !== this.unsafeRulesCount) {
            const id = this.getId();
            // eslint-disable-next-line max-len
            const msg = `Unsafe rules count is not equal to the length of provided unsafe rules array in rule set '${id}'`;
            throw new Error(msg);
        }

        const envelope: CompactRulesetEnvelope = {
            metadata: this.getSerializedRulesetData(unsafeRules, omitSourceMaps),
            lazyMetadata: this.getSerializedRulesetLazyData(omitSourceMaps),
            filterContent: content,
        };

        if (omitSourceMaps) {
            envelope.sourceMapsOmitted = true;
        }

        if (!this.sourceMapsRebuildable) {
            envelope.sourceMapsRebuildable = false;
        }

        // The converter version describes the rules the rebuilt tables must
        // match, so it is recorded whenever the tables are absent or cannot be
        // rebuilt from the filter text.
        if (omitSourceMaps || !this.sourceMapsRebuildable) {
            envelope.converterVersion = this.converterVersion;
        }

        const unsafeIds = new Set(unsafeRules.map((rule) => rule.id));

        // Exclude unsafe rules from declarative rules. `filter()` returns a
        // new array, so the internal state of the ruleset is never mutated
        // and repeated calls stay independent.
        const declarativeRules = (await this.getDeclarativeRules()).filter((rule) => !unsafeIds.has(rule.id));

        // Metadata rules take the smallest ids not used by any rule of the
        // file, including the unsafe rules stored inside the metadata, so
        // no id appears twice anywhere in the ruleset.
        const usedIds = new Set([...unsafeIds, ...declarativeRules.map((rule) => rule.id)]);

        const metadataRules = MetadataRules.create(envelope, usedIds, prettyPrint);

        return serializeJson([...metadataRules, ...declarativeRules], prettyPrint);
    }
}
