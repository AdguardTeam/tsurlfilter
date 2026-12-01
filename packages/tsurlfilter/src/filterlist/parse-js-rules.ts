import { type CosmeticRule } from '../rules/cosmetic-rule';

import { FilterList } from './filter-list';
import { FilterRuleList } from './filter-rule-list';
import { CosmeticRuleType, RuleCategory } from './rule-parts';
import { RuleStorage } from './rule-storage';
import { ScannerType } from './scanner/scanner-type';

/**
 * Parses filter list content into its JS injection rules.
 *
 * Build tooling needs the JS rule set of a filter list without compiling an
 * engine for it (e.g. the MV2 pre-built JS rule allowlist, where only the rule
 * bodies and the domain scopes matter). The rules go through the same
 * conversion and parsing the runtime uses, so the caller gets exactly the
 * objects the runtime matches with — a second parser would give a set of keys
 * that can silently diverge from the runtime keys.
 *
 * @param filterListId Filter list identifier, used as the rule's source id.
 * @param content Filter list content.
 *
 * @returns JS injection rules in filter list order.
 */
export const parseJsInjectionRules = (filterListId: number, content: string): CosmeticRule[] => {
    const ruleList = new FilterRuleList(filterListId, new FilterList(content, filterListId));
    const storage = new RuleStorage([ruleList]);
    const scanner = storage.createRuleStorageScanner(ScannerType.CosmeticRules);

    const rules: CosmeticRule[] = [];

    while (scanner.scan()) {
        const scanned = scanner.getRuleParts();
        const ruleParts = scanned?.ruleParts;

        if (!ruleParts || ruleParts.category !== RuleCategory.Cosmetic) {
            continue;
        }

        if (ruleParts.type !== CosmeticRuleType.JsInjectionRule) {
            continue;
        }

        const rule = storage.retrieveCosmeticRule(scanned.index);

        if (rule) {
            rules.push(rule);
        }
    }

    return rules;
};
