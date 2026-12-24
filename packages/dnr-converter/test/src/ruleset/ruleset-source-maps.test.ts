import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    type MockInstance,
    vi,
} from 'vitest';

import { type DeclarativeRule } from '../../../src/declarative-rule';
import { UnavailableRulesetSourceError } from '../../../src/errors/unavailable-sources-errors';
import { Filter } from '../../../src/filter/filter';
import { type IFilter } from '../../../src/filter/types';
import { FilterConverter } from '../../../src/filter-converter';
import { re2Validator } from '../../../src/re2-regexp/re2-validator';
import { type CompactRulesetContent, parseCompactRuleset } from '../../../src/ruleset/compact-ruleset';
import { type HashWithSource, RulesHashMap } from '../../../src/ruleset/rules-hash-map';
import { RulesetWithSourceMap, type SerializedSourceMaps } from '../../../src/ruleset/ruleset-with-source-map';
import { type Source, SourceMap } from '../../../src/ruleset/source-map';
import { isSafeRule } from '../../../src/utils/is-safe-rule';
import { DNR_CONVERTER_VERSION } from '../../../src/version';
import { loggerMocks } from '../../setup';

/**
 * Path to web-accessible resources used by the test conversions.
 */
const RESOURCES_PATH = '/web-accessible-resources/redirects';

/**
 * Rule set id used by the tests.
 */
const RULESET_ID = 'ruleset_1';

/**
 * Filter id used by the tests.
 */
const FILTER_ID = 1;

/**
 * Rules covering the cases that make ids tricky: plain rules, a rule that
 * becomes several declarative rules, a regexp rule and a redirect rule.
 */
const RULES = [
    '||example.com^',
    '||example.org^$third-party',
    '||example.net^$script',
    '@@||example.io^',
    '||example.com^$document,domain=example.org',
    '/ad[0-9]+/',
    '||redirect.example.com^$redirect=noop.js',
    '||remove.example.com^$removeparam=utm_source',
    '||remove.example.com^$removeparam=utm_medium',
];

/**
 * Decodes the source tables and returns them in a canonical order.
 *
 * The conversion itself produces the tables in the order the asynchronous
 * rule conversion completes, which depends on the awaits inside it, and the
 * rebuild may run another validator implementation, so its entries may come in
 * another order; the tables are equal when they hold the same entries.
 *
 * @param sourceMaps Serialized tables.
 *
 * @returns Canonical representation of the tables.
 */
const canonicalizeSourceMaps = (sourceMaps: SerializedSourceMaps): string => {
    const sources: Source[] = SourceMap.deserializeSources(sourceMaps.sourceMapRaw);

    sources.sort((a, b) => (
        a.declarativeRuleId - b.declarativeRuleId
        || a.sourceRuleIndex - b.sourceRuleIndex
        || a.filterId - b.filterId
    ));

    const entries: HashWithSource[] = RulesHashMap.deserializeSources(sourceMaps.rulesetHashMapRaw);

    entries.sort((a, b) => (
        a.hash - b.hash
        || a.source.filterId - b.source.filterId
        || a.source.sourceRuleIndex - b.source.sourceRuleIndex
    ));

    return JSON.stringify({ sources, entries });
};

/**
 * Converts rules to a rule set with source maps, as the build tool does.
 *
 * @param rules Rule texts.
 * @param filterId Filter id.
 *
 * @returns Converted rule set.
 */
const convertRuleset = async (
    rules: string[] = RULES,
    filterId = FILTER_ID,
): Promise<RulesetWithSourceMap> => {
    const [result] = await new FilterConverter().convert(
        [new Filter(filterId, rules.join('\n'))],
        { withSourceMap: true, resourcesPath: RESOURCES_PATH },
    );

    return result.ruleset as RulesetWithSourceMap;
};

/**
 * Writes a rule set without the source tables, and reads the file back.
 *
 * @param ruleset Rule set to write.
 *
 * @returns Parsed content of the written file.
 */
