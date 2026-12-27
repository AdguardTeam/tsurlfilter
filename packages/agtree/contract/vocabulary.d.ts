/**
 * @file Contract of the entry `@adguard/agtree/vocabulary` in 6.0.0. Nothing here is implemented or exported yet.
 *
 * The entry holds data that is generated from the compatibility tables, and pure functions over it. No function
 * allocates, parses or loads a table. The answers follow the source code of the adblockers.
 */

import { type NetworkCursor } from './cursor';

/**
 * Canonical modifiers. Aliases have the number of their modifier. The numbers can change in every release, so do not
 * store them. `modifierName` of a cursor gives the text.
 */
export const ModifierId: {
    readonly Unknown: -1;
    readonly Addheader: 0;
    readonly All: 1;
    readonly App: 2;
    readonly Badfilter: 3;
    readonly Cname: 4;
    readonly Content: 5;
    readonly Cookie: 6;
    readonly Csp: 7;
    readonly Denyallow: 8;
    readonly Document: 9;
    readonly Domain: 10;
    readonly Elemhide: 11;
    readonly Empty: 12;
    readonly Extension: 13;
    readonly FirstParty: 14;
    readonly Font: 15;
    readonly Genericblock: 16;
    readonly Generichide: 17;
    readonly Header: 18;
    readonly Hls: 19;
    readonly Image: 20;
    readonly Important: 21;
    readonly InlineFont: 22;
    readonly InlineScript: 23;
    readonly Ipaddress: 24;
    readonly Jsinject: 25;
    readonly Jsonprune: 26;
    readonly Matchcase: 27;
    readonly Media: 28;
    readonly Method: 29;
    readonly Mp4: 30;
    readonly Network: 31;
    readonly Noop: 32;
    readonly Object: 33;
    readonly ObjectSubrequest: 34;
    readonly Other: 35;
    readonly Permissions: 36;
    readonly Ping: 37;
    readonly Popunder: 38;
    readonly Popup: 39;
    readonly Reason: 40;
    readonly Redirect: 41;
    readonly RedirectRule: 42;
    readonly Referrerpolicy: 43;
    readonly Removeheader: 44;
    readonly Removeparam: 45;
    readonly Replace: 46;
    readonly Requestheader: 47;
    readonly Script: 48;
    readonly Sitekey: 49;
    readonly Specifichide: 50;
    readonly Stealth: 51;
    readonly Strict1p: 52;
    readonly Strict3p: 53;
    readonly Stylesheet: 54;
    readonly Subdocument: 55;
    readonly ThirdParty: 56;
    readonly To: 57;
    readonly Top: 58;
    readonly Uritransform: 59;
    readonly Urlblock: 60;
    readonly Urlskip: 61;
    readonly Urltransform: 62;
    readonly Webbundle: 63;
    readonly Webrtc: 64;
    readonly Websocket: 65;
    readonly Xmlhttprequest: 66;
    readonly Xmlprune: 67;
};
export type ModifierId = typeof ModifierId[keyof typeof ModifierId];

/**
 * Concrete products. The numbers do not change within a major version. Do not keep a set of products as bits of a
 * 32-bit number, because a later version can have more products.
 */
