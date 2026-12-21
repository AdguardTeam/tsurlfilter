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
        const firstDomain = node.domains.children[0];
        let pathPrefix: string | null = null;
        if (firstDomain?.value.startsWith('/') !== true) {
            pathPrefix = firstDomain && typeof firstDomain.end === 'number'
                ? `${line.slice(0, firstDomain.end)}/path${line.slice(firstDomain.end, separatorStart)}`
                : 'example.com';
        }
        const hasAdgModifierPrefix = node.modifiers !== undefined
            && typeof node.modifiers.start === 'number'
            && typeof node.separator.start === 'number'
            && node.modifiers.start < node.separator.start;
        const hasActionPseudoClass = selector.includes(':style(') || selector.includes(':remove()');
        const canAppendSelector = !hasAdgModifierPrefix && !hasActionPseudoClass;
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
            ...(pathPrefix === null || selector.trim() === ''
                ? []
                : [`${pathPrefix}${uboSeparator}${selector}`]),
            `${prefix}${uboSeparator}^div:has-text(example)`,
            `${prefix}${adgHtmlSeparator}div[tag-content="example"]`,
        ];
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
