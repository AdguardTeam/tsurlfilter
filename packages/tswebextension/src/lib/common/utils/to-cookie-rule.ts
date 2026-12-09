import { type NetworkRule, NetworkRuleOption } from '@adguard/tsurlfilter';

import { type CookieRule } from '../content-script/cookie-controller';

/**
 * Converts a matched network rule to the cookie rule DTO applied by the
 * content-script cookie controller.
 *
 * The mapping is shared by the MV2 and MV3 cookie-rules message handlers.
 *
 * @param rule Network rule to convert.
 *
 * @returns Cookie rule DTO.
 */
export function toCookieRule(rule: NetworkRule): CookieRule {
    return {
        ruleIndex: rule.getIndex(),
        match: rule.getAdvancedModifierValue(),
        isThirdParty: rule.isOptionEnabled(NetworkRuleOption.ThirdParty),
        filterId: rule.getFilterListId(),
        isAllowlist: rule.isAllowlist(),
        isImportant: rule.isOptionEnabled(NetworkRuleOption.Important),
        isDocumentLevel: rule.isDocumentLevelAllowlistRule(),
        advancedModifier: rule.getAdvancedModifierValue(),
    };
}