export const ProductCode: {
    readonly AdgOsWindows: 1;
    readonly AdgOsLinux: 2;
    readonly AdgOsMac: 3;
    readonly AdgOsAndroid: 4;
    readonly AdgExtChrome: 5;
    readonly AdgExtOpera: 6;
    readonly AdgExtEdge: 7;
    readonly AdgExtFirefox: 8;
    readonly AdgExtChromeMv3: 9;
    readonly AdgExtOperaMv3: 10;
    readonly AdgExtEdgeMv3: 11;
    readonly AdgExtFirefoxMv3: 12;
    readonly AdgCbAndroid: 13;
    readonly AdgCbIos: 14;
    readonly AdgCbSafari: 15;
    readonly UboExtChrome: 16;
    readonly UboExtOpera: 17;
    readonly UboExtEdge: 18;
    readonly UboExtFirefox: 19;
    readonly UboExtChromeMv3: 20;
    readonly UboExtOperaMv3: 21;
    readonly UboExtEdgeMv3: 22;
    readonly UboExtFirefoxMv3: 23;
    readonly AbpExtChrome: 24;
    readonly AbpExtOpera: 25;
    readonly AbpExtEdge: 26;
    readonly AbpExtFirefox: 27;
    readonly AbpExtChromeMv3: 28;
    readonly AbpExtOperaMv3: 29;
    readonly AbpExtEdgeMv3: 30;
    readonly AbpExtFirefoxMv3: 31;
};
export type ProductCode = typeof ProductCode[keyof typeof ProductCode];

/** Groups of products, for queries of the compatibility tables. The checks of this entry take one product. */
export const ProductGroup: {
    readonly AdgAny: 'AdgAny';
    readonly AdgOsAny: 'AdgOsAny';
    readonly AdgExtAny: 'AdgExtAny';
    readonly AdgCbAny: 'AdgCbAny';
    readonly UboAny: 'UboAny';
    readonly UboExtAny: 'UboExtAny';
    readonly AbpAny: 'AbpAny';
    readonly AbpExtAny: 'AbpExtAny';
};
export type ProductGroup = typeof ProductGroup[keyof typeof ProductGroup];

/** Stable identifiers of the products, for configuration files: `adg_ext_chrome_mv3`. */
export const productNames: { readonly [P in ProductCode]: string };

/** Members of every group. */
export const productGroups: { readonly [G in ProductGroup]: readonly ProductCode[] };

/** Grammar of the value of a modifier. */
export const ValueGrammar: {
    /** The modifier takes no value. */
    readonly None: 'None';
    /** Text without a public grammar, for example of `$cookie`, `$csp`, `$header`, `$permissions`, `$urltransform`. */
    readonly Opaque: 'Opaque';
    /** Text for `ValueListReader.readDomainList`. */
    readonly DomainList: 'DomainList';
    /** Text for `ValueListReader.readPipeList`. */
    readonly PipeList: 'PipeList';
    /** Text for `ValueReader.readRegexSubstitution`. */
    readonly RegexSubstitution: 'RegexSubstitution';
    /** Text for `ValueReader.readRemoveParam`. */
    readonly RemoveParam: 'RemoveParam';
    /** Text for {@link isResourceName}. */
    readonly ResourceName: 'ResourceName';
};
export type ValueGrammar = typeof ValueGrammar[keyof typeof ValueGrammar];

/**
 * Verdict about one modifier. `Ok` means that no other verdict applies. If several others apply, the first one in the
 * order of the members is returned.
 */
export const ModifierCheck: {
    readonly Ok: 'Ok';
    /** No product knows the modifier. */
    readonly Unknown: 'Unknown';
    /** The product had the modifier and removed it. */
    readonly Removed: 'Removed';
    /** Only other products support the modifier. */
    readonly NotSupported: 'NotSupported';
    readonly BlockOnly: 'BlockOnly';
    readonly ExceptionOnly: 'ExceptionOnly';
    readonly NotNegatable: 'NotNegatable';
    readonly ValueRequired: 'ValueRequired';
    readonly ValueForbidden: 'ValueForbidden';
    /**
     * The value does not have the right form, for example `$domain=a.com||b.com`. Only `validateModifier` and
     * `validateRule` give this, because the functions of this entry do not read the value.
     */
    readonly InvalidValue: 'InvalidValue';
    /** The product supports the modifier, and will remove it. */
    readonly Deprecated: 'Deprecated';
};
export type ModifierCheck = typeof ModifierCheck[keyof typeof ModifierCheck];

