/**
 * @file {@link Rule} — parsed and normalized network filtering rule.
 *
 * Priority calculation is delegated to {@link RulePriority}.
 * Badfilter negation logic is delegated to {@link RuleBadfilter}.
 */

import {
    type AnyRule,
    DomainListParser,
    type NetworkRule as NetworkRuleNode,
    NetworkRuleType,
    ReasonUtils,
    RuleCategory,
    RuleParser,
} from '@adguard/agtree';
import { RuleConverter } from '@adguard/agtree/converter';
import { RuleGenerator } from '@adguard/agtree/generator';

import { MASK_ANY_CHARACTER, MASK_REGEX_RULE } from '../constants';
import { type RequestMethod, ResourceType } from '../declarative-rule/rule-condition';
import { getErrorMessage } from '../utils/error';
import {
    fastHash,
    fastHash31,
    hasSpaces,
    isRegexPattern,
} from '../utils/string';

import { OPTION_NAMES } from './option-names';
import { BadfilterNegationKind, RuleBadfilter } from './rule-badfilter';
import { RulePriority } from './rule-priority';
import { type ConversionMeta, type HttpHeaderMatcher } from './rule-types';

export type { HttpHeaderMatcher } from './rule-types';

/**
 * Separator used in network-rule modifier domain lists (`$domain=a|b`).
 */
const DOMAIN_LIST_PIPE_SEPARATOR = '|';

/**
 * Modifier whose value is parsed by {@link Rule.parseDomainList}.
 *
 * Selects the wildcard rules that MV2 applies to the modifier value:
 * `$domain` validates wildcard placement, `$denyallow` rejects every
 * wildcard, and `$to` does not validate wildcards (`ToModifier` parses the
 * value like `$domain` but accepts any wildcard position).
 */
enum DomainListModifier {
    /**
     * `$domain`: a wildcard is accepted only at the end of the value.
     */
    Domain = 'domain',

    /**
     * `$to`: the value has no wildcard check, so a misplaced wildcard is
     * accepted. A malformed regexp value is still rejected.
     */
    To = 'to',

    /**
     * `$denyallow`: no wildcard is accepted.
     */
    DenyAllow = 'denyallow',
}

/**
 * Domain lists parsed from a `$domain`, `$to` or `$denyallow` value.
 */
interface ParsedDomainList {
    /**
     * Non-negated entries of the value.
     */
    permitted: string[];

    /**
     * Negated entries of the value.
     */
    restricted: string[];
}

/**
 * Options for {@link Rule.createFromText}.
 */
export interface RuleParseOptions {
    /**
     * Skips the checks that a domain value must pass to be converted to DNR:
     * wildcard placement, `$denyallow` wildcards, a value that starts with
     * `/` but is not a regexp literal, regexp compilation, and the combination
     * of `$denyallow` with `$to`.
     *
     * Use this option only for a rule that is read back from a serialized
     * ruleset. The converter that built the ruleset could accept a value that
     * the current parser rejects, and such a rule is used only to match
     * `$badfilter` rules by its text, never converted again.
     */
    readonly skipDomainValueValidation?: boolean;
}

/**
 * Maps canonical content-type modifier names to their DNR `ResourceType`
 * equivalents. Only modifier names that correspond to adblock filter syntax
 * content-type options are included here (excluded `webtransport` and `webbundle`).
 */
const CONTENT_TYPE_RESOURCE_TYPE_MAP: Readonly<Partial<Record<string, ResourceType>>> = {
    [OPTION_NAMES.DOCUMENT]: ResourceType.MainFrame,
    [OPTION_NAMES.SUBDOCUMENT]: ResourceType.SubFrame,
    [OPTION_NAMES.SCRIPT]: ResourceType.Script,
    [OPTION_NAMES.STYLESHEET]: ResourceType.Stylesheet,
    [OPTION_NAMES.OBJECT]: ResourceType.Object,
    [OPTION_NAMES.IMAGE]: ResourceType.Image,
    [OPTION_NAMES.XMLHTTPREQUEST]: ResourceType.XmlHttpRequest,
    [OPTION_NAMES.MEDIA]: ResourceType.Media,
    [OPTION_NAMES.FONT]: ResourceType.Font,
    [OPTION_NAMES.WEBSOCKET]: ResourceType.WebSocket,
    [OPTION_NAMES.OTHER]: ResourceType.Other,
    [OPTION_NAMES.PING]: ResourceType.Ping,
};

/**
 * Modifier names that can be negated with `~`.
 *
 * Any modifier not in this set will cause a {@link SyntaxError} when negated.
 */
const NEGATABLE_MODIFIERS: ReadonlySet<string> = new Set([
    OPTION_NAMES.FIRST_PARTY,
    OPTION_NAMES.THIRD_PARTY,
    OPTION_NAMES.MATCH_CASE,
    OPTION_NAMES.DOCUMENT,
    OPTION_NAMES.DOC,
    OPTION_NAMES.SCRIPT,
    OPTION_NAMES.STYLESHEET,
    OPTION_NAMES.SUBDOCUMENT,
    OPTION_NAMES.OBJECT,
    OPTION_NAMES.IMAGE,
    OPTION_NAMES.XMLHTTPREQUEST,
    OPTION_NAMES.MEDIA,
    OPTION_NAMES.FONT,
    OPTION_NAMES.WEBSOCKET,
    OPTION_NAMES.OTHER,
    OPTION_NAMES.PING,
    OPTION_NAMES.EXTENSION,
]);

/**
 * Request prefix used in `$removeheader` modifier values.
 */
const REMOVE_HEADER_REQUEST_PREFIX = 'request:';

/**
 * Headers that may not be removed via the `$removeheader` modifier.
 *
 * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#removeheader-modifier}
 */
const FORBIDDEN_REMOVE_HEADERS = new Set<string>([
    'access-control-allow-origin',
    'access-control-allow-credentials',
    'access-control-allow-headers',
    'access-control-allow-methods',
    'access-control-expose-headers',
    'access-control-max-age',
    'access-control-request-headers',
    'access-control-request-method',
    'origin',
    'timing-allow-origin',
    'allow',
    'cross-origin-embedder-policy',
    'cross-origin-opener-policy',
    'cross-origin-resource-policy',
    'content-security-policy',
    'content-security-policy-report-only',
    'expect-ct',
    'feature-policy',
    'origin-isolation',
    'strict-transport-security',
    'upgrade-insecure-requests',
    'x-content-type-options',
    'x-download-options',
    'x-frame-options',
    'x-permitted-cross-domain-policies',
    'x-powered-by',
    'x-xss-protection',
    'public-key-pins',
    'public-key-pins-report-only',
    'sec-websocket-key',
    'sec-websocket-extensions',
    'sec-websocket-accept',
    'sec-websocket-protocol',
    'sec-websocket-version',
    'p3p',
    'sec-fetch-mode',
    'sec-fetch-dest',
    'sec-fetch-site',
    'sec-fetch-user',
    'referrer-policy',
    'content-type',
    'content-length',
    'accept',
    'accept-encoding',
    'host',
    'connection',
    'transfer-encoding',
    'upgrade',
]);

/**
 * Modifier names that are compatible with `$removeparam`.
 * Ported from tsurlfilter's `RemoveParamCompatibleOptions`.
 */
