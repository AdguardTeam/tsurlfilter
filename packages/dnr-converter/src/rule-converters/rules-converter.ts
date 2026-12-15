/* eslint-disable jsdoc/require-description-complete-sentence  */
/**
 * @file Describes the conversion process from {@link Rule}
 * to declarative rules {@link DeclarativeRule} via applying `$badfilter` rules
 * {@link RulesConverter.applyBadFilter} and checks for specified
 * limitations {@link RulesConverter.checkLimitations}.
 *
 *                                                  Conversion
 *
 *       Single entry point      │                FilterConverter             │             RulesConverter
 *                               │                                            │
 *                               │       Perform the conversion at the        │      Perform the conversion at the
 *                               │       filter level.                        │      rules level.
 *                               │                                            │
 *  withSourceMap selects the    │       Validate options: resourcesPath,     │
 *  conversion mode:             │       max rule counts, etc.                │
 *  - false/omitted → Ruleset    │      ┌────────────────────────────────┐    │
 *  - true → RulesetWithSourceMap│     ┌┤                                │    │
 * ┌─────────────────────────┐   │     ││      checkConverterOptions()   │    │
 * │  FilterConverter        ├───┼────►│┤                                │    │
 * │     .convert()          │   │     │└────────────────────────────────┘    │
 * └─────────────────────────┘   │     │                                      │
 *                               │     │ Parse filter text into Rules. │
 *                               │     │ When withSourceMap is true and       │
 *                               │     │ options.badFilterRules is provided,  │
 *                               │     │ they are applied in applyBadFilter() │
 *                               │     │ together with the in-list badfilters.│
 *                               │     │ For simple mode they are not applied.│
 *                               │     │┌────────────────────────────────┐    │
 *                               │     └┤                                │    │
 *                               │      │   RulesScanner.scanFilters()   │    │
 *                               │  ┌───┤                                │    │
 *                               │  │   └────────────────────────────────┘    │  Filter rules affected by $badfilter
 *                               │  │                                         │  within one filter, then group the rules
 *                               │  │                                         │  based on modifiers, requiring specific
 *                               │  │    Convert scanned network rules to DNR.│  conversion processes such as
 *                               │  │   ┌────────────────────────────────┐    │  post-processing for similar rules.
 *                               │  └──►│                                │    │   ┌────────────────────────────────┐
 *                               │      │   RulesConverter.convert()     ├────┼───┤                                │
 *                               │      │                                │    │   │        applyBadFilter()        │
 *                               │      └────────────────────────────────┘    │ ┌─┤                                │
 *                               │                                            │ │ └────────────────────────────────┘
 *                               │                                            │ │
 *                               │                                            │ │ Each group of rules within a single
 *                               │                                            │ │ filter has its converter that performs
 *                               │                                            │ │ the conversion, then combines the
 *                               │                                            │ │ results and returns them.
 *                               │                                            │ │
 *                               │                                            │ │ For details, please go to the
 *                               │                                            │ │ regular-rule-converter.ts schema.
 *                               │                                            │ │ ┌────────────────────────────────┐
 *                               │                                            │ └►│                                │
 *                               │                                            │   │          convertRules()        │
 *                               │                                            │ ┌─┤                                │
 *                               │                                            │ │ └────────────────────────────────┘
 *                               │                                            │ │
 *                               │                                            │ │ The declarative rules are checked to
 *                               │                                            │ │ ensure they meet the specified
 *                               │                                            │ │ constraints, and if necessary,
 *                               │                                            │ │ some rules are removed.
 *                               │                                            │ │ ┌────────────────────────────────┐
 *                               │                                            │ └►│                                │
 *                               │                                            │   │         checkLimitations()     │
 *                               │   ┌────────────────────────────────────────┼───┤                                │
 *                               │   │                                        │   └────────────────────────────────┘
 *                               │   │   Wrap conversion output into a        │
 *                               │   │   RulesetWithSourceMap when            │
 *                               │   │   withSourceMap is true.               │
 *                               │   │   Otherwise creates a simple Ruleset   │
 *                               │   │   directly, without this step.         │
 *                               │   │  ┌────────────────────────────────┐    │
 *                               │   └─►│                                │    │
 *                               │      │    collectConvertedResult()    │    │
 *                               │      │    (withSourceMap: true only)  │    │
 *                               │      └────────────────────────────────┘    │
 *                               │                                            │
 *─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─│─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─  ─ ─ ─ ─│
 *                               │                                            │
 *  Separate entry point, called │  Matches $badfilter rules from dynamic     │
 *  after convert() via          │  rulesets against all static rulesets and  │
 *  FilterConverter              │  returns the declarative rule IDs to       │
 *  .computeRulesToDisable().    │  disable per static ruleset.               │
 *  Not part of the main         │ ┌────────────────────────────────────────┐ │
 *  conversion flow.             │ │                                        │ │
 * ┌─────────────────────────┐   │ │                                        │ │
 * │ FilterConverter         ├───┼►│  collectDeclarativeRulesToCancel()     │ │
 * │ .computeRulesToDisable  │   │ │  (withSourceMap: true rulesets only)   │ │
 * └─────────────────────────┘   │ │                                        │ │
 *                               │ └────────────────────────────────────────┘ │
 */
