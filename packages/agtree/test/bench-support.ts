/**
 * @file Shared setup for the AGTree parse/convert comparison benchmarks.
 *
 * `parser.bench.ts` and `converter.bench.ts` compare the same rules through the
 * same parser options, so the workload lives here instead of being copied into
 * both files and drifting apart.
 */

import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';

/**
 * Rules covering the rule families the parse and convert comparisons exercise.
 */
export const RULES: readonly string[] = [
    '! Title: Example',
    '||example.org^$third-party',
    '@@||example.net^$document',
    'example.com##.banner',
    'example.com#?#div:has(> .ad)',
    'example.com#%#//scriptlet(\'set-constant\', \'a\', \'true\')',
    'example.com#$#.ad { display: none; }',
    '||example.org^$removeparam=utm_source',
];

/**
 * Parser options that keep both legs on the same behavior. The current
 * pipeline does not generate the optional raw source fields exposed by the
 * released parsers.
 */
export const CURRENT_PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

/**
 * Options for the released v4 parser. Released parsers replace their defaults
 * instead of merging them, so the defaults are spread before the shared options
 * are applied, and their raw source fields and locations are disabled to match
 * the current pipeline's work.
 */
export const V4_PARSE_OPTIONS = {
    ...AGTreeV4.defaultParserOptions,
    ...CURRENT_PARSE_OPTIONS,
    includeRaws: false,
};

/**
 * Options for the released v5 parser, spread over its own defaults for the same
 * reason as {@link V4_PARSE_OPTIONS}.
 */
export const V5_PARSE_OPTIONS = {
    ...AGTreeV5.defaultParserOptions,
    ...CURRENT_PARSE_OPTIONS,
    includeRaws: false,
};

/**
 * The current implementation, imported from the built package through its
 * `exports` map so it is measured as an optimized bundle like the released
 * baselines; Vite would otherwise serve `src/` module by module.
 *
 * `vitest.bench.config.ts` stops the run with an actionable message when the
 * package has not been built yet, because the dependency optimizer resolves
 * this package before any benchmark module is loaded.
 */
export const AGTREE = await import('@adguard/agtree');
