/* eslint-disable max-classes-per-file */
import {
    type AnyCosmeticRule,
    COMMA_DOMAIN_LIST_SEPARATOR,
    type CosmeticRuleDataReader,
    type CosmeticRuleSeparator,
    CosmeticRuleSeparatorKind,
    CosmeticRuleSeparatorUtils,
    CosmeticRuleType,
    type CssInjectionRuleBody,
    type DomainItem,
    type DomainList,
    DomainUtils,
    hasProduct,
    isUnknown,
    NodeType,
    type ParseOptions,
    PIPE_MODIFIER_SEPARATOR,
    QuoteUtils,
    type Raw,
    RegExpUtils,
    type SelectorCombinatorValue,
    SPECIAL_PSEUDO_CLASS_NAMES,
    SYNTAX_ADG,
} from '@adguard/agtree';
import { AdgScriptletInjectionBodyGenerator, CosmeticRuleBodyGenerator } from '@adguard/agtree/generator';
import { getCssInjectionMarkers } from '@adguard/agtree/utils';
import { scriptlets, type Source } from '@adguard/scriptlets';
import { isValidScriptletName } from '@adguard/scriptlets/validators';

import { DOUBLE_QUOTE, EMPTY_STRING, WILDCARD } from '../common/constants';
import { getErrorMessage } from '../common/error';
import { config } from '../configuration';
import { DomainModifier } from '../modifiers/domain-modifier';
import { type Request } from '../request';
import { getRelativeUrl } from '../utils/url';

import { validateDeclarationList } from './css/declaration-list-validator';
import { validateSelectorList } from './css/selector-list-validator';
import { Pattern } from './pattern';
import { FILTER_LIST_ID_NONE, type IRule, RULE_INDEX_NONE } from './rule';
import { isAnyCosmeticRule } from './rule-predicates';
import { ScriptletParams } from './scriptlet-params';
import { sharedRuleParser } from './shared-parser';
import { SimpleRegex } from './simple-regex';

export type { ScriptletsProps } from './scriptlet-params';

/**
 * Checks whether an object has a `value` property.
 *
 * @param obj Object to check.
 *
 * @returns `true` if the object has a `value` property.
 */
const hasValue = (obj: object): boolean => 'value' in obj;

/**
 * Shared empty domain-item array, reused by the binary materialization path for
 * domainless cosmetic rules so it does not allocate a fresh array per rule.
 */
const EMPTY_DOMAIN_ITEMS: readonly DomainItem[] = [];

/**
 * Reads the raw CSS text from a selector or declaration list node.
 *
 * The cosmetic rule parser used here runs with `parseCssSelectorList` and
 * `parseCssDeclarationList` disabled, so CSS injection selector and
 * declaration lists are always returned as `Raw` nodes whose text can be read
 * directly.
 *
 * @param node Selector list or declaration list node.
 *
 * @returns Raw CSS text.
 */
const getRawCssListText = (
    node: CssInjectionRuleBody['selectorList'] | NonNullable<CssInjectionRuleBody['declarationList']>,
): string => {
    if (!hasValue(node)) {
        throw new Error(
            'Expected a Raw node for CSS list text, got a parsed AST node. '
            + 'Verify that parseCssSelectorList and parseCssDeclarationList are disabled.',
        );
    }
    return (node as { value: string }).value;
};

/**
 * Init script params.
 */
interface InitScriptParams {
    debug?: boolean;
    frameUrl?: string;
}

/**
 * Get scriptlet data response type.
 */
export type ScriptletData = {
    params: Source;
    func: (source: Source, args: string[]) => void;
};

/**
 * Script data type.
 */
type ScriptData = {
    code: string | null;
    debug?: boolean;
    frameUrl?: string;
};

/**
 * Represents special selector names used in HTML filtering rules.
 *
 * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules}
 *
 * @note Special attribute selectors (e.g. `[tag-content="content"]`) are not included here
 * as they are deprecated and will be removed in future versions, in AGTree converter they
 * are converted to `:contains(content)` special pseudo-class selector.
 */
export enum HtmlSpecialSelectorName {
    /**
     * `:contains(content)` special selector.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--contains}
     */
    Contains = 'contains',
}

/**
 * Pseudo-class names that are treated as aliases of
 * {@link HtmlSpecialSelectorName.Contains} in HTML filtering rules.
 *
 * The list comes from AGTree, which uses it to parse the raw-text argument of
 * these pseudo-classes. Reusing it keeps both lists in sync: a name added to
 * AGTree is handled here as well instead of silently staying in the native
 * selector.
 */
const HTML_CONTAINS_SELECTOR_NAMES: ReadonlySet<string> = new Set(SPECIAL_PSEUDO_CLASS_NAMES);

/**
 * Represents processed special selector used in HTML filtering rules.
 */
export interface HtmlSpecialSelector {
    /**
     * The name of the special selector.
     */
    name: HtmlSpecialSelectorName;

    /**
     * The value of the special selector.
     */
    value: string | RegExp;
}

/**
 * Represents HTML filtering rule selector.
 */
export interface HtmlSelector {
    /**
     * Combinator used to combine with the previous selector.
     */
    combinator?: SelectorCombinatorValue;

    /**
     * Native CSS selector part of the selector.
     */
    nativeSelector: string;

    /**
     * List of special selectors used in the selector.
     */
    specialSelectors: HtmlSpecialSelector[];
}

/**
 * Represents HTML filtering rule selector list.
 */
export interface HtmlSelectorList {
    /**
     * Selectors that make up the selector list.
     * First dimension represents different complex selectors separated by commas.
     * Second dimension represents compound selectors within a complex selector separated by combinators.
     */
    selectors: HtmlSelector[][];
}