/* eslint-enable jsdoc/require-description-complete-sentence */

import { type DeclarativeRule } from '../declarative-rule';
import {
    type ConversionError,
    InvalidDeclarativeRuleError,
    isConversionError,
    UnsupportedModifierError,
} from '../errors/conversion-errors';
import {
    type LimitationError,
    TooManyRegexpRulesError,
    TooManyRulesError,
    TooManyUnsafeRulesError,
} from '../errors/limitation-errors';
import { type FilterConverterOptions } from '../filter-converter/filter-converter-options';
import { UrlTransformRulesConverter } from '../grouped-rules-converters/url-transform-converter';
import { Rule } from '../rule/rule';
import { RuleBadfilter } from '../rule/rule-badfilter';
import { type ScannedFilter } from '../rules-scanner';
import { type Source } from '../ruleset/source-map';
import { isSafeRule } from '../utils/is-safe-rule';
import { Lazy } from '../utils/lazy';

import { type ConvertedRules } from './converted-rules';
import { CspConverter } from './csp-converter';
import { CspRulesResolver } from './csp-rules-resolver';
import { RegularRuleConverter } from './regular-rule-converter';
import { RemoveHeaderConverter } from './remove-header-converter';
import { type GroupedRules, RulesGroup, RulesGrouper } from './rules-grouper';

/**
 * Array of tuples where the first element is a filter ID
 * and the second element is a {@link GroupedRules}.
 */
type FiltersIdsWithGroupedRules = [number, GroupedRules][];

/**
 * Class that converts list of {@link Rule} into list of {@link DeclarativeRule}.
 */
export class RulesConverter {
    /**
     * Minimum allowed ID for a declarative rule.
     *
     * Note 1: The declarative ID of a rule must be a natural number.
     * Note 2: `1` is reserved for the metadata rule.
     */
    private static readonly MIN_DECLARATIVE_RULE_ID = 2;

    /**
     * Maximum allowed ID for a declarative rule.
     *
     * Note: The declarative identifier of a rule must be less than signed 32-bit
     * integer. The maximum value of a signed 32-bit integer is 2^31 - 1.
     *
     * @see {@link https://groups.google.com/a/chromium.org/g/chromium-extensions/c/yVb56u5Vf0s?}
     */
    private static readonly MAX_DECLARATIVE_RULE_ID = 2 ** 31 - 1;

    /**
     * Map of converters for each rules group.
     */
    private static readonly CONVERTERS = {
        [RulesGroup.Regular]: RegularRuleConverter,
        [RulesGroup.Csp]: CspConverter,
        [RulesGroup.RemoveHeader]: RemoveHeaderConverter,
        [RulesGroup.UrlTransform]: UrlTransformRulesConverter,
    };

    /**
     * Converts list of {@link ScannedFilter} into {@link ConvertedRules} by:
     * 1. Applying `$badfilter` rules
     * 2. For each group of rules (inside one filter) runs specified converter.
     *
     * TODO: The `$removeparam`, `$removeheader`, `$csp` converters
     * can also combine rules across multiple filters.
     *
     * @see {@link RulesConverter.CONVERTERS}.
     *
     * @param scannedFilters List of {@link ScannedFilter} to convert.
     * @param options Options for conversion.
     *
     * @returns Result object of {@link ConvertedRules}.
     */
    public static async convert(
        scannedFilters: ScannedFilter[],
        options?: FilterConverterOptions,
    ): Promise<ConvertedRules> {
        const extraBadFilterRules = options && 'badFilterRules' in options
            ? options.badFilterRules
            : undefined;
        const filters = extraBadFilterRules
            ? RulesConverter.applyBadFilter(scannedFilters, extraBadFilterRules)
            : RulesConverter.applyBadFilter(scannedFilters);

        return RulesConverter.convertGroupedFilters(filters, options);
    }

