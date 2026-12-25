import { type RuleScanner } from './scanner/rule-scanner';
import { type ScannerType } from './scanner/scanner-type';

/**
 * Limit of list identifiers. An identifier has to be less than this value.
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