/**
 * Represents possible modifiers for cosmetic rules.
 */
const enum CosmeticRuleModifier {
    /**
     * `$domain` modifier.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#non-basic-domain-modifier}
     */
    Domain = 'domain',

    /**
     * `$path` modifier.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#non-basic-path-modifier}
     */
    Path = 'path',

    /**
     * `$url` modifier.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#non-basic-url-modifier}
     */
    Url = 'url',
}

/**
 * Represents a cosmetic rule validation result.
 */
interface ValidationResult {
    /**
     * Boolean flag indicating whether the rule is valid.
     */
    isValid: boolean;

    /**
     * Boolean flag indicating whether the rule is ExtendedCss.
     */
    isExtendedCss: boolean;

    /**
     * Error message if the rule is invalid.
     */
    errorMessage?: string;
}

/**
 * Represents processed modifiers.
 */
interface ProcessedModifiers {
    domainModifier?: DomainModifier;
    pathModifier?: Pattern;
    urlModifier?: Pattern;
}

/**
 * @typedef {import('./cosmetic-result').CosmeticResult} CosmeticResult
 */

/**
 * Implements a basic cosmetic rule.
 *
 * Cosmetic rules syntax are almost similar and looks like this.
 * ```
 * rule = [domains] "marker" content
 * domains = [domain0, domain1[, ...[, domainN]]]
 * ```
 *
 * The rule type is defined by the `type` property, you can find the list of them
 * in the {@link CosmeticRuleType} enumeration.
 *
 * What matters, though, is what's in the `content` part of it.
 *
 * @example
 * `example.org##.banner` -- element hiding rule
 * `example.org#$#.banner { display: block; }` -- CSS rule
 * `example.org#%#window.x=1;` -- JS rule
 * `example.org#%#//scriptlet('scriptlet-name')` -- Scriptlet rule
 * `example.org$$div[id="test"]` -- HTML filtering rule
 */
export class CosmeticRule implements IRule {
    /**
     * Parser options for cosmetic rules.
     */
    private static readonly PARSER_OPTIONS: ParseOptions = {
        parseAbpSpecificRules: false,
        parseUboSpecificRules: false,
        isLocIncluded: false,
        parseHtmlFilteringRuleBodies: true,
        // CSS-list parsing is intentionally disabled: these rules are
        // validated by tsurlfilter's own CSS validators, not by agtree.
        parseCssSelectorList: false,
        parseCssDeclarationList: false,
    };

    /**
     * Shared AGTree parser pipeline instance (one per package, reset at list
     * boundaries).
     */
    private static readonly PARSER = sharedRuleParser;

    /**
     * Rule index.
     */
    private readonly ruleIndex: number;

    /**
     * Filter list ID.
     */
    private readonly filterListId: number;

    /**
     * Rule text.
     */
    private readonly ruleText?: string;

    /**
     * Rule content.
     */
    private readonly content: string;

    /**
     * Rule type.
     */
    private readonly type: CosmeticRuleType;

    /**
     * Allowlist flag.
     */
    private allowlist = false;

    /**
     * Extended CSS flag.
     */
    private extendedCss = false;

    /**
     * $domain modifier pattern. It is only set if $domain modifier is specified for this rule.
     */
    private domainModifier: DomainModifier | null = null;

    /**
     * $path modifier pattern. It is only set if $path modifier is specified for this rule.
     */
    public pathModifier: Pattern | undefined;

    /**
     * $url modifier pattern. It is only set if $url modifier is specified for this rule,
     * but $path and $domain modifiers are not.
     *
     * TODO: add this to test cases.
     */
    public urlModifier: Pattern | undefined;

    /**
     * Js script to execute.
     */
    public script: string | undefined = undefined;

    /**
     * Object with script code ready to execute and debug, domain values.
     *
     * @private
     */
    private scriptData: ScriptData | null = null;

    /**
     * Object with scriptlet function and params.
     *
     * @private
     */
    private scriptletData: ScriptletData | null = null;

    /**
     * Scriptlet parameters.
     */
    public scriptletParams: ScriptletParams;

    /**
     * If the rule contains scriptlet content.
     */
    public isScriptlet = false;

    /**
     * HTML filtering rule selector list.
     */
    private htmlSelectorList: HtmlSelectorList | null = null;

    /**
     * Cached canonical content used as the allowlist lookup key.
     */
    private canonicalContent?: string;

    /**
     * Gets rule index.
     *
     * @returns Rule index.
     */
    public getIndex(): number {
        return this.ruleIndex;
    }

    /**
     * Gets filter list id.
     *
     * @returns Filter list id.
     */
    public getFilterListId(): number {
        return this.filterListId;
    }

    /**
     * Returns the rule text.
     *
     * @returns Rule text.
     */
    public getText(): string | undefined {
        return this.ruleText;
    }

    /**
     * Returns the rule content.
     *
     * @returns The content of the rule.
     */
    public getContent(): string {
        return this.content;
    }