const REMOVEPARAM_COMPATIBLE_MODIFIERS: ReadonlySet<string> = new Set([
    OPTION_NAMES.REMOVEPARAM,
    OPTION_NAMES.THIRD_PARTY,
    OPTION_NAMES.IMPORTANT,
    OPTION_NAMES.MATCH_CASE,
    OPTION_NAMES.BADFILTER,
    OPTION_NAMES.SCRIPT,
    OPTION_NAMES.STYLESHEET,
    OPTION_NAMES.SUBDOCUMENT,
    OPTION_NAMES.OBJECT,
    OPTION_NAMES.IMAGE,
    OPTION_NAMES.XMLHTTPREQUEST,
    OPTION_NAMES.MEDIA,
    OPTION_NAMES.FONT,
    OPTION_NAMES.WEBSOCKET,
    OPTION_NAMES.OTHER,
    OPTION_NAMES.PING,
]);

/**
 * Modifier names that are compatible with `$permissions`.
 * Ported from tsurlfilter's `PermissionsCompatibleOptions`.
 *
 * `$permissions` is compatible with `$important`, `$badfilter`, `$domain`,
 * and all content-type modifiers (`$subdocument`, `$script`, `$stylesheet`,
 * etc.). This mirrors the runtime behavior of tsurlfilter's `NetworkRule`,
 * which tracks content-type and `$domain` modifiers separately from the
 * option bitmask used by `validatePermissionsRule`.
 */
const PERMISSIONS_COMPATIBLE_MODIFIERS: ReadonlySet<string> = new Set([
    OPTION_NAMES.PERMISSIONS,
    OPTION_NAMES.IMPORTANT,
    OPTION_NAMES.BADFILTER,
    OPTION_NAMES.DOMAIN,
    OPTION_NAMES.SUBDOCUMENT,
    OPTION_NAMES.SCRIPT,
    OPTION_NAMES.IMAGE,
    OPTION_NAMES.STYLESHEET,
    OPTION_NAMES.OBJECT,
    OPTION_NAMES.XMLHTTPREQUEST,
    OPTION_NAMES.MEDIA,
    OPTION_NAMES.FONT,
    OPTION_NAMES.WEBSOCKET,
    OPTION_NAMES.OTHER,
    OPTION_NAMES.PING,
]);

/**
 * Modifier names that are compatible with `$header`.
 * Ported from tsurlfilter's `HeaderCompatibleOptions`.
 */
const HEADER_COMPATIBLE_MODIFIERS: ReadonlySet<string> = new Set([
    OPTION_NAMES.HEADER,
    OPTION_NAMES.IMPORTANT,
    OPTION_NAMES.CSP,
    OPTION_NAMES.REMOVEHEADER,
    OPTION_NAMES.THIRD_PARTY,
    OPTION_NAMES.MATCH_CASE,
    OPTION_NAMES.BADFILTER,
    OPTION_NAMES.SCRIPT,
    OPTION_NAMES.STYLESHEET,
    OPTION_NAMES.SUBDOCUMENT,
    OPTION_NAMES.OBJECT,
    OPTION_NAMES.IMAGE,
    OPTION_NAMES.XMLHTTPREQUEST,
    OPTION_NAMES.MEDIA,
    OPTION_NAMES.FONT,
    OPTION_NAMES.WEBSOCKET,
    OPTION_NAMES.OTHER,
    OPTION_NAMES.PING,
]);

/**
 * Modifier names that are compatible with `$removeheader`.
 * Ported from tsurlfilter's `RemoveHeaderCompatibleOptions`.
 */
export const REMOVEHEADER_COMPATIBLE_MODIFIERS: ReadonlySet<string> = new Set([
    OPTION_NAMES.REMOVEHEADER,
    OPTION_NAMES.HEADER,
    OPTION_NAMES.THIRD_PARTY,
    OPTION_NAMES.IMPORTANT,
    OPTION_NAMES.MATCH_CASE,
    OPTION_NAMES.BADFILTER,
    OPTION_NAMES.SCRIPT,
    OPTION_NAMES.STYLESHEET,
    OPTION_NAMES.SUBDOCUMENT,
    OPTION_NAMES.OBJECT,
    OPTION_NAMES.IMAGE,
    OPTION_NAMES.XMLHTTPREQUEST,
    OPTION_NAMES.MEDIA,
    OPTION_NAMES.FONT,
    OPTION_NAMES.WEBSOCKET,
    OPTION_NAMES.OTHER,
    OPTION_NAMES.PING,
]);

/**
 * Overrides for a {@link Rule} copy created by
 * {@link Rule.withPermittedDomains} or {@link Rule.withExcludedDomains}.
 */
interface RuleOverrides {
    /**
     * Permitted `$domain` entries that replace the ones parsed from the node.
     */
    readonly permittedDomains?: readonly string[];

    /**
     * Restricted `$domain` entries that replace the ones parsed from the node.
     */
    readonly restrictedDomains?: readonly string[];

    /**
     * Permitted `$domain` entries as written in the rule text. A narrowed copy
     * keeps the original list here, so a `$badfilter` intersection check still
     * compares the written text.
     */
    readonly originalPermittedDomains?: readonly string[];

    /**
     * Restricted `$domain` entries as written in the rule text. A narrowed copy
     * keeps the original list here, so a partial badfilter still compares the
     * written text instead of the exclusions that earlier badfilters added.
     */
    readonly originalRestrictedDomains?: string[] | null;

    /**
     * Priority for the copy. A badfiltered rule keeps the priority of the rule
     * it narrows, because MV2 does not change the weight of that rule.
     */
    readonly priority?: number;
}

/**
 * Parsed and normalized network filtering rule.
 *
 * Parsed instances are created via the static factory methods
 * {@link Rule.createFromText} and {@link Rule.parseFromNode}. Narrowed copies
 * are created via {@link Rule.withPermittedDomains} and
 * {@link Rule.withExcludedDomains}.
 */
export class Rule {
    /**
     * Filter list ID from which the rule was extracted.
     */
    readonly filterListId: number;

    /**
     * Rule index within the filter list.
     */
    readonly index: number;

    /**
     * Original AST node. Kept for rule text generation and node-level
     * inspection.
     */
    readonly node: NetworkRuleNode;

    /**
     * URL pattern from the AST node (`node.pattern.value`).
     */
    readonly pattern: string;

    /**
     * Hash of the pattern, computed via `fastHash()`.
     * Used for quick badfilter comparison.
     */
    readonly hash: number;

    /**
     * Whether this is an allowlist (exception) rule.
     */
    readonly allowlist: boolean;

    /**
     * Set of canonical modifier names that are enabled on this rule.
     *
     * Content-type modifiers (script, image, etc.) are tracked here
     * **in addition to** being mapped to {@link permittedResourceTypes}.
     */
    readonly enabledModifiers: Set<string> = new Set();

    /**
     * Set of canonical modifier names that are disabled (negated) on
     * this rule. E.g. `~third-party` → `"third-party"` in this set.
     */
    readonly disabledModifiers: Set<string> = new Set();

    /**
     * Permitted (non-negated) domains from the `$domain` modifier.
     */
    readonly permittedDomains: string[] | null = null;

    /**
     * Permitted `$domain` entries as written in the rule text.
     *
     * For a narrowed copy, this keeps the list of the original rule, so the
     * `$badfilter` intersection check still compares the written rule text.
     * Equal to {@link Rule.permittedDomains} for a parsed rule.
     */
    readonly originalPermittedDomains: string[] | null = null;

