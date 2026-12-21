import { type NetworkRuleParts } from '../../filterlist/rule-parts';
import { type RuleStorage } from '../../filterlist/rule-storage';
import { DomainModifier, PIPE_SEPARATOR } from '../../modifiers/domain-modifier';
import { type Request } from '../../request';
import { type NetworkRule } from '../../rules/network-rule';
import { fastHash } from '../../utils/string-utils';

import { type ILookupTable } from './lookup-table';

/**
 * Reads the raw `$domain` value with `DomainModifier`, i.e. with the same
 * parse-and-normalize path the rule itself goes through. There is no second
 * reader of the list: `|` inside a regexp literal stays in the pattern, escaped
 * separators are resolved, values are trimmed and plain domain names are
 * lowercased, so the table is filed under the keys a request produces.
 *
 * A value the parser rejects (`$domain=|host`, which `NetworkRule` refuses too)
 * is not filed at all: the raw split would keep the rule in the table under
 * keys its pattern can never match, i.e. hide a dead rule instead of letting it
 * go to the sequence scan.
 *
 * @param text Raw `$domain` value.
 *
 * @returns Parsed modifier, or null when the value is unusable.
 */
const parseDomains = (text: string): DomainModifier | null => {
    try {
        return new DomainModifier(text, PIPE_SEPARATOR);
    } catch {
        return null;
    }
};

/**
 * Domain lookup table.
 */
// TODO: This lookup table has a lot of common code with HostnameLookupTable,
// probably we can extract common code into a base class
export class DomainsLookupTable implements ILookupTable {
    /**
     * Count of rules added to this lookup table.
     */
    private rulesCount = 0;

    /**
     * Domain lookup table. Key is the domain name hash.
     * Value is an array of rule indexes in the storage.
     */
    private readonly domainsLookupTable = new Map<number, number[]>();

    /**
     * Storage for the network filtering rules.
     */
    private readonly ruleStorage: RuleStorage;

    /**
     * Creates a new instance.
     *
     * @param storage Rules storage. We store "rule indexes" in the lookup table which
     * can be used to retrieve the full rules from the storage.
     */
    constructor(storage: RuleStorage) {
        this.ruleStorage = storage;
    }

    /** @inheritdoc */
    public addRule(ruleParts: NetworkRuleParts, storageIdx: number): boolean {
        if (ruleParts.domainsStart === undefined || ruleParts.domainsEnd === undefined) {
            return false;
        }

        const modifier = parseDomains(ruleParts.text.slice(ruleParts.domainsStart, ruleParts.domainsEnd));
        const permitted = modifier?.getPermittedDomains() ?? [];
        const domains = [
            ...permitted,
            ...(modifier?.getRestrictedDomains() ?? []).map((domain) => `~${domain}`),
        ];

        if (!DomainsLookupTable.accepts(domains)) {
            return false;
        }

        // Use the same compiled hostnames as matching, including IDNA mappings
        // that depend on the original Unicode spelling.
        const filteredDomains = modifier?.getMatchingPermittedDomains() ?? [];
        const converted = filteredDomains.some((domain, index) => domain !== permitted[index]);

        // Equivalent Unicode spellings must not apply the same CSP rule twice.
        const keys = converted && filteredDomains.length > 1 ? new Set(filteredDomains) : filteredDomains;
        keys.forEach((domain) => {
            const hash = fastHash(domain);
            let rulesIndexes = this.domainsLookupTable.get(hash);
            if (!rulesIndexes) {
                rulesIndexes = [];
                this.domainsLookupTable.set(hash, rulesIndexes);
            }
            rulesIndexes.push(storageIdx);
        });

        this.rulesCount += 1;
        return true;
    }

    /**
     * Checks whether the table accepts the rule's `$domain` list. Single
     * source of the decision: `addRule()` and the public rule inspection both
     * use it.
     *
     * @param domains Domains as written in the rule: restricted ones keep the
     * `~` prefix.
     *
     * @returns True when the engine keeps the rule in this table.
     */
    public static accepts(domains: readonly string[]): boolean {
        let hasPermitted = false;

        for (const domain of domains) {
            if (DomainModifier.isWildcardOrRegexDomain(domain)) {
                return false;
            }

            if (!domain.startsWith('~')) {
                hasPermitted = true;
            }
        }

        return hasPermitted;
    }

    /** @inheritdoc */
    public getRulesCount(): number {
        return this.rulesCount;
    }

    /** @inheritdoc */
    public matchAll(request: Request): NetworkRule[] {
        const result: NetworkRule[] = [];

        if (!request.sourceHostname) {
            return result;
        }

        const target = request.idn?.subdomains ?? request.subdomains;
        const source = request.idn?.sourceSubdomains ?? request.sourceSubdomains;
        const sameHost = (request.idn?.hostname ?? request.hostname)
            === (request.idn?.sourceHostname ?? request.sourceHostname);
        const length = sameHost ? target.length : target.length + source.length;
        for (let i = 0; i < length; i += 1) {
            const domain = i < target.length ? target[i] : source[i - target.length];
            const hash = fastHash(domain);
            const rulesIndexes = this.domainsLookupTable.get(hash);
            if (!rulesIndexes) {
                continue;
            }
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

                if (rule && rule.match(request)) {
                    result.push(rule);
                }
            }
        }

        return result;
    }
}
