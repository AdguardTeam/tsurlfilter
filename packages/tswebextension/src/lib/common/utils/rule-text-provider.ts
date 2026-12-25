import { type CosmeticRule, type NetworkRule, RULE_INDEX_NONE } from '@adguard/tsurlfilter';

/**
 * Rule text provider interface for retrieving rule texts from the engine.
 */
export interface RuleTextProvider {
    /**
     * Retrieves a rule text by its filter list identifier and rule index. It is the text after the conversion of the
     * rule. A rule that was not converted keeps the white space around it. It is not checked whether the line is a
     * valid rule.
     *
     * @param filterId Filter list identifier.
     * @param ruleIndex Rule index. It has to be the start of a line.
     *
     * @returns Text of the line, or `null` if the engine is not started, if there is no such list, if the line is
     * empty or has only white space, or if the index is outside of the list.
     */
    retrieveRuleText(filterId: number, ruleIndex: number): string | null;

    /**
     * Retrieves the original rule text by its filter list identifier and rule index.
     *
     * @param filterId Filter list identifier.
     * @param ruleIndex Rule index. It has to be the start of a line.
     *
     * @returns Text before the conversion, or `null` if the engine is not started, if there is no such rule, or if it
     * was not converted.
     */
    retrieveOriginalRuleText(filterId: number, ruleIndex: number): string | null;
}

/**
 * Result of rule text extraction.
 */
export interface RuleInfoText {
    /**
     * Applied (converted to AdGuard syntax) rule text.
     */
    appliedRuleText: string;

    /**
     * Original rule text as it appears in the filter list.
     */
    originalRuleText: string | null;
}

/**
 * Gets rule texts by filterId and ruleIndex using the provided RuleTextProvider.
 * This is used when you only have the rule identifiers (e.g., from CSS content markers)
 * and need to retrieve the full rule texts from the engine.
 *
 * @param filterId - Filter list identifier.
 * @param ruleIndex - Rule index.
 * @param provider - The provider that implements retrieveRuleText and retrieveOriginalRuleText.
 *
 * @returns Object containing appliedRuleText (non-null string with fallback) and originalRuleText (nullable).
 */
export function getRuleTextsByIndex(
    filterId: number,
    ruleIndex: number,
    provider: RuleTextProvider,
): RuleInfoText {
    // For negative indices (shouldn't happen during normal operation)
    if (ruleIndex < 0) {
        return {
            appliedRuleText: `<could not get rule text> (${filterId}:${ruleIndex})`,
            originalRuleText: null,
        };
    }

    const appliedRuleText = provider.retrieveRuleText(filterId, ruleIndex);
    const originalRuleText = provider.retrieveOriginalRuleText(filterId, ruleIndex);

    return {
        // fallback should never happen during normal operation
        appliedRuleText: appliedRuleText ?? `<rule text is not specified> (${filterId}:${ruleIndex})`,
        originalRuleText,
    };
}

/**
 * Gets rule texts from a rule using the provided RuleTextProvider.
 *
 * Handles both dynamic rules (index -1) and indexed rules.
 *
 * @param rule - The rule to extract texts from.
 * @param provider - The provider that implements retrieveRuleText and retrieveOriginalRuleText.
 *
 * @returns Object containing appliedRuleText (non-null string, empty if not found) and originalRuleText (nullable).
 */
export function getRuleTexts(
    rule: NetworkRule | CosmeticRule,
    provider: RuleTextProvider,
): RuleInfoText {
    if (!rule) {
        // should never happen during normal operation
        return {
            appliedRuleText: '<rule is not specified>',
            originalRuleText: null,
        };
    }

    const filterId = rule.getFilterListId();
    const ruleIndex = rule.getIndex();

    // For dynamic rules (index -1), use getText() directly
    if (ruleIndex === RULE_INDEX_NONE) {
        const appliedRuleText = rule.getText();

        return {
            // fallback should never happen during normal operation
            appliedRuleText: appliedRuleText ?? `<dynamic rule text is not specified> (${filterId}:${ruleIndex})`,
            originalRuleText: null,
        };
    }

    // For indexed rules, retrieve from provider
    const appliedRuleText = provider.retrieveRuleText(filterId, ruleIndex);
    const originalRuleText = provider.retrieveOriginalRuleText(filterId, ruleIndex);

    return {
        // fallback should never happen during normal operation
        appliedRuleText: appliedRuleText ?? `<rule text is not specified> (${filterId}:${ruleIndex})`,
        originalRuleText,
    };
}