    /**
     * Restricted (negated) domains from the `$domain` modifier.
     */
    readonly restrictedDomains: string[] | null = null;

    /**
     * Restricted `$domain` entries as written in the rule text.
     *
     * For a narrowed copy, this keeps the list of the original rule, so a
     * partial badfilter still compares the written text instead of the
     * exclusions that earlier badfilters added. Equal to
     * {@link Rule.restrictedDomains} for a parsed rule.
     */
    readonly originalRestrictedDomains: string[] | null = null;

    /**
     * Permitted destination domains from the `$to` modifier.
     */
    readonly permittedToDomains: string[] | null = null;

    /**
     * Restricted destination domains from the `$to` modifier.
     */
    readonly restrictedToDomains: string[] | null = null;

    /**
     * Exception domains from the `$denyallow` modifier.
     */
    readonly denyAllowDomains: string[] | null = null;

    /**
     * Permitted resource types set by content-type modifiers,
     * already mapped to DNR {@link ResourceType} values.
     */
    readonly permittedResourceTypes: ResourceType[];

    /**
     * Restricted resource types set by negated content-type modifiers,
     * already mapped to DNR {@link ResourceType} values.
     */
    readonly restrictedResourceTypes: ResourceType[];

    /**
     * Permitted HTTP methods from the `$method` modifier.
     */
    readonly permittedMethods: RequestMethod[] | null = null;

    /**
     * Restricted HTTP methods from the `$method` modifier.
     */
    readonly restrictedMethods: RequestMethod[] | null = null;

    /**
     * Name of the advanced modifier (e.g. `"csp"`, `"redirect"`,
     * `"removeparam"`, `"removeheader"`, `"cookie"`, `"permissions"`).
     */
    readonly advancedModifierName: string | null = null;

    /**
     * Raw string value of the advanced modifier.
     *
     * `null` when the modifier has no value. The only exception is
     * `$removeparam`: a value-less `$removeparam` is stored as `''`, because
     * it carries a meaning of its own ("remove all query parameters") that
     * must be distinguishable from "no value".
     *
     * This is the parsed value used by the converters. For `$badfilter`
     * identity see {@link originalText}.
     */
    readonly advancedModifierValue: string | null = null;

    /**
     * CSP directive of a `$csp` rule, `null` when the directive is omitted.
     *
     * A dedicated field is required because {@link advancedModifierValue} is
     * shared by every value-bearing advanced modifier and keeps only the last
     * one: `$csp=script-src 'none',urltransform=/a/b/` would otherwise carry
     * the url-transform value as the directive.
     */
    readonly cspDirective: string | null = null;

    /**
     * Rule text exactly as written in the filter list, before conversion to AG
     * syntax.
     *
     * A `$badfilter` rule disables a rule only when the rule text matches, so
     * the text as written is compared instead of the parsed (normalized) state —
     * see {@link RuleBadfilter.negates}. Conversion rewrites names and values
     * (for example `$redirect=noop.js` becomes `$redirect=noopjs`), so the text
     * has to be captured before it.
     *
     * Serialization must keep it: rebuilding a rule from its converted text
     * would silently change the written spelling of modifiers, and with it the
     * `$badfilter` identity.
     */
    readonly originalText: string;

    /**
     * Parsed data for the `$header` modifier.
     */
    readonly headerMatcher: HttpHeaderMatcher | null = null;

    /**
     * Effective header name to be removed by `$removeheader`.
     * `null` when no valid `$removeheader` modifier is present.
     */
    readonly removeHeaderName: string | null = null;

    /**
     * Whether the `$removeheader` modifier targets request headers
     * (true) or response headers (false).
     */
    readonly removeHeaderIsRequestType: boolean = false;

    /**
     * Whether the rule uses `$redirect-rule` (only redirects
     * already-blocked requests) vs plain `$redirect`.
     */
    readonly isRedirectRuleModifier: boolean = false;

    /**
     * Computed DNR priority (positive integer ≥ 1).
     */
    readonly priority: number;

