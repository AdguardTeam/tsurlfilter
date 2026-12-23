/**
 * @file Known CSS elements and attributes.
 * TODO: Implement a compatibility table for Extended CSS.
 */

/**
 * Legacy Extended CSS attribute prefix.
 *
 * @example
 * ```css
 * [-ext-<name>=...]
 * ```
 */
export const LEGACY_EXT_CSS_ATTRIBUTE_PREFIX = '-ext-';

/**
 * ABP Extended CSS prefix.
 *
 * @example
 * ```css
 * [-abp-<name>=...]
 * -abp-<name>(...)
 * ```
 */
export const ABP_EXT_CSS_PREFIX = '-abp';

/**
 * Known CSS pseudo-classes that are supported by all browsers natively,
 * but can also be applied as extended.
 */
export const NATIVE_CSS_PSEUDO_CLASSES: ReadonlySet<string> = new Set([
    /**
     * Https://developer.mozilla.org/en-US/docs/Web/CSS/:has
     * https://github.com/AdguardTeam/ExtendedCss#extended-css-has.
     */
    'has',

    /**
     * Https://developer.mozilla.org/en-US/docs/Web/CSS/:is
     * https://github.com/AdguardTeam/ExtendedCss#extended-css-is.
     */
    'is',

    /**
     * Https://developer.mozilla.org/en-US/docs/Web/CSS/:not
     * https://github.com/AdguardTeam/ExtendedCss#extended-css-not.
     */
    'not',
]);

/**
 * Known _strict_ Extended CSS pseudo-classes. Please, keep this list sorted.
 * Strict means that these pseudo-classes are not supported by any browser natively,
 * and they always require Extended CSS libraries to work.
 */
export const EXT_CSS_PSEUDO_CLASSES_STRICT: ReadonlySet<string> = new Set([
    // AdGuard
    // https://github.com/AdguardTeam/ExtendedCss
    'contains',
    'if-not',
    'matches-attr',
    'matches-css',
    'matches-property',
    'nth-ancestor',
    'remove',
    'upward',
    'xpath',

    // uBlock Origin
    // https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#procedural-cosmetic-filters
    'has-text',
    'matches-css-after',
    'matches-css-before',
    'matches-path',
    'min-text-length',
    'remove-attr',
    'remove-class',
    'watch-attr',

    // Adblock Plus
    // https://help.eyeo.com/adblockplus/how-to-write-filters#elemhide-emulation
    '-abp-contains',
    '-abp-has',
    '-abp-properties',
]);

/**
 * Procedural operators of uBlock Origin that no AdGuard product knows.
 */
export const UBO_ONLY_PSEUDO_CLASSES: ReadonlySet<string> = new Set([
    'others',
    'watch-attr',
    'watch-attrs',
]);

/**
 * Known extended CSS property that is used to remove elements.
 *
 * @see {@link https://github.com/AdguardTeam/ExtendedCss#remove-pseudos}
 */
export const REMOVE_PROPERTY = 'remove';