    /**
     * Resolves CSP exceptions and converts the remaining CSP rules.
     *
     * Blocking rules which cannot be converted are excluded from resolution
     * and reported once, as they fail the conversion pass anyway.
     *
     * @param scannedFilters Scanned filters containing CSP and `$badfilter` rules.
     * @param options Options for conversion.
     *
     * @returns Converted CSP rules.
     */
    public static async convertCspRules(
        scannedFilters: ScannedFilter[],
        options?: FilterConverterOptions,
    ): Promise<ConvertedRules> {
        const extraBadFilterRules = options && 'badFilterRules' in options
            ? options.badFilterRules
            : undefined;
        const filters = extraBadFilterRules
            ? RulesConverter.applyBadFilter(scannedFilters, extraBadFilterRules)
            : RulesConverter.applyBadFilter(scannedFilters);
        const cspRules = filters.flatMap(([, groupedRules]) => groupedRules[RulesGroup.Csp]);
        const blockingPreflightResults = await Promise.all(filters.map(async ([filterId, groupedRules]) => (
            new CspConverter(options?.resourcesPath).convert(
                filterId,
                groupedRules[RulesGroup.Csp].filter((rule) => !rule.allowlist),
                new Set(),
            )
        )));
        const blockingPreflightErrors = blockingPreflightResults.flatMap(({ errors }) => errors);
        const invalidBlockingRules = new Set(blockingPreflightErrors.flatMap((error) => (
            isConversionError(error) ? [error.rule] : []
        )));
        const invalidCspExceptions = new Map<Rule, Error>();
        const validCspRules = cspRules.filter((rule) => {
            if (!rule.allowlist) {
                return !invalidBlockingRules.has(rule);
            }

            const reason = CspRulesResolver.getUnprocessableReason(rule);
            if (reason !== null) {
                invalidCspExceptions.set(rule, new UnsupportedModifierError(reason, rule));
                return false;
            }

            return true;
        });
        const {
            rules: resolvedCspRules,
            excludedRequestDomains,
            unsupportedExceptions,
        } = CspRulesResolver.resolve(validCspRules);
        const resolvedCspRulesSet = new Set(resolvedCspRules);
        const resolvedFilters: FiltersIdsWithGroupedRules = filters.map(([filterId, groupedRules]) => [
            filterId,
            {
                ...groupedRules,
                [RulesGroup.Csp]: groupedRules[RulesGroup.Csp]
                    .filter((rule) => resolvedCspRulesSet.has(rule)),
            },
        ]);

        const converted = await RulesConverter.convertGroupedFilters(
            resolvedFilters,
            options,
            excludedRequestDomains,
        );

        return {
            ...converted,
            errors: [
                ...blockingPreflightErrors,
                ...invalidCspExceptions.values(),
                ...unsupportedExceptions.map((rule) => new UnsupportedModifierError(
                    CspRulesResolver.UNRESOLVABLE_EXCEPTION_MESSAGE,
                    rule,
                )),
                ...converted.errors,
            ],
        };
    }

    /**
     * Converts already grouped filters.
     *
     * @param filters Filter IDs with grouped rules.
     * @param options Options for conversion.
     * @param excludedRequestDomains Domains excluded from resolved CSP rules.
     *
     * @returns Converted rules.
     */
    private static async convertGroupedFilters(
        filters: FiltersIdsWithGroupedRules,
        options?: FilterConverterOptions,
        excludedRequestDomains: Map<Rule, string[]> = new Map(),
    ): Promise<ConvertedRules> {
        let converted: ConvertedRules = {
            sourceMapValues: [],
            declarativeRules: [],
            errors: [],
        };

        /**
         * Set to store unique IDs of declarative rules, it will be modified
         * during the conversion process after each converted rule.
         *
         * Note: since we apply post-converting processing via grouping similar
         * rules for some modifiers, we may have some "released" IDs, but we
         * suppose that 2^31-1 is enough for all rules even with such not used
         * IDs, so to keep the code simple we don't delete them from the set
         * after conversion.
         */
        const uniqueIds = new Set<number>();

        for (const [filterId, groupedRules] of filters) {
            const {
                sourceMapValues,
                declarativeRules,
                errors,
                // eslint-disable-next-line no-await-in-loop
            } = await RulesConverter.convertRules(
                filterId,
                groupedRules,
                uniqueIds,
                options,
                excludedRequestDomains,
            );

            converted.sourceMapValues = converted.sourceMapValues.concat(sourceMapValues);
            converted.declarativeRules = converted.declarativeRules.concat(declarativeRules);
            converted.errors = converted.errors.concat(errors);
        }

        converted = RulesConverter.checkLimitations(
            converted,
            options?.maxNumberOfRules,
            options?.maxNumberOfUnsafeRules,
            options?.maxNumberOfRegexpRules,
        );

        if (!RulesConverter.checkRulesHaveUniqueIds(converted.declarativeRules)) {
            throw new Error('Declarative rules have non-unique identifiers.');
        }

        if (!RulesConverter.checkRulesHaveCorrectIds(converted.declarativeRules)) {
            throw new Error('Declarative rules have incorrect identifiers.');
        }

        return converted;
    }

