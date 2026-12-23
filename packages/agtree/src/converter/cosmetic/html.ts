/**
 * @file HTML filtering rule converter.
 */

import { sprintf } from 'sprintf-js';

import { cloneDomainListNode, cloneModifierListNode } from '../../ast-utils/clone';
import { parseHtmlFilteringBody } from '../../ast-utils/parsing';
import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { RuleConversionError } from '../../errors/rule-conversion-error';
import {
    AdgHtmlFilteringBodyGenerator,
} from '../../generator/cosmetic/html-filtering-body/adg-html-filtering-body-generator';
import {
    UboHtmlFilteringBodyGenerator,
} from '../../generator/cosmetic/html-filtering-body/ubo-html-filtering-body-generator';
import {
    type AttributeSelector,
    type AttributeSelectorWithValue,
    type ComplexSelector,
    CosmeticRuleSeparator,
    CosmeticRuleType,
    type HtmlFilteringRule,
    type HtmlFilteringRuleBody,
    type PseudoClassSelector,
    type Raw,
    RuleCategory,
    type SelectorCombinator,
    type SimpleSelector,
} from '../../nodes';
import { isSelectorListCapacityError } from '../../parser/css/selector-list/selector-list';
import {
    ASTERISK,
    BACKSLASH,
    CARET,
    CLOSE_CURLY_BRACKET,
    CLOSE_PARENTHESIS,
    CLOSE_SQUARE_BRACKET,
    COLON,
    DOUBLE_QUOTE,
    EMPTY,
    EQUALS,
    OPEN_CURLY_BRACKET,
    OPEN_PARENTHESIS,
    OPEN_SQUARE_BRACKET,
    REGEX_MARKER,
    SINGLE_QUOTE,
    SLASH,
} from '../../utils/constants';
import { isExtendedCssPseudoClass, startsWithName } from '../../utils/extended-css-pseudo-classes';
import { RegExpUtils } from '../../utils/regexp';
import { SPECIAL_PSEUDO_CLASS_NAMES } from '../../utils/special-pseudo-classes';
import { SYNTAX_ABP, SYNTAX_ADG, SYNTAX_UBO } from '../../utils/syntax-flags';
import { createNodeConversionResult, type NodeConversionResult } from '../base-interfaces/conversion-result';
import { RuleConverterBase } from '../base-interfaces/rule-converter-base';
import { UBO_ONLY_PSEUDO_CLASSES } from '../data/css';

/**
 * Supported special pseudo-classes from uBlock.
 *
 * Note: If new pseudo-classes are added here, ensure to update
 * the set and logic in the converter methods accordingly.
 */
const UboPseudoClasses = {
    HasText: 'has-text',
    MinTextLength: 'min-text-length',
} as const;

/**
 * Supported special attribute selectors from AdGuard.
 *
 * Note: If new pseudo-classes are added here, ensure to update
 * the set and logic in the converter methods accordingly.
 */
const AdgAttributeSelectors = {
    MaxLength: 'max-length',
    MinLength: 'min-length',
    TagContent: 'tag-content',
    Wildcard: 'wildcard',
} as const;

/**
 * Supported special pseudo-classes from AdGuard.
 *
 * Note: If new pseudo-classes are added here, ensure to update
 * the set and logic in the converter methods accordingly.
 */
const AdgPseudoClasses = {
    Contains: 'contains',
    Xpath: 'xpath',
} as const;

/**
 * Adblock Plus alias of `:contains()`, uBlock Origin accepts it too.
 */
const ABP_CONTAINS_PSEUDO_CLASS = '-abp-contains';

/**
 * Set of {@link UboPseudoClasses}.
 */
const SUPPORTED_UBO_PSEUDO_CLASSES = new Set<string>([
    UboPseudoClasses.HasText,
    UboPseudoClasses.MinTextLength,
]);

/**
 * Set of {@link AdgAttributeSelectors}.
 */
const SUPPORTED_ADG_ATTRIBUTE_SELECTORS = new Set<string>([
    AdgAttributeSelectors.MaxLength,
    AdgAttributeSelectors.MinLength,
    AdgAttributeSelectors.TagContent,
    AdgAttributeSelectors.Wildcard,
]);

/**
 * Set of {@link AdgPseudoClasses}.
 */
const SUPPORTED_ADG_PSEUDO_CLASSES = new Set<string>([
    AdgPseudoClasses.Contains,
]);

/**
 * Extended CSS pseudo-classes that HTML filtering rules can contain.
 * Element-hiding-only pseudo-classes must not pass through HTML conversion.
 */
const SUPPORTED_HTML_FILTERING_EXTENDED_CSS_PSEUDO_CLASSES = new Set<string>([
    ...SPECIAL_PSEUDO_CLASS_NAMES,
    UboPseudoClasses.MinTextLength,
    AdgPseudoClasses.Xpath,
]);

/**
 * Names of uBlock HTML filtering pseudo-classes carrying a text constraint.
 */
const UBO_TEXT_PSEUDO_CLASS_NAMES = new Set<string>([
    UboPseudoClasses.HasText,
    UboPseudoClasses.MinTextLength,
    AdgPseudoClasses.Contains,
]);

/**
 * The uBlock parser validates `:min-text-length()` with a digits-only pattern.
 */
const UBO_MIN_TEXT_LENGTH_ARGUMENT_PATTERN = /^\d+$/;

/**
 * The uBlock parser reads only `/pattern/` and `/pattern/i` as regular expressions.
 * Arguments with any other flag are plain text.
 */
const UBO_HAS_TEXT_REGEXP_PATTERN = /^\/(.+)\/(i?)$/;

/**
 * Markers of special pseudo-class selectors with raw-text arguments,
 * used to detect special selector markers in raw (unparseable) HTML
 * filtering rule bodies. Derived from {@link SPECIAL_PSEUDO_CLASS_NAMES},
 * so the converter stays in sync with the lenient body parser.
 *
 * Note: the leading colon is a part of the marker on purpose, so that
 * `contains(` / `has-text(` occurring inside string literals or attribute
 * values (e.g. `[data-x="contains(foo"]`) is not mistaken for a special
 * pseudo-class selector.
 */
const SPECIAL_PSEUDO_CLASS_ARG_MARKERS = SPECIAL_PSEUDO_CLASS_NAMES.map((name) => `:${name}(`);

/**
 * Pattern matching special attribute selectors in a raw HTML filtering rule
 * body, e.g. `[tag-content=` or `[ min-length =`. Whitespace around the
 * attribute name and the `=` operator is allowed, as permitted by the
 * attribute selector grammar.
 */
const SPECIAL_ATTRIBUTE_SELECTOR_PATTERN = new RegExp(
    `^\\[\\s*(?:${Object.values(AdgAttributeSelectors).join('|')})\\s*=`,
);

/**
 * HTML elements whose content is text and whose HTML serialization writes that
 * text literally, without escaping, so their `innerHTML` equals their
 * `textContent`.
 *
 * The HTML fragment serialization algorithm writes the text content of the
 * `style`, `script`, `xmp`, `iframe`, `noembed`, `noframes` and `plaintext`
 * elements literally. `title` and `textarea` are not included: their content
 * is escaped during serialization, so `innerHTML` differs from `textContent`
 * there.
 *
 * `noscript` is not included either. A browser extension serializes it
 * literally, but uBlock Origin parses the response with `DOMParser`, whose
 * document has scripting disabled. There the content of `noscript` is parsed
 * as ordinary markup, so its `textContent` is not the literal source text.
 *
 * @see {@link https://html.spec.whatwg.org/multipage/parsing.html#serialising-html-fragments}
 * @see {@link https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#dom-domparser-parsefromstring}
 */
const LITERAL_TEXT_ELEMENTS = new Set<string>([
    'iframe',
    'noembed',
    'noframes',
    'plaintext',
    'script',
    'style',
    'xmp',
]);

/**
 * Pattern matching [tag-content] values that are NOT chain-safe, i.e. cannot
 * be emitted as a standalone `:contains()` literal directly followed by
 * another special pseudo-class: quotes, parentheses, brackets, braces,
 * backslashes or colons in the literal make CoreLibs' special pseudo-class
 * argument scanner swallow the next free `:` so that the two pseudo-classes
 * silently collapse into one bogus literal argument.
 */