    /**
     * Returns the canonical rule content used as the allowlist lookup key.
     *
     * The key must be the same for equivalent rule bodies, so an exception rule
     * cancels a blocking rule regardless of the spelling of its body. For HTML
     * filtering rules, the key is serialized from the parsed selector list:
     * attribute values always use double quotes, and all special pseudo-class
     * aliases (`:contains()`, `:-abp-contains()`, `:has-text()`) map to
     * `:contains()`. Other rules use their generated content as-is.
     *
     * @returns Canonical content of the rule.
     */
    public getCanonicalContent(): string {
        if (this.canonicalContent !== undefined) {
            return this.canonicalContent;
        }

        if (!this.htmlSelectorList) {
            this.canonicalContent = this.content;
            return this.canonicalContent;
        }

        this.canonicalContent = this.htmlSelectorList.selectors
            .map((complexSelector) => complexSelector
                .map((selector) => {
                    const combinator = selector.combinator ? ` ${selector.combinator} ` : '';
                    const specialSelectors = selector.specialSelectors
                        .map((specialSelector) => `:${specialSelector.name}(${specialSelector.value})`)
                        .join('');

                    return `${combinator}${selector.nativeSelector}${specialSelectors}`;
                })
                .join(''))
            .join(', ');

        return this.canonicalContent;
    }

    /**
     * Cosmetic rule type (always present).
     *
     * @returns The type of the cosmetic rule.
     */
    public getType(): CosmeticRuleType {
        return this.type;
    }

    /**
     * Allowlist means that this rule is meant to disable other rules,
     * i.e. an exception rule.
     *
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#elemhide-exceptions}
     *
     * @returns True if the rule is an allowlist rule, false otherwise.
     */
    public isAllowlist(): boolean {
        return this.allowlist;
    }

    /**
     * Returns script ready to execute or null
     * Rebuilds scriptlet script if debug or domain params change.
     *
     * @param options Script options.
     *
     * @returns Script code or null.
     */
    public getScript(options: InitScriptParams = {}): string | null {
        const { debug = false, frameUrl } = options;
        const { scriptData } = this;

        if (scriptData && !this.isScriptlet) {
            return scriptData.code;
        }

        if (scriptData && scriptData.debug === debug) {
            if (frameUrl) {
                if (frameUrl === scriptData.frameUrl) {
                    return scriptData.code;
                }
            } else {
                return scriptData.code;
            }
        }

        this.initScript(options);

        return this.scriptData?.code ?? null;
    }

    /**
     * Gets list of permitted domains.
     *
     * @returns List of permitted domains or null if no domain modifier is set.
     */
    public getPermittedDomains(): string[] | null {
        if (this.domainModifier) {
            return this.domainModifier.getPermittedDomains();
        }
        return null;
    }

    /**
     * Gets list of restricted domains.
     *
     * @returns List of restricted domains or null if no domain modifier is set.
     */
    public getRestrictedDomains(): string[] | null {
        if (this.domainModifier) {
            return this.domainModifier.getRestrictedDomains();
        }
        return null;
    }

    /**
     * Returns HTML filtering rule selector list.
     *
     * @returns HTML filtering rule selector list, or `null` if the rule is not an HTML
     * filtering rule or its body is not parsed into AST nodes.
     */
    public getHtmlSelectorList(): HtmlSelectorList | null {
        return this.htmlSelectorList;
    }

    /**
     * Returns true if the rule is considered "generic"
     * "generic" means that the rule is not restricted to a limited set of domains
     * Please note that it might be forbidden on some domains, though.
     *
     * @returns True if the rule is generic, false otherwise.
     */
    public isGeneric(): boolean {
        return !this.domainModifier?.hasPermittedDomains();
    }

    /**
     * Checks if the rule is ExtendedCss.
     *
     * @returns True if the rule is ExtendedCss, false otherwise.
     */
    public isExtendedCss(): boolean {
        return this.extendedCss;
    }

    /**
     * Processes cosmetic rule modifiers, e.g. `$path`.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#modifiers-for-non-basic-type-of-rules}
     *
     * @param ruleNode Cosmetic rule node to process.
     *
     * @returns Processed modifiers ({@link ProcessedModifiers}) or `null` if there are no modifiers.
     */
    private static processModifiers(ruleNode: AnyCosmeticRule): ProcessedModifiers | null {
        // Do nothing if there are no modifiers in the rule node
        if (!ruleNode.modifiers) {
            return null;
        }

        const result: ProcessedModifiers = {};

        // We don't allow duplicate modifiers, so we collect them in a set
        const usedModifiers = new Set<string>();

        // Destructure the modifiers array just for convenience
        const { children: modifierNodes } = ruleNode.modifiers;

        // AGTree parser tolerates this case: [$]example.com##.foo
        // However, we should throw an error here if the modifier list is empty
        // (if the modifier list isn't specified at all, then ruleNode.modifiers
        // will be undefined, so we won't get here)
        if (modifierNodes.length < 1) {
            throw new SyntaxError('Modifiers list cannot be be empty');
        }

        for (const modifierNode of modifierNodes) {
            const modifierName = modifierNode.name.value;

            // Check if the modifier is already used
            if (usedModifiers.has(modifierName)) {
                throw new Error(`Duplicated modifier: '${modifierName}'`);
            }

            // Mark the modifier as used by adding it to the set
            usedModifiers.add(modifierName);

            const modifierValue = modifierNode.value?.value || EMPTY_STRING;

            // Every modifier should have a value at the moment, so for simplicity we throw an error here if the
            // modifier value is not present.
            // TODO: Improve this when we decide to add modifiers without values
            if (modifierValue.length < 1 && modifierName !== CosmeticRuleModifier.Path) {
                throw new SyntaxError(`'$${modifierName}' modifier should have a value`);
            }

            // Process the modifier based on its name
            switch (modifierName) {
                case CosmeticRuleModifier.Domain:
                    if (ruleNode.domains.children.length > 0) {
                        throw new SyntaxError(`'$${modifierName}' modifier is not allowed in a domain-specific rule`);
                    }

                    result.domainModifier = new DomainModifier(modifierValue, PIPE_MODIFIER_SEPARATOR, true);
                    break;

                case CosmeticRuleModifier.Path:
                    result.pathModifier = new Pattern(
                        SimpleRegex.unescapeModifierPatternValue(modifierValue),
                    );
                    break;

                case CosmeticRuleModifier.Url:
                    if (ruleNode.domains.children.length > 0) {
                        throw new SyntaxError(`'$${modifierName}' modifier is not allowed in a domain-specific rule`);
                    }

                    result.urlModifier = new Pattern(
                        SimpleRegex.unescapeModifierPatternValue(modifierValue),
                    );
                    break;

                // Don't allow unknown modifiers
                default:
                    throw new SyntaxError(`'$${modifierName}' modifier is not supported`);
            }
        }

        // $url modifier can't be used with other modifiers
        // TODO: Extend / change this check if we decide to add more such modifiers
        if (result.urlModifier && usedModifiers.size > 1) {
            throw new SyntaxError(`'$${CosmeticRuleModifier.Url}' modifier cannot be used with other modifiers`);
        }

        return result;
    }