    /**
     * Creates a new {@link Rule} from filter list metadata, an already-converted
     * network rule AST node and the rule text as written in the filter list.
     *
     * @param filterListId Filter list ID.
     * @param index Rule index within the filter list.
     * @param node Network rule AST node (must already be in AG syntax).
     * @param originalText Rule text as written in the filter list, captured
     *   before conversion to AG syntax.
     * @param options Parse options.
     * @param overrides Optional overrides for a rule copy: permitted and
     *   restricted `$domain` entries and the priority. Used by
     *   {@link Rule.withPermittedDomains} and {@link Rule.withExcludedDomains}
     *   to narrow a rule that a `$badfilter` cancels only partly and to keep the
     *   priority that MV2 keeps for a badfiltered rule.
     *
     * @throws `SyntaxError` when the pattern contains spaces, the rule is too
     *   general, or any modifier is invalid.
     */
    private constructor(
        filterListId: number,
        index: number,
        node: NetworkRuleNode,
        originalText: string,
        options: RuleParseOptions = {},
        overrides?: RuleOverrides,
    ) {
        this.originalText = originalText;
        const pattern = node.pattern.value;
        if (pattern && hasSpaces(pattern)) {
            throw new SyntaxError('Rule has spaces, seems to be a host rule');
        }
        if (Rule.isTooGeneral(node)) {
            throw new SyntaxError(`Rule is too general: ${RuleGenerator.generate(node)}`);
        }

        const isAllowlist = node.exception;

        const permittedResourceTypesSet = new Set<ResourceType>();
        const restrictedResourceTypesSet = new Set<ResourceType>();
        const meta: ConversionMeta = {
            baseModifierCount: 0,
            permittedContentTypeCount: 0,
            permittedMethodCount: 0,
            hasHeader: false,
            permittedDomainCount: 0,
            hasRedirect: false,
            specificExclusionCount: 0,
            hasImportant: false,
        };

        let hasRestrictedContentType = false;
        let hasReason = false;
        let hasDocumentModifier = false;

        for (const modifier of node.modifiers?.children ?? []) {
            const rawName = modifier.name.value;
            const exception = modifier.exception ?? false;
            const value = modifier.value?.value ?? '';

            const name = rawName;

            // A noop modifier consists only of underscores and does not affect the rule.
            if (name.startsWith(OPTION_NAMES.NOOP)
                && !name.split(OPTION_NAMES.NOOP).some((part) => !!part)) {
                continue;
            }

            if (exception && !NEGATABLE_MODIFIERS.has(name)) {
                throw new SyntaxError(`Modifier $${name} cannot be negated`);
            }

            switch (name) {
                case OPTION_NAMES.FIRST_PARTY:
                    // $first-party is an alias for ~$third-party.
                    // Normalize it into the same internal representation so that
                    // RegularRuleConverter.getCondition() can derive DomainType.FirstParty
                    // from isModifierDisabled(THIRD_PARTY) uniformly.
                    if (exception) {
                        // ~$first-party ≡ $third-party
                        this.enabledModifiers.add(OPTION_NAMES.THIRD_PARTY);
                    } else {
                        // $first-party ≡ ~$third-party
                        this.disabledModifiers.add(OPTION_NAMES.THIRD_PARTY);
                    }
                    meta.baseModifierCount += 1;
                    break;

                case OPTION_NAMES.THIRD_PARTY:
                    if (exception) {
                        this.disabledModifiers.add(name);
                    } else {
                        this.enabledModifiers.add(name);
                    }
                    meta.baseModifierCount += 1;
                    break;

                case OPTION_NAMES.MATCH_CASE:
                    if (exception) {
                        this.disabledModifiers.add(name);
                    } else {
                        this.enabledModifiers.add(name);
                    }
                    meta.baseModifierCount += 1;
                    break;

                case OPTION_NAMES.IMPORTANT:
                    this.enabledModifiers.add(name);
                    meta.hasImportant = true;
                    break;

                case OPTION_NAMES.BADFILTER:
                case OPTION_NAMES.POPUP:
                    this.enabledModifiers.add(name);
                    break;

                case OPTION_NAMES.REASON: {
                    // $reason only affects the blocking page and has no DNR
                    // equivalent, so the converter drops it. It still requires
                    // $document, like in the MV2 engine.
                    if (ReasonUtils.parseValue(value).length === 0) {
                        throw new SyntaxError('$reason modifier value cannot be empty');
                    }
                    hasReason = true;
                    break;
                }

                case OPTION_NAMES.STEALTH:
                    if (!isAllowlist) {
                        throw new SyntaxError(
                            'Modifier $stealth is only allowed on allowlist rules',
                        );
                    }
                    this.enabledModifiers.add(name);
                    break;

                case OPTION_NAMES.DOCUMENT:
                    if (exception) {
                        this.disabledModifiers.add(name);
                        restrictedResourceTypesSet.add(ResourceType.MainFrame);
                        hasRestrictedContentType = true;
                    } else {
                        this.enabledModifiers.add(name);
                        hasDocumentModifier = true;
                        permittedResourceTypesSet.add(ResourceType.MainFrame);
                        if (isAllowlist) {
                            this.enabledModifiers.add(OPTION_NAMES.ELEMHIDE);
                            this.enabledModifiers.add(OPTION_NAMES.JSINJECT);
                            this.enabledModifiers.add(OPTION_NAMES.URLBLOCK);
                            this.enabledModifiers.add(OPTION_NAMES.CONTENT);
                            meta.specificExclusionCount += 4;
                        }
                    }
                    break;

                case OPTION_NAMES.ELEMHIDE:
                case OPTION_NAMES.GENERICHIDE:
                case OPTION_NAMES.SPECIFICHIDE:
                case OPTION_NAMES.CONTENT:
                case OPTION_NAMES.URLBLOCK:
                case OPTION_NAMES.GENERICBLOCK:
                case OPTION_NAMES.JSINJECT:
                    if (exception) {
                        this.disabledModifiers.add(name);
                    } else {
                        if (!isAllowlist) {
                            throw new SyntaxError(
                                `Modifier $${name} is only allowed on allowlist rules`,
                            );
                        }
                        this.enabledModifiers.add(name);
                        permittedResourceTypesSet.add(ResourceType.MainFrame);
                        permittedResourceTypesSet.add(ResourceType.SubFrame);
                        meta.specificExclusionCount += 1;
                    }
                    break;

                case OPTION_NAMES.EXTENSION:
                    if (exception) {
                        this.disabledModifiers.add(name);
                    } else {
                        if (!isAllowlist) {
                            throw new SyntaxError(
                                `Modifier $${name} is only allowed on allowlist rules`,
                            );
                        }
                        this.enabledModifiers.add(name);
                        meta.specificExclusionCount += 1;
                    }
                    break;

                case OPTION_NAMES.SCRIPT:
                case OPTION_NAMES.STYLESHEET:
                case OPTION_NAMES.SUBDOCUMENT:
                case OPTION_NAMES.OBJECT:
                case OPTION_NAMES.IMAGE:
                case OPTION_NAMES.XMLHTTPREQUEST:
                case OPTION_NAMES.MEDIA:
                case OPTION_NAMES.FONT:
                case OPTION_NAMES.WEBSOCKET:
                case OPTION_NAMES.OTHER:
                case OPTION_NAMES.PING: {
                    const rt = CONTENT_TYPE_RESOURCE_TYPE_MAP[name];
                    if (exception) {
                        this.disabledModifiers.add(name);
                        if (rt !== undefined) {
                            restrictedResourceTypesSet.add(rt);
                            hasRestrictedContentType = true;
                        }
                    } else {
                        this.enabledModifiers.add(name);
                        if (rt !== undefined) {
                            permittedResourceTypesSet.add(rt);
                        }
                    }
                    break;
                }

                case OPTION_NAMES.DOMAIN: {
                    const { permitted, restricted } = Rule.parseDomainList(
                        value,
                        DomainListModifier.Domain,
                        options.skipDomainValueValidation ?? false,
                    );
                    const effectivePermitted = overrides?.permittedDomains ?? permitted;
                    const effectiveRestricted = overrides?.restrictedDomains ?? restricted;
                    if (effectivePermitted.length > 0) {
                        this.permittedDomains = [...effectivePermitted];
                        meta.permittedDomainCount = effectivePermitted.length;
                    }
                    if (effectiveRestricted.length > 0) {
                        this.restrictedDomains = [...effectiveRestricted];
                        meta.baseModifierCount += 1;
                    }
                    break;
                }

                case OPTION_NAMES.DENYALLOW: {
                    const { permitted, restricted } = Rule.parseDomainList(
                        value,
                        DomainListModifier.DenyAllow,
                        options.skipDomainValueValidation ?? false,
                    );
                    if (restricted.length > 0) {
                        throw new SyntaxError(
                            'modifier $denyallow domains cannot be negated',
                        );
                    }
                    if (permitted.length > 0) {
                        this.denyAllowDomains = permitted;
                        meta.baseModifierCount += 1;
                    }
                    break;
                }

                case OPTION_NAMES.TO: {
                    const { permitted, restricted } = Rule.parseDomainList(
                        value,
                        DomainListModifier.To,
                        options.skipDomainValueValidation ?? false,
                    );
                    if (permitted.length > 0) {
                        this.permittedToDomains = permitted;
                    }
                    if (restricted.length > 0) {
                        this.restrictedToDomains = restricted;
                    }
                    meta.baseModifierCount += 1;
                    break;
                }

                case OPTION_NAMES.METHOD: {
                    const parts = value.split('|').filter(Boolean);
                    const methodPermitted: RequestMethod[] = [];
                    const methodRestricted: RequestMethod[] = [];
                    for (const part of parts) {
                        const isNegated = part.startsWith('~');
                        const methodName = (
                            isNegated ? part.slice(1) : part
                        ).toLowerCase() as RequestMethod;
                        // Unknown methods (e.g. 'trace') are kept and rejected later by the validator.
                        if (isNegated) {
                            methodRestricted.push(methodName);
                        } else {
                            methodPermitted.push(methodName);
                        }
                    }
                    this.enabledModifiers.add(name);
                    if (methodPermitted.length > 0) {
                        this.permittedMethods = methodPermitted;
                        meta.permittedMethodCount = methodPermitted.length;
                    }
                    if (methodRestricted.length > 0) {
                        this.restrictedMethods = methodRestricted;
                        meta.baseModifierCount += 1;
                    }
                    break;
                }

                case OPTION_NAMES.HEADER:
                    this.enabledModifiers.add(name);
                    this.headerMatcher = Rule.parseHeaderModifier(value);
                    meta.hasHeader = true;
                    break;

                case OPTION_NAMES.REMOVEPARAM:
                    this.enabledModifiers.add(name);
                    this.advancedModifierName = rawName;
                    // Keep an empty value as `''` instead of collapsing it to
                    // `null`: a value-less `$removeparam` means "remove all
                    // query parameters", and the converter relies on this
                    // distinction — otherwise such a rule silently degrades
                    // into a plain blocking rule.
                    // See https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3602.
                    this.advancedModifierValue = value;
                    break;

                case OPTION_NAMES.CSP:
                    this.enabledModifiers.add(name);
                    this.cspDirective = value || null;
                    // Only an allowlist `$csp` may omit the directive: it means
                    // "cancel the CSP rules of the matching scope". A blocking
                    // rule without a directive would silently degrade into a
                    // plain blocking rule, so it is rejected, like in tsurlfilter.
                    if (!isAllowlist && !value) {
                        throw new SyntaxError(
                            'Invalid $csp rule: CSP directive must not be empty',
                        );
                    }
                    // `report-uri` and `report-to` make the browser send
                    // violation reports to a third-party host. tsurlfilter
                    // rejects any directive containing `report-`, so an unsupported
                    // report target cannot leak the browsing context.
                    if (value && value.toLowerCase().includes('report-')) {
                        throw new SyntaxError(
                            `Invalid $csp rule: forbidden CSP directive: ${value}`,
                        );
                    }
                    break;

                case OPTION_NAMES.PERMISSIONS:
                    this.enabledModifiers.add(name);
                    this.advancedModifierName = rawName;
                    this.advancedModifierValue = value || null;
                    // Same as `$csp`: only an allowlist rule may omit the
                    // directive. A blocking rule without it would silently
                    // degrade into a plain blocking rule.
                    if (!isAllowlist && !value) {
                        throw new SyntaxError(
                            'Invalid $permissions rule: permissions directive must not be empty',
                        );
                    }
                    break;

                case OPTION_NAMES.COOKIE:
                case OPTION_NAMES.REPLACE:
                case OPTION_NAMES.JSONPRUNE:
                case OPTION_NAMES.XMLPRUNE:
                case OPTION_NAMES.HLS:
                case OPTION_NAMES.REFERRERPOLICY:
                case OPTION_NAMES.URLTRANSFORM:
                    this.enabledModifiers.add(name);
                    this.advancedModifierName = rawName;
                    this.advancedModifierValue = value || null;
                    break;

                case OPTION_NAMES.REDIRECTRULE:
                case OPTION_NAMES.REDIRECT:
                    this.enabledModifiers.add(OPTION_NAMES.REDIRECT);
                    this.advancedModifierName = name;
                    this.advancedModifierValue = value || null;
                    this.isRedirectRuleModifier = name === OPTION_NAMES.REDIRECTRULE;
                    meta.hasRedirect = true;
                    break;

                case OPTION_NAMES.REMOVEHEADER: {
                    // A rule without a header name cannot remove anything and
                    // would degrade into a plain blocking rule.
                    if (!value) {
                        throw new SyntaxError(
                            'Invalid $removeheader rule: removeheader value must not be empty',
                        );
                    }
                    this.enabledModifiers.add(name);
                    this.advancedModifierName = rawName;
                    this.advancedModifierValue = value;
                    const info = Rule.computeRemoveHeaderInfo(value);
                    this.removeHeaderName = info.name;
                    this.removeHeaderIsRequestType = info.isRequest;
                    break;
                }

                case OPTION_NAMES.DNSREWRITE:
                    this.enabledModifiers.add(name);
                    this.advancedModifierName = rawName;
                    this.advancedModifierValue = value || null;
                    meta.baseModifierCount += 1;
                    break;

                // Known unsupported modifiers — no DNR equivalent.
                // Still added to enabledModifiers so the validator can reject them.
                case OPTION_NAMES.WEBRTC:
                case OPTION_NAMES.DNSTYPE:
                case OPTION_NAMES.CTAG:
                case OPTION_NAMES.CLIENT:
                case OPTION_NAMES.APP:
                case OPTION_NAMES.NETWORK:
                    this.enabledModifiers.add(name);
                    break;

                case OPTION_NAMES.ALL:
                    if (isAllowlist) {
                        throw new SyntaxError(
                            'Modifier $all is not allowed on allowlist rules',
                        );
                    }
                    for (const rt of Object.values(ResourceType)) {
                        permittedResourceTypesSet.add(rt);
                    }
                    hasDocumentModifier = true;
                    this.enabledModifiers.add(OPTION_NAMES.POPUP);
                    break;

                default: {
                    const modifierView = [rawName, value]
                        .filter((part) => part)
                        .join('=');
                    // Unknown modifiers must invalidate the entire rule.
                    // RulesScanner catches this error and records it in the conversion result.
                    throw new SyntaxError(`Unknown modifier: ${modifierView}`);
                }
            }
        }

        // `$denyallow` conflicts with either `$to` list. A negated `$to` list
        // and `$denyallow` both become `excludedRequestDomains`, and
        // `getCondition()` keeps only one list per field: it uses `$denyallow`
        // and drops the `$to` exclusion, which over-blocks. Reject the
        // combination instead of converting a wrong condition. A stale rule
        // read back from a serialized ruleset may have this combination, so
        // skip the check for it.
        if (!(options.skipDomainValueValidation ?? false)
            && this.denyAllowDomains !== null
            && (this.permittedToDomains !== null || this.restrictedToDomains !== null)) {
            throw new SyntaxError(
                'Modifiers $denyallow and $to cannot be used together',
            );
        }

        if (hasReason && !hasDocumentModifier) {
            throw new SyntaxError(
                '$reason modifier is only allowed with $document modifier',
            );
        }

        // One declarative rule produces one action, and the CSP action would
        // win the conversion and then be dropped by the CSP scope checks, so
        // such a rule would do nothing at all. Reject the combination instead
        // of silently removing cookies only.
        if (this.enabledModifiers.has(OPTION_NAMES.CSP)
            && this.enabledModifiers.has(OPTION_NAMES.COOKIE)) {
            throw new SyntaxError(
                '$csp is not compatible with $cookie',
            );
        }

        // Validate modifier combinations (ported from tsurlfilter).
        if (this.enabledModifiers.has(OPTION_NAMES.REMOVEPARAM)) {
            for (const modifier of this.enabledModifiers) {
                if (!REMOVEPARAM_COMPATIBLE_MODIFIERS.has(modifier)) {
                    throw new SyntaxError(
                        `$removeparam is not compatible with $${modifier}`,
                    );
                }
            }
        }

        if (this.enabledModifiers.has(OPTION_NAMES.PERMISSIONS)) {
            for (const modifier of this.enabledModifiers) {
                if (!PERMISSIONS_COMPATIBLE_MODIFIERS.has(modifier)) {
                    throw new SyntaxError(
                        `$permissions is not compatible with $${modifier}`,
                    );
                }
            }
        }

        if (this.enabledModifiers.has(OPTION_NAMES.HEADER)) {
            for (const modifier of this.enabledModifiers) {
                if (!HEADER_COMPATIBLE_MODIFIERS.has(modifier)) {
                    throw new SyntaxError(
                        `$header is not compatible with $${modifier}`,
                    );
                }
            }
            if (this.removeHeaderIsRequestType) {
                throw new SyntaxError(
                    'Request-side $removeheader is not compatible with $header',
                );
            }
        }

        if (hasRestrictedContentType || restrictedResourceTypesSet.size > 0) {
            meta.baseModifierCount += 1;
        }
        meta.permittedContentTypeCount = permittedResourceTypesSet.size;

        this.filterListId = filterListId;
        this.index = index;
        this.node = node;
        this.pattern = pattern;
        this.hash = fastHash(pattern);
        this.allowlist = isAllowlist;
        this.priority = overrides?.priority ?? RulePriority.calculate(meta, isAllowlist);
        this.originalPermittedDomains = overrides?.originalPermittedDomains
            ? [...overrides.originalPermittedDomains]
            : this.permittedDomains;

        this.originalRestrictedDomains = overrides?.originalRestrictedDomains !== undefined
            ? overrides.originalRestrictedDomains
            : this.restrictedDomains;

        this.permittedResourceTypes = [...permittedResourceTypesSet];
        this.restrictedResourceTypes = [...restrictedResourceTypesSet];
    }

