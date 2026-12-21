import {
    CosmeticRuleSeparator,
    CosmeticRuleType,
    type CssInjectionRule,
    type ElementHidingRule,
    RuleCategory,
    RuleParserPipeline,
} from '../../src';

/**
 * Located source fields used by the stress generator.
 */
interface LocatedSourceNode {
    /**
     * Source start offset.
     */
    start?: number;

    /**
     * Source end offset.
     */
    end?: number;
}

/**
 * Generates cosmetic inputs that exercise released conversion branches.
 */
export class ConversionStressGenerator {
    /**
     * Rewrites element-hiding and CSS-injection rules into deterministic variants.
     *
     * @param lines Source corpus lines.
     *
     * @returns Unique conversion-stress inputs in source order.
     */
    public static generate(lines: readonly string[]): string[] {
        const parser = new RuleParserPipeline();
        const output = new Set<string>();
        for (const line of lines) {
            try {
                const node = parser.parse(line, { isLocIncluded: true });
                if (node.category !== RuleCategory.Cosmetic
                    || (node.type !== CosmeticRuleType.ElementHidingRule
                        && node.type !== CosmeticRuleType.CssInjectionRule)) {
                    continue;
                }
                for (const variant of ConversionStressGenerator.variants(line, node)) {
                    output.add(variant);
                }
            } catch {
                // Invalid source lines belong to the parser corpus, not this cosmetic conversion corpus.
            }
        }
        return [...output];
    }

    /**
     * Generates all variants for one cosmetic AST.
     *
     * @param line Original rule.
     * @param node Element-hiding or CSS-injection AST.
     *
     * @returns Conversion-stress variants.
     */
    private static variants(
        line: string,
        node: ElementHidingRule | CssInjectionRule,
    ): string[] {
        const separatorStart = node.separator.start ?? line.length;
        const prefix = line.slice(0, separatorStart);
        const selector = 'value' in node.body.selectorList
            ? node.body.selectorList.value
            : ConversionStressGenerator.source(line, node.body.selectorList);
        const declarations = node.type === CosmeticRuleType.CssInjectionRule && node.body.declarationList
            ? ConversionStressGenerator.source(line, node.body.declarationList)
            : 'color: red';
        const uboSeparator = node.exception
            ? CosmeticRuleSeparator.ElementHidingException
            : CosmeticRuleSeparator.ElementHiding;
        const adgHtmlSeparator = node.exception
            ? CosmeticRuleSeparator.AdgHtmlFilteringException
            : CosmeticRuleSeparator.AdgHtmlFiltering;
        const pathDomain = node.domains.children.find((domain) => !domain.exception
            && domain.value !== '*'
            && !domain.value.startsWith('/'));
        let pathPrefix: string | null = null;
        if (node.domains.children.length === 0) {
            pathPrefix = `${prefix}example.com/path`;
        } else if (pathDomain && typeof pathDomain.end === 'number') {
            pathPrefix = `${line.slice(0, pathDomain.end)}/path${line.slice(pathDomain.end, separatorStart)}`;
        }
        const hasAdgModifierPrefix = node.modifiers !== undefined
            && typeof node.modifiers.start === 'number'
            && typeof node.separator.start === 'number'
            && node.modifiers.start < node.separator.start;
        const hasActionPseudoClass = ConversionStressGenerator.hasActionPseudoClass(selector);
        const canAppendSelector = !hasAdgModifierPrefix && !hasActionPseudoClass;
        const canUsePath = pathPrefix !== null
            && selector.trim() !== ''
            && !ConversionStressGenerator.hasNestedActionPseudoClass(selector);
        return [
            ...(canAppendSelector ? [
                `${prefix}${uboSeparator}${selector}:style(${declarations})`,
                `${prefix}${uboSeparator}${selector}:remove()`,
                `${prefix}${uboSeparator}${selector}:matches-media(min-width: 1024px):style(${declarations})`,
                `${prefix}${uboSeparator}${selector}:matches-path(/path)`,
            ] : []),
            ...(hasActionPseudoClass ? [] : [
                `${prefix}${uboSeparator}${selector}:has-text(example)`,
                `${prefix}${uboSeparator}${selector}[-ext-has=".sponsor"]`,
            ]),
            ...(canUsePath ? [`${pathPrefix}${uboSeparator}${selector}`] : []),
            `${prefix}${uboSeparator}^div:has-text(example)`,
            `${prefix}${adgHtmlSeparator}div[tag-content="example"]`,
        ];
    }

    /**
     * Checks whether a selector contains an action pseudo-class.
     *
     * @param selector Cosmetic selector.
     *
     * @returns Whether an action pseudo-class is present.
     */
    private static hasActionPseudoClass(selector: string): boolean {
        return selector.includes(':style(') || selector.includes(':remove(');
    }

    /**
     * Checks whether an action pseudo-class is nested in another pseudo-class.
     *
     * @param selector Cosmetic selector.
     *
     * @returns Whether an action pseudo-class is nested.
     */
    private static hasNestedActionPseudoClass(selector: string): boolean {
        const pattern = /:(?:style|remove)\(/gu;
        for (const match of selector.matchAll(pattern)) {
            if (ConversionStressGenerator.parenthesisDepth(selector, match.index ?? 0) > 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * Counts unclosed parentheses before a position in a CSS selector.
     *
     * @param value CSS selector text.
     * @param end Exclusive scan end offset.
     *
     * @returns Open parenthesis depth.
     */
    private static parenthesisDepth(value: string, end: number): number {
        let depth = 0;
        let quote: string | null = null;
        for (let index = 0; index < end; index += 1) {
            const character = value[index];
            if (character === '\\') {
                index += 1;
            } else if (quote !== null) {
                if (character === quote) {
                    quote = null;
                }
            } else if (character === '"' || character === "'") {
                quote = character;
            } else if (character === '(') {
                depth += 1;
            } else if (character === ')') {
                depth = Math.max(0, depth - 1);
            }
        }
        return depth;
    }

    /**
     * Reads a source node without changing its bytes.
     *
     * @param line Original rule.
     * @param node Located source node.
     *
     * @returns Raw node text.
     */
    private static source(line: string, node: LocatedSourceNode): string {
        return line.slice(node.start ?? 0, node.end ?? 0);
    }
}