    /**
     * Processes HTML filtering rule selector list.
     *
     * @param ruleNode Cosmetic rule node to process.
     *
     * @returns Processed {@link HtmlSelectorList}, or `null` if the rule is not an HTML
     * filtering rule or its body is not parsed into AST nodes.
     *
     * @throws Error if a special selector argument is missing or empty.
     * @throws Error if an unsupported simple selector type is encountered.
     */
    private static processHtmlSelectorList(ruleNode: AnyCosmeticRule): HtmlSelectorList | null {
        // Process only HTML filtering rules
        if (ruleNode.type !== CosmeticRuleType.HtmlFilteringRule) {
            return null;
        }

        // Process only parsed HTML filtering rule bodies
        // This can happen if the passed node is not parsed with `parseHtmlFilteringRuleBodies` option enabled
        // which indicates that the rule body is not used for filtering and thus selector list isn't used
        if (ruleNode.body.type !== 'HtmlFilteringRuleBody') {
            return null;
        }

        const result: HtmlSelectorList = {
            selectors: [],
        };

        // Destructure the selectors array just for convenience
        // Note: AGTree do not tolerate empty selector lists,
        // so we can assume that there is at least one selector in the list
        const { children: selectors } = ruleNode.body.selectorList;

        for (const selectorNode of selectors) {
            // Destructure the simple selectors array just for convenience
            // Note: AGTree do not tolerate empty simple selector lists,
            // so we can assume that there is at least one simple selector in the list
            const { children: simpleSelectors } = selectorNode;

            const complexSelectors: HtmlSelector[] = [];

            let previousCombinator: SelectorCombinatorValue | null = null;
            let currentNativeSelector = '';
            let currentSpecialSelectors: HtmlSpecialSelector[] = [];

            for (let i = 0; i < simpleSelectors.length; i += 1) {
                const simpleSelectorNode = simpleSelectors[i];

                const { type } = simpleSelectorNode;
                switch (type) {
                    // tag selectors can be added as-is
                    case 'TypeSelector':
                        currentNativeSelector += simpleSelectorNode.value;
                        break;

                    // id selectors should be prefixed
                    case 'IdSelector':
                        currentNativeSelector += `#${simpleSelectorNode.value}`;
                        break;

                    // class selectors should be prefixed
                    case 'ClassSelector':
                        currentNativeSelector += `.${simpleSelectorNode.value}`;
                        break;

                    // attribute selectors should be wrapped in square brackets and quoted
                    case 'AttributeSelector':
                        currentNativeSelector += `[${simpleSelectorNode.name.value}`;
                        if ('value' in simpleSelectorNode) {
                            currentNativeSelector += simpleSelectorNode.operator.value;

                            // AGTree removes the quotes from an attribute value,
                            // so the value is always quoted again, and any
                            // double quotes in it are escaped.
                            // `QuoteUtils.setStringQuoteType()` cannot be used
                            // here: it keeps a value that starts and ends with
                            // a double quote as an already quoted one, which
                            // loses those literal quotes.
                            currentNativeSelector += DOUBLE_QUOTE
                                + QuoteUtils.escapeUnescapedOccurrences(
                                    simpleSelectorNode.value.value,
                                    DOUBLE_QUOTE,
                                )
                                + DOUBLE_QUOTE;

                            if (simpleSelectorNode.flag) {
                                currentNativeSelector += ` ${simpleSelectorNode.flag.value}`;
                            }
                        }
                        currentNativeSelector += ']';

                        break;

                    // if it's a pseudo-class selector, we need to check if it's a special one
                    // if yes, we add it to the special selectors list, otherwise we add it to the native selector
                    case 'PseudoClassSelector': {
                        const { name, argument } = simpleSelectorNode;

                        if (HTML_CONTAINS_SELECTOR_NAMES.has(name.value)) {
                            if (!argument) {
                                throw new Error(
                                    `'${name.value}' pseudo-class requires an argument`,
                                );
                            }

                            if (argument.value.length === 0) {
                                throw new Error(
                                    `'${name.value}' pseudo-class requires a non-empty argument`,
                                );
                            }

                            currentSpecialSelectors.push({
                                name: HtmlSpecialSelectorName.Contains,
                                // The argument is used as-is, mirroring CoreLibs:
                                // it is the raw text between the parentheses of
                                // the pseudo-class, so wrapping quotes (of any
                                // kind) are literal characters of the matched
                                // text — e.g. `:contains('advert')` matches text
                                // containing the apostrophes, and
                                // `:contains("(function(p,a,c)")` matches text
                                // containing the double quotes. An unbalanced
                                // argument, e.g. `:contains((function(g,b,a,c,e,d)`,
                                // is possible as well: AGTree parses such rules
                                // leniently. A regexp-looking argument
                                // (`/.../flags`) is compiled to a RegExp by
                                // `SimpleRegex.fromLiteral`, anything else is
                                // matched as a literal substring.
                                value: SimpleRegex.fromLiteral(argument.value),
                            });
                        } else {
                            currentNativeSelector += `:${name.value}`;
                            if (argument) {
                                currentNativeSelector += `(${argument.value})`;
                            }
                        }
                        break;
                    }

                    // This case is handled after the switch
                    case 'SelectorCombinator':
                        break;

                    default:
                        throw new Error(`Unsupported simple selector type: '${type}'`);
                }

                // If it's a combinator or the last simple selector, we should finalize the current compound selector
                if (type === 'SelectorCombinator' || i === simpleSelectors.length - 1) {
                    const selector: HtmlSelector = {
                        nativeSelector: currentNativeSelector,
                        specialSelectors: currentSpecialSelectors,
                    };

                    if (previousCombinator) {
                        selector.combinator = previousCombinator;
                    }

                    complexSelectors.push(selector);

                    // Reset current compound selector state for the next one if it was a combinator
                    if (type === 'SelectorCombinator') {
                        previousCombinator = simpleSelectorNode.value;
                        currentNativeSelector = '';
                        currentSpecialSelectors = [];
                    }
                }
            }

            result.selectors.push(complexSelectors);
        }

        return result;
    }