    /**
     * Checks if the specified modifier is enabled on the rule.
     *
     * @param modifier Canonical modifier name (e.g. `"redirect"`, `"script"`).
     *
     * @returns `true` if the modifier is enabled.
     */
    public isModifierEnabled(modifier: string): boolean {
        return this.enabledModifiers.has(modifier);
    }

    /**
     * Checks if the specified modifier is disabled (negated) on the rule.
     *
     * @param modifier Canonical modifier name.
     *
     * @returns `true` if the modifier is disabled.
     */
    public isModifierDisabled(modifier: string): boolean {
        return this.disabledModifiers.has(modifier);
    }

    /**
     * Returns `true` if one and only the specified modifier is enabled.
     *
     * @param modifier Canonical modifier name.
     *
     * @returns `true` if the modifier is the only enabled modifier.
     */
    public isSingleModifierEnabled(modifier: string): boolean {
        return this.enabledModifiers.size === 1
            && this.enabledModifiers.has(modifier);
    }

    /**
     * Checks if the rule completely disables filtering (elemhide + content +
     * urlblock + jsinject all enabled on an allowlist rule).
     *
     * @returns `true` if the rule disables all filtering.
     */
    public isFilteringDisabled(): boolean {
        if (!this.allowlist) {
            return false;
        }

        return this.enabledModifiers.has(OPTION_NAMES.ELEMHIDE)
            && this.enabledModifiers.has(OPTION_NAMES.CONTENT)
            && this.enabledModifiers.has(OPTION_NAMES.URLBLOCK)
            && this.enabledModifiers.has(OPTION_NAMES.JSINJECT);
    }

