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
    readonly Client: 4;
    readonly Cname: 5;
    readonly Content: 6;
    readonly Cookie: 7;
    readonly Csp: 8;
    readonly Ctag: 9;
    readonly Denyallow: 10;
    readonly Dnsrewrite: 11;
    readonly Dnstype: 12;
    readonly Document: 13;
    readonly Domain: 14;
    readonly Elemhide: 15;
    readonly Empty: 16;
    readonly Extension: 17;
    readonly FirstParty: 18;
    readonly Font: 19;
    readonly Genericblock: 20;
    readonly Generichide: 21;
    readonly Header: 22;
    readonly Hls: 23;
    readonly Image: 24;
    readonly Important: 25;
    readonly InlineFont: 26;
    readonly InlineScript: 27;
    readonly Ipaddress: 28;
    readonly Jsinject: 29;
    readonly Jsonprune: 30;
    readonly Matchcase: 31;
    readonly Media: 32;
    readonly Method: 33;
    readonly Mp4: 34;
    readonly Network: 35;
    readonly Noop: 36;
    readonly Object: 37;
    readonly ObjectSubrequest: 38;
    readonly Other: 39;
    readonly Permissions: 40;
    readonly Ping: 41;
    readonly Popunder: 42;
    readonly Popup: 43;
    readonly Reason: 44;
    readonly Redirect: 45;
    readonly RedirectRule: 46;
    readonly Referrerpolicy: 47;
    readonly Removeheader: 48;
    readonly Removeparam: 49;
    readonly Replace: 50;
    readonly Requestheader: 51;
    readonly Respgeo: 52;
    readonly Script: 53;
    readonly Sitekey: 54;
    readonly Specifichide: 55;
    readonly Stealth: 56;
    readonly Strict1p: 57;
    readonly Strict3p: 58;
    readonly Stylesheet: 59;
    readonly Subdocument: 60;
    readonly ThirdParty: 61;
    readonly To: 62;
    readonly Top: 63;
    readonly Uritransform: 64;
    readonly Urlblock: 65;
    readonly Urlskip: 66;
    readonly Urltransform: 67;
    readonly Webbundle: 68;
    readonly Webrtc: 69;
    readonly Websocket: 70;
    readonly Xmlhttprequest: 71;
    readonly Xmlprune: 72;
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
    /**
     * AdGuard Home.
     */
    readonly AdgDnsHome: 32;
    /**
     * AdGuard DNS.
     */
    readonly AdgDnsCloud: 33;
    /**
     * DNS filtering of the AdGuard apps.
     */
    readonly AdgDnsApps: 34;
};
export type ProductCode = typeof ProductCode[keyof typeof ProductCode];

/**
 * Groups of products, for queries of the compatibility tables. The checks of this entry take one product.
 */
export const ProductGroup: {
    /**
     * Without the DNS products of AdGuard, which are in `AdgDnsAny`.
     */
    readonly AdgAny: 'AdgAny';
    readonly AdgOsAny: 'AdgOsAny';
    readonly AdgExtAny: 'AdgExtAny';
    readonly AdgCbAny: 'AdgCbAny';
    readonly AdgDnsAny: 'AdgDnsAny';
    readonly UboAny: 'UboAny';
    readonly UboExtAny: 'UboExtAny';
    readonly AbpAny: 'AbpAny';
    readonly AbpExtAny: 'AbpExtAny';
};
export type ProductGroup = typeof ProductGroup[keyof typeof ProductGroup];

/**
 * Stable identifiers of the products, for configuration files: `adg_ext_chrome_mv3`.
 */
export const productNames: { readonly [P in ProductCode]: string };

/**
 * Members of every group.
 */
export const productGroups: { readonly [G in ProductGroup]: readonly ProductCode[] };

/**
 * Grammar of the value of a modifier.
 */
export const ValueGrammar: {
    /**
     * The modifier takes no value.
     */
    readonly None: 'None';
    /**
     * Text without a public grammar, for example of `$cookie`, `$csp`, `$header`, `$permissions`, `$urltransform`.
     */
    readonly Opaque: 'Opaque';
    /**
     * Text for `ValueListReader.readDomainList`.
     */
    readonly DomainList: 'DomainList';
    /**
     * Text for `ValueListReader.readPipeList`.
     */
    readonly PipeList: 'PipeList';
    /**
     * Text for `ValueReader.readRegexSubstitution`.
     */
    readonly RegexSubstitution: 'RegexSubstitution';
    /**
     * Text for `ValueReader.readRemoveParam`.
     */
    readonly RemoveParam: 'RemoveParam';
    /**
     * Text for {@link isResourceName}.
     */
    readonly ResourceName: 'ResourceName';
};
export type ValueGrammar = typeof ValueGrammar[keyof typeof ValueGrammar];

/**
 * Verdict about one modifier. `Ok` means that no other verdict applies. If several others apply, the first one in the
 * order of the members is returned.
 */
export const ModifierCheck: {
    readonly Ok: 'Ok';
    /**
     * No product knows the modifier.
     */
    readonly Unknown: 'Unknown';
    /**
     * The product had the modifier and removed it.
     */
    readonly Removed: 'Removed';
    /**
     * Only other products support the modifier.
     */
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
    /**
     * The product supports the modifier, and will remove it.
     */
    readonly Deprecated: 'Deprecated';
};
export type ModifierCheck = typeof ModifierCheck[keyof typeof ModifierCheck];

/**
 * Verdict about the modifiers of a rule together.
 */
export const CombinationCheck: {
    /**
     * No other verdict applies.
     */
    readonly Ok: 'Ok';
    /**
     * The two modifiers exclude each other.
     */
    readonly Conflict: 'Conflict';
    /**
     * The first modifier allows only certain others, and the second is none of them.
     */
    readonly OnlyWith: 'OnlyWith';
    /**
     * The modifier may occur only once.
     */
    readonly Duplicate: 'Duplicate';
};
export type CombinationCheck = typeof CombinationCheck[keyof typeof CombinationCheck];

/**
 * Kinds of names that {@link isResourceName} knows.
 */
export const ResourceKind: {
    readonly Scriptlet: 'Scriptlet';
    readonly Redirect: 'Redirect';
};
export type ResourceKind = typeof ResourceKind[keyof typeof ResourceKind];

/**
 * Grammar of the value.
 */
export function getValueGrammar(id: ModifierId): ValueGrammar;

/**
 * Checks modifier `i` of the current rule. The result is never `InvalidValue`.
 */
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

/**
 * Output of {@link checkCombination}, owned by the caller.
 */
export interface CombinationResult {
    /**
     * Position in `ids`, -1 for `Ok`.
     */
    first: number;
    /**
     * Position in `ids`, -1 for `Ok`.
     */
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
 * parsed as a selector. This is not a list of supported pseudo-classes: `has` and `upward` give `false`.
 */
export function isExtendedCssPseudoClass(source: string, start: number, end: number): boolean;