    /**
     * Drops the declarations that Extended CSS ignores: if a rule removes the
     * element, only a `debug` declaration in its block has an effect.
     *
     * @param ruleNode Cosmetic rule node.
     *
     * @returns Node to generate the content from.
     */
    private static dropUnusedDeclarations(ruleNode: AnyCosmeticRule): AnyCosmeticRule {
        if (ruleNode.type !== CosmeticRuleType.CssInjectionRule || !ruleNode.body.remove) {
            return ruleNode;
        }

        const { debug, globalDebug } = getCssInjectionMarkers(ruleNode.body);
        const declarationList: Raw | undefined = debug
            ? { type: NodeType.Raw, value: `remove: true; debug: ${globalDebug ? 'global' : 'true'};` }
            : undefined;

        return { ...ruleNode, body: { ...ruleNode.body, declarationList } };
    }

    /**
     * Checks whether a rule has a body in the syntax of uBlock Origin or Adblock
     * Plus. The converter keeps the text of a rule that it cannot convert. Such a
     * body is not CSS, so in a style sheet it would disable the rules next to it.
     *
     * @param ruleNode Cosmetic rule node.
     *
     * @returns True if the body of the rule cannot be used.
     */
    private static isUnconverted(ruleNode: AnyCosmeticRule): boolean {
        // The body of an element hiding rule is always a selector list, and JS
        // rules exist only in AdGuard syntax
        return ruleNode.type !== CosmeticRuleType.ElementHidingRule
            && ruleNode.type !== CosmeticRuleType.JsInjectionRule
            && !isUnknown(ruleNode.syntax)
            && !hasProduct(ruleNode.syntax, SYNTAX_ADG);
    }

    /**
     * Validates cosmetic rule node.
     *
     * @param ruleNode Cosmetic rule node to validate.
     *
     * @returns Validation result {@link ValidationResult}.
     */
    private static validate(ruleNode: AnyCosmeticRule): ValidationResult {
        const result: ValidationResult = {
            isValid: true,
            isExtendedCss: false,
        };

        let selectorListValidationResult;
        let scriptletName: string;
        const { type: ruleType } = ruleNode;

        try {
            // Common validation: every cosmetic rule has a domain list
            if (ruleNode.domains?.children.length) {
                // Iterate over the domain list and check every domain
                for (const { value: domain } of ruleNode.domains.children) {
                    // Skip validation for regex domain patterns
                    if (
                        !RegExpUtils.isRegexPattern(domain)
                        && !DomainUtils.isValidDomainOrHostname(domain)
                    ) {
                        throw new Error(`'${domain}' is not a valid domain name or regexp pattern`);
                    }
                }
            }

            if (CosmeticRule.isUnconverted(ruleNode)) {
                throw new Error('The rule is not in AdGuard syntax');
            }

            // Type-specific validation
            switch (ruleType) {
                case CosmeticRuleType.ElementHidingRule:
                    selectorListValidationResult = validateSelectorList(ruleNode.body.selectorList.value);

                    if (!selectorListValidationResult.isValid) {
                        throw new Error(selectorListValidationResult.errorMessage);
                    }

                    // Detect ExtendedCss and unsupported pseudo-classes
                    result.isExtendedCss = selectorListValidationResult.isExtendedCss;
                    break;

                case CosmeticRuleType.CssInjectionRule:
                    selectorListValidationResult = validateSelectorList(getRawCssListText(ruleNode.body.selectorList));

                    if (!selectorListValidationResult.isValid) {
                        throw new Error(selectorListValidationResult.errorMessage);
                    }

                    // Detect ExtendedCss and unsupported pseudo-classes
                    result.isExtendedCss = selectorListValidationResult.isExtendedCss;

                    // Extended CSS ignores the other declarations of a removal
                    // rule, e.g. in `#$#.ad { remove: true; padding: 0; }`, so
                    // they are neither checked nor used.
                    if (ruleNode.body.remove) {
                        result.isExtendedCss = true;
                    } else if (ruleNode.body.declarationList) {
                        // eslint-disable-next-line max-len
                        const declarationListValidationResult = validateDeclarationList(getRawCssListText(ruleNode.body.declarationList));

                        if (!declarationListValidationResult.isValid) {
                            throw new Error(declarationListValidationResult.errorMessage);
                        }

                        // If the selector list is not ExtendedCss, then we should set this flag based on the
                        // declaration list validation result
                        if (!result.isExtendedCss) {
                            result.isExtendedCss = declarationListValidationResult.isExtendedCss;
                        }
                    }
                    break;

                case CosmeticRuleType.ScriptletInjectionRule:
                    // Scriptlet name is the first child of the parameter list
                    // eslint-disable-next-line max-len
                    scriptletName = QuoteUtils.removeQuotes(ruleNode.body.children[0]?.children[0]?.value ?? EMPTY_STRING);

                    // An empty name is valid, e.g. in '#@%#//scriptlet()'
                    if (scriptletName.length > 0 && !isValidScriptletName(scriptletName)) {
                        throw new Error(`'${scriptletName}' is not a known scriptlet name`);
                    }
                    break;

                case CosmeticRuleType.HtmlFilteringRule:
                    // AGTree won't allow structurally invalid selector lists, so the
                    // list itself is not validated here. Special selector arguments
                    // (e.g. an empty `:contains()` one) are accepted by the parser and
                    // checked in `processHtmlSelectorList()` instead.
                    break;

                case CosmeticRuleType.JsInjectionRule:
                    // TODO: Validate JS injection rules
                    break;

                default:
                    break;
            }
        } catch (error: unknown) {
            result.isValid = false;
            result.errorMessage = getErrorMessage(error);
        }

        return result;
    }