    /**
     * Converts filter's {@link GroupedRules} into {@link ConvertedRules}.
     *
     * @param filterId The filter ID.
     * @param groupsRules {@link GroupedRules} to convert.
     * @param usedIds Set with already used IDs to exclude duplications in IDs.
     * @param options Options for conversion.
     * @param excludedRequestDomains Domains excluded from resolved CSP rules.
     *
     * @returns Result object of {@link ConvertedRules}.
     */
    private static async convertRules(
        filterId: number,
        groupsRules: GroupedRules,
        usedIds: Set<number>,
        options?: FilterConverterOptions,
        excludedRequestDomains: Map<Rule, string[]> = new Map(),
    ): Promise<ConvertedRules> {
        const converted: ConvertedRules = {
            sourceMapValues: [],
            declarativeRules: [],
            errors: [],
        };

        // Map because RulesGroup values are numbers
        const groups = Object.keys(groupsRules).map(Number);
        const groupResults = await Promise.all(groups.map(async (key: RulesGroup) => {
            if (key === RulesGroup.BadFilter) {
                return null;
            }

            const rules = groupsRules[key];
            if (!rules || rules.length === 0) {
                return null;
            }

            const skipRegexValidation = options?.skipRegexValidation;

            let converter: RegularRuleConverter;
            if (key === RulesGroup.Csp) {
                converter = new CspConverter(
                    options?.resourcesPath,
                    excludedRequestDomains,
                    skipRegexValidation,
                );
            } else {
                // The CSP converter is the only one with another constructor
                // signature, and it is handled above. The map itself is typed
                // as a union of all converters, so the constructor type is
                // narrowed here.
                const Converter = RulesConverter.CONVERTERS[key] as typeof RegularRuleConverter;
                converter = new Converter(options?.resourcesPath, skipRegexValidation);
            }

            return converter.convert(
                filterId,
                rules,
                usedIds,
            );
        }));

        for (const result of groupResults) {
            if (result === null) {
                continue;
            }
            converted.sourceMapValues = converted.sourceMapValues.concat(result.sourceMapValues);
            converted.declarativeRules = converted.declarativeRules.concat(result.declarativeRules);
            converted.errors = converted.errors.concat(result.errors);
        }

        return converted;
    }

    /**
     * Checks that IDs of a list of {@link DeclarativeRule} fit into the range of 1 to 2^31-1.
     *
     * This check is needed because we have post-converting grouping rules,
     * where some code could easily change any part of an already converted DNR
     * rule, and we would receive a critical error.
     * That's why we added post-processing checks.
     *
     * @see {@link https://groups.google.com/a/chromium.org/g/chromium-extensions/c/yVb56u5Vf0s?}
     *
     * @param rules List of {@link DeclarativeRule}.
     *
     * @returns `true` if every rule ID fit in allowed range, otherwise `false`.
     */
    private static checkRulesHaveCorrectIds(rules: DeclarativeRule[]): boolean {
        return rules.every(({ id }) => (
            id >= RulesConverter.MIN_DECLARATIVE_RULE_ID
            && id <= RulesConverter.MAX_DECLARATIVE_RULE_ID
        ));
    }

