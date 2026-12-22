import { pathToFileURL } from 'node:url';

import type { ParseOptions } from '../../src/ast-builder/options';
import {
    type AnyCosmeticRule,
    type AnyRule,
    CommentRuleType,
    CosmeticRuleType,
    type NetworkRule,
    NetworkRuleType,
    RuleCategory,
    type ScriptletInjectionRule,
    ValueKind,
} from '../../src/nodes';
import { SYNTAX_ABP, SYNTAX_ADG, SYNTAX_UBO } from '../../src/utils/syntax-flags';

import { BenchmarkFamily, ConsensusClassifier, type FamilyClassification } from './families';

// eslint-disable-next-line max-len -- The AST pseudo-class grammar is clearer as one expression.
const EXTENDED_PSEUDO = /:(?:has|has-text|contains|-abp-has|-abp-contains|-abp-properties|xpath|upward|nth-ancestor|matches-css(?:-before|-after)?|matches-attr|matches-property|matches-path|matches-media|min-text-length|watch-attr|if|if-not|others|remove-attr|remove-class)\(/;
const DOMAIN_MODIFIERS = ['domain', 'from', 'to', 'denyallow'];

/**
 * Parser boundary implemented by the built RuleParserPipeline.
 */
export interface FamilyParser {
    /**
     * Parses one source line.
     *
     * @param source Source line.
     * @param options Parser options.
     *
     * @returns Parsed rule.
     */
    parse(source: string, options?: ParseOptions): AnyRule;
}

/**
 * Built parser constructor shape used by the native dynamic import.
 */
interface FamilyParserConstructor {
    /**
     * Creates a reusable parser.
     *
     * @returns Reusable parser.
     */
    new(): FamilyParser;
}

/**
 * AGTree AST-based classifier used during manifest generation.
 */
export class AgTreeFamilyClassifier {
    /**
     * Shared parser options for all source lines.
     */
    private static readonly options: ParseOptions = {
        isLocIncluded: false,
        parseAbpSpecificRules: true,
        parseUboSpecificRules: true,
        parseHostRules: true,
        parseHtmlFilteringRuleBodies: false,
    };

    /**
     * Reusable built parser.
     */
    private readonly parser: FamilyParser;

    /**
     * Creates an AST classifier over a reusable parser.
     *
     * @param parser Built parser instance.
     */
    constructor(parser: FamilyParser) {
        this.parser = parser;
    }

    /**
     * Imports the built package without loading TypeScript parser sources.
     *
     * @param distPath Absolute built entry path.
     *
     * @returns Built AST classifier.
     */
    public static async fromDist(distPath: string): Promise<AgTreeFamilyClassifier> {
        const module = await import(pathToFileURL(distPath).href) as {
            RuleParserPipeline: FamilyParserConstructor;
        };
        return new AgTreeFamilyClassifier(new module.RuleParserPipeline());
    }

    /**
     * Classifies one source line from its AST.
     *
     * @param text Source line without a line terminator.
     *
     * @returns Candidate family and overlays.
     */
    public classify(text: string): FamilyClassification {
        const overlays = AgTreeFamilyClassifier.commonOverlays(text);
        let node: AnyRule;
        try {
            node = this.parser.parse(text, AgTreeFamilyClassifier.options);
        } catch {
            return AgTreeFamilyClassifier.result(BenchmarkFamily.Invalid, overlays);
        }
        if (node.category === RuleCategory.Empty) {
            return AgTreeFamilyClassifier.result(BenchmarkFamily.Empty, overlays);
        }
        if (node.category === RuleCategory.Invalid || node.category === RuleCategory.Raw) {
            return AgTreeFamilyClassifier.result(BenchmarkFamily.Invalid, overlays);
        }
        if (node.category === RuleCategory.Comment) {
            const families: Partial<Record<CommentRuleType, BenchmarkFamily>> = {
                [CommentRuleType.CommentRule]: BenchmarkFamily.Comment,
                [CommentRuleType.MetadataCommentRule]: BenchmarkFamily.Metadata,
                [CommentRuleType.ConfigCommentRule]: BenchmarkFamily.ConfigComment,
                [CommentRuleType.HintCommentRule]: BenchmarkFamily.Hint,
                [CommentRuleType.PreProcessorCommentRule]: BenchmarkFamily.Preprocessor,
                [CommentRuleType.AgentCommentRule]: BenchmarkFamily.Agent,
            };
            return AgTreeFamilyClassifier.result(families[node.type] ?? BenchmarkFamily.Invalid, overlays);
        }
        if (node.category === RuleCategory.Network) {
            if (node.type === NetworkRuleType.HostRule) {
                return AgTreeFamilyClassifier.result(BenchmarkFamily.NetworkHost, overlays);
            }
            return AgTreeFamilyClassifier.classifyNetwork(node, text, overlays);
        }
        return AgTreeFamilyClassifier.classifyCosmetic(node, text, overlays);
    }

    /**
     * Creates a result with its coarse family.
     *
     * @param family Primary family.
     * @param overlays Candidate overlays.
     *
     * @returns Complete classification.
     */
    private static result(family: BenchmarkFamily, overlays: BenchmarkFamily[]): FamilyClassification {
        return { coarse: ConsensusClassifier.coarseOf(family), family, overlays };
    }

    /**
     * Computes common overlays from the exact source text.
     *
     * @param text Source text.
     *
     * @returns Common overlays.
     */
    private static commonOverlays(text: string): BenchmarkFamily[] {
        const overlays: BenchmarkFamily[] = [];
        if (text.length >= 512) {
            overlays.push(BenchmarkFamily.Long512);
        }
        if (text.length >= 4096) {
            overlays.push(BenchmarkFamily.Long4096);
        }
        if (Array.from(text).some((character) => character.charCodeAt(0) > 0x7F)) {
            overlays.push(BenchmarkFamily.NonAscii);
        }
        return overlays;
    }

    /**
     * Classifies a network AST and its modifiers.
     *
     * @param node Network AST.
     * @param text Source text.
     * @param overlays Common overlays.
     *
     * @returns Candidate family and overlays.
     */
    private static classifyNetwork(
        node: NetworkRule,
        text: string,
        overlays: BenchmarkFamily[],
    ): FamilyClassification {
        const modifiers = node.modifiers?.children ?? [];
        for (const modifier of modifiers) {
            const name = modifier.name.value;
            const value = modifier.value?.value;
            if (DOMAIN_MODIFIERS.includes(name) && typeof value === 'string') {
                if (value.split('|').length >= 10) {
                    overlays.push(BenchmarkFamily.NetworkDomains10);
                }
                if (/(?:^|\|)~?\//.test(value)) {
                    overlays.push(BenchmarkFamily.NetworkRegexDomain);
                }
            } else if (modifier.value?.kind === ValueKind.Regex
                || (typeof value === 'string' && value.startsWith('/'))) {
                overlays.push(BenchmarkFamily.NetworkRegexValue);
            }
            if (['redirect', 'redirect-rule', 'rewrite'].includes(name)) {
                overlays.push(BenchmarkFamily.NetworkRedirect);
            }
            if (name === 'csp') {
                overlays.push(BenchmarkFamily.NetworkCsp);
            }
            if (['removeparam', 'queryprune'].includes(name)) {
                overlays.push(BenchmarkFamily.NetworkRemoveparam);
            }
            if (name === 'replace') {
                overlays.push(BenchmarkFamily.NetworkReplace);
            }
        }
        const dollar = text.lastIndexOf('$');
        if (dollar > 0 && /\\[,$]/.test(text.slice(dollar))) {
            overlays.push(BenchmarkFamily.NetworkEscapedDelimiter);
        }
        let family: BenchmarkFamily;
        if (node.pattern.kind === ValueKind.Regex) {
            family = BenchmarkFamily.NetworkRegex;
        } else if (node.exception) {
            family = BenchmarkFamily.NetworkException;
        } else if (modifiers.length === 0) {
            family = BenchmarkFamily.NetworkPlain;
        } else if (modifiers.length === 1) {
            family = BenchmarkFamily.NetworkModifier1;
        } else if (modifiers.length <= 3) {
            family = BenchmarkFamily.NetworkModifier2To3;
        } else {
            family = BenchmarkFamily.NetworkModifier4Plus;
        }
        return AgTreeFamilyClassifier.result(family, overlays);
    }

    /**
     * Classifies cosmetic and scriptlet AST nodes.
     *
     * @param node Cosmetic AST.
     * @param text Source text.
     * @param overlays Common overlays.
     *
     * @returns Candidate family and overlays.
     */
    private static classifyCosmetic(
        node: AnyCosmeticRule,
        text: string,
        overlays: BenchmarkFamily[],
    ): FamilyClassification {
        const domains = node.domains.children;
        if (domains.length >= 10) {
            overlays.push(BenchmarkFamily.CosmeticDomains10);
        }
        if (node.modifiers) {
            overlays.push(BenchmarkFamily.CosmeticModifiers);
        }
        if (node.type === CosmeticRuleType.CssInjectionRule) {
            return AgTreeFamilyClassifier.result(BenchmarkFamily.CosmeticCss, overlays);
        }
        if (node.type === CosmeticRuleType.HtmlFilteringRule) {
            return AgTreeFamilyClassifier.result(BenchmarkFamily.CosmeticHtml, overlays);
        }
        if (node.type === CosmeticRuleType.JsInjectionRule) {
            return AgTreeFamilyClassifier.result(BenchmarkFamily.CosmeticJs, overlays);
        }
        if (node.type === CosmeticRuleType.ScriptletInjectionRule) {
            AgTreeFamilyClassifier.scriptletOverlays(node, text, overlays);
            let family: BenchmarkFamily;
            if (node.exception) {
                family = BenchmarkFamily.ScriptletException;
            } else if (node.syntax === SYNTAX_ADG) {
                family = BenchmarkFamily.ScriptletAdg;
            } else if (node.syntax === SYNTAX_UBO) {
                family = BenchmarkFamily.ScriptletUbo;
            } else if (node.syntax === SYNTAX_ABP) {
                family = BenchmarkFamily.ScriptletAbp;
            } else {
                family = BenchmarkFamily.Invalid;
            }
            return AgTreeFamilyClassifier.result(family, overlays);
        }
        const selector = node.body.selectorList.value;
        if (selector.length >= 100 || (selector.match(/[ >+~]/g) ?? []).length >= 4) {
            overlays.push(BenchmarkFamily.CosmeticComplexSelector);
        }
        let family: BenchmarkFamily;
        if (node.exception) {
            family = BenchmarkFamily.CosmeticElementHidingException;
        } else if (node.separator.value.includes('?') || EXTENDED_PSEUDO.test(selector)) {
            family = BenchmarkFamily.CosmeticElementHidingExtended;
        } else {
            family = domains.length === 0
                ? BenchmarkFamily.CosmeticElementHidingGeneric
                : BenchmarkFamily.CosmeticElementHidingSpecific;
        }
        return AgTreeFamilyClassifier.result(family, overlays);
    }

    /**
     * Adds scriptlet argument overlays from the AST.
     *
     * @param node Scriptlet AST.
     * @param text Source text.
     * @param overlays Destination overlays.
     */
    private static scriptletOverlays(
        node: ScriptletInjectionRule,
        text: string,
        overlays: BenchmarkFamily[],
    ): void {
        const lists = node.body.children;
        const parameters = lists[0]?.children ?? [];
        const argumentCount = Math.max(0, parameters.length - 1);
        if (argumentCount === 0) {
            overlays.push(BenchmarkFamily.ScriptletArguments0);
        } else if (argumentCount >= 4) {
            overlays.push(BenchmarkFamily.ScriptletArguments4);
        }
        if (parameters.slice(1).some((parameter) => parameter && parameter.quoteType !== 'none')) {
            overlays.push(BenchmarkFamily.ScriptletQuoted);
        }
        if (/\\[,'"\\]/.test(text)) {
            overlays.push(BenchmarkFamily.ScriptletEscaped);
        }
        if (/trusted-/.test(parameters[0]?.value ?? '')) {
            overlays.push(BenchmarkFamily.ScriptletTrusted);
        }
    }
}