    /**
     * Checks if the domain list contains any domains, but returns `false` if only
     * the wildcard domain is specified.
     *
     * @param domainListNode Domain list node to check.
     *
     * @returns `true` if the domain list contains any domains, `false` otherwise.
     */
    private static isAnyDomainSpecified(domainListNode: DomainList): boolean {
        if (domainListNode.children.length > 0) {
            // Skip wildcard domain list (*)
            return !(domainListNode.children.length === 1 && domainListNode.children[0].value === WILDCARD);
        }

        return false;
    }

    /**
     * Checks if the structural domain items contain any meaningful domains,
     * returning `false` when only the wildcard domain (`*`) is specified.
     * Mirrors {@link CosmeticRule.isAnyDomainSpecified} for the binary path.
     *
     * @param domainItems Ordered domain items (value + exception flag).
     *
     * @returns `true` if the rule has any domain restriction other than `*`.
     */
    private static hasAnyDomainSpecified(domainItems: readonly DomainItem[]): boolean {
        if (domainItems.length > 0) {
            // Skip wildcard domain list (*)
            return !(domainItems.length === 1 && domainItems[0].value === WILDCARD);
        }

        return false;
    }

    /**
     * Creates an instance of the {@link CosmeticRule}.
     * It parses the rule and extracts the permitted/restricted domains,
     * and also the cosmetic rule's content.
     *
     * Depending on the rule type, the content might be transformed in
     * one of the helper classes, or kept as string when it's appropriate.
     *
     * @param ruleText Rule text.
     * @param filterListId ID of the filter list this rule belongs to.
     * @param ruleIndex Line start index in the source filter list; it will be used to find the original rule text
     * in the filtering log when a rule is applied. Default value is {@link RULE_INDEX_NONE} which means that
     * the rule does not have source index.
     * @param node Optional pre-parsed cosmetic rule node to avoid re-parsing.
     * @param reader Optional structural reader to materialize the rule without building an AST node.
     *   Mutually exclusive with `node`.
     *
     * @throws Error if it fails to parse the rule or if the rule is not a cosmetic rule.
     */
    constructor(
        ruleText: string,
        filterListId: number = FILTER_LIST_ID_NONE,
        ruleIndex: number = RULE_INDEX_NONE,
        node?: AnyCosmeticRule,
        reader?: CosmeticRuleDataReader,
    ) {
        if (node && reader) {
            throw new Error('`node` and `reader` are mutually exclusive; provide only one of them');
        }

        this.ruleIndex = ruleIndex;
        this.filterListId = filterListId;

        // Store rule text in the instance if the rule is not indexed in FiltersStorage.
        // When filterListId or ruleIndex is NONE, the rule text cannot be retrieved
        // from the engine and must be available via getText().
        if (filterListId === FILTER_LIST_ID_NONE || ruleIndex === RULE_INDEX_NONE) {
            this.ruleText = ruleText;
        }

        if (reader) {
            // Binary path: read fields straight from the structural data.
            this.type = reader.isScriptlet
                ? CosmeticRuleType.ScriptletInjectionRule
                : CosmeticRuleType.ElementHidingRule;
            this.allowlist = reader.exception;
            this.isScriptlet = this.type === CosmeticRuleType.ScriptletInjectionRule;

            // Only allocate the domain-item array when the rule carries domains;
            // the generic rule hits the shared empty-array constant for free.
            const domainItems: readonly DomainItem[] = reader.domainCount > 0
                ? reader.getDomains()
                : EMPTY_DOMAIN_ITEMS;

            if (this.isScriptlet) {
                const rawParams = reader.getScriptletParams();
                // Canonicalize the body so binary content matches the AST path
                // (CosmeticRuleBodyGenerator → AdgScriptletInjectionBodyGenerator).
                this.content = AdgScriptletInjectionBodyGenerator.generateFromRawParams(rawParams);

                const params = rawParams.map((param) => QuoteUtils.removeQuotesAndUnescape(param));
                this.scriptletParams = new ScriptletParams(params[0] ?? '', params.slice(1));

                const scriptletName = rawParams.length > 0 ? QuoteUtils.removeQuotes(rawParams[0]) : EMPTY_STRING;
                const validationResult = CosmeticRule.validateBinary(
                    this.type,
                    this.content,
                    scriptletName,
                    domainItems,
                );
                if (!validationResult.isValid) {
                    throw new SyntaxError(validationResult.errorMessage);
                }
                this.extendedCss = false;
            } else {
                this.content = reader.getBody();
                this.scriptletParams = new ScriptletParams();

                const validationResult = CosmeticRule.validateBinary(this.type, this.content, undefined, domainItems);
                if (!validationResult.isValid) {
                    throw new SyntaxError(validationResult.errorMessage);
                }

                const isExtendedCssSeparator = CosmeticRuleSeparatorUtils.isExtendedCssMarker(
                    reader.getSeparator() as CosmeticRuleSeparator,
                );
                this.extendedCss = isExtendedCssSeparator || validationResult.isExtendedCss;
            }

            if (CosmeticRule.hasAnyDomainSpecified(domainItems)) {
                this.domainModifier = new DomainModifier(domainItems, COMMA_DOMAIN_LIST_SEPARATOR);
            }

            this.htmlSelectorList = null;
            return;
        }

        // Use provided node or parse the rule text
        let parsedNode: AnyCosmeticRule;
        if (node) {
            parsedNode = node;
        } else {
            const parsed = CosmeticRule.PARSER.parse(ruleText, CosmeticRule.PARSER_OPTIONS);

            // The pipeline returns a rule of another category if the text is not
            // a cosmetic rule; treat that as an invalid cosmetic rule.
            if (!isAnyCosmeticRule(parsed)) {
                throw new SyntaxError(`Expected cosmetic rule but got ${parsed.category}: ${ruleText}`);
            }

            parsedNode = parsed;
        }

        this.allowlist = CosmeticRuleSeparatorUtils.isException(parsedNode.separator.value as CosmeticRuleSeparator);
        this.type = parsedNode.type;
        this.isScriptlet = parsedNode.type === CosmeticRuleType.ScriptletInjectionRule;

        this.content = CosmeticRuleBodyGenerator.generate(CosmeticRule.dropUnusedDeclarations(parsedNode));

        // Store the scriptlet parameters. They will be used later, when we initialize the scriptlet,
        // but at this point we need to store them in order to avoid double parsing
        if (parsedNode.type === CosmeticRuleType.ScriptletInjectionRule) {
            // Transform complex node into a simple array of strings.
            // `param.value` is already unquoted/unescaped; re-running quote
            // removal here would strip legitimate outer quote characters that
            // are part of the value (e.g. `'\"foo\"'` → `"foo"`, not `foo`).
            const params = parsedNode.body.children[0]?.children.map(
                (param) => (param === null ? EMPTY_STRING : param.value),
            ) ?? [];

            this.scriptletParams = new ScriptletParams(params[0] ?? '', params.slice(1));
        } else {
            this.scriptletParams = new ScriptletParams();
        }

        const validationResult = CosmeticRule.validate(parsedNode);

        // We should throw an error if the validation failed for any reason
        if (!validationResult.isValid) {
            throw new SyntaxError(validationResult.errorMessage);
        }

        // Check if the rule is ExtendedCss
        const isExtendedCssSeparator = CosmeticRuleSeparatorUtils.isExtendedCssMarker(
            parsedNode.separator.value as CosmeticRuleSeparator,
        );

        this.extendedCss = isExtendedCssSeparator || validationResult.isExtendedCss;

        // Process cosmetic rule modifiers
        const processedModifiers = CosmeticRule.processModifiers(parsedNode);

        if (processedModifiers) {
            if (processedModifiers.domainModifier) {
                this.domainModifier = processedModifiers.domainModifier;
            }

            if (processedModifiers.pathModifier) {
                this.pathModifier = processedModifiers.pathModifier;
            }

            if (processedModifiers.urlModifier) {
                this.urlModifier = processedModifiers.urlModifier;
            }
        }

        // Process domain list, if at least one domain is specified
        const { domains: domainListNode } = parsedNode;

        if (CosmeticRule.isAnyDomainSpecified(domainListNode)) {
            this.domainModifier = new DomainModifier(domainListNode, COMMA_DOMAIN_LIST_SEPARATOR);
        }

        // Process HTML filtering rule selector list
        this.htmlSelectorList = CosmeticRule.processHtmlSelectorList(parsedNode);
    }