    /**
     * Checks if the rule pattern is a regular expression.
     *
     * @returns `true` if the rule pattern is a regex.
     */
    public isRegexRule(): boolean {
        return isRegexPattern(this.pattern);
    }

    /**
     * Returns the rule text generated from the AST node.
     *
     * @returns Rule text string.
     */
    public getText(): string {
        return RuleGenerator.generate(this.node);
    }

    /**
     * Gets a hash for the full text of the rule. Needed to keep the ID of the
     * rule in the filter stable between runs (for CWS "skip review").
     *
     * @param salt Optional numeric salt for uniqueness.
     *
     * @returns Hash value in range [0, 2^31-1].
     */
    public getTextHash(salt?: number): number {
        const text = this.getText();
        const trialText = salt === undefined ? text : `${text}\0${salt}`;
        return fastHash31(trialText);
    }

    /**
     * Returns the applicable header name for `$removeheader`, or `null`
     * if the direction doesn't match or no valid header is set.
     *
     * @param isRequestHeaders `true` for request headers, `false` for response.
     *
     * @returns Header name or `null`.
     */
    public getApplicableHeaderName(isRequestHeaders: boolean): string | null {
        if (!this.removeHeaderName) {
            return null;
        }
        if (isRequestHeaders !== this.removeHeaderIsRequestType) {
            return null;
        }
        return this.removeHeaderName;
    }

    /**
     * Checks whether this rule (which must carry `$badfilter`) negates
     * `targetRule`. Delegates to {@link RuleBadfilter.negates}.
     *
     * @param targetRule The rule to test for negation.
     *
     * @returns `true` if this rule negates `targetRule`.
     */
    public negatesBadfilter(targetRule: Rule): boolean {
        return RuleBadfilter.negates(this, targetRule);
    }

    /**
     * Applies every `$badfilter` rule to `targetRule`.
     *
     * A rule that a badfilter cancels completely is dropped. A rule that a
     * badfilter cancels only for some domains keeps the remaining domains of its
     * permitted `$domain` list, and excludes the badfilter domains that overlap
     * the kept entries, because a declarative rule cannot be disabled for a part
     * of its domains.
     *
     * Regexp entries in the badfilter `$domain` lists cannot be represented as
     * DNR exclusions. A blocking rule that any of them may cover after every
     * badfilter is applied is dropped, and an exception rule is kept narrowed
     * instead.
     *
     * @param targetRule The rule to apply the badfilter rules to.
     * @param badfilterRules Rules that carry the `$badfilter` modifier.
     *
     * @returns The narrowed rule, or `null` when a badfilter cancels it
     *   completely.
     */
    public static applyBadfilters(
        targetRule: Rule,
        badfilterRules: readonly Rule[],
    ): Rule | null {
        let current = targetRule;
        let excludedDomains: string[] = [];
        let deferredRegexpEntries: string[] = [];

        for (let i = 0; i < badfilterRules.length; i += 1) {
            const negation = RuleBadfilter.negationScope(
                badfilterRules[i],
                targetRule,
                current.permittedDomains,
                true,
            );

            if (negation.kind === BadfilterNegationKind.Full) {
                return null;
            }

            if (negation.kind === BadfilterNegationKind.Partial) {
                current = current.withPermittedDomains(negation.permittedDomains);
                excludedDomains = [...new Set([...excludedDomains, ...negation.excludedDomains])];
            }

            if (negation.deferredRegexpEntries) {
                deferredRegexpEntries = [
                    ...new Set([...deferredRegexpEntries, ...negation.deferredRegexpEntries]),
                ];
            }
        }

        // Run the regexp check once, against the final list: an earlier
        // badfilter may remove the entry that a regexp covers, while a later one
        // may remove the regexp-matched entry instead, so checking inside the
        // loop would make the result depend on the badfilter order. Exclusions
        // that the narrowed rule already represents are passed too: a literal
        // regexp that only covers an excluded domain does not drop the rule.
        const effectiveExcludedDomains = [
            ...(current.restrictedDomains ?? []),
            ...excludedDomains,
        ];
        if (
            !targetRule.allowlist
            && RuleBadfilter.regexpEntriesCoverKeptEntries(
                deferredRegexpEntries,
                current.permittedDomains,
                effectiveExcludedDomains,
            )
        ) {
            return null;
        }

        return excludedDomains.length > 0
            ? current.withExcludedDomains(excludedDomains)
            : current;
    }

