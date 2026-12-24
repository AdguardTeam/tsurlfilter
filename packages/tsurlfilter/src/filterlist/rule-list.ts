import { type RuleScanner } from './scanner/rule-scanner';
import { type ScannerType } from './scanner/scanner-type';

/**
 * List identifier max value.
 * We use "number" type for storage indexes, so we have some limits for list
 * identifiers.
 * We use line number for rule index, so if we save 11 ranks for rules, then we
 * have 6 ranks left for list ids. Check RuleStorageScanner class for more info.
 */
export const LIST_ID_MAX_VALUE = 10 ** 6;

/**
 * No list id.
 */
export const NO_LIST_ID = -1;

/**
 * RuleList represents a set of filtering rules.
 */
export interface IRuleList {
    /**
     * Whether to ignore unsafe rules or not.
     */
    readonly ignoreUnsafe: boolean;

    /**
     * Returns the rule list identifier.
     */
    getId(): number;

    /**
     * Creates a new scanner that reads the list contents.
     */
    newScanner(scannerType: ScannerType): RuleScanner;

    /**
     * Finds the text of a line by its index. It does not check whether the line
     * is a valid rule.
     *
     * @param ruleIdx Rule index. It has to be the start of a line.
     *
     * @returns Text of the line, or `null` if it is empty or has only white
     * space, or if the index is outside of the list.
     */
    retrieveRuleText(ruleIdx: number): string | null;
}