    /**
     * Builds a CosmeticRule directly from the structural reader (no AST).
     *
     * Only supports the high-volume, fully-structural kinds: element hiding and
     * ADG scriptlet rules. Callers must route other cosmetic kinds through the
     * AST path.
     *
     * @param reader Cosmetic structural reader bound to a populated ctx.
     * @param ruleText Original rule text (for errors / getText).
     * @param filterListId Filter list id.
     * @param ruleIndex Rule index.
     *
     * @returns A fully initialized CosmeticRule.
     *
     * @throws Error if the reader represents a cosmetic kind that the binary
     *   path cannot materialize.
     */
    public static createFromReader(
        reader: CosmeticRuleDataReader,
        ruleText: string,
        filterListId: number = FILTER_LIST_ID_NONE,
        ruleIndex: number = RULE_INDEX_NONE,
    ): CosmeticRule {
        if (!CosmeticRule.supportsBinaryPath(reader)) {
            throw new Error('Cosmetic reader kind is not supported by the binary path; route it through the AST path');
        }

        return new CosmeticRule(ruleText, filterListId, ruleIndex, undefined, reader);
    }

    /**
     * Whether the structural reader can be materialized via the binary path.
     *
     * The binary path only covers the high-volume, fully-structural cosmetic
     * kinds: element hiding (all four separators) and ADG scriptlet. Everything
     * else (uBO scriptlet, ABP snippet, JS/CSS injection, HTML filtering, and
     * any `[$...]`/uBO modifiers) must be routed through the AST path.
     *
     * @param reader Cosmetic structural reader bound to a populated ctx.
     *
     * @returns True when the rule can be built without an AST node.
     */
    public static supportsBinaryPath(reader: CosmeticRuleDataReader): boolean {
        if (reader.hasModifiers) {
            return false;
        }

        // Element hiding (##, #@#, #?#, #@?#).
        if (reader.separatorKind === CosmeticRuleSeparatorKind.ElementHiding && !reader.isScriptlet) {
            return true;
        }

        // ADG scriptlet (#%#//scriptlet(...)).
        return reader.separatorKind === CosmeticRuleSeparatorKind.AdgJs && reader.isScriptlet;
    }