    /**
     * Creates a copy of this rule with a different permitted `$domain` list.
     *
     * The text as written in the filter list, the pattern hash and the priority
     * stay unchanged, so a `$badfilter` rule keeps matching this rule by the same
     * text, and the narrowed rule keeps the weight that the rule had before the
     * `$badfilter` narrowed it — the same weight the rule keeps in MV2.
     *
     * @param permittedDomains Permitted domains for the copy. Must not be empty,
     *   because a rule with an empty permitted list would match every domain.
     *
     * @returns A copy of this rule with the given permitted domains.
     *
     * @throws `Error` when `permittedDomains` is empty, or when this rule has no
     *   permitted `$domain` list. Either copy would silently match every domain.
     */
    public withPermittedDomains(permittedDomains: readonly string[]): Rule {
        if (permittedDomains.length === 0) {
            throw new Error('Cannot set an empty permitted $domain list');
        }

        if (this.permittedDomains === null) {
            throw new Error('Cannot set permitted domains on a rule without a permitted $domain list');
        }

        return this.copyWithOverrides({ permittedDomains });
    }

    /**
     * Creates a copy of this rule with additional restricted `$domain` entries.
     *
     * Merges the entries with the exclusions that earlier badfilters added. Used
     * by {@link Rule.applyBadfilters} when a badfilter entry overlaps a kept
     * permitted domain. The text as written in the filter list, the pattern
     * hash and the priority stay unchanged, so a `$badfilter` rule keeps matching
     * this rule by the same text.
     *
     * @param excludedDomains Domains to exclude from the permitted `$domain`
     *   list.
     *
     * @returns A copy of this rule with the given restricted domains.
     *
     * @throws `Error` when this rule has no permitted `$domain` list or has
     *   restricted `$domain` entries in its text.
     */
    public withExcludedDomains(excludedDomains: readonly string[]): Rule {
        if (excludedDomains.length === 0) {
            return this;
        }

        if (this.permittedDomains === null) {
            throw new Error('Cannot add excluded domains to a rule without a permitted $domain list');
        }

        if (this.originalRestrictedDomains !== null) {
            throw new Error('Cannot add excluded domains to a rule with restricted domains');
        }

        const mergedExcludedDomains = [...new Set([
            ...(this.restrictedDomains ?? []),
            ...excludedDomains,
        ])];

        return this.copyWithOverrides({ restrictedDomains: mergedExcludedDomains });
    }

    /**
     * Creates a copy of this rule with the given overrides.
     *
     * Copies keep the written rule text, the pattern hash, the written `$domain`
     * entries and the priority, so a narrowed rule still matches its
     * `$badfilter`.
     *
     * @param overrides Fields that the copy changes.
     *
     * @returns A copy of this rule with the given overrides.
     */
    private copyWithOverrides(overrides: RuleOverrides): Rule {
        return new Rule(
            this.filterListId,
            this.index,
            this.node,
            this.originalText,
            {},
            {
                permittedDomains: this.permittedDomains ?? undefined,
                restrictedDomains: this.restrictedDomains ?? undefined,
                originalPermittedDomains: this.originalPermittedDomains ?? this.permittedDomains ?? undefined,
                originalRestrictedDomains: this.originalRestrictedDomains,
                priority: this.priority,
                ...overrides,
            },
        );
    }

    /**
     * Determines the effective header name and direction for a
     * `$removeheader` value.
     *
     * @param value Raw modifier value (may be empty for allowlist rules).
     *
     * @returns `name` — effective header name, or `null` when
     *   forbidden/unsupported; `isRequest` — `true` when targeting request
     *   headers.
     */
    private static computeRemoveHeaderInfo(
        value: string,
    ): { name: string | null; isRequest: boolean } {
        const lowerValue = value.toLowerCase();
        const isRequest = lowerValue.startsWith(REMOVE_HEADER_REQUEST_PREFIX);
        const rawHeaderName = isRequest
            ? lowerValue.slice(REMOVE_HEADER_REQUEST_PREFIX.length)
            : lowerValue;
        const headerName = rawHeaderName.trim();
        const isValid = headerName.length > 0
            && !FORBIDDEN_REMOVE_HEADERS.has(headerName)
            && !headerName.includes(':');

        return {
            name: isValid ? headerName : null,
            isRequest,
        };
    }

    /**
     * Parses a pipe-separated domain list, keeping `/regex/` tokens intact
     * (so `|` inside a regexp is not treated as a domain separator).
     *
     * A value that starts with a slash but is not a regexp literal, and a
     * regexp literal whose pattern does not compile, are rejected for all
     * three modifiers, as `ToModifier` and `DomainModifier` do in MV2.
     *
     * Wildcards are validated the way MV2 validates the value of each
     * modifier, because a value that MV2 rejects must not work in MV3 only:
     * - `$domain` rejects a wildcard that does not end the value, e.g.
     *   `*.example.com`, as `DomainModifier` rejects it in MV2.
     * - `$to` accepts every wildcard: `ToModifier` does not validate
     *   wildcard placement. A non-TLD wildcard such as `foo*` matches no host
     *   in MV2, so the converter drops the entry. A regexp value can match a
     *   host and has no DNR form, so it is a conversion error, unless the
     *   value is permitted and the permitted list also contains a bare `*`.
     * - `$denyallow` rejects every wildcard, like MV2 and the
     *   `@adguard/agtree` modifier validator.
     *
     * A bare `*` in a permitted list means "no restriction" in MV2: the
     * converter drops it and emits no `requestDomains`. A bare `*` in a
     * restricted list means "the rule never applies" in MV2: the converter
     * drops it for now, which changes such a rule; see AG-62981.
     *
     * A wildcard top-level domain, e.g. `example.*`, is kept and expanded by
     * the converter into the popular top-level domains.
     *
     * @param value Raw `$domain` / `$to` / `$denyallow` modifier value.
     * @param modifier Modifier that owns the value, which selects the
     *   wildcard rules.
     * @param skipValueValidation Whether to skip the value checks above. Set
     *   only for a rule read back from a serialized ruleset, see
     *   {@link RuleParseOptions.skipDomainValueValidation}.
     *
     * @returns Permitted and restricted domain lists.
     */
    private static parseDomainList(
        value: string,
        modifier: DomainListModifier,
        skipValueValidation: boolean,
    ): ParsedDomainList {
        const permitted: string[] = [];
        const restricted: string[] = [];
        const node = DomainListParser.parse(
            value,
            undefined,
            0,
            DOMAIN_LIST_PIPE_SEPARATOR,
        );

        for (const { exception, value: domain } of node.children) {
            if (!domain) {
                continue;
            }

            if (!skipValueValidation) {
                Rule.validateDomainValue(domain, modifier);
            }

            if (exception) {
                restricted.push(domain);
            } else {
                permitted.push(domain);
            }
        }

        return { permitted, restricted };
    }

