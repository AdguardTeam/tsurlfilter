import { getErrorMessage } from '@adguard/logger';

import { CosmeticRule } from '../rules/cosmetic-rule';
import { HostRule } from '../rules/host-rule';
import { NetworkRule, type WrittenRuleTextResolver } from '../rules/network-rule';
import { type IRule } from '../rules/rule';
import { RuleFactory } from '../rules/rule-factory';
import { logger } from '../utils/logger';

import { FilterRuleList } from './filter-rule-list';
import { type IRuleList } from './rule-list';
import { type RuleScanner } from './scanner/rule-scanner';
import { RuleStorageScanner } from './scanner/rule-storage-scanner';
import { type ScannerType } from './scanner/scanner-type';

/**
 * RuleStorage is an abstraction that combines several rule lists.
 * It can be scanned using RuleStorageScanner, and also it allows
 * retrieving rules by its index.
 *
 * The idea is to keep rules in a serialized format (even original format in the case of FileRuleList)
 * and create them in a lazy manner only when we really need them. When the filtering engine is
 * being initialized, we need to scan the rule lists once in order to fill up the lookup tables.
 * We use rule indexes as a unique rule identifier instead of the rule itself.
 * The rule is created (see RetrieveRule) only when there's a chance that it's needed.
 *
 * Rule index is an int64 value that actually consists of two int32 values:
 * One is the rule list identifier, and the second is the index of the rule inside of that list.
 */
export class RuleStorage {
    /**
     * Lists is an array of rules lists which can be accessed using this RuleStorage.
     */
    private readonly lists: IRuleList[];

    /**
     * Map with rule lists. Map key is the list ID.
     */
    private readonly listsMap: Map<number, IRuleList>;

    /**
     * Cache with the rules which are stored inside this cache instance.
     */
    private readonly cache: Map<number, IRule>;

    /**
     * Api for managing rule scanners for each filter list.
     */
    declare private scanner: RuleStorageScanner;

    /**
     * Constructor.
     *
     * @param lists Rule lists array.
     *
     * @throws Error on duplicate lists.
     */
    constructor(lists: IRuleList[]) {
        this.lists = lists;
        this.listsMap = new Map<number, IRuleList>();
        this.cache = new Map<number, IRule>();

        this.lists.forEach((list) => {
            const filterListId = list.getId();
            if (this.listsMap.get(filterListId)) {
                throw new Error(`Duplicate list ID: ${filterListId}`);
            }

            this.listsMap.set(filterListId, list);
        });
    }

    /**
     * Retrieves a rule text by its filter list identifier and rule index. It is the text after the conversion of the
     * rule. It is not checked whether the line is a valid rule. The white space around a rule that was not converted is
     * kept by {@link FilterRuleList}, but not by `StringRuleList`.
     *
     * @param filterId Filter list identifier.
     * @param ruleIndex Rule index. It has to be the start of a line.
     *
     * @returns Text of the line, or `null` if there is no such list, if the line is empty or has only white space, or
     * if the index is outside of the list.
     */
    public retrieveRuleText(filterId: number, ruleIndex: number): string | null {
        const list = this.listsMap.get(filterId);

        if (!list) {
            return null;
        }

        return list.retrieveRuleText(ruleIndex);
    }

    /**
     * Retrieves the original rule text by its filter list identifier and rule index.
     *
     * @param filterId Filter list identifier.
     * @param ruleIndex Rule index.
     *
     * @returns Text before the conversion, or `null` if there is no such rule or it was not converted.
     */
    public retrieveOriginalRuleText(filterId: number, ruleIndex: number): string | null {
        const list = this.listsMap.get(filterId);

        if (list && list instanceof FilterRuleList) {
            return list.retrieveOriginalRuleText(ruleIndex);
        }

        return null;
    }

    /**
     * Creates a resolver of the rule text as written in the filter list.
     *
     * A `$badfilter` comparison needs the text as written, before the conversion
     * to AG syntax, and indexed rules do not keep it in memory — so it is read
     * from the filter list on demand instead of being stored on every rule.
     *
     * @returns Resolver of written rule texts.
     */
    public createWrittenTextResolver(): WrittenRuleTextResolver {
        return (rule: NetworkRule): string | null => {
            const ownText = rule.getWrittenText();

            if (ownText !== null) {
                return ownText;
            }

            const filterListId = rule.getFilterListId();
            const ruleIndex = rule.getIndex();

            return this.retrieveOriginalRuleText(filterListId, ruleIndex)
                ?? this.retrieveRuleText(filterListId, ruleIndex);
        };
    }