const writeWithoutSourceMaps = async (
    ruleset: RulesetWithSourceMap,
): Promise<CompactRulesetContent> => {
    const text = await ruleset.serializeCompact([], false, { omitSourceMaps: true });

    return parseCompactRuleset(RULESET_ID, JSON.parse(text));
};

/**
 * Reads a rule set written without the source tables.
 *
 * @param content Parsed content of the rule set file.
 * @param filter Source filter of the rule set.
 *
 * @returns Restored rule set.
 */
const readWithoutSourceMaps = (
    content: CompactRulesetContent,
    filter: IFilter,
): RulesetWithSourceMap => RulesetWithSourceMap.fromCompact(
    RULESET_ID,
    content,
    [filter],
    { resourcesPath: RESOURCES_PATH },
);

/**
 * Returns the ids of the declarative rules of a rule set, unsafe rules
 * included.
 *
 * @param ruleset Rule set.
 *
 * @returns Declarative rule ids.
 */
const getRulesetRuleIds = async (ruleset: RulesetWithSourceMap): Promise<number[]> => {
    const declarativeRules: DeclarativeRule[] = await ruleset.getDeclarativeRules();
    const unsafeRules: DeclarativeRule[] = await ruleset.getUnsafeRules();

    return [...declarativeRules, ...unsafeRules].map((rule) => rule.id);
};