    /**
     * Validates a domain value the way MV2 validates the value of the
     * modifier that owns it, see {@link Rule.parseDomainList}.
     *
     * @param domain Domain value.
     * @param modifier Modifier that owns the value.
     *
     * @throws `SyntaxError` if MV2 rejects the value, or if a regexp value
     * does not compile.
     */
    private static validateDomainValue(
        domain: string,
        modifier: DomainListModifier,
    ): void {
        if (!isRegexPattern(domain)) {
            // A value that starts with a slash is not a plain domain either,
            // since a domain name never starts with a slash. Reject it: a
            // negated value would otherwise become an empty restriction and
            // turn the rule on for every site.
            if (domain.startsWith(MASK_REGEX_RULE)) {
                throw new SyntaxError(`Invalid regular expression as domain pattern: "${domain}"`);
            }

            // A wildcard is validated the way MV2 validates the value of the
            // modifier. `$denyallow` supports no wildcard at all, like MV2
            // and the `@adguard/agtree` modifier validator.
            if (domain.includes(MASK_ANY_CHARACTER)) {
                if (modifier === DomainListModifier.DenyAllow) {
                    throw new SyntaxError(`$denyallow does not support wildcards: "${domain}"`);
                }

                // `DomainModifier` rejects a wildcard that does not end the
                // value in MV2. `ToModifier` does not validate wildcard
                // placement, so there such a value only matches no host and is
                // dropped by the converter.
                if (
                    modifier === DomainListModifier.Domain
                    && !domain.endsWith(MASK_ANY_CHARACTER)
                ) {
                    throw new SyntaxError(`Wildcards are only supported for top-level domains: "${domain}"`);
                }
            }

            return;
        }

        try {
            // A regexp value never reaches a DNR condition, because
            // `isRepresentableDomain()` drops it, so this call only checks
            // that the pattern compiles. It keeps a value such as
            // `$domain=~/a[/` a reported error instead of silently dropping
            // the restriction, like `DomainModifier` in MV2.
            new RegExp(domain.slice(1, -1), 'i');
        } catch {
            throw new SyntaxError(`Invalid regular expression as domain pattern: "${domain}"`);
        }
    }

    /**
     * Parses the `$header` modifier value into an {@link HttpHeaderMatcher}.
     *
     * Expected format: `<header-name>` or `<header-name>:<value-or-/regex/>`.
     *
     * @param value Raw modifier value string.
     *
     * @returns Parsed header matcher.
     */
    private static parseHeaderModifier(value: string): HttpHeaderMatcher {
        const colonIdx = value.indexOf(':');
        if (colonIdx === -1) {
            return { header: value, value: null, isRegExp: false };
        }

        const header = value.slice(0, colonIdx);
        const rawValue = value.slice(colonIdx + 1);

        if (rawValue.startsWith('/') && rawValue.endsWith('/')) {
            return { header, value: rawValue.slice(1, -1), isRegExp: true };
        }

        return { header, value: rawValue, isRegExp: false };
    }

    /**
     * Checks if a network rule node is too general to be useful (no modifiers
     * and pattern shorter than 4 characters).
     *
     * @param node Network rule AST node.
     *
     * @returns `true` if the rule is too general.
     */
    public static isTooGeneral(node: NetworkRuleNode): boolean {
        return !(node.modifiers?.children?.length)
            && node.pattern.value.length < 4;
    }

    /**
     * Parses and converts rule text to AG syntax, then creates
     * {@link Rule} instances from all resulting network-rule nodes.
     *
     * @param filterId Filter list ID.
     * @param ruleIndex Rule index within the filter list.
     * @param text Raw rule text.
     * @param options Parse options.
     *
     * @returns Array of {@link Rule} parsed from `text`.
     *
     * @throws `Error` when parsing or conversion fails.
     */
    public static createFromText(
        filterId: number,
        ruleIndex: number,
        text: string,
        options: RuleParseOptions = {},
    ): Rule[] {
        let rulesConvertedToAGSyntax: AnyRule[];
        try {
            const node = RuleParser.parse(text);
            const conversionResult = RuleConverter.convertToAdg(node);
            if (conversionResult.isConverted) {
                rulesConvertedToAGSyntax = conversionResult.result;
            } else {
                rulesConvertedToAGSyntax = [node];
            }
        } catch (e) {
            throw new Error(
                // eslint-disable-next-line max-len
                `Unknown error during conversion rule to AG syntax: ${getErrorMessage(e)}`,
            );
        }

        const rules: Rule[] = [];
        for (let i = 0; i < rulesConvertedToAGSyntax.length; i += 1) {
            const ruleNode = rulesConvertedToAGSyntax[i];

            if (!Rule.isNetworkRuleNode(ruleNode)) {
                continue;
            }

            try {
                rules.push(new Rule(filterId, ruleIndex, ruleNode, text, options));
            } catch (e: unknown) {
                throw new Error(
                    // eslint-disable-next-line max-len
                    `Cannot create Rule from filter "${filterId}" and rule "${text}": ${getErrorMessage(e)}`,
                );
            }
        }

        return rules;
    }

    /**
     * Converts an already-parsed rule node to AG syntax and creates
     * {@link Rule} instances from all resulting network-rule nodes.
     *
     * @param filterListId Filter list ID.
     * @param index Rule index within the filter list.
     * @param node Rule AST node.
     *
     * @returns Array of {@link Rule} parsed from `node`.
     *
     * @throws `Error` when conversion to AG syntax fails.
     * @throws `SyntaxError` when the rule has spaces in pattern or is too
     *   general.
     */
    public static parseFromNode(
        filterListId: number,
        index: number,
        node: AnyRule,
    ): Rule[] {
        let rulesConvertedToAG: AnyRule[];
        const originalText = Rule.getWrittenText(node);
        try {
            const conversionResult = RuleConverter.convertToAdg(node);
            if (conversionResult.isConverted) {
                rulesConvertedToAG = conversionResult.result;
            } else {
                rulesConvertedToAG = [node];
            }
        } catch (e: unknown) {
            throw new Error(
                // eslint-disable-next-line max-len
                `Unknown error during conversion rule to AG syntax: ${getErrorMessage(e)}`,
            );
        }

        const rules: Rule[] = [];
        for (let i = 0; i < rulesConvertedToAG.length; i += 1) {
            const ruleNode = rulesConvertedToAG[i];

            if (!Rule.isNetworkRuleNode(ruleNode)) {
                continue;
            }

            try {
                rules.push(new Rule(filterListId, index, ruleNode, originalText));
            } catch (e: unknown) {
                let msg = `"${getErrorMessage(e)}" in the rule: `;

                try {
                    msg += `"${RuleGenerator.generate(node)}"`;
                } catch (generateError: unknown) {
                    msg += `"${JSON.stringify(node)}" `;
                    msg += `(generate error: ${getErrorMessage(generateError)})`;
                }

                throw new Error(msg);
            }
        }

        return rules;
    }

    /**
     * Checks whether the given node is a network rule node.
     *
     * @param node Rule AST node.
     *
     * @returns `true` if the node is a network rule node.
     */
    private static isNetworkRuleNode(node: AnyRule): node is NetworkRuleNode {
        return node.category === RuleCategory.Network
            && node.type === NetworkRuleType.NetworkRule;
    }

    /**
     * Returns the text of a rule node as written in the filter list.
     *
     * The parser records the raw text in `node.raws.text` when the `includeRaws`
     * option is enabled, which the scanner always does. Nodes built by hand may
     * lack it, so the text is regenerated as a fallback.
     *
     * @param node Rule AST node, must not be converted to AG syntax yet.
     *
     * @returns Rule text as written, or an empty string when it cannot be
     *   reconstructed.
     */
    private static getWrittenText(node: AnyRule): string {
        if (typeof node.raws?.text === 'string') {
            return node.raws.text;
        }

        try {
            return RuleGenerator.generate(node);
        } catch {
            // A node that cannot be generated has no written form: the rule
            // still works, it just cannot be serialized back to text.
            return '';
        }
    }
}

export {
    MASK_REGEX_RULE,
};