/** Verdict about the modifiers of a rule together. */
export const CombinationCheck: {
    /** No other verdict applies. */
    readonly Ok: 'Ok';
    /** The two modifiers exclude each other. */
    readonly Conflict: 'Conflict';
    /** The first modifier allows only certain others, and the second is none of them. */
    readonly OnlyWith: 'OnlyWith';
    /** The modifier may occur only once. */
    readonly Duplicate: 'Duplicate';
};
export type CombinationCheck = typeof CombinationCheck[keyof typeof CombinationCheck];

/** Kinds of names that {@link isResourceName} knows. */
export const ResourceKind: {
    readonly Scriptlet: 'Scriptlet';
    readonly Redirect: 'Redirect';
};
export type ResourceKind = typeof ResourceKind[keyof typeof ResourceKind];

/** Grammar of the value. */
export function getValueGrammar(id: ModifierId): ValueGrammar;

/** Checks modifier `i` of the current rule. The result never is `InvalidValue`. */
export function checkModifierAt(cursor: NetworkCursor, i: number, product: ProductCode): ModifierCheck;

/**
 * Checks a modifier by its name. Every spelling has its own support, and the name is compared as written.
 *
 * @param name Name without the `~`.
 * @param product One concrete product.
 * @param negated Whether the modifier has a `~`.
 * @param exception Whether it stands in an exception rule.
 * @param hasValue Whether it has a value.
 */
export function checkModifierName(
    name: string,
    product: ProductCode,
    negated: boolean,
    exception: boolean,
    hasValue: boolean,
): ModifierCheck;

/** Output of {@link checkCombination}, owned by the caller. */
export interface CombinationResult {
    /** Position in `ids`, -1 for `Ok`. */
    first: number;
    /** Position in `ids`, -1 for `Ok`. */
    second: number;
}

/**
 * Checks the modifiers of a rule against each other. The order of two modifiers does not change their verdict. If
 * several pairs have a problem, the one with the lowest `first`, then the lowest `second`, is reported.
 *
 * A negated modifier can have another verdict:
 *
 * - `~third-party` counts as `first-party`, and `~first-party` as `third-party`.
 * - `~script` and other negated request types do not count as types of the rule. Only `cname`, `csp`, `mp4`, `network`
 *   and `permissions` treat `~script` like `script`. All other modifiers accept it.
 *
 * Two things are not visible in the arguments, and only `validateRule` reports them:
 *
 * - AdGuard Browser Extension accepts the same `$domain` list twice, but not two different lists. A repeated `$domain`
 *   is `Ok` for it here.
 * - A modifier that needs another one, `MissingModifier` in `RuleProblemCode`.
 *
 * @param ids Modifiers of the rule.
 * @param negated Whether the modifier at the same position of `ids` has a `~`: 1 if it does, else 0.
 * @param count Number of entries of `ids` and `negated` that are used.
 * @param exception Whether it is an exception rule.
 * @param product One concrete product.
 * @param out Receives the positions of the pair.
 */
export function checkCombination(
    ids: Int32Array,
    negated: Uint8Array,
    count: number,
    exception: boolean,
    product: ProductCode,
    out: CombinationResult,
): CombinationCheck;

/**
 * Whether `source[start, end)` is the name of a scriptlet or redirect resource of the product.
 *
 * The name of a redirect of Adblock Plus starts with `abp-resource:`, and the prefix is a part of the name. A priority
 * at the end, such as `:5` or `:-1`, is ignored. Adblock Plus has no priorities, and uBlock Origin Lite no negative
 * ones. For uBlock Origin, but not for uBlock Origin Lite, one `%` at the start is ignored too.
 */
export function isResourceName(
    kind: ResourceKind,
    source: string,
    start: number,
    end: number,
    product: ProductCode,
): boolean;

/**
 * Whether `source[start, end)`, a name without the `:`, is a pseudo-class whose argument is raw text that must not be
 * parsed as a selector. This is no list of supported pseudo-classes: `has` and `upward` give `false`.
 */
export function isExtendedCssPseudoClass(source: string, start: number, end: number): boolean;