    /**
     * Creates a new instance of RuleStorageScanner.
     * It can be used to read and parse all the storage contents.
     *
     * @param scannerType The type of scanner to create.
     *
     * @returns Scanner instance.
     */
    public createRuleStorageScanner(scannerType: ScannerType): RuleStorageScanner {
        const scanners: RuleScanner[] = this.lists.map((list) => list.newScanner(scannerType));
        this.scanner = new RuleStorageScanner(scanners);
        return this.scanner;
    }

    /**
     * Retrieves the filter list identifier from the storage index.
     *
     * @param storageIdx Storage index of the rule.
     *
     * @returns The filter list identifier.
     */
    public getFilterListId(storageIdx: number): number {
        return this.scanner.getIds(storageIdx)[0];
    }

    /**
     * Looks for the filtering rule in this storage.
     *
     * @param storageIdx The lookup index that you can get from the rule storage scanner.
     * @param ignoreHost Whether to ignore host rules.
     * @param ignoreHtmlFilteringBodies Whether to ignore HTML filtering body rules.
     *
     * @returns The rule or null if not found or an error occurs.
     *
     * @note It returns `null` for rules that are ignored in the rule list.
     */
    public retrieveRule(
        storageIdx: number,
        ignoreHost = true,
        ignoreHtmlFilteringBodies = true,
    ): IRule | null {
        const rule = this.cache.get(storageIdx);
        if (rule) {
            return rule;
        }

        const [listId, ruleId] = this.scanner.getIds(storageIdx);

        const list = this.listsMap.get(listId);

        if (!list) {
            logger.warn(`[tsurl.RuleStorage.retrieveRule]: Failed to retrieve list ${listId}, should not happen in normal operation`);

            return null;
        }

        const ruleText = list.retrieveRuleText(ruleId);

        if (!ruleText) {
            logger.warn(`[tsurl.RuleStorage.retrieveRule]: Failed to retrieve rule ${ruleId}, should not happen in normal operation`);

            return null;
        }

        let createdRule: IRule | null = null;

        try {
            createdRule = RuleFactory.createRule(
                ruleText,
                listId,
                ruleId,
                !ignoreHost,
                !ignoreHtmlFilteringBodies,
                // `$badfilter` compares rules by the text as written, so the
                // original is needed when the rule was converted to another
                // syntax. Returns `null` for rules that were not converted.
                this.retrieveOriginalRuleText(listId, ruleId) ?? undefined,
            );
        } catch (e) {
            logger.debug(`[tsurl.RuleStorage.retrieveRule]: error: "${getErrorMessage(e)}" in the rule: "${ruleText}"`);
        }

        if (list.ignoreUnsafe) {
            if (createdRule instanceof NetworkRule && createdRule.isUnsafe()) {
                return null;
            }

            // TODO: Add support for more rule types, if needed
        }

        if (createdRule) {
            this.cache.set(storageIdx, createdRule);
        }

        return createdRule;
    }

    /**
     * Retrieves a network rule from the storage.
     *
     * @param storageIdx Storage index of the rule.
     *
     * @returns The rule or nil in any other case (not found or error).
     */
    public retrieveNetworkRule(storageIdx: number): NetworkRule | null {
        const rule = this.retrieveRule(storageIdx);

        if (rule instanceof NetworkRule) {
            return rule;
        }

        return null;
    }

    /**
     * Retrieves a host rule from the storage.
     *
     * @param storageIdx Storage index of the rule.
     *
     * @returns The rule or nil in any other case (not found or error).
     */
    public retrieveHostRule(storageIdx: number): HostRule | null {
        const rule = this.retrieveRule(storageIdx, false);

        if (rule instanceof HostRule) {
            return rule;
        }

        return null;
    }

    /**
     * Retrieves a cosmetic rule from the storage.
     *
     * @param storageIdx Storage index of the rule.
     *
     * @returns The rule or nil in any other case (not found or error).
     */
    public retrieveCosmeticRule(storageIdx: number): CosmeticRule | null {
        const rule = this.retrieveRule(storageIdx, true, false);

        if (rule instanceof CosmeticRule) {
            return rule;
        }

        return null;
    }

    /**
     * Returns the size of the cache.
     *
     * @returns The size of the cache.
     */
    public getCacheSize(): number {
        return this.cache.size;
    }
}