    /**
     * Checks that list of {@link DeclarativeRule} have unique IDs.
     *
     * This check is needed because we have post-converting grouping rules,
     * where some code could easily change any part of an already converted DNR
     * rule, and we would receive a critical error.
     * That's why we added post-processing checks.
     *
     * @param rules List of {@link DeclarativeRule}.
     *
     * @returns `true` if every rule have unique ID, otherwise `false`.
     */
    private static checkRulesHaveUniqueIds(rules: DeclarativeRule[]): boolean {
        const uniqueIds = new Set<number>();

        for (const { id } of rules) {
            if (uniqueIds.has(id)) {
                return false;
            }

            uniqueIds.add(id);
        }

        return true;
    }

    /**
     * Checks whether the {@link DeclarativeRule} is regex.
     *
     * @see {@link https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#property-RuleCondition-regexFilter}
     *
     * @param rule {@link DeclarativeRule} to check.
     *
     * @returns `true` if the `rule` is regex, otherwise `false`.
     */
    public static isRegexRule(rule: DeclarativeRule): boolean {
        return rule.condition.regexFilter !== undefined;
    }

    /**
     * Groups items by their declarative rule id, preserving the input order
     * within each group and the key first-appearance order across groups.
     *
     * @param items Flat list of items to group.
     * @param idAccessor Function that extracts the declarative rule id from an
     * item.
     *
     * @returns Map from declarative rule id to the list of items for that id.
     */
    private static groupByDeclarativeRuleId<T>(
        items: T[],
        idAccessor: (item: T) => number,
    ): Map<number, T[]> {
        const index = new Map<number, T[]>();
        items.forEach((item) => {
            const id = idAccessor(item);
            const list = index.get(id);
            const newValue = list ? list.concat(item) : [item];
            index.set(id, newValue);
        });
        return index;
    }

    /**
     * Removes sources and errors associated with a truncated rule.
     *
     * @param ruleId The ID of the truncated rule.
     * @param sourcesIndex The index of sources.
     * @param errorsIndex The index of errors.
     *
     * @returns IDs of the source rules truncated with the declarative rule.
     */
    private static removeTruncatedRuleSourcesAndErrors(
        ruleId: number,
        sourcesIndex: Map<number, Source[]>,
        errorsIndex: Map<number, ConversionError[]>,
    ): number[] {
        // Removing a source for a truncated rule
        const sources = sourcesIndex.get(ruleId) || [];
        const sourcesRulesIds = sources.map(({ sourceRuleIndex }) => sourceRuleIndex);
        sourcesIndex.set(ruleId, []);

        // Removing an error for a truncated rule
        errorsIndex.set(ruleId, []);

        return sourcesRulesIds;
    }