describe('RulesetWithSourceMap without source tables', () => {
    let validatorSpy: MockInstance;

    beforeEach(() => {
        validatorSpy = vi.spyOn(re2Validator, 'isRegexSupported').mockResolvedValue(true);
        loggerMocks.warn.mockClear();
    });

    afterEach(() => {
        validatorSpy.mockRestore();
    });

    describe('serializeCompact', () => {
        it('writes placeholders and the markers instead of the tables', async () => {
            const ruleset = await convertRuleset();

            const content = await writeWithoutSourceMaps(ruleset);

            expect(content.sourceMapsOmitted).toBe(true);
            expect(content.converterVersion).toBe(DNR_CONVERTER_VERSION);
            expect(content.metadata.rulesetHashMapRaw).toBe('[]');
            expect(content.lazyMetadata.sourceMapRaw).toBe('');
            expect(content.lazyMetadata.filterIds).toStrictEqual([FILTER_ID]);
            expect(content.filterContent).toBe(RULES.join('\n'));
            expect(content.declarativeRules.length).toBeGreaterThan(0);
        });

        it('keeps the tables of a rule set written with them', async () => {
            const ruleset = await convertRuleset();

            const text = await ruleset.serializeCompact([], false);
            const content = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            expect(content.sourceMapsOmitted).toBeUndefined();
            expect(content.sourceMapsRebuildable).toBeUndefined();
            expect(content.converterVersion).toBeUndefined();
            expect(content.metadata.rulesetHashMapRaw).not.toBe('[]');
            expect(content.lazyMetadata.sourceMapRaw).not.toBe('');
        });

        it('keeps the converter version of a non-rebuildable with-tables file when it is re-saved', async () => {
            const [result] = await new FilterConverter().convert(
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH, maxNumberOfRules: 1 },
            );
            const text = await result.ruleset.serializeCompact([], false);
            const content = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            expect(content.converterVersion).toBe(DNR_CONVERTER_VERSION);

            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                { ...content, converterVersion: 'previous-converter' },
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { resourcesPath: RESOURCES_PATH },
            );

            const rewritten = parseCompactRuleset(
                RULESET_ID,
                JSON.parse(await restored.serializeCompact([], false)),
            );

            expect(rewritten.converterVersion).toBe('previous-converter');
            expect(rewritten.sourceMapsRebuildable).toBe(false);
        });

        it('writes back the converter version of the file it was read from', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                { ...content, converterVersion: 'previous-converter' },
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { resourcesPath: RESOURCES_PATH },
            );

            const text = await restored.serializeCompact([], false);
            const rewritten = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            expect(rewritten.converterVersion).toBe('previous-converter');
        });

        it('rejects omitting the tables when the conversion used external $badfilter rules', async () => {
            const [dynamic] = await new FilterConverter().convert(
                [new Filter(2, '||example.com^$badfilter')],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH },
            );
            const [result] = await new FilterConverter().convert(
                [new Filter(FILTER_ID, '||example.com^\n||example.org^')],
                {
                    withSourceMap: true,
                    resourcesPath: RESOURCES_PATH,
                    badFilterRules: dynamic.ruleset.getBadFilterRules(),
                },
            );

            await expect(
                result.ruleset.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('rejects omitting the tables when the conversion used rule limits', async () => {
            const [result] = await new FilterConverter().convert(
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH, maxNumberOfRules: 1 },
            );

            await expect(
                result.ruleset.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('rejects omitting the tables for the scoped CSP pass', async () => {
            const cspResult = await new FilterConverter().convertCspRules(
                [new Filter(FILTER_ID, RULES.join('\n'))],
                RESOURCES_PATH,
            );

            await expect(
                cspResult.ruleset.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('rejects omitting the tables when CSP rules are excluded', async () => {
            const [result] = await new FilterConverter().convert(
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH, excludeCspRules: true },
            );

            await expect(
                result.ruleset.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('rejects omitting the tables for a combined rule set of several filters', async () => {
            const [result] = await new FilterConverter().convert(
                [
                    new Filter(FILTER_ID, '||example.com^'),
                    new Filter(2, '||example.org^'),
                ],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH, combine: true },
            );

            await expect(
                result.ruleset.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('keeps rejecting map-less serialization after a with-tables reload', async () => {
            const [result] = await new FilterConverter().convert(
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH, maxNumberOfRules: 1 },
            );

            const text = await result.ruleset.serializeCompact([], false);
            const content = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            expect(content.sourceMapsOmitted).toBeUndefined();
            expect(content.sourceMapsRebuildable).toBe(false);

            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { resourcesPath: RESOURCES_PATH },
            );

            await expect(
                restored.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('rejects omitting the tables of a deserialized rule set marked not rebuildable', async () => {
            const ruleset = await convertRuleset();
            const text = await ruleset.serializeCompact([], false);
            const {
                metadata,
                lazyMetadata,
                declarativeRules,
            } = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            const deserialized = await RulesetWithSourceMap.deserialize(
                RULESET_ID,
                JSON.stringify(metadata),
                async () => JSON.stringify(lazyMetadata),
                async () => JSON.stringify(declarativeRules),
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { resourcesPath: RESOURCES_PATH, rebuildable: false },
            );
            const restored = RulesetWithSourceMap.fromDeserialized(deserialized, 0);

            await expect(
                restored.serializeCompact([], false, { omitSourceMaps: true }),
            ).rejects.toThrow(/cannot replay/);
        });

        it('never adds the tables back to a rule set written without them', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, RULES.join('\n')));

            // Loading the tables must not make the serializer write them.
            await restored.getSerializedSourceMaps();

            const text = await restored.serializeCompact([], false);
            const rewritten = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            expect(rewritten.sourceMapsOmitted).toBe(true);
            expect(rewritten.metadata.rulesetHashMapRaw).toBe('[]');
            expect(rewritten.lazyMetadata.sourceMapRaw).toBe('');
        });
    });

    describe('rebuild', () => {
        it('rebuilds both tables byte for byte', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, RULES.join('\n')));
            const actual = await restored.getSerializedSourceMaps();

            expect(canonicalizeSourceMaps(actual)).toBe(canonicalizeSourceMaps(expected));
            expect(restored.isSourceMapsOmitted()).toBe(true);
            expect(loggerMocks.warn).not.toHaveBeenCalled();
        });

        it('rebuilds the tables with the ambient regexp validator', async () => {
            // Build and rebuild with the same rejecting validator, as a Node
            // caller does: a rule whose conversion depends on the validator,
            // such as a `$removeparam` rule that falls back to a URL filter,
            // must get the same id in both conversions.
            validatorSpy.mockRestore();

            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const expected = await ruleset.getSerializedSourceMaps();

            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, RULES.join('\n')));
            const actual = await restored.getSerializedSourceMaps();

            expect(canonicalizeSourceMaps(actual)).toBe(canonicalizeSourceMaps(expected));
        });

        it('gives the same answers as a rule set with the tables', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, RULES.join('\n')));

            const ruleIds = await getRulesetRuleIds(ruleset);

            expect(await restored.getDeclarativeRules()).toStrictEqual(await ruleset.getDeclarativeRules());

            for (const ruleId of ruleIds) {
                // eslint-disable-next-line no-await-in-loop
                const expectedSources = await ruleset.getSourceRuleIndexes(ruleId);
                // eslint-disable-next-line no-await-in-loop
                const actualSources = await restored.getSourceRuleIndexes(ruleId);

                expect(actualSources).toStrictEqual(expectedSources);

                for (const source of expectedSources) {
                    // eslint-disable-next-line no-await-in-loop
                    const expectedIds = await ruleset.getDeclarativeRulesIdsBySourceRuleIndex(source);
                    // eslint-disable-next-line no-await-in-loop
                    const actualIds = await restored.getDeclarativeRulesIdsBySourceRuleIndex(source);

                    expect(actualIds).toStrictEqual(expectedIds);
                }

                // eslint-disable-next-line no-await-in-loop
                const expectedRules = await ruleset.getRulesById(ruleId);
                // eslint-disable-next-line no-await-in-loop
                const actualRules = await restored.getRulesById(ruleId);

                expect(actualRules).toStrictEqual(expectedRules);
            }
        });

        it('throws on a synchronous hash map read before the rebuild', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, RULES.join('\n')));

            expect(() => restored.getRulesHashMap()).toThrow(UnavailableRulesetSourceError);

            const hashMap = await restored.loadRulesHashMap();

            expect(restored.getRulesHashMap()).toBe(hashMap);
        });

        it('releases the rebuilt tables on unload', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, RULES.join('\n')));

            await restored.loadRulesHashMap();
            expect(() => restored.getRulesHashMap()).not.toThrow();

            restored.unloadContent();

            expect(() => restored.getRulesHashMap()).toThrow(UnavailableRulesetSourceError);
        });

        it('returns the loaded tables to in-flight getters when unloaded during the rebuild', async () => {
            const ruleset = await convertRuleset();
            const expectedSourceMaps = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);
            const ruleId = content.declarativeRules[0].id;
            const expectedIndexes = await ruleset.getSourceRuleIndexes(ruleId);
            const expectedRuleIds = await ruleset.getDeclarativeRulesIdsBySourceRuleIndex(expectedIndexes[0]);

            let resolveContent!: (text: string) => void;
            let markStarted!: () => void;
            const started = new Promise<void>((resolve) => {
                markStarted = resolve;
            });
            const filter = new Filter(FILTER_ID, () => {
                markStarted();
                return new Promise<string>((resolve) => {
                    resolveContent = resolve;
                });
            });

            const restored = readWithoutSourceMaps(content, filter);

            const hashMapPromise = restored.loadRulesHashMap();
            const indexesPromise = restored.getSourceRuleIndexes(ruleId);
            const serializedPromise = restored.getSerializedSourceMaps();
            const ruleIdsPromise = restored.getDeclarativeRulesIdsBySourceRuleIndex(expectedIndexes[0]);

            // Wait until the rebuild is waiting for the filter text, then
            // unload while the source-table load is in flight.
            await started;
            restored.unloadContent();
            resolveContent(RULES.join('\n'));

            const [hashMap, indexes, serialized, ruleIds] = await Promise.all([
                hashMapPromise,
                indexesPromise,
                serializedPromise,
                ruleIdsPromise,
            ]);

            expect(indexes).toStrictEqual(expectedIndexes);
            expect(ruleIds).toStrictEqual(expectedRuleIds);
            expect(canonicalizeSourceMaps(serialized)).toBe(canonicalizeSourceMaps(expectedSourceMaps));
            expect(RulesHashMap.deserializeSources(hashMap.serialize()).length).toBeGreaterThan(0);
            expect(hashMap.serialize()).toBe(serialized.rulesetHashMapRaw);
        });

        it('returns the source rules to an in-flight getRulesById when unloaded during the rebuild', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const ruleId = content.declarativeRules[0].id;
            const expectedRules = await ruleset.getRulesById(ruleId);
            expect(expectedRules.length).toBeGreaterThan(0);

            let callCount = 0;
            let resolveContent!: (text: string) => void;
            let markStarted!: () => void;
            const started = new Promise<void>((resolve) => {
                markStarted = resolve;
            });
            const filter = new Filter(FILTER_ID, () => {
                callCount += 1;
                markStarted();
                if (callCount === 1) {
                    return new Promise<string>((resolve) => {
                        resolveContent = resolve;
                    });
                }
                return Promise.resolve(RULES.join('\n'));
            });

            const restored = readWithoutSourceMaps(content, filter);
            const rulesPromise = restored.getRulesById(ruleId);

            await started;
            restored.unloadContent();
            resolveContent(RULES.join('\n'));

            expect(await rulesPromise).toStrictEqual(expectedRules);
        });

        it('drops entries whose declarative rule is not in the rule set', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);

            // A filter text that converts to other rules than the ones stored
            // in the file.
            const tamperedText = ['||other.example.org^', '||another.example.org^'].join('\n');
            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, tamperedText));

            const actual: SerializedSourceMaps = await restored.getSerializedSourceMaps();

            // Every source entry belongs to a rule that is not in the rule set.
            expect(actual.sourceMapRaw).toBe('');
            expect(loggerMocks.warn).toHaveBeenCalled();
        });

        it('logs a rule of the rule set that the rebuild does not produce', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);

            // The rebuild sees the text without the first rule, so that rule
            // of the file gets no source entry.
            const restored = readWithoutSourceMaps(
                content,
                new Filter(FILTER_ID, RULES.slice(1).join('\n')),
            );

            await restored.getSerializedSourceMaps();

            expect(loggerMocks.warn).toHaveBeenCalled();

            // The rules the rebuild still produces keep their sources.
            const declarativeRules = await restored.getDeclarativeRules();
            const withSource = await Promise.all(declarativeRules.map(async ({ id }) => (
                (await restored.getSourceRuleIndexes(id)).length > 0
            )));

            expect(withSource.some(Boolean)).toBe(true);
        });

        it('rebuilds entries for unsafe rules stored in the metadata', async () => {
            const rules = [...RULES, '||unsafe.example.com^$redirect=noop.js'];
            const ruleset = await convertRuleset(rules);
            const unsafeRules = (await ruleset.getDeclarativeRules()).filter((rule) => !isSafeRule(rule));

            expect(unsafeRules.length).toBeGreaterThan(0);

            const text = await ruleset.serializeCompact(
                unsafeRules,
                false,
                { omitSourceMaps: true },
            );
            const content = parseCompactRuleset(RULESET_ID, JSON.parse(text));
            const restored = readWithoutSourceMaps(content, new Filter(FILTER_ID, rules.join('\n')));

            // The unsafe rules are no longer declarative rules of the file, so
            // the rebuild must take their ids from the metadata.
            const declarativeRules = await restored.getDeclarativeRules();
            expect(declarativeRules.some((rule) => rule.id === unsafeRules[0].id)).toBe(false);

            const sourceRules = (await Promise.all(
                unsafeRules.map((rule) => restored.getRulesById(rule.id)),
            )).flat();

            expect(sourceRules.length).toBeGreaterThan(0);
            expect(sourceRules.some(({ sourceRule }) => sourceRule.includes('unsafe.example.com')))
                .toBe(true);
        });

        it('rebuilds a rule set deserialized through the string loaders', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const text = await ruleset.serializeCompact([], false, { omitSourceMaps: true });
            const {
                metadata,
                lazyMetadata,
                declarativeRules,
            } = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            const deserialized = await RulesetWithSourceMap.deserialize(
                RULESET_ID,
                JSON.stringify(metadata),
                async () => JSON.stringify(lazyMetadata),
                async () => JSON.stringify(declarativeRules),
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { omitted: true, resourcesPath: RESOURCES_PATH },
            );

            const restored = RulesetWithSourceMap.fromDeserialized(deserialized, 0);
            const actual = await restored.getSerializedSourceMaps();

            expect(restored.isSourceMapsOmitted()).toBe(true);
            expect(canonicalizeSourceMaps(actual)).toBe(canonicalizeSourceMaps(expected));
        });
    });

    describe('hash map loading', () => {
        it('returns the hash map of a rule set with the tables without loading its content', async () => {
            const ruleset = await convertRuleset();
            const text = await ruleset.serializeCompact([], false);
            const content = parseCompactRuleset(RULESET_ID, JSON.parse(text));

            const getContent = vi.fn(async () => RULES.join('\n'));
            const filter: IFilter = new Filter(FILTER_ID, getContent);
            const restored = RulesetWithSourceMap.fromCompact(RULESET_ID, content, [filter]);

            const hashMap = await restored.loadRulesHashMap();

            expect(hashMap).toBeDefined();
            expect(getContent).not.toHaveBeenCalled();
        });

        it('does not load the content when the map was already rebuilt', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const getContent = vi.fn(async () => RULES.join('\n'));
            const filter: IFilter = new Filter(FILTER_ID, getContent);
            const restored = readWithoutSourceMaps(content, filter);

            await restored.loadRulesHashMap();
            expect(getContent).toHaveBeenCalledTimes(1);

            getContent.mockClear();
            await restored.loadRulesHashMap();

            expect(getContent).not.toHaveBeenCalled();
        });
    });

    describe('filter text', () => {
        it('keeps the content of the provider filters loaded', async () => {
            const ruleset = await convertRuleset();
            const content = await writeWithoutSourceMaps(ruleset);
            const filter = new Filter(FILTER_ID, async () => RULES.join('\n'));
            const unloadSpy = vi.spyOn(filter, 'unloadContent');
            const restored = readWithoutSourceMaps(content, filter);

            const texts = await restored.getFilterTexts();

            expect(texts).toStrictEqual([RULES.join('\n')]);
            expect(unloadSpy).not.toHaveBeenCalled();
        });
    });

    describe('cache', () => {
        it('reuses the cached tables instead of rebuilding', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const getContent = vi.fn(async () => RULES.join('\n'));
            const filter: IFilter = new Filter(FILTER_ID, getContent);

            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [filter],
                {
                    resourcesPath: RESOURCES_PATH,
                    loadFromCache: async () => expected,
                },
            );

            await expect(restored.getSerializedSourceMaps()).resolves.toStrictEqual(expected);
            // The tables come from the cache, so no reconversion reads the text.
            expect(getContent).not.toHaveBeenCalled();

            // The source text still comes from the filter itself.
            const [ruleId] = (await restored.getDeclarativeRules()).map((rule) => rule.id);
            const sourceRules = await restored.getRulesById(ruleId);

            expect(sourceRules.length).toBeGreaterThan(0);
            expect(RULES).toContain(sourceRules[0].sourceRule);
        });

        it('releases cached tables on unload and reads them again next time', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const loadFromCache = vi.fn(async () => expected);
            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [new Filter(FILTER_ID, RULES.join('\n'))],
                { resourcesPath: RESOURCES_PATH, loadFromCache },
            );

            await restored.getSerializedSourceMaps();

            restored.unloadContent();

            expect(() => restored.getRulesHashMap()).toThrow(UnavailableRulesetSourceError);

            await expect(restored.getSerializedSourceMaps()).resolves.toStrictEqual(expected);
            expect(loadFromCache).toHaveBeenCalledTimes(2);
        });

        it('stores the rebuilt tables in the cache', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const saved: SerializedSourceMaps[] = [];
            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [new Filter(FILTER_ID, RULES.join('\n'))],
                {
                    resourcesPath: RESOURCES_PATH,
                    loadFromCache: async () => undefined,
                    saveToCache: async (maps) => {
                        saved.push(maps);
                    },
                },
            );

            await restored.getSerializedSourceMaps();

            expect(saved).toHaveLength(1);
            expect(canonicalizeSourceMaps(saved[0])).toBe(canonicalizeSourceMaps(expected));
        });

        it('rebuilds when reading the cache fails', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [new Filter(FILTER_ID, RULES.join('\n'))],
                {
                    resourcesPath: RESOURCES_PATH,
                    loadFromCache: async () => {
                        throw new Error('cache read failed');
                    },
                },
            );

            const actual = await restored.getSerializedSourceMaps();

            expect(canonicalizeSourceMaps(actual)).toBe(canonicalizeSourceMaps(expected));
            expect(loggerMocks.warn).toHaveBeenCalled();
        });

        it('rebuilds when the cached tables cannot be parsed', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [new Filter(FILTER_ID, RULES.join('\n'))],
                {
                    resourcesPath: RESOURCES_PATH,
                    loadFromCache: async () => ({
                        sourceMapRaw: '%%not-a-source-map%%',
                        rulesetHashMapRaw: '[]',
                    }),
                },
            );

            const actual = await restored.getSerializedSourceMaps();

            expect(canonicalizeSourceMaps(actual)).toBe(canonicalizeSourceMaps(expected));
            expect(loggerMocks.warn).toHaveBeenCalled();
        });

        it('returns the rebuilt tables when caching them fails', async () => {
            const ruleset = await convertRuleset();
            const expected = await ruleset.getSerializedSourceMaps();
            const content = await writeWithoutSourceMaps(ruleset);

            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [new Filter(FILTER_ID, RULES.join('\n'))],
                {
                    resourcesPath: RESOURCES_PATH,
                    loadFromCache: async () => undefined,
                    saveToCache: async () => {
                        throw new Error('cache write failed');
                    },
                },
            );

            const actual = await restored.getSerializedSourceMaps();

            expect(canonicalizeSourceMaps(actual)).toBe(canonicalizeSourceMaps(expected));
            expect(loggerMocks.warn).toHaveBeenCalled();
        });
    });

    describe('$badfilter', () => {
        /**
         * Converts a dynamic rule set with the provided rules.
         *
         * @param rules Dynamic rules.
         *
         * @returns Converted rule set.
         */
        const convertDynamicRuleset = async (rules: string[]): Promise<RulesetWithSourceMap> => {
            const [result] = await new FilterConverter().convert(
                [new Filter(2, rules.join('\n'))],
                { withSourceMap: true, resourcesPath: RESOURCES_PATH },
            );

            return result.ruleset as RulesetWithSourceMap;
        };

        /**
         * Builds a map-less static rule set with the provided rules.
         *
         * @param rules Static rules.
         *
         * @returns Rule set written without the source tables, and restored.
         */
        const createStaticRuleset = async (rules: string[]): Promise<RulesetWithSourceMap> => {
            const ruleset = await convertRuleset(rules);
            const content = await writeWithoutSourceMaps(ruleset);

            return readWithoutSourceMaps(content, new Filter(FILTER_ID, rules.join('\n')));
        };

        it('skips a rule set that cannot hold a target', async () => {
            const staticRuleset = await createStaticRuleset([
                '||target.example.com^',
                '||other.example.org^',
            ]);
            const loadRulesHashMapSpy = vi.spyOn(staticRuleset, 'loadRulesHashMap');

            const dynamic = await convertDynamicRuleset(['||nomatch.example.net^$badfilter']);
            const result = await new FilterConverter().computeRulesToDisable([dynamic], [staticRuleset]);

            expect(result).toStrictEqual([]);
            expect(loadRulesHashMapSpy).not.toHaveBeenCalled();
        });

        it('does not skip a rule set when a $badfilter rule has no pattern', async () => {
            const staticRuleset = await createStaticRuleset(['$script,domain=target.example']);
            const loadRulesHashMapSpy = vi.spyOn(staticRuleset, 'loadRulesHashMap');

            // The second `$badfilter` has a pattern that matches nothing; the
            // pattern-less one must keep the rule set a candidate.
            const dynamic = await convertDynamicRuleset([
                '$script,domain=target.example,badfilter',
                '||nomatch.example^$badfilter',
            ]);
            const result = await new FilterConverter().computeRulesToDisable([dynamic], [staticRuleset]);

            expect(loadRulesHashMapSpy).toHaveBeenCalled();
            expect(result).toHaveLength(1);
            expect(result[0].disableRuleIds).toHaveLength(1);
        });

        it('cancels a built-in rule from a user $badfilter rule', async () => {
            const staticRuleset = await createStaticRuleset([
                '||target.example.com^',
                '||other.example.org^',
            ]);

            const dynamic = await convertDynamicRuleset(['||target.example.com^$badfilter']);
            const result = await new FilterConverter().computeRulesToDisable([dynamic], [staticRuleset]);

            expect(result).toHaveLength(1);
            expect(result[0].rulesetId).toBe(RULESET_ID);
            expect(result[0].disableRuleIds).toHaveLength(1);
        });

        it('logs a rule set whose filter text cannot be read instead of skipping it silently', async () => {
            const ruleset = await convertRuleset(['||target.example.com^']);
            const content = await writeWithoutSourceMaps(ruleset);
            const unreadable = new Filter(FILTER_ID, async () => {
                throw new Error('no source');
            });
            const restored = readWithoutSourceMaps(content, unreadable);
            loggerMocks.warn.mockClear();

            const dynamic = await convertDynamicRuleset(['||target.example.com^$badfilter']);
            const result = await new FilterConverter().computeRulesToDisable([dynamic], [restored]);

            expect(result).toStrictEqual([]);
            expect(loggerMocks.warn).toHaveBeenCalled();
        });

        it('logs a rule set with no filter text instead of treating it as no target', async () => {
            const ruleset = await convertRuleset(['||target.example.com^']);
            const content = await writeWithoutSourceMaps(ruleset);
            // The file names the filter, but no filter is provided.
            const restored = RulesetWithSourceMap.fromCompact(
                RULESET_ID,
                content,
                [],
                { resourcesPath: RESOURCES_PATH },
            );
            loggerMocks.warn.mockClear();

            const dynamic = await convertDynamicRuleset(['||nomatch.example.net^$badfilter']);
            const result = await new FilterConverter().computeRulesToDisable([dynamic], [restored]);

            expect(result).toStrictEqual([]);
            expect(loggerMocks.warn).toHaveBeenCalled();
        });

        it('does not load anything without dynamic $badfilter rules', async () => {
            const staticRuleset = await createStaticRuleset(['||target.example.com^']);
            const loadRulesHashMapSpy = vi.spyOn(staticRuleset, 'loadRulesHashMap');
            const getFilterTextsSpy = vi.spyOn(staticRuleset, 'getFilterTexts');

            const dynamic = await convertDynamicRuleset(['||other.example.org^']);
            const result = await new FilterConverter().computeRulesToDisable([dynamic], [staticRuleset]);

            expect(result).toStrictEqual([]);
            expect(loadRulesHashMapSpy).not.toHaveBeenCalled();
            expect(getFilterTextsSpy).not.toHaveBeenCalled();
        });
    });
});
