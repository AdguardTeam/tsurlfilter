import { type NetworkRuleParts } from '../../filterlist/rule-parts';
import { type RuleStorage } from '../../filterlist/rule-storage';
import { type Request } from '../../request';
import { type NetworkRule } from '../../rules/network-rule';
import { SimpleRegex } from '../../rules/simple-regex';
import { Idn } from '../../utils/idn';
import { TrieNode } from '../../utils/trie';

import { type ILookupTable } from './lookup-table';

/**
 * Look up table with underlying prefix tree.
 */
export class TrieLookupTable implements ILookupTable {
    /**
     * Count of rules added to this lookup table.
     */
    private rulesCount = 0;

    /**
     * Storage for the network filtering rules.
     */
    private readonly ruleStorage: RuleStorage;

    /**
     * Trie that stores rules' shortcuts.
     */
    private readonly trie: TrieNode;

    /**
     * Extra shortcuts only for rules that also match raw Unicode text.
     */
    private literalShortcuts?: Map<number, string>;

    /**
     * Creates a new instance of the TrieLookupTable.
     *
     * @param storage Rules storage. We store "rule indexes" in the lookup table which
     * can be used to retrieve the full rules from the storage.
     */
    constructor(storage: RuleStorage) {
        this.ruleStorage = storage;
        this.trie = new TrieNode(0);
    }

    /** @inheritdoc */
    public matchAll(request: Request): NetworkRule[] {
        const rulesIndexes = this.traverse(request);
        return this.matchRules(request, rulesIndexes);
    }

    /** @inheritdoc */
    public addRule(ruleParts: NetworkRuleParts, storageIdx: number): boolean {
        const { patternStart, patternEnd } = ruleParts;
        const written = ruleParts.text.slice(patternStart, patternEnd);
        const converted = Idn.convert(written);
        const pattern = converted?.pattern ?? written;

        const shortcut = SimpleRegex.extractShortcut(pattern);

        if (!TrieLookupTable.acceptsShortcut(shortcut)) {
            return false;
        }

        this.trie.add(shortcut, storageIdx);
        // A bare IDN can also be literal text in a raw URL path or query.
        if (converted?.unanchored) {
            const literal = SimpleRegex.extractShortcut(written);
            if (literal && literal !== shortcut) {
                this.trie.add(literal, storageIdx);
                this.literalShortcuts ??= new Map();
                this.literalShortcuts.set(storageIdx, literal);
            }
        }
        this.rulesCount += 1;
        return true;
    }

    /**
     * Checks whether the table accepts the pattern. Single source of the
     * decision: `addRule()` and the public rule inspection both use it.
     *
     * @param pattern Network rule pattern.
     *
     * @returns True when the engine keeps the rule in this table.
     */
    public static accepts(pattern: string): boolean {
        return TrieLookupTable.acceptsShortcut(SimpleRegex.extractShortcut(Idn.normalizePattern(pattern)));
    }

    /**
     * Checks whether the trie can index the shortcut.
     *
     * @param shortcut Extracted rule shortcut.
     *
     * @returns True when the engine keeps the rule in this table.
     */
    private static acceptsShortcut(shortcut: string): boolean {
        return !!shortcut
            && !TrieLookupTable.isAnyURLShortcut(shortcut)
            && shortcut.length >= SimpleRegex.MIN_SHORTCUT_LENGTH;
    }

    /** @inheritdoc */
    public getRulesCount(): number {
        return this.rulesCount;
    }

    /**
     * For specified request finds matching rules from rules indexes array.
     *
     * @param request Request to check.
     * @param rulesIndexes Array of rules indexes.
     *
     * @returns Array of matching rules.
     */
    private matchRules(request: Request, rulesIndexes: number[] | undefined): NetworkRule[] {
        if (!rulesIndexes) {
            return [];
        }

        const result: NetworkRule[] = [];

        for (let j = 0; j < rulesIndexes.length; j += 1) {
            let rule: NetworkRule | null = null;
            let shouldRemove: boolean = false;

            try {
                rule = this.ruleStorage.retrieveNetworkRule(rulesIndexes[j]);

                if (!rule) {
                    shouldRemove = true;
                }
            } catch (e) {
                shouldRemove = true;
            }

            if (shouldRemove) {
                // Fast tokenizing possibly allowed invalid rules
                // Remove the rule index from the lookup table but keep the same array reference
                rulesIndexes.splice(j, 1);
                j -= 1;
                continue;
            }

            if (rule && rule.match(request, false)) {
                // A punycode host and the written name in its path can find
                // the same rule. Keep repeated hits of a single shortcut.
                const literal = this.literalShortcuts?.get(rulesIndexes[j]);
                if (literal && result.includes(rule) && request.urlLowercase.includes(literal)
                    && request.urlLowercase.includes(rule.getShortcut())) {
                    continue;
                }
                result.push(rule);
            }
        }

        return result;
    }

    /**
     * Traverses trie.
     *
     * @param request Request to check.
     *
     * @returns Array of numbers collected from the trie nodes.
     */
    private traverse(request: Request): number[] {
        const indexes = this.trie.traverseAll(request.urlLowercase, request.urlLowercase.length);
        const url = request.idn?.urlLowercase;
        if (url) {
            // Raw requests can also match Unicode regex and wildcard shortcuts.
            // Preserve repeated occurrences within the original traversal.
            const seen = new Set(indexes);
            for (const index of this.trie.traverseAll(url, url.length)) {
                if (!seen.has(index)) {
                    indexes.push(index);
                }
            }
        }
        return indexes;
    }

    /**
     * Checks if the rule potentially matches too many URLs.
     * We'd better use another type of lookup table for this kind of rules.
     *
     * @param shortcut Shortcut to check.
     *
     * @returns True if the rule potentially matches too many URLs.
     */
    private static isAnyURLShortcut(shortcut: string): boolean {
        // The numbers are basically ("PROTO://".length + 1)
        if (shortcut.length < 6 && shortcut.indexOf('ws:') === 0) {
            return true;
        }

        if (shortcut.length < 7 && shortcut.indexOf('|ws') === 0) {
            return true;
        }

        if (shortcut.length < 9 && shortcut.indexOf('http') === 0) {
            return true;
        }

        return !!(shortcut.length < 10 && shortcut.indexOf('|http') === 0);
    }
}