    /**
     * Check that {@link ConvertedRules} matches the specified constraints and
     * cuts rules if needed as from list also from source map.
     *
     * @param converted {@link ConvertedRules} to check.
     * @param maxNumberOfRules Maximum number of converted rules.
     * @param maxNumberOfUnsafeRules Maximum number of converted unsafe rules.
     * @param maxNumberOfRegexpRules Maximum number of converted regexp rules.
     *
     * @returns Transformed converted rules with modified (if abbreviated)
     * counters, declarative rules list, source map and errors.
     */
    private static checkLimitations(
        converted: ConvertedRules,
        maxNumberOfRules?: number,
        maxNumberOfUnsafeRules?: number,
        maxNumberOfRegexpRules?: number,
    ): ConvertedRules {
        const limitations: LimitationError[] = [];

        // We apply restrictions only to transformed rules, so we need to filter
        // rule conversion errors if we remove the transformed rule associated
        // with those errors
        let {
            declarativeRules,
            sourceMapValues,
        } = converted;

        const convertedRulesErrors: InvalidDeclarativeRuleError[] = [];
        const otherErrors: (ConversionError | Error)[] = [];

        for (let i = 0; i < converted.errors.length; i += 1) {
            const e = converted.errors[i];

            // Checks only errors of converted declarative rules
            if (e instanceof InvalidDeclarativeRuleError) {
                convertedRulesErrors.push(e);
            } else {
                otherErrors.push(e);
            }
        }

        // Indexes are built lazily on the first truncation that needs them.
        // In the common case (no limit exceeded) they are never constructed.
        const sourcesIndexLoader = new Lazy<Map<number, Source[]>>(() => (
            RulesConverter.groupByDeclarativeRuleId(sourceMapValues, (s) => s.declarativeRuleId)
        ));
        const errorsIndexLoader = new Lazy<Map<number, ConversionError[]>>(() => (
            RulesConverter.groupByDeclarativeRuleId(convertedRulesErrors, (e) => e.declarativeRule.id)
        ));

        // Checks and, if necessary, trims the maximum number of rules
        if (maxNumberOfRules && declarativeRules.length > 0) {
            const filteredRules: DeclarativeRule[] = [];
            // Both lists hold source rule ids, and a declarative rule produced
            // from several source rules adds several ids. The total list holds
            // the rules that the total limit drops. The unsafe list feeds the
            // extension's unsafe-rule count, so it also holds the unsafe rules
            // that the total limit drops; it is reported only when the unsafe
            // limit itself is exceeded, and it does not include unsafe rules
            // that the regexp limit drops later.
            const unsafeExcludedRulesIds: number[] = [];
            const totalExcludedRulesIds: number[] = [];

            let unsafeRulesCounter = 0;
            let totalLimitExcludedCount = 0;

            for (let i = 0; i < declarativeRules.length; i += 1) {
                const rule = declarativeRules[i];

                if (maxNumberOfUnsafeRules && !isSafeRule(rule)) {
                    unsafeRulesCounter += 1;

                    if (unsafeRulesCounter > maxNumberOfUnsafeRules) {
                        // Note: be sure, that the source rule ids are not too
                        // many to overflow the stack when spread.
                        unsafeExcludedRulesIds.push(
                            ...RulesConverter.removeTruncatedRuleSourcesAndErrors(
                                rule.id,
                                sourcesIndexLoader.get(),
                                errorsIndexLoader.get(),
                            ),
                        );

                        continue;
                    }
                }

                if (filteredRules.length < maxNumberOfRules) {
                    filteredRules.push(rule);
                    continue;
                }

                totalLimitExcludedCount += 1;

                const excludedSourceRulesIds = RulesConverter.removeTruncatedRuleSourcesAndErrors(
                    rule.id,
                    sourcesIndexLoader.get(),
                    errorsIndexLoader.get(),
                );
                totalExcludedRulesIds.push(...excludedSourceRulesIds);

                // An unsafe rule dropped by the total limit is still an unsafe
                // rule the user tried to enable.
                if (maxNumberOfUnsafeRules && !isSafeRule(rule)) {
                    unsafeExcludedRulesIds.push(...excludedSourceRulesIds);
                }
            }

            if (
                maxNumberOfUnsafeRules
                && unsafeRulesCounter > maxNumberOfUnsafeRules
            ) {
                const err = new TooManyUnsafeRulesError(
                    // eslint-disable-next-line max-len
                    `After conversion, too many unsafe rules remain: ${unsafeRulesCounter} exceeds the limit provided - ${maxNumberOfUnsafeRules}`,
                    unsafeExcludedRulesIds,
                    maxNumberOfUnsafeRules,
                    unsafeRulesCounter - maxNumberOfUnsafeRules,
                );
                limitations.push(err);
            }

            if (totalLimitExcludedCount > 0) {
                const consideredRulesCount = filteredRules.length + totalLimitExcludedCount;
                const err = new TooManyRulesError(
                    // eslint-disable-next-line max-len
                    `After conversion, too many declarative rules remain: ${consideredRulesCount} exceeds the limit provided - ${maxNumberOfRules}`,
                    totalExcludedRulesIds,
                    maxNumberOfRules,
                    totalLimitExcludedCount,
                );
                limitations.push(err);
            }

            declarativeRules = filteredRules;
        }

        // Checks and, if necessary, trims the maximum number of regexp rules
        if (maxNumberOfRegexpRules) {
            const filteredRules: DeclarativeRule[] = [];
            const excludedRulesIds: number[] = [];
            let regexpRulesCounter = 0;

            for (let i = 0; i < declarativeRules.length; i += 1) {
                const rule = declarativeRules[i];

                if (RulesConverter.isRegexRule(rule)) {
                    regexpRulesCounter += 1;

                    if (regexpRulesCounter > maxNumberOfRegexpRules) {
                        excludedRulesIds.push(
                            ...RulesConverter.removeTruncatedRuleSourcesAndErrors(
                                rule.id,
                                sourcesIndexLoader.get(),
                                errorsIndexLoader.get(),
                            ),
                        );

                        continue;
                    }
                }

                filteredRules.push(rule);
            }

            if (regexpRulesCounter > maxNumberOfRegexpRules) {
                const err = new TooManyRegexpRulesError(
                    // eslint-disable-next-line max-len
                    `After conversion, too many regexp rules remain: ${regexpRulesCounter} exceeds the limit provided - ${maxNumberOfRegexpRules}`,
                    excludedRulesIds,
                    maxNumberOfRegexpRules,
                    regexpRulesCounter - maxNumberOfRegexpRules,
                );
                limitations.push(err);
            }

            declarativeRules = filteredRules;
        }

        // Filter truncated rules' sources/errors in original order to keep the
        // serialized source map byte-for-byte identical regardless of
        // truncation. Truncated rules are the index groups emptied to `[]`
        // (every declarative rule has ≥1 source, so an empty group only results
        // from truncation).
        if (sourcesIndexLoader.isLoaded()) {
            const sourcesIndex = sourcesIndexLoader.get();
            sourceMapValues = sourceMapValues.filter((source) => {
                const kept = sourcesIndex.get(source.declarativeRuleId);
                return kept !== undefined && kept.length > 0;
            });
        }

        const convertedErrors: (ConversionError | Error)[] = errorsIndexLoader.isLoaded()
            ? convertedRulesErrors.filter((e) => {
                const kept = errorsIndexLoader.get().get(e.declarativeRule.id);
                return kept !== undefined && kept.length > 0;
            })
            : convertedRulesErrors;
        const finalErrors = convertedErrors.concat(otherErrors);

        return {
            sourceMapValues,
            declarativeRules,
            errors: finalErrors,
            limitations,
        };
    }