    /**
     * Validates a cosmetic rule materialized from structural data, mirroring the
     * string-based validation branches of {@link CosmeticRule.validate} for the
     * binary-supported rule kinds.
     *
     * @param type Cosmetic rule type.
     * @param content Rule content (selector list or scriptlet body).
     * @param scriptletName Optional scriptlet name (for scriptlet rules).
     * @param domainItems Structural domain items (for the common domain check).
     *
     * @returns Validation result {@link ValidationResult}.
     */
    private static validateBinary(
        type: CosmeticRuleType,
        content: string,
        scriptletName?: string,
        domainItems?: readonly DomainItem[],
    ): ValidationResult {
        const result: ValidationResult = {
            isValid: true,
            isExtendedCss: false,
        };

        try {
            // Common validation: every cosmetic rule has a domain list.
            if (domainItems && domainItems.length > 0) {
                // Iterate over the domain list and check every domain.
                for (const { value: domain } of domainItems) {
                    // Skip validation for regex domain patterns.
                    if (
                        !RegExpUtils.isRegexPattern(domain)
                        && !DomainUtils.isValidDomainOrHostname(domain)
                    ) {
                        throw new Error(`'${domain}' is not a valid domain name or regexp pattern`);
                    }
                }
            }

            switch (type) {
                case CosmeticRuleType.ElementHidingRule: {
                    const selectorListValidationResult = validateSelectorList(content);

                    if (!selectorListValidationResult.isValid) {
                        throw new Error(selectorListValidationResult.errorMessage);
                    }

                    result.isExtendedCss = selectorListValidationResult.isExtendedCss;
                    break;
                }

                case CosmeticRuleType.ScriptletInjectionRule: {
                    const name = scriptletName ?? EMPTY_STRING;

                    // Special case: scriptlet name is empty, e.g. '#%#//scriptlet()'
                    if (name.length === 0) {
                        break;
                    }

                    if (!isValidScriptletName(name)) {
                        throw new Error(`'${name}' is not a known scriptlet name`);
                    }
                    break;
                }

                default:
                    break;
            }
        } catch (error: unknown) {
            result.isValid = false;
            result.errorMessage = getErrorMessage(error);
        }

        return result;
    }

    /**
     * Match returns true if this rule can be used on the specified request.
     *
     * @param request Request to check.
     *
     * @returns True if the rule matches the request, false otherwise.
     */
    public match(request: Request): boolean {
        if (!this.domainModifier
            && !this.pathModifier
            && !this.urlModifier
        ) {
            return true;
        }

        if (this.urlModifier) {
            return this.urlModifier.matchPattern(request, false);
        }

        if (this.domainModifier) {
            if (!this.domainModifier.matchDomain(request.hostname)) {
                return false;
            }
        }

        if (this.pathModifier) {
            const path = getRelativeUrl(request.urlLowercase);
            if (path) {
                return this.pathModifier.matchPathPattern(path);
            }

            return false;
        }

        return true;
    }

    /**
     * Returns the scriptlet's data consisting of the scriptlet function and its arguments.
     * This method is supposed to be used in the manifest V3 extension.
     *
     * @returns The scriptlet data or null if not available.
     */
    public getScriptletData(): ScriptletData | null {
        if (this.scriptletData) {
            return this.scriptletData;
        }

        this.initScript();

        return this.scriptletData;
    }

    /**
     * Updates this.scriptData and this.scriptletData when it is necessary in a lazy way.
     *
     * @param options Initialization options for the script.
     */
    public initScript(options: InitScriptParams = {}) {
        const { debug = false, frameUrl } = options;
        const ruleContent = this.getContent();
        if (!this.isScriptlet) {
            this.scriptData = {
                code: ruleContent,
            };
            return;
        }

        // A scriptlet without a name can only be an allowlist scriptlet
        // https://github.com/AdguardTeam/Scriptlets/issues/377
        // or it is considered invalid if the scriptlet was invalid.
        // This does not require finding scriptData and scriptletData.
        if (!this.scriptletParams?.name) {
            return;
        }

        const params: Source = {
            args: this.scriptletParams.args,
            engine: config.engine || EMPTY_STRING,
            name: this.scriptletParams.name,
            verbose: debug,
            domainName: frameUrl,
            version: config.version || EMPTY_STRING,
        };

        this.scriptData = {
            code: scriptlets.invoke(params) ?? null,
            debug,
            frameUrl,
        };

        this.scriptletData = {
            func: scriptlets.getScriptletFunction(params.name),
            params,
        };
    }
}
