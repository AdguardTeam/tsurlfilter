import { type Rule } from '../rule/rule';

/**
 * Options common to both conversion modes (simple and source-map).
 */
export interface BaseFilterConverterOptions {
    /**
     * Path to web accessible resources, relative to the extension root dir.
     * Should start with leading slash and should not end with trailing slash (`'/'`).
     */
    resourcesPath?: string;

    /**
     * Maximum number of converted rules.
     */
    maxNumberOfRules?: number;

    /**
     * Maximum number of converted unsafe dynamic rules. AG-33779.
     */
    maxNumberOfUnsafeRules?: number;

    /**
     * Maximum number of converted rules with regexps.
     */
    maxNumberOfRegexpRules?: number;

    /**
     * When `true`, all filters passed to `convert()` are merged into a single
     * combined {@link Ruleset} instead of one ruleset per filter.
     *
     * @default false
     */
    combine?: boolean;

    /**
     * Skips the browser RE2 validation of regexp rules.
     *
     * Intended for internal use only: a rule set that was built earlier is
     * reconverted to rebuild its source maps, and its regexps were already
     * validated when it was built. The validator of the running browser may
     * disagree with the one used at build time, and calling it for every regexp
     * rule is slow.
     *
     * @internal
     * @default false
     */
    skipRegexValidation?: boolean;
}

/**
 * Options for the simple conversion flow.
 * Produces {@link IRuleset} rulesets with synchronous access to declarative
 * rules and no source-map support.
 */
export interface SimpleConverterOptions extends BaseFilterConverterOptions {
    /**
     * Selects simple mode. When omitted or `false`, `convert()` returns
     * {@link IRuleset} rulesets. Source-map-only options such as
     * {@link SourceMapConverterOptions.badFilterRules} are not accepted here.
     *
     * @default false
     */
    withSourceMap?: false;
}

/**
 * Options for the source-map conversion flow.
 * Produces {@link IRulesetWithSourceMap} rulesets that include source maps,
 * hash maps, lazy loading, and full `$badfilter` cross-filter support.
 */
export interface SourceMapConverterOptions extends BaseFilterConverterOptions {
    /**
     * Selects source-map mode. Must be the literal `true` to discriminate
     * from {@link SimpleConverterOptions}.
     */
    withSourceMap: true;

    /**
     * Flat array of `$badfilter` network rules collected from pre-built static
     * rulesets (via {@link IRulesetWithSourceMap.getBadFilterRules}).
     *
     * When provided, `convert()` applies them, together with the filter's own
     * `$badfilter` rules, before the grouped conversion: a dynamic rule that
     * they cancel completely is dropped, and a partly cancelled rule keeps the
     * remaining `$domain` list with the needed exclusions. This avoids the
     * N-to-1 grouping problem that would arise if the option were applied
     * post-conversion.
     *
     * Only valid in source-map mode (enforced by the discriminated union).
     */
    badFilterRules?: Rule[];

    /**
     * Excludes CSP rules from regular conversion when they are rebuilt globally.
     *
     * The caller must run `convertCspRules()` afterwards: this pass drops such
     * rules together with their parse errors, because the CSP pass reports them.
     *
     * @default false
     */
    excludeCspRules?: boolean;
}

/**
 * Options for callers that compute `withSourceMap` at runtime (e.g. from a
 * config flag typed as `boolean`). Mirrors {@link SourceMapConverterOptions}
 * with a widened flag, so source-map-only options stay in sync with it.
 */
export type ComputedWithSourceMapOptions = Omit<SourceMapConverterOptions, 'withSourceMap'> & {
    withSourceMap: boolean;
};

/**
 * Interface that represents options for the converter.
 *
 * Discriminated union on {@link BaseFilterConverterOptions} plus the
 * `withSourceMap` flag — this lets TypeScript enforce at compile time that
 * source-map-only options (e.g. `badFilterRules`) are passed only when
 * `withSourceMap: true`.
 */
export type FilterConverterOptions = SimpleConverterOptions | SourceMapConverterOptions;