    /**
     * Applies `$badfilter` rules to the scanned rules and groups the result by
     * modifiers.
     *
     * A rule that a badfilter cancels completely is dropped. A rule that a
     * badfilter cancels only partly keeps the remaining domains of its permitted
     * `$domain` list and excludes the badfilter domains that overlap the kept
     * entries.
     *
     * @param scannedFilters List of {@link ScannedFilter}.
     * @param extraBadFilterRules Additional badfilters, e.g. from
     *   `options.badFilterRules`, applied in the same pass as the in-list ones.
     *
     * @returns Result tuple of {@link FiltersIdsWithGroupedRules}.
     */
    private static applyBadFilter(
        scannedFilters: ScannedFilter[],
        extraBadFilterRules: readonly Rule[] = [],
    ): FiltersIdsWithGroupedRules {
        // The scanner already collects `$badfilter` rules into the metadata,
        // so use them directly instead of re-collecting from grouped rules.
        // Badfilters from `options.badFilterRules` are applied in the same pass,
        // so the result does not depend on where a badfilter came from.
        const allBadFilterRules = [
            ...scannedFilters.flatMap(({ badFilterRules }) => badFilterRules),
            ...extraBadFilterRules,
        ];

        // Group rules
        const filterIdsWithGroupedRules = scannedFilters.map(({ id, rules }) => {
            const rulesToProcess = RulesGrouper.groupRules(rules);
            const tuple: [number, GroupedRules] = [id, rulesToProcess];

            return tuple;
        });

        // A badfilter rule can only negate a rule with the same pattern, so a
        // rule only needs the badfilters with its own pattern hash.
        const badFilterRulesByHash = RuleBadfilter.groupByHash(allBadFilterRules);

        // Define the badfilter function: it drops a fully cancelled rule and
        // narrows the `$domain` list of a partly cancelled one.
        const applyBadFilterFn = (ruleToTest: Rule): Rule | null => {
            const matchingBadFilterRules = badFilterRulesByHash.get(ruleToTest.hash);

            return Rule.applyBadfilters(ruleToTest, matchingBadFilterRules ?? []);
        };

        // For each group of filters' rules apply the badfilter function
        return filterIdsWithGroupedRules.map(([filterId, groupedRules]) => {
            const filtered = groupedRules;
            // Map because RulesGroup values are numbers
            const groups = Object.keys(filtered).map(Number);
            groups.forEach((key: RulesGroup) => {
                // Badfilter rules are not converted, so they need no narrowing.
                if (key === RulesGroup.BadFilter) {
                    return;
                }

                filtered[key] = filtered[key].flatMap((rule) => {
                    const keptRule = applyBadFilterFn(rule);

                    return keptRule === null ? [] : [keptRule];
                });
            });

            // Clean up bad filters rules — they are not converted
            // to declarative rules, only used for negation above
            filtered[RulesGroup.BadFilter] = [];

            return [filterId, filtered];
        });
    }
}