const CHAIN_UNSAFE_LITERAL_PATTERN = /["'\\()[\]{}:]/;

/**
 * Error messages used in HTML filtering rule conversion.
 */
/* eslint-disable max-len */
export const ERROR_MESSAGES = {
    ABP_NOT_SUPPORTED: 'Invalid rule, ABP does not support HTML filtering rules',
    INVALID_RULE: 'Invalid HTML filtering rule: %s',
    MIXED_SYNTAX_ADG_UBO: 'Mixed AdGuard and uBlock syntax',

    LENGTH_RANGE_EMPTY: 'Minimum length %d is greater than maximum length %d',
    EMPTY_SELECTOR_LIST: 'Selector list of HTML filtering rule must not be empty',
    EMPTY_COMPLEX_SELECTOR: 'Complex selector of selector list must not be empty',
    INVALID_SELECTOR_COMBINATOR: "Invalid selector combinator '%s' used between selectors",
    UNKNOWN_SELECTOR_TYPE: "Unknown selector type '%s' found during conversion",

    SPECIAL_ATTRIBUTE_SELECTOR_OPERATOR_INVALID: "Special attribute selector '%s' has invalid operator '%s'",
    SPECIAL_ATTRIBUTE_SELECTOR_FLAG_NOT_SUPPORTED: "Special attribute selector '%s' does not support flags",
    SPECIAL_ATTRIBUTE_SELECTOR_VALUE_REQUIRED: "Special attribute selector '%s' requires a value",
    SPECIAL_ATTRIBUTE_SELECTOR_VALUE_INT: "Value of special attribute selector '%s' must be an integer, got '%s'",
    SPECIAL_ATTRIBUTE_SELECTOR_VALUE_POSITIVE: "Value of special attribute selector '%s' must be a positive integer, got '%s'",
    SPECIAL_ATTRIBUTE_SELECTOR_NOT_SUPPORTED: "Special attribute selector '%s' is not supported in conversion",
    SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_INVALID_IN_UBO: "Argument of special pseudo-class selector '%s' is not valid in uBlock Origin: '%s'",
    SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_REQUIRED: "Special pseudo-class selector '%s' requires an argument",
    SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_INT: "Argument of special pseudo-class selector '%s' must be an integer, got '%s'",
    SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_POSITIVE: "Argument of special pseudo-class selector '%s' must be a positive integer, got '%s'",
    SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED: "Special pseudo-class selector '%s' is not supported in conversion",
    // eslint-disable-next-line max-len
    UNREPRESENTABLE_TEXT_CONSTRAINTS: 'Chained uBlock text constraints with mixed case sensitivity or capturing groups cannot be merged without changing their matching semantics',
} as const;
/* eslint-enable max-len */

/**
 * Callback type for handling special attribute selectors during selector list conversion.
 *
 * @param name Name of the special attribute selector.
 * @param value Value of the special attribute selector.
 * @param typeSelector Lowercase type selector of the compound selector that
 * contains the special attribute selector, or `null` if the compound selector
 * has no type selector.
 *
 * @returns A {@link SimpleSelector} to add to the current complex selector,
 * or `false` to skip it, or `true` to keep it as-is.
 */
type OnSpecialAttributeSelectorCallback = (
    name: string,
    value: string,
    typeSelector: string | null,
) => SimpleSelector | boolean;

/**
 * Callback type for handling special pseudo-class selectors during selector list conversion.
 *
 * @param name Name of the special pseudo-class selector.
 * @param argument Argument of the special pseudo-class selector.
 *
 * @returns A {@link SimpleSelector} to add to the current complex selector,
 * or `false` to skip it, or `true` to keep it as-is.
 */
type OnSpecialPseudoClassSelectorCallback = (name: string, argument: string) => SimpleSelector | boolean;

/**
 * Callback type for marking a rule as converted when a special attribute
 * selector is deferred until its compound selector is processed.
 */
type OnSpecialAttributeSelectorDeferredCallback = () => void;

/**
 * Kinds of text constraints in a uBlock HTML filtering compound selector.
 */
enum UboTextConstraintKind {
    Text = 'text',
    Regexp = 'regexp',
    MinLength = 'minLength',
}

/**
 * A uBlock text constraint collected before conversion to one AdGuard
 * `:contains()` pseudo-class.
 */
type UboTextConstraint =
    | {
        /**
         * The kind value.
         */
        kind: UboTextConstraintKind.Text;
        /**
         * Stored value.
         */
        value: string;
    }
    | {
        /**
         * The kind value.
         */
        kind: UboTextConstraintKind.Regexp;
        /**
         * The argument value.
         */
        argument: string;
    }
    | {
        /**
         * The kind value.
         */
        kind: UboTextConstraintKind.MinLength;
        /**
         * Stored value.
         */
        value: number;
    };

/**
 * Union type of HTML filtering rule body generators:
 * - AdGuard HTML filtering body generator - {@link AdgHtmlFilteringBodyGenerator}
 * - uBlock HTML filtering body generator - {@link UboHtmlFilteringBodyGenerator}.
 */
type HtmlFilteringRuleGenerator =
    | typeof AdgHtmlFilteringBodyGenerator
    | typeof UboHtmlFilteringBodyGenerator;

/**
 * HTML filtering rule converter class.
 *
 * @todo Implement `convertToUbo` (ABP currently doesn't support HTML filtering rules).
 */
export class HtmlRuleConverter extends RuleConverterBase {
    /**
     * Converts a HTML rule to AdGuard syntax, if possible.
     *
     * Note: for AdGuard rules this is not a strict validation. AdGuard rule
     * bodies with an unbalanced special pseudo-class argument, e.g.
     * `:contains((function(...)`, are tolerated and parsed leniently by the
     * parser itself (CoreLibs parity, see `AdgHtmlFilteringParser`);
     * other unparseable bodies with special selectors are kept as-is with
     * `isConverted: false`, so callers must not treat a returned result as
     * proof of rule validity.
     *
     * @param rule Rule node to convert.
     *
     * @returns An object which follows the {@link NodeConversionResult} interface. Its `result` property contains
     * the array of converted rule nodes, and its `isConverted` flag indicates whether the original rule was converted.
     * If the rule was not converted, the result array will contain the original node with the same object reference.
     *
     * @throws If the rule is genuinely invalid — an unparseable body without
     * special selector markers, or a conversion error (e.g. mixed AdGuard and
     * uBlock syntax, invalid length values) — or cannot be converted.
     */
    public static convertToAdg(rule: HtmlFilteringRule): NodeConversionResult<HtmlFilteringRule> {
        let onSpecialAttributeSelector: OnSpecialAttributeSelectorCallback;
        let onSpecialPseudoClassSelector: OnSpecialPseudoClassSelectorCallback;

        let isConverted = false;
        if (rule.syntax === SYNTAX_ADG) {
            onSpecialAttributeSelector = (name, value) => {
                /**
                 * Mark rule as converted in ADG -> ADG conversion only if
                 * special attribute selectors are present in the rule body,
                 * because they are deprecated and will be removed soon,
                 * so we convert them to pseudo-class selectors.
                 */
                isConverted = true;
                return HtmlRuleConverter.convertSpecialAttributeSelectorAdgToAdg(name, value);
            };
            onSpecialPseudoClassSelector = (name, argument) => {
                const result = HtmlRuleConverter.convertSpecialPseudoClassSelectorAdgToAdg(name, argument);
                // Mark rule as converted in ADG -> ADG conversion if the special
                // pseudo-class selector was replaced (e.g. `:has-text()` -> `:contains()`)
                if (typeof result !== 'boolean') {
                    isConverted = true;
                }
                return result;
            };
        } else if (rule.syntax === SYNTAX_UBO) {
            /**
             * Always mark rule as converted in UBO -> ADG conversion.
             */
            isConverted = true;
            onSpecialAttributeSelector = HtmlRuleConverter.convertSpecialAttributeSelectorUboToAdg;
            onSpecialPseudoClassSelector = HtmlRuleConverter.convertSpecialPseudoClassSelectorUboToAdg;
        } else {
            throw new RuleConversionError(ERROR_MESSAGES.ABP_NOT_SUPPORTED);
        }

        // Convert body
        let convertedBody: Raw | HtmlFilteringRuleBody;
        try {
            convertedBody = HtmlRuleConverter.convertBody(
                rule.body,
                AdgHtmlFilteringBodyGenerator,
                onSpecialAttributeSelector,
                onSpecialPseudoClassSelector,
                rule.syntax === SYNTAX_ADG,
                () => {
                    isConverted = true;
                },
                rule.syntax === SYNTAX_UBO,
            );
        } catch (error) {
            // Tolerant fallback for AdGuard HTML filtering rules whose bodies
            // cannot be parsed as CSS selector lists even leniently, e.g. an
            // unterminated string in a special attribute selector value.
            // Such rules may still be supported by other adblockers, so we
            // keep them as-is instead of excluding them during conversion.
            //
            // Note: unbalanced special pseudo-class arguments, e.g.
            // `script:contains((function(g,b,a,c,e,d)`, do not reach this
            // fallback: such bodies are parsed leniently by the parser
            // itself, mirroring CoreLibs (see AdgHtmlFilteringParser).
            // This fallback only applies to AdGuard-syntax rules whose raw
            // body contains special selector markers (see
            // hasSpecialSimpleSelectors); unparseable rules without such
            // markers still throw.
            const isAdgWithSpecialSelectorsWithError = rule.syntax === SYNTAX_ADG
                && error instanceof AdblockSyntaxError
                && HtmlRuleConverter.hasSpecialSimpleSelectors(
                    rule.body.type === 'Raw' ? rule.body.value : '',
                );

            // A selector list with more complex selectors than the parser can
            // record (more than `DEFAULT_MAX_COMPLEX`) cannot be converted,
            // but the rule is still valid: keep it as-is instead of failing
            // the whole conversion (D-16). This applies to AdGuard and uBO
            // bodies alike: the raw body is reused, so nothing is lost.
            const isSelectorListOverflow = isSelectorListCapacityError(error);

            if (!isAdgWithSpecialSelectorsWithError && !isSelectorListOverflow) {
                throw error;
            }

            return createNodeConversionResult([rule], false);
        }

        if (!isConverted) {
            return createNodeConversionResult([rule], false);
        }

        return createNodeConversionResult(
            [{
                category: RuleCategory.Cosmetic,
                type: CosmeticRuleType.HtmlFilteringRule,
                syntax: SYNTAX_ADG,

                exception: rule.exception,
                domains: cloneDomainListNode(rule.domains),

                // Convert the separator based on the exception status
                separator: {
                    type: 'Value',
                    value: rule.exception
                        ? CosmeticRuleSeparator.AdgHtmlFilteringException
                        : CosmeticRuleSeparator.AdgHtmlFiltering,
                },

                body: convertedBody,
                ...(rule.modifiers && { modifiers: cloneModifierListNode(rule.modifiers) }),
            }],
            true,
        );
    }

    /**
     * Converts a HTML rule to uBlock syntax, if possible.
     *
     * A uBlock rule is returned unchanged.
     *
     * Note: a valid ADG rule may be kept as-is with `isConverted: false` when
     * a special attribute selector cannot be represented in uBlock without
     * changing its matching semantics, e.g. HTML markup or an ampersand in
     * `[tag-content]`/`[wildcard]` for an element whose content is not
     * serialized literally, see {@link HtmlRuleConverter.containsHtmlMarkup},
     * {@link HtmlRuleConverter.containsHtmlAmpersand} and
     * {@link HtmlRuleConverter.isLiteralTextElement}. Callers must not treat
     * `isConverted: false` as proof of rule invalidity.
     *
     * @param rule Rule node to convert.
     *
     * @returns An object which follows the {@link NodeConversionResult} interface. Its `result` property contains
     * the array of converted rule nodes, and its `isConverted` flag indicates whether the original rule was converted.
     * If the rule was not converted, the result array will contain the original node with the same object reference.
     *
     * @throws Error if the rule is invalid or cannot be converted.
     */
    public static convertToUbo(rule: HtmlFilteringRule): NodeConversionResult<HtmlFilteringRule> {
        // Ignore uBlock rules
        if (rule.syntax === SYNTAX_UBO) {
            return createNodeConversionResult([rule], false);
        }

        if (rule.syntax === SYNTAX_ABP) {
            throw new RuleConversionError(ERROR_MESSAGES.ABP_NOT_SUPPORTED);
        }

        // Set when a special attribute selector cannot be represented in
        // uBlock without changing its matching semantics. uBlock cannot mix
        // AdGuard-only selectors into the converted top-level selector list,
        // so the whole rule is kept as-is instead of emitting a rule that
        // matches other elements.
        let isUnconvertible = false;

        const onSpecialAttributeSelector: OnSpecialAttributeSelectorCallback = (name, value, typeSelector) => {
            // The markup and ampersand checks do not apply to elements whose
            // content is serialized literally: their `innerHTML` equals
            // `textContent`, so the value is still present in the text that
            // uBlock matches.
            if (
                (name === AdgAttributeSelectors.TagContent
                    || name === AdgAttributeSelectors.Wildcard)
                && (
                    HtmlRuleConverter.containsHtmlMarkup(value)
                    || HtmlRuleConverter.containsHtmlAmpersand(value)
                )
                && !HtmlRuleConverter.isLiteralTextElement(typeSelector)
            ) {
                isUnconvertible = true;
                // Keep the selector: `convertBody()` converts the body
                // before `isUnconvertible` is checked below, and dropping the
                // only selector of a complex selector makes it throw
                // `RuleConversionError: Complex selector cannot be empty`.
                // The converted body is discarded anyway.
                return true;
            }

            return HtmlRuleConverter.convertSpecialAttributeSelectorAdgToUbo(name, value);
        };

        // Convert body
        let convertedBody: Raw | HtmlFilteringRuleBody;
        try {
            convertedBody = HtmlRuleConverter.convertBody(
                rule.body,
                UboHtmlFilteringBodyGenerator,
                onSpecialAttributeSelector,
                HtmlRuleConverter.convertSpecialPseudoClassSelectorAdgToUbo,
            );
        } catch (error) {
            // Same degradation as in `convertToAdg`: a selector list that does
            // not fit the parser's fixed region keeps the rule as-is.
            if (!isSelectorListCapacityError(error)) {
                throw error;
            }

            return createNodeConversionResult([rule], false);
        }

        if (isUnconvertible) {
            // A selector list is a union of complex selectors, and special
            // attribute selectors cannot be mixed into the converted selector
            // list, so dropping only the unconvertible complex selectors
            // would change the rule. Keep the original rule as a native HTML
            // filtering selector instead.
            return createNodeConversionResult([rule], false);
        }

        return createNodeConversionResult(
            [{
                category: RuleCategory.Cosmetic,
                type: CosmeticRuleType.HtmlFilteringRule,
                syntax: SYNTAX_UBO,

                exception: rule.exception,
                domains: cloneDomainListNode(rule.domains),

                separator: {
                    type: 'Value',
                    value: rule.exception
                        ? CosmeticRuleSeparator.ElementHidingException
                        : CosmeticRuleSeparator.ElementHiding,
                },

                body: convertedBody,
            }],
            true,
        );
    }

    /**
     * Handles special attribute selectors during AdGuard to AdGuard conversion:
     * - `[min-length="min"]` -> `:contains(/^(?=.{min,}$).*\/s)`
     *   converts to a length-matching regular expression.
     * - `[max-length="max"]` -> `:contains(/^(?=.{0,max}$).*\/s)`
     *   converts to a length-matching regular expression.
     *
     * `[tag-content]` and `[wildcard]` are not handled here: for AdGuard rules
     * {@link HtmlRuleConverter.convertBody} always gets
     * `shouldMergeSpecialAttributeSelectors`, so these selectors take the
     * deferred path and are emitted by
     * {@link HtmlRuleConverter.appendSpecialAttributePseudoClasses}.
     *
     * Note: This attribute selector to pseudo-class selector conversion
     * is needed because AdGuard special attribute selectors are going
     * to be deprecated and removed soon.
     *
     * @param name Name of the special attribute selector.
     * @param value Value of the special attribute selector.
     *
     * @returns A {@link SimpleSelector} to add to the current complex selector.
     */
    private static convertSpecialAttributeSelectorAdgToAdg(name: string, value: string): SimpleSelector {
        switch (name) {
            // `[min-length="min"]` -> `:contains(/^(?=.{min,}$).*\/s)`
            // `[max-length="max"]` -> `:contains(/^(?=.{0,max}$).*\/s)`
            // converts to a length-matching regular expression. Bounds above
            // the PCRE2 quantifier limit are split, see
            // RegExpUtils.getLengthLookahead().
            case AdgAttributeSelectors.MinLength:
            case AdgAttributeSelectors.MaxLength: {
                // Validate length value
                HtmlRuleConverter.assertValidLengthValue(
                    name,
                    value,
                    ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_INT,
                    ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_POSITIVE,
                );

                // It's safe to cast to number here after validation
                const length = Number(value);

                let min: number | null = null;
                let max: number | null = null;

                if (name === AdgAttributeSelectors.MinLength) {
                    min = length;
                } else {
                    max = length;
                }

                return HtmlRuleConverter.getPseudoClassSelectorNode(
                    AdgPseudoClasses.Contains,
                    RegExpUtils.getLengthRegexp(
                        min,
                        max,
                    ),
                );
            }

            // This line is unreachable due to exhausted cases, but we keep it to satisfy TS
            default: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_NOT_SUPPORTED,
                    name,
                ));
            }
        }
    }

    /**
     * Handles special pseudo-class selectors during AdGuard to AdGuard conversion:
     * - `:contains(text)` -> kept as-is
     * - `:-abp-contains(text)` -> kept as-is
     * - `:has-text(text)` -> `:contains(text)`
     *   `:has-text()` is a documented synonym for `:contains()` in AdGuard products.
     *
     * @param name Name of the special pseudo-class selector.
     * @param argument Argument of the special pseudo-class selector.
     *
     * @returns A {@link SimpleSelector} to add to the current complex selector,
     * or `true` to keep the original pseudo-class selector as-is.
     *
     * @throws Rule conversion error for mixed syntax.
     */
    private static convertSpecialPseudoClassSelectorAdgToAdg(
        name: string,
        argument: string,
    ): SimpleSelector | true {
        switch (name) {
            // `:has-text(text)` -> `:contains(text)`
            // `:has-text()` is a documented synonym for `:contains()` in AdGuard products:
            // https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--contains
            case UboPseudoClasses.HasText: {
                return HtmlRuleConverter.getPseudoClassSelectorNode(
                    AdgPseudoClasses.Contains,
                    argument,
                );
            }

            // Other uBlock-specific pseudo-classes are invalid in AdGuard rules
            case UboPseudoClasses.MinTextLength: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.INVALID_RULE,
                    ERROR_MESSAGES.MIXED_SYNTAX_ADG_UBO,
                ));
            }

            // `:contains()` and `:-abp-contains()` are kept as-is in AdGuard rules
            default: {
                return true;
            }
        }
    }

    /**
     * Since special attribute selectors only AdGuard-specific,
     * we should never encounter them in uBlock rules.
     *
     * @throws Rule conversion error for mixed syntax.
     */
    private static convertSpecialAttributeSelectorUboToAdg(): never {
        throw new RuleConversionError(sprintf(
            ERROR_MESSAGES.INVALID_RULE,
            ERROR_MESSAGES.MIXED_SYNTAX_ADG_UBO,
        ));
    }

    /**
     * Rejects a special pseudo-class selector that was not deferred during
     * uBlock to AdGuard conversion.
     *
     * @param name Name of the special pseudo-class selector.
     *
     * @throws If the pseudo-class is not supported in conversion.
     */
    private static convertSpecialPseudoClassSelectorUboToAdg(name: string): never {
        throw new RuleConversionError(sprintf(
            ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED,
            name,
        ));
    }

    /**
     * Checks whether a special attribute selector value contains HTML markup
     * characters (`<` or `>`).
     *
     * AdGuard `[tag-content]` and `[wildcard]` match the element HTML
     * (`innerHTML`), while uBlock `:has-text()` matches the element text
     * (`textContent`). The two strings differ when the element has child
     * nodes, because tags are present only in the HTML. A converted rule can
     * therefore match different text. For example, a page can show a literal
     * `<b>` in its text, written as `&lt;b&gt;` in the HTML: the uBlock rule
     * matches it, but the AdGuard rule does not. Such rules are kept as-is
     * instead.
     *
     * Exception: for elements whose content is serialized literally, the two
     * strings are equal, see {@link HtmlRuleConverter.isLiteralTextElement}.
     *
     * @param value Value of the special attribute selector.
     *
     * @returns `true` if the value contains HTML markup, otherwise `false`.
     */
    private static containsHtmlMarkup(value: string): boolean {
        return value.includes('<') || value.includes('>');
    }

    /**
     * Checks whether a special attribute selector value contains an ampersand.
     *
     * AdGuard `[tag-content]` and `[wildcard]` match the element HTML
     * (`innerHTML`), where a literal `&` in text or in an attribute value is
     * serialized as `&amp;`, and where an HTML character reference stays
     * encoded. The uBlock `:has-text()` matcher tests `textContent`, where a
     * character reference is decoded and a literal `&` stays `&`. Any `&`
     * therefore changes the matching semantics, so such rules are kept as-is
     * instead.
     * This check also covers every character reference, e.g. `&lt;`, `&amp;`,
     * `&#39;` or `&copy 2024`.
     *
     * Exception: a literal `&` survives in elements whose content is
     * serialized literally, where `innerHTML` and `textContent` are equal, see
     * {@link HtmlRuleConverter.isLiteralTextElement}.
     *
     * @param value Value of the special attribute selector.
     *
     * @returns `true` if the value contains an ampersand, otherwise `false`.
     */
    private static containsHtmlAmpersand(value: string): boolean {
        return value.includes('&');
    }

    /**
     * Checks whether the type selector refers to an element whose content is
     * serialized literally.
     *
     * For these elements the content is text, not a tree of child nodes, so
     * `innerHTML` and `textContent` are equal, see
     * {@link LITERAL_TEXT_ELEMENTS}. A `[tag-content]` or `[wildcard]` value
     * with markup characters or an ampersand can therefore still match in
     * uBlock `:has-text()`, which tests `textContent`.
     *
     * @param typeSelector Type selector of the compound selector, or `null`
     * if the compound selector has no type selector.
     *
     * @returns `true` if the type selector refers to an element whose content
     * is serialized literally, otherwise `false`.
     */
    private static isLiteralTextElement(typeSelector: string | null): boolean {
        return typeSelector !== null && LITERAL_TEXT_ELEMENTS.has(typeSelector);
    }

    /**
     * Handles special attribute selectors during AdGuard to uBlock conversion:
     * - `[tag-content="content"]` -> `:has-text(/content/)`
     *   The literal is escaped and emitted as a regular expression. A plain
     *   uBlock `:has-text()` argument is matched case-insensitively, while
     *   AdGuard `[tag-content]` is case-sensitive. Only the `i` flag is
     *   accepted by uBlock, so a regexp without flags stays case-sensitive.
     * - `[wildcard="*content*"]` -> `:has-text(/^[\s\S]*content[\s\S]*$/)`
     *   convert search pattern to a uBlock-compatible regular expression:
     *   uBlock accepts only the `i` flag, so the dot-all `s` flag cannot be
     *   used and `[\s\S]` replaces the dots.
     * - `[min-length="min"]` -> `:min-text-length(min)`
     *   direct conversion, no changes to value
     * - `[max-length]` is skipped.
     *
     * Note: values that contain HTML markup or an ampersand are passed to this
     * method only for elements whose content is serialized literally, where
     * `innerHTML` equals `textContent`; for other elements such rules are kept
     * as-is, see {@link HtmlRuleConverter.containsHtmlMarkup},
     * {@link HtmlRuleConverter.containsHtmlAmpersand} and
     * {@link HtmlRuleConverter.isLiteralTextElement}.
     *
     * @param name Name of the special attribute selector.
     * @param value Value of the special attribute selector.
     *
     * @returns A {@link SimpleSelector} to add to the current complex selector, or `false` to skip it.
     */
    private static convertSpecialAttributeSelectorAdgToUbo(name: string, value: string): SimpleSelector | false {
        switch (name) {
            // `[tag-content="content"]` -> `:has-text(/content/)`
            // the escaped literal is a case-sensitive regexp in uBlock, and
            // quotes are emitted as hex escapes for CSS-tree, which parses the
            // argument before uBlock reads the regexp
            case AdgAttributeSelectors.TagContent: {
                return HtmlRuleConverter.getPseudoClassSelectorNode(
                    UboPseudoClasses.HasText,
                    `${REGEX_MARKER}${RegExpUtils.escapeRegexSpecials(value, true)}${REGEX_MARKER}`,
                );
            }

            // `[wildcard="*content*"]` -> `:has-text(/^[\s\S]*content[\s\S]*$/)`
            // convert search pattern to a uBlock-compatible regular expression
            case AdgAttributeSelectors.Wildcard: {
                return HtmlRuleConverter.getPseudoClassSelectorNode(
                    UboPseudoClasses.HasText,
                    RegExpUtils.globToUboRegExp(value),
                );
            }

            // `[min-length="min"]` -> `:min-text-length(min)`
            // direct conversion, no changes to value
            case AdgAttributeSelectors.MinLength: {
                // Validate length value
                HtmlRuleConverter.assertValidLengthValue(
                    name,
                    value,
                    ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_INT,
                    ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_POSITIVE,
                );

                return HtmlRuleConverter.getPseudoClassSelectorNode(
                    UboPseudoClasses.MinTextLength,
                    value,
                );
            }

            // `[max-length]` is skipped
            case AdgAttributeSelectors.MaxLength: {
                return false;
            }

            // This line is unreachable due to exhausted cases, but we keep it to satisfy TS
            default: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_NOT_SUPPORTED,
                    name,
                ));
            }
        }
    }

    /**
     * Handles special pseudo-class selectors during AdGuard to uBlock conversion:
     * - `:contains(text)` -> `:has-text(text)`
     *   Direct conversion, no changes to argument. A text argument that the
     *   uBlock parser would reject (e.g. `:contains(it's)`) is not converted.
     *   A quoted argument (e.g. `:contains("foo")`) is not converted either:
     *   uBlock unquotes it and matches `foo`, while AdGuard matches the quotes
     *   as literal characters.
     * - `:has-text(text)` -> kept as-is
     *   `:has-text()` is native uBlock syntax and a documented synonym of
     *   `:contains()` in AdGuard products, so no conversion is needed.
     *
     * Known limitation: uBlock matches a plain `:has-text()` argument
     * case-insensitively against `textContent`, while AdGuard matches
     * `:contains()` case-sensitively against `innerHTML`. The argument is
     * kept as-is, so a `:contains()` value with markup or an ampersand, or a
     * value whose case matters, can still diverge after conversion. The
     * uBlock parser also accepts only the `i` flag in a regexp argument, so a
     * regexp with another flag, e.g. `/ads/s`, becomes a plain text argument
     * there. This is outside the scope of the `[tag-content]` and
     * `[wildcard]` fix. See the AG-61883 ticket.
     *
     * @param name Name of the special pseudo-class selector.
     * @param argument Argument of the special pseudo-class selector.
     *
     * @returns A {@link SimpleSelector} to add to the current complex selector,
     * or `true` to keep the original pseudo-class selector as-is.
     *
     * @throws If a uBlock-only pseudo-class selector is found in an AdGuard rule,
     * or the `:contains()` argument is not valid in uBlock.
     */
    private static convertSpecialPseudoClassSelectorAdgToUbo(
        name: string,
        argument: string,
    ): SimpleSelector | true {
        switch (name) {
            // `:contains(text)` -> `:has-text(text)`
            // direct conversion, no changes to argument
            case AdgPseudoClasses.Contains: {
                if (!HtmlRuleConverter.isUboTextArgumentSupported(argument)) {
                    throw new RuleConversionError(sprintf(
                        ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_INVALID_IN_UBO,
                        name,
                        argument,
                    ));
                }

                return HtmlRuleConverter.getPseudoClassSelectorNode(
                    UboPseudoClasses.HasText,
                    argument,
                );
            }

            // `:has-text(text)` is native uBlock syntax, so it is kept as-is
            case UboPseudoClasses.HasText: {
                return true;
            }

            // Throw an error if the uBlock-only pseudo-class selector
            // (`:min-text-length()`) is found in an AdGuard rule
            case UboPseudoClasses.MinTextLength: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.INVALID_RULE,
                    ERROR_MESSAGES.MIXED_SYNTAX_ADG_UBO,
                ));
            }

            // This line is unreachable due to exhausted cases, but we keep it to satisfy TS
            default: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED,
                    name,
                ));
            }
        }
    }

    /**
     * Returns the lowercase type selector of the compound selector that
     * contains the simple selector at the given index.
     *
     * A compound selector starts after a combinator, and a type selector,
     * when present, is its first simple selector.
     *
     * @param selectors Child selectors of a complex selector.
     * @param index Index of the simple selector within the complex selector.
     *
     * @returns Lowercase type selector, or `null` if the compound selector
     * has no type selector.
     */
    private static getCompoundTypeSelector(
        selectors: (SimpleSelector | SelectorCombinator)[],
        index: number,
    ): string | null {
        let compoundStart = 0;

        for (let i = index - 1; i >= 0; i -= 1) {
            if (selectors[i].type === 'SelectorCombinator') {
                compoundStart = i + 1;
                break;
            }
        }

        const firstSelector = selectors[compoundStart];

        if (firstSelector.type !== 'TypeSelector') {
            return null;
        }

        return firstSelector.value.toLowerCase();
    }

    /**
     * Pre-scans a compound selector's child selectors
     * for {@link AdgAttributeSelectors.MinLength}
     * and {@link AdgAttributeSelectors.MaxLength} attribute selectors.
     *
     * Resolves duplicates to the most *restrictive* value:
     * - for multiple `[min-length]` selectors, the largest value is selected;
     * - for multiple `[max-length]` selectors, the smallest value is selected.
     *
     * @param selectors Child selectors of a compound selector to scan.
     *
     * @returns Resolved length constraints,
     * or `null` if no length selectors were found.
     */
    private static collectLengthConstraints(
        selectors: (SimpleSelector | SelectorCombinator)[],
    ): {
        /**
         * The min value.
         */
            min: number | null;
            /**
             * The max value.
             */
            max: number | null;
        } | null {
        const minValues: number[] = [];
        const maxValues: number[] = [];

        for (let i = 0; i < selectors.length; i += 1) {
            const selector = selectors[i];

            if (selector.type !== 'AttributeSelector') {
                continue;
            }

            const { value: name } = selector.name;

            if (
                name !== AdgAttributeSelectors.MinLength
                && name !== AdgAttributeSelectors.MaxLength
            ) {
                continue;
            }

            if (!('value' in selector) || selector.value.value === EMPTY) {
                continue;
            }

            const { value } = selector.value;

            HtmlRuleConverter.assertValidLengthValue(
                name,
                value,
                ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_INT,
                ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_POSITIVE,
            );

            if (name === AdgAttributeSelectors.MinLength) {
                minValues.push(Number(value));
            } else {
                maxValues.push(Number(value));
            }
        }

        if (minValues.length === 0 && maxValues.length === 0) {
            return null;
        }

        let min: number | null = null;
        let max: number | null = null;

        if (minValues.length > 1) {
            min = Math.max(...minValues);
        } else if (minValues.length === 1) {
            [min] = minValues;
        }

        if (maxValues.length > 1) {
            max = Math.min(...maxValues);
        } else if (maxValues.length === 1) {
            [max] = maxValues;
        }

        if (min !== null && max !== null && min > max) {
            throw new RuleConversionError(sprintf(ERROR_MESSAGES.LENGTH_RANGE_EMPTY, min, max));
        }

        return { min, max };
    }

    /**
     * Checks whether the raw HTML filtering rule body contains any special
     * attribute selector or special pseudo-class selector outside of quoted
     * text, where marker-like substrings may occur as plain text, e.g. the
     * `:contains(` in `[data-x=":contains(foo"]`.
     *
     * Quote handling:
     * - both single and double quotes toggle the quoted state;
     * - a backslash-escaped quote (`\"`) does not toggle the quoted state;
     * - a doubled quote (`""`) inside a quoted section is treated as an
     *   escaped quote (AdGuard escaping convention for `[tag-content]` values).
     *
     * Used by the tolerant fallback to distinguish rules with special
     * selectors (which must be kept as-is if unparseable) from genuinely
     * invalid rules (which must be rejected).
     *
     * @param raw Raw HTML filtering rule body.
     *
     * @returns `true` if the body contains special selectors, otherwise `false`.
     */
    private static hasSpecialSimpleSelectors(raw: string): boolean {
        let quote: string | null = null;

        for (let i = 0; i < raw.length; i += 1) {
            const char = raw[i];

            if (quote !== null) {
                // A backslash escapes the next character inside quoted text
                if (char === BACKSLASH) {
                    i += 1;
                    continue;
                }

                // A doubled quote is an escaped quote
                // (AdGuard escaping convention for [tag-content] values)
                if (char === quote && raw[i + 1] === quote) {
                    i += 1;
                    continue;
                }

                // Closing quote
                if (char === quote) {
                    quote = null;
                }

                continue;
            }

            if (char === DOUBLE_QUOTE || char === SINGLE_QUOTE) {
                quote = char;
                continue;
            }

            // Outside of quoted text — check for special selector markers
            if (char === OPEN_SQUARE_BRACKET && SPECIAL_ATTRIBUTE_SELECTOR_PATTERN.test(raw.slice(i))) {
                return true;
            }

            if (char === COLON && SPECIAL_PSEUDO_CLASS_ARG_MARKERS.some(
                (marker) => startsWithName(raw, i, marker),
            )) {
                return true;
            }
        }

        return false;
    }

    /**
     * Converts a HTML filtering rule body by handling special simple selectors via callbacks.
     * Special simple selectors are skipped in the converted selector list and should be handled from callee.
     *
     * @param body HTML filtering rule body to convert.
     * @param generator HTML filtering rule body generator used for generating raw value bodies.
     * @param onSpecialAttributeSelector Callback invoked when a special attribute selector is found.
     * @param onSpecialPseudoClassSelector Callback invoked when a special pseudo-class selector is found.
     * @param shouldMergeSpecialAttributeSelectors If true, deprecated special attribute
     * selectors of a compound selector are merged into CoreLibs-safe `:contains()`
     * pseudo-classes: `[min-length]` and `[max-length]` are combined, and
     * `[tag-content]` / `[wildcard]` are deferred until the whole compound is known.
     * Defaults to `false`.
     * @param onSpecialAttributeSelectorDeferred Callback invoked instead of
     * `onSpecialAttributeSelector` when a special attribute selector is deferred.
     * Defaults to `undefined`.
     * @param shouldMergeUboTextSelectors If true, uBlock text constraints of
     * each compound selector are merged into one AdGuard `:contains()` regexp.
     * Defaults to `false`.
     *
     * @returns Converted selector list without special simple selectors.
     */
    private static convertBody(
        body: Raw | HtmlFilteringRuleBody,
        generator: HtmlFilteringRuleGenerator,
        onSpecialAttributeSelector: OnSpecialAttributeSelectorCallback,
        onSpecialPseudoClassSelector: OnSpecialPseudoClassSelectorCallback,
        shouldMergeSpecialAttributeSelectors = false,
        onSpecialAttributeSelectorDeferred?: OnSpecialAttributeSelectorDeferredCallback,
        shouldMergeUboTextSelectors = false,
    ): Raw | HtmlFilteringRuleBody {
        // Handle case when body is raw value string.
        // If so, parse it first as we need to work with AST nodes.
        let processedBody: HtmlFilteringRuleBody;
        if (body.type === 'Raw') {
            processedBody = parseHtmlFilteringBody(body);
        } else {
            processedBody = body;
        }

        const { children: complexSelectors } = processedBody.selectorList;

        // Selector list node must not be empty
        HtmlRuleConverter.assertNotEmpty(complexSelectors, ERROR_MESSAGES.EMPTY_SELECTOR_LIST);

        // Convert each complex selector
        const convertedComplexSelectors: ComplexSelector[] = [];
        for (let i = 0; i < complexSelectors.length; i += 1) {
            const { children: selectors } = complexSelectors[i];

            // Complex selector node must not be empty
            HtmlRuleConverter.assertNotEmpty(selectors, ERROR_MESSAGES.EMPTY_COMPLEX_SELECTOR);

            // Deferred special attribute values (ADG→ADG only): [tag-content]
            // and [wildcard] cannot be converted in isolation, because their
            // CoreLibs-safe form depends on the other special attributes of
            // the same compound selector — see appendSpecialAttributePseudoClasses
            let deferredTagContentValues: string[] = [];
            let deferredWildcardValues: string[] = [];
            let lengthConstraints: {
                /**
                 * The min value.
                 */
                min: number | null;
                /**
                 * The max value.
                 */
                max: number | null;
            } | null = null;
            let deferredUboTextConstraints: UboTextConstraint[] = [];

            // Length constraints and deferred values are scoped to a compound
            // selector: appending them at the end of the complex selector
            // would move the constraint from an ancestor to a descendant,
            // e.g. `div[tag-content="a"] > span` -> `div > span:contains(a)`.
            let needsCompoundInit = shouldMergeSpecialAttributeSelectors;

            // Convert each selector
            const convertedSelectors: (SimpleSelector | SelectorCombinator)[] = [];
            for (let j = 0; j < selectors.length; j += 1) {
                const selector = selectors[j];

                if (needsCompoundInit) {
                    const compoundSelectors: SimpleSelector[] = [];
                    for (
                        let k = j;
                        k < selectors.length && selectors[k].type !== 'SelectorCombinator';
                        k += 1
                    ) {
                        compoundSelectors.push(selectors[k] as SimpleSelector);
                    }

                    lengthConstraints = HtmlRuleConverter.collectLengthConstraints(compoundSelectors);
                    needsCompoundInit = false;
                }

                switch (selector.type) {
                    case 'SelectorCombinator': {
                        // Throw if selector combinator used incorrectly
                        if (
                            // If first selector in the complex selector (`> div`)
                            j === 0
                            // If the previous selector is also a combinator (`div > + span`)
                            || j === selectors.length - 1
                            // If the last selector in the complex selector (`div +`)
                            || (j > 0 && selectors[j - 1].type === 'SelectorCombinator')
                        ) {
                            throw new RuleConversionError(sprintf(
                                ERROR_MESSAGES.INVALID_RULE,
                                sprintf(
                                    ERROR_MESSAGES.INVALID_SELECTOR_COMBINATOR,
                                    selector.value,
                                ),
                            ));
                        }

                        // Flush the deferred special attributes of the current
                        // compound before the combinator, so they stay attached
                        // to the compound they belong to
                        if (shouldMergeSpecialAttributeSelectors) {
                            HtmlRuleConverter.appendSpecialAttributePseudoClasses(
                                convertedSelectors,
                                deferredTagContentValues,
                                deferredWildcardValues,
                                lengthConstraints,
                            );
                        }

                        if (shouldMergeUboTextSelectors) {
                            HtmlRuleConverter.appendUboTextConstraints(
                                convertedSelectors,
                                deferredUboTextConstraints,
                            );
                        }

                        break;
                    }

                    case 'AttributeSelector': {
                        // Not a special attribute selector - clone as-is after the switch
                        if (!SUPPORTED_ADG_ATTRIBUTE_SELECTORS.has(selector.name.value)) {
                            break;
                        }

                        // Throw an error if value is missing
                        if (!('value' in selector) || selector.value.value === EMPTY) {
                            throw new RuleConversionError(sprintf(
                                ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_VALUE_REQUIRED,
                                selector.name.value,
                            ));
                        }

                        // Throw an error if operator is not '='
                        if (selector.operator.value !== EQUALS) {
                            throw new RuleConversionError(sprintf(
                                ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_OPERATOR_INVALID,
                                selector.name.value,
                                selector.operator.value,
                            ));
                        }

                        // Throw an error if flag is specified
                        if (selector.flag) {
                            throw new RuleConversionError(sprintf(
                                ERROR_MESSAGES.SPECIAL_ATTRIBUTE_SELECTOR_FLAG_NOT_SUPPORTED,
                                selector.name.value,
                            ));
                        }

                        const name = selector.name.value;
                        const { value } = selector.value;

                        // [tag-content] and [wildcard] are deferred in ADG→ADG
                        // conversion: their emission may need to be merged with
                        // the length constraints or with each other to stay
                        // valid in CoreLibs.
                        if (
                            shouldMergeSpecialAttributeSelectors
                            && (
                                name === AdgAttributeSelectors.TagContent
                                || name === AdgAttributeSelectors.Wildcard
                            )
                        ) {
                            // Mark the rule as converted without building a
                            // single-attribute pseudo-class — the actual nodes
                            // are emitted after the selector loop.
                            onSpecialAttributeSelectorDeferred?.();
                            if (name === AdgAttributeSelectors.TagContent) {
                                deferredTagContentValues.push(value);
                            } else {
                                deferredWildcardValues.push(value);
                            }
                            continue;
                        }

                        // Merge [min-length] and [max-length] into a single :contains() (ADG→ADG)
                        if (
                            lengthConstraints !== null
                            && (
                                name === AdgAttributeSelectors.MinLength
                                || name === AdgAttributeSelectors.MaxLength
                            )
                        ) {
                            // Mark the rule as converted without building the
                            // individual :contains() — the merged one is
                            // emitted after the selector loop, possibly
                            // combined with the other deferred constraints.
                            onSpecialAttributeSelectorDeferred?.();
                            continue;
                        }

                        // Invoke callback and:
                        // - add returned simple selector if it's not boolean
                        // - skip adding if returned value is false
                        // - keep original simple selector if returned value is true
                        const result = onSpecialAttributeSelector(
                            name,
                            value,
                            HtmlRuleConverter.getCompoundTypeSelector(selectors, j),
                        );
                        if (typeof result !== 'boolean') {
                            convertedSelectors.push(result);
                            continue;
                        } else if (result === false) {
                            continue;
                        }

                        break;
                    }

                    case 'PseudoClassSelector': {
                        // The converters below compare the name with lowercase literals
                        let name = selector.name.value.toLowerCase();
                        if (shouldMergeUboTextSelectors && name === ABP_CONTAINS_PSEUDO_CLASS) {
                            name = AdgPseudoClasses.Contains;
                        }
                        if (UBO_ONLY_PSEUDO_CLASSES.has(name) || (
                            isExtendedCssPseudoClass(name, 0, name.length)
                            && !SUPPORTED_HTML_FILTERING_EXTENDED_CSS_PSEUDO_CLASSES.has(name)
                        )) {
                            throw new RuleConversionError(sprintf(
                                ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED,
                                name,
                            ));
                        }

                        // Not a special pseudo-class selector - clone as-is after the switch
                        if (
                            !SUPPORTED_ADG_PSEUDO_CLASSES.has(name)
                            && !SUPPORTED_UBO_PSEUDO_CLASSES.has(name)
                        ) {
                            break;
                        }

                        // Throw an error if argument is missing
                        if (!selector.argument || selector.argument.value === EMPTY) {
                            throw new RuleConversionError(sprintf(
                                ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_REQUIRED,
                                selector.name.value,
                            ));
                        }

                        const argument = selector.argument.value;

                        if (shouldMergeUboTextSelectors && UBO_TEXT_PSEUDO_CLASS_NAMES.has(name)) {
                            deferredUboTextConstraints.push(
                                HtmlRuleConverter.collectUboTextConstraint(name, argument),
                            );
                            continue;
                        }

                        // Invoke callback and:
                        // - add returned simple selector if it's not boolean
                        // - skip adding if returned value is false
                        // - keep original simple selector if returned value is true
                        const result = onSpecialPseudoClassSelector(name, argument);
                        if (typeof result !== 'boolean') {
                            convertedSelectors.push(result);
                            continue;
                        } else if (result === false) {
                            continue;
                        }

                        break;
                    }

                    // Increment total simple selectors for other
                    // selector types and clone them as-is after the switch
                    default: {
                        break;
                    }
                }

                // Clone selector if previous conditions are not met
                convertedSelectors.push(HtmlRuleConverter.cloneSelector(selector));

                if (selector.type === 'SelectorCombinator') {
                    if (shouldMergeSpecialAttributeSelectors) {
                        // Start a new compound selector
                        deferredTagContentValues = [];
                        deferredWildcardValues = [];
                        lengthConstraints = null;
                        needsCompoundInit = true;
                    }

                    if (shouldMergeUboTextSelectors) {
                        deferredUboTextConstraints = [];
                    }
                }
            }

            // Emit the pseudo-classes converted from the deferred special
            // attribute selectors (ADG→ADG) of the last compound selector.
            // Every compound is flushed before its following combinator, so
            // the constraints stay attached to the element they apply to.
            if (shouldMergeSpecialAttributeSelectors) {
                HtmlRuleConverter.appendSpecialAttributePseudoClasses(
                    convertedSelectors,
                    deferredTagContentValues,
                    deferredWildcardValues,
                    lengthConstraints,
                );
            }

            if (shouldMergeUboTextSelectors) {
                HtmlRuleConverter.appendUboTextConstraints(
                    convertedSelectors,
                    deferredUboTextConstraints,
                );
            }

            convertedComplexSelectors.push({
                type: 'ComplexSelector',
                children: convertedSelectors,
            });
        }

        let convertedBody: Raw | HtmlFilteringRuleBody = {
            type: 'HtmlFilteringRuleBody',
            selectorList: {
                type: 'SelectorList',
                children: convertedComplexSelectors,
            },
        };

        // Convert back to Raw if the original body was Raw
        if (body.type === 'Raw') {
            const generatedValue = generator.generate(convertedBody);
            convertedBody = {
                type: 'Raw',
                value: generatedValue,
            };
        }

        return convertedBody;
    }

    /**
     * Checks whether a [tag-content] literal can be emitted as a standalone
     * `:contains()` pseudo-class directly followed by another special
     * pseudo-class ("chain-safe"):
     *
     * - it must not be empty and must not start with a slash — a leading `/`
     *   may make the argument look like a regular expression to CoreLibs. A
     *   value that looks like a regular expression literal is still valid as
     *   the only special selector, and
     *   {@link HtmlRuleConverter.appendSpecialAttributePseudoClasses} emits it
     *   as an escaped regular expression so that it matches literally;
     * - it must not contain quotes, parentheses, brackets, braces,
     *   backslashes or colons — CoreLibs' special pseudo-class argument
     *   scanner splits a `:contains()` chain at the next free `:`, and any
     *   of those characters would swallow the separator, silently merging
     *   the two pseudo-classes into a single bogus literal argument.
     *
     * A literal that is not chain-safe is still valid as a *single*
     * `:contains()` pseudo-class (CoreLibs takes the whole argument between
     * `(` and the closing `)` of the sole pseudo-class in the rule), but it
     * must be folded into a merged regular expression as soon as another
     * regex-like constraint has to be emitted as well.
     *
     * @param value [tag-content] value to check.
     *
     * @returns `true` if the literal is chain-safe, otherwise `false`.
     */
    private static isChainSafeLiteral(value: string): boolean {
        return value.length > 0
            && value[0] !== SLASH
            && !CHAIN_UNSAFE_LITERAL_PATTERN.test(value);
    }

    /**
     * Emits the pseudo-classes converted from the deferred special attribute
     * selectors ([tag-content], [wildcard], [min-length], [max-length]) of a
     * single compound selector, honoring the constraints of CoreLibs' HTML
     * filter:
     *
     * - at most one "tag-content" constraint (a literal `:contains()`) and one
     *   "wildcard" constraint (a regex `:contains()`) are allowed per compound
     *   selector,
     *   so e.g. `[wildcard="..."]` cannot be chained with
     *   `[max-length="..."]` as two regex `:contains()` pseudo-classes;
     * - a literal `:contains()` may be chained in front of a single regex
     *   `:contains()` only when it is chain-safe, see
     *   {@link HtmlRuleConverter.isChainSafeLiteral};
     * - a standalone `[tag-content]` value that CoreLibs reads as a regular
     *   expression (e.g. `/ads/`) is emitted as an escaped regular expression
     *   (e.g. `/\/ads\//`), so the value stays a literal substring match. The
     *   check mirrors CoreLibs' `:contains()` argument scanner, not the
     *   JavaScript literal grammar — see
     *   {@link RegExpUtils.isCoreLibsRegexArgument}.
     *
     * Combinations which cannot be represented as such a chain — an unsafe
     * literal plus any regex-like constraint, or several regex-like
     * constraints (multiple [wildcard] values, `[wildcard]` combined with
     * `[min/max-length]`, multiple [tag-content] values) — are merged into a
     * single regular expression instead:
     * `/^(?=<length>)(?=<glob>)(?=.*<literal>).*\/s`.
     * The length lookahead may be split into several lookaheads to stay
     * within the PCRE2 quantifier limit, see
     * {@link RegExpUtils.getLengthLookahead}.
     *
     * @param convertedSelectors Converted selectors of the compound selector,
     * the emitted pseudo-classes are appended to it.
     * @param tagContentValues Deferred [tag-content] values.
     * @param wildcardGlobValues Deferred [wildcard] glob values.
     * @param lengthConstraints Deferred length constraints collected from
     * [min-length] / [max-length], or `null` if absent.
     */
    private static appendSpecialAttributePseudoClasses(
        convertedSelectors: (SimpleSelector | SelectorCombinator)[],
        tagContentValues: string[],
        wildcardGlobValues: string[],
        lengthConstraints: {
            /**
             * The min value.
             */
            min: number | null;
            /**
             * The max value.
             */
            max: number | null;
        } | null,
    ): void {
        // Nothing was deferred
        if (
            tagContentValues.length === 0
            && wildcardGlobValues.length === 0
            && lengthConstraints === null
        ) {
            return;
        }

        const literalChainSafe = tagContentValues.length === 1
            && HtmlRuleConverter.isChainSafeLiteral(tagContentValues[0]);

        // Whether the deferred constraints require a regex `:contains()`
        // pseudo-class: either length constraints or [wildcard] globs. An
        // unsafe literal which cannot stand in front of another special
        // pseudo-class also needs the merged regex.
        const needsRegexContains = lengthConstraints !== null
            || wildcardGlobValues.length > 0;

        // Whether the single [tag-content] literal is emitted as a standalone
        // `:contains()` pseudo-class: always safe when it is the only special
        // pseudo-class of the selector, and safe right before a single regex
        // `:contains()` only when chain-safe; otherwise it is folded into the
        // merged regex below.
        const emitLiteralStandalone = tagContentValues.length === 1
            && (literalChainSafe || !needsRegexContains);

        if (emitLiteralStandalone) {
            const literal = tagContentValues[0];

            // A value that CoreLibs reads as a regular expression must be
            // emitted as an escaped regular expression: CoreLibs compiles
            // such an argument with PCRE2, but a `[tag-content]` value is
            // always a literal substring match. The check mirrors
            // CoreLibs' `extract_regex()`: it takes the last slash as the
            // delimiter and ignores escapes and character classes, so values
            // such as `/a++/`, `/a\/`, and `///` are escaped too. The check
            // also covers `/` followed only by lowercase letters, e.g.
            // `/ads`: CoreLibs strips those letters as flags, reads the
            // leading slash as the delimiter, and takes the regexp branch. A
            // value that CoreLibs matches as literal text stays raw.
            const argument = RegExpUtils.isCoreLibsRegexArgument(literal)
                ? `${SLASH}${RegExpUtils.escapeRegexSpecials(literal)}${SLASH}`
                : literal;

            convertedSelectors.push(HtmlRuleConverter.getPseudoClassSelectorNode(
                AdgPseudoClasses.Contains,
                argument,
            ));
        }

        // Literals which were not emitted standalone are folded into the
        // merged regex as lookaheads
        const mergedLiterals = emitLiteralStandalone
            ? tagContentValues.slice(1)
            : tagContentValues;

        // Count the constraints which still have to be emitted: when exactly
        // one remains, it keeps its own standalone single-constraint form
        const remainingConstraints = mergedLiterals.length
            + wildcardGlobValues.length
            + (lengthConstraints !== null ? 1 : 0);

        if (remainingConstraints === 0) {
            // A literal-only selection needs nothing else: even a literal
            // which is not chain-safe is valid as a single `:contains()`, as
            // CoreLibs takes the whole argument of the only pseudo-class in
            // the rule.
            return;
        }

        if (
            remainingConstraints === 1
            && mergedLiterals.length === 0
            && lengthConstraints === null
        ) {
            // A single [wildcard] constraint keeps its own canonical form
            convertedSelectors.push(HtmlRuleConverter.getPseudoClassSelectorNode(
                AdgPseudoClasses.Contains,
                RegExpUtils.globToRegExp(wildcardGlobValues[0]),
            ));
            return;
        }

        if (
            remainingConstraints === 1
            && mergedLiterals.length === 0
            && wildcardGlobValues.length === 0
        ) {
            // A single length constraint keeps its own standalone form.
            // lengthConstraints is non-null because remainingConstraints
            // is 1 and neither literals nor globs remain.
            convertedSelectors.push(HtmlRuleConverter.getPseudoClassSelectorNode(
                AdgPseudoClasses.Contains,
                RegExpUtils.getLengthRegexp(
                    lengthConstraints?.min ?? null,
                    lengthConstraints?.max ?? null,
                ),
            ));
            return;
        }

        // All remaining constraints are merged into a single regular
        // expression, each as a lookahead: length `(?=<length>)`, glob
        // `(?=<glob>)`, escaped literal `(?=.*<literal>)`. The length
        // lookahead may consist of several lookaheads when a bound exceeds
        // the PCRE2 quantifier limit.
        let mergedRegex = '/^';

        if (lengthConstraints !== null) {
            mergedRegex += RegExpUtils.getLengthLookahead(
                lengthConstraints.min,
                lengthConstraints.max,
            );
        }

        for (const glob of wildcardGlobValues) {
            mergedRegex += `(?=${RegExpUtils.globToRegExpBody(glob)})`;
        }

        for (const literal of mergedLiterals) {
            mergedRegex += `(?=.*${RegExpUtils.escapeRegexSpecials(literal)})`;
        }

        mergedRegex += '.*/s';

        convertedSelectors.push(HtmlRuleConverter.getPseudoClassSelectorNode(
            AdgPseudoClasses.Contains,
            mergedRegex,
        ));
    }

    /**
     * Clones a simple selector or selector combinator node.
     *
     * @param selector Simple selector or selector combinator node to clone.
     *
     * @returns Cloned simple selector or selector combinator node.
     */
    private static cloneSelector(
        selector: SimpleSelector | SelectorCombinator,
    ): SimpleSelector | SelectorCombinator {
        const { type } = selector;
        switch (type) {
            case 'TypeSelector':
            case 'IdSelector':
            case 'ClassSelector':
                return {
                    type: selector.type,
                    value: selector.value,
                };

            case 'SelectorCombinator':
                return {
                    type: selector.type,
                    value: selector.value,
                };

            case 'AttributeSelector': {
                const attributeSelectorClone: AttributeSelector = {
                    type: selector.type,
                    name: {
                        type: selector.name.type,
                        value: selector.name.value,
                    },
                };

                if ('value' in selector && selector.value) {
                    (attributeSelectorClone as AttributeSelectorWithValue).operator = {
                        type: selector.operator.type,
                        value: selector.operator.value,
                    };

                    (attributeSelectorClone as AttributeSelectorWithValue).value = {
                        type: selector.value.type,
                        value: selector.value.value,
                    };

                    if (selector.flag) {
                        (attributeSelectorClone as AttributeSelectorWithValue).flag = {
                            type: selector.flag.type,
                            value: selector.flag.value,
                        };
                    }
                }

                return attributeSelectorClone;
            }

            case 'PseudoClassSelector': {
                const pseudoClassSelectorClone: PseudoClassSelector = {
                    type: selector.type,
                    name: {
                        type: selector.name.type,
                        value: selector.name.value,
                    },
                };

                if (selector.argument) {
                    pseudoClassSelectorClone.argument = {
                        type: selector.argument.type,
                        value: selector.argument.value,
                    };
                }

                return pseudoClassSelectorClone;
            }

            default: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.INVALID_RULE,
                    sprintf(
                        ERROR_MESSAGES.UNKNOWN_SELECTOR_TYPE,
                        type,
                    ),
                ));
            }
        }
    }

    /**
     * Creates a CSS pseudo-class selector node.
     *
     * @param name The name of the pseudo-class selector.
     * @param argument Optional argument of the pseudo-class selector.
     *
     * @returns CSS pseudo-class selector node.
     */
    private static getPseudoClassSelectorNode(name: string, argument?: string): PseudoClassSelector {
        return {
            type: 'PseudoClassSelector',
            name: {
                type: 'Value',
                value: name,
            },
            argument: argument ? {
                type: 'Value',
                value: argument,
            } : undefined,
        };
    }

    /**
     * Checks whether uBlock Origin accepts a plain-text argument in an HTML
     * filtering `:has-text()` pseudo-class without unquoting it.
     *
     * The uBlock parser first parses the whole cosmetic filter with CSS-tree
     * and discards the rule if that parse fails. The argument must therefore
     * be a valid CSS component value sequence: strings must be closed, blocks
     * must be balanced, comments must be terminated, and a trailing backslash
     * is not valid.
     *
     * A closer ends only the block that it matches. Any other closer is a
     * plain token inside the current block, e.g. `)` in `[^)]` or a stray
     * `]`. A `)` that closes no block ends the `:has-text()` function before
     * the whole argument is read, so such an argument is not supported.
     *
     * After that, uBlock reads the text argument with `compileText()`, which
     * calls `unquoteString()`. This unquoting removes the outer quotes from an
     * argument that starts and ends with the same quote. AdGuard matches the
     * argument as-is, including those quotes, so such an argument cannot be
     * converted without changing the matching semantics. Any argument that
     * starts with a quote is therefore not supported.
     *
     * @param argument Argument to check.
     *
     * @returns `true` if uBlock Origin accepts the argument and does not
     * unquote it, `false` otherwise.
     */
    private static isUboTextArgumentSupported(argument: string): boolean {
        if (argument === EMPTY) {
            return false;
        }

        const closingDelimiters: Record<string, string> = {
            [CLOSE_PARENTHESIS]: OPEN_PARENTHESIS,
            [CLOSE_SQUARE_BRACKET]: OPEN_SQUARE_BRACKET,
            [CLOSE_CURLY_BRACKET]: OPEN_CURLY_BRACKET,
        };

        let quote: string | null = null;
        const delimiters: string[] = [];

        for (let i = 0; i < argument.length; i += 1) {
            const char = argument.charAt(i);

            if (quote !== null) {
                // A backslash escapes the next character inside a string.
                if (char === BACKSLASH) {
                    i += 1;
                } else if (char === quote) {
                    quote = null;
                }

                continue;
            }

            // A comment is skipped as a whole and cannot open a string or a
            // block. CSS-tree rejects an unterminated comment.
            if (char === SLASH && argument.charAt(i + 1) === ASTERISK) {
                const commentEnd = argument.indexOf(`${ASTERISK}${SLASH}`, i + 2);

                if (commentEnd === -1) {
                    return false;
                }

                i = commentEnd + 1;
                continue;
            }

            // Outside a string a backslash escapes the next character.
            // CSS-tree rejects a trailing backslash.
            if (char === BACKSLASH) {
                i += 1;

                if (i === argument.length) {
                    return false;
                }

                continue;
            }

            if (char === SINGLE_QUOTE || char === DOUBLE_QUOTE) {
                quote = char;
                continue;
            }

            if (
                char === OPEN_PARENTHESIS
                || char === OPEN_SQUARE_BRACKET
                || char === OPEN_CURLY_BRACKET
            ) {
                delimiters.push(char);
                continue;
            }

            const openingDelimiter = closingDelimiters[char];

            if (openingDelimiter === undefined) {
                continue;
            }

            // A closer ends only the block it matches. Any other closer is a
            // plain token in the current block, e.g. `)` in `[^)]`.
            if (delimiters.length !== 0 && delimiters[delimiters.length - 1] === openingDelimiter) {
                delimiters.pop();
                continue;
            }

            // A `)` that closes no block ends the function before the whole
            // argument is read, so uBlock cannot use the argument as text.
            if (char === CLOSE_PARENTHESIS && delimiters.length === 0) {
                return false;
            }
        }

        if (quote !== null || delimiters.length !== 0) {
            return false;
        }

        // uBlock reads the text argument with `compileText()`, which calls
        // `unquoteString()`. An argument that starts with a quote loses the
        // outer quotes in uBlock, while AdGuard matches them as literal
        // characters, so such an argument cannot be converted unchanged.
        const firstChar = argument.charAt(0);

        return firstChar !== SINGLE_QUOTE && firstChar !== DOUBLE_QUOTE;
    }

    /**
     * Unquotes a uBlock HTML filtering text argument the same way uBlock's
     * `unquoteString()` does. Leading and trailing whitespace is not trimmed.
     *
     * @param argument Raw argument of the special pseudo-class.
     *
     * @returns Unquoted text, or `null` if uBlock rejects the argument.
     */
    private static unquoteUboTextArgument(argument: string): string | null {
        if (argument === EMPTY) {
            return null;
        }

        const quote = argument.charAt(0);
        if (quote !== DOUBLE_QUOTE && quote !== SINGLE_QUOTE) {
            return argument;
        }

        let result = EMPTY;
        let index = 1;
        let isClosed = false;

        for (; index < argument.length; index += 1) {
            const char = argument.charAt(index);

            if (char === quote) {
                index += 1;
                isClosed = true;
                break;
            }

            if (char === BACKSLASH) {
                index += 1;

                if (index === argument.length) {
                    break;
                }

                const nextChar = argument.charAt(index);

                if (nextChar !== BACKSLASH && nextChar !== quote) {
                    result += BACKSLASH;
                }

                result += nextChar;
                continue;
            }

            result += char;
        }

        return isClosed && index === argument.length ? result : null;
    }

    /**
     * Collects a uBlock `:has-text()`, `:contains()` or `:min-text-length()`
     * constraint before the constraints of its compound selector are merged.
     *
     * @param name Name of the special pseudo-class selector.
     * @param argument Raw argument of the special pseudo-class selector.
     *
     * @returns Collected text constraint.
     *
     * @throws If uBlock rejects the argument or the length value is invalid.
     */
    private static collectUboTextConstraint(name: string, argument: string): UboTextConstraint {
        switch (name) {
            case UboPseudoClasses.HasText:
            case AdgPseudoClasses.Contains: {
                const text = HtmlRuleConverter.unquoteUboTextArgument(argument);

                if (text === null) {
                    throw new RuleConversionError(sprintf(
                        ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_INVALID_IN_UBO,
                        name,
                        argument,
                    ));
                }

                // uBlock unquotes before deciding whether the argument is a
                // regexp. Any flag other than `i` makes it plain text.
                return UBO_HAS_TEXT_REGEXP_PATTERN.test(text)
                    ? { kind: UboTextConstraintKind.Regexp, argument: text }
                    : { kind: UboTextConstraintKind.Text, value: text };
            }

            case UboPseudoClasses.MinTextLength: {
                HtmlRuleConverter.assertValidLengthValue(
                    name,
                    argument,
                    ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_INT,
                    ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_ARGUMENT_POSITIVE,
                    UBO_MIN_TEXT_LENGTH_ARGUMENT_PATTERN,
                );

                return { kind: UboTextConstraintKind.MinLength, value: Number(argument) };
            }

            default: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED,
                    name,
                ));
            }
        }
    }

    /**
     * Converts one uBlock text constraint to an AdGuard `:contains()` argument.
     * Plain text is regexp-escaped and matched case-insensitively, as in uBlock.
     *
     * @param constraint Text constraint to convert.
     *
     * @returns Argument for the AdGuard `:contains()` pseudo-class.
     */
    private static convertUboTextConstraintToArgument(constraint: UboTextConstraint): string {
        switch (constraint.kind) {
            case UboTextConstraintKind.Text: {
                const escapedText = constraint.value === EMPTY
                    ? CARET
                    : RegExpUtils.escapeRegexSpecials(constraint.value);

                return `${SLASH}${escapedText}${SLASH}i`;
            }

            case UboTextConstraintKind.Regexp: {
                return constraint.argument;
            }

            case UboTextConstraintKind.MinLength: {
                return RegExpUtils.getLengthRegexp(constraint.value, null);
            }

            default: {
                throw new RuleConversionError(sprintf(
                    ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED,
                    (constraint as UboTextConstraint).kind,
                ));
            }
        }
    }

    /**
     * Appends the converted constraints of one uBlock compound selector.
     * CoreLibs accepts at most one regexp `:contains()` per element selector,
     * so multiple constraints are merged into a single regular expression.
     *
     * @param convertedSelectors Converted selectors of the compound selector.
     * @param constraints Deferred text constraints of the compound selector.
     */
    private static appendUboTextConstraints(
        convertedSelectors: (SimpleSelector | SelectorCombinator)[],
        constraints: UboTextConstraint[],
    ): void {
        if (constraints.length === 0) {
            return;
        }

        const argument = constraints.length === 1
            ? HtmlRuleConverter.convertUboTextConstraintToArgument(constraints[0])
            : HtmlRuleConverter.mergeUboTextConstraints(constraints);

        convertedSelectors.push(HtmlRuleConverter.getPseudoClassSelectorNode(
            AdgPseudoClasses.Contains,
            argument,
        ));
    }

    /**
     * Merges uBlock text constraints into one AdGuard `:contains()` regexp.
     * Each constraint becomes a lookahead. Constraints with mixed case
     * sensitivity or capturing groups cannot be represented by one portable
     * JavaScript regexp without changing their matching semantics, so those
     * conversions are rejected. `[\s\S]` scans the whole text without
     * changing the dot semantics of embedded uBlock regexps.
     *
     * @param constraints Text constraints to merge, at least two.
     *
     * @returns Argument for the AdGuard `:contains()` pseudo-class.
     *
     * @throws If the constraints cannot be merged faithfully.
     */
    private static mergeUboTextConstraints(constraints: UboTextConstraint[]): string {
        let minLength: number | null = null;

        for (const constraint of constraints) {
            if (
                constraint.kind === UboTextConstraintKind.MinLength
                && (minLength === null || constraint.value > minLength)
            ) {
                minLength = constraint.value;
            }
        }

        const hasCaseInsensitiveConstraint = constraints.some(
            (constraint) => constraint.kind === UboTextConstraintKind.Text
                || (constraint.kind === UboTextConstraintKind.Regexp
                    && constraint.argument.endsWith(`${SLASH}i`)),
        );
        const isCaseSensitive = constraints.some(
            (constraint) => constraint.kind === UboTextConstraintKind.Regexp
                && !constraint.argument.endsWith(`${SLASH}i`),
        );
        const hasCapturingGroup = constraints.some(
            (constraint) => constraint.kind === UboTextConstraintKind.Regexp
                && HtmlRuleConverter.hasCapturingGroup(
                    constraint.argument.slice(1, constraint.argument.endsWith(`${SLASH}i`) ? -2 : -1),
                ),
        );

        if ((hasCaseInsensitiveConstraint && isCaseSensitive) || hasCapturingGroup) {
            throw new RuleConversionError(ERROR_MESSAGES.UNREPRESENTABLE_TEXT_CONSTRAINTS);
        }

        let merged = `${SLASH}${CARET}`;

        if (minLength !== null) {
            merged += HtmlRuleConverter.getMergedUboLengthLookahead(minLength);
        }

        for (const constraint of constraints) {
            switch (constraint.kind) {
                case UboTextConstraintKind.Text: {
                    if (constraint.value !== EMPTY) {
                        const text = RegExpUtils.escapeRegexSpecials(constraint.value);

                        merged += `(?=[\\s\\S]*?${text})`;
                    }
                    break;
                }

                case UboTextConstraintKind.Regexp: {
                    const pattern = constraint.argument.endsWith(`${SLASH}i`)
                        ? constraint.argument.slice(1, -2)
                        : constraint.argument.slice(1, -1);

                    merged += `(?=[\\s\\S]*?(?:${pattern}))`;
                    break;
                }

                case UboTextConstraintKind.MinLength: {
                    break;
                }

                default: {
                    throw new RuleConversionError(sprintf(
                        ERROR_MESSAGES.SPECIAL_PSEUDO_CLASS_SELECTOR_NOT_SUPPORTED,
                        (constraint as UboTextConstraint).kind,
                    ));
                }
            }
        }

        merged += isCaseSensitive ? SLASH : `${SLASH}i`;

        return merged;
    }

    /**
     * Creates a whole-text minimum-length lookahead for a merged uBlock regexp.
     * The shared length utility already splits bounds above the PCRE2 limit;
     * every dot in its generated pattern is a wildcard and is replaced here so
     * the lookahead also covers newlines without requiring the `s` flag.
     *
     * @param minLength Minimum text length.
     *
     * @returns Minimum-length lookahead using whole-text wildcards.
     */
    private static getMergedUboLengthLookahead(minLength: number): string {
        return RegExpUtils.getLengthLookahead(minLength, null).replaceAll('.', '[\\s\\S]');
    }

    /**
     * Checks whether a regexp pattern contains a capturing group. Escaped
     * parentheses and parentheses inside character classes are ignored.
     *
     * @param pattern Regexp pattern without delimiters or flags.
     *
     * @returns Whether the pattern contains a numbered or named capture.
     */
    private static hasCapturingGroup(pattern: string): boolean {
        let inCharacterClass = false;

        for (let i = 0; i < pattern.length; i += 1) {
            if (pattern[i] === '\\') {
                i += 1;
                continue;
            }

            if (pattern[i] === '[') {
                inCharacterClass = true;
                continue;
            }

            if (pattern[i] === ']') {
                inCharacterClass = false;
                continue;
            }

            if (pattern[i] !== '(' || inCharacterClass) {
                continue;
            }

            if (pattern[i + 1] !== '?') {
                return true;
            }

            if (
                pattern[i + 2] === '<'
                && pattern[i + 3] !== '='
                && pattern[i + 3] !== '!'
            ) {
                return true;
            }
        }

        return false;
    }

    /**
     * Asserts that the given array is not empty.
     *
     * @param array Array to check.
     * @param errorMessage Error message to use if the array is empty.
     *
     * @throws If the array is empty.
     */
    private static assertNotEmpty<T extends object>(array: T[], errorMessage: string): void {
        if (array.length === 0) {
            throw new RuleConversionError(sprintf(
                ERROR_MESSAGES.INVALID_RULE,
                errorMessage,
            ));
        }
    }

    /**
     * Asserts that the given special attribute / pseudo-class length value is valid.
     *
     * @param name Name of the attribute or pseudo-class.
     * @param value Value to parse.
     * @param notIntErrorMessage Error message when the value is not an integer.
     * @param notPositiveErrorMessage Error message when the value is not positive.
     * @param pattern Optional pattern the raw value must match.
     *
     * @throws If the value is not a safe non-negative integer.
     */
    private static assertValidLengthValue(
        name: string,
        value: string,
        notIntErrorMessage: string,
        notPositiveErrorMessage: string,
        pattern?: RegExp,
    ): void {
        const parsed = Number(value);

        if ((pattern && !pattern.test(value)) || !Number.isSafeInteger(parsed)) {
            throw new RuleConversionError(
                sprintf(
                    notIntErrorMessage,
                    name,
                    value,
                ),
            );
        }

        if (parsed < 0) {
            throw new RuleConversionError(
                sprintf(
                    notPositiveErrorMessage,
                    name,
                    value,
                ),
            );
        }
    }
}
