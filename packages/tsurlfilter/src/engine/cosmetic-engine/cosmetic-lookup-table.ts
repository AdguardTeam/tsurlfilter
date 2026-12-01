import { parse } from 'tldts';

import { ADG_SCRIPTLET_MASK } from '@adguard/agtree';

import { type CosmeticRuleParts, CosmeticRuleType } from '../../filterlist/rule-parts';
import { type RuleStorage } from '../../filterlist/rule-storage';
import { COMMA_SEPARATOR, DomainModifier, PIPE_SEPARATOR } from '../../modifiers/domain-modifier';
import { type Request } from '../../request';
import { type CosmeticRule } from '../../rules/cosmetic-rule';
import { SimpleRegex } from '../../rules/simple-regex';
import { fastHash } from '../../utils/string-utils';

/**
 * CosmeticLookupTable lets quickly lookup cosmetic rules for the specified hostname.
 * It is primarily used by the {@link CosmeticEngine}.
 */
export class CosmeticLookupTable {
    /**
     * Map with rules indices grouped by the permitted domains names.
     */
    private byHostname: Map<number, number[]>;

    /**
     * List of domain-specific rules that are not organized into any index structure.
     * These rules are sequentially scanned one by one.
     * Only rule indexes are stored here. Regexp rules are parsed during insertion to classify their
     * domain restrictions; wildcard-only rules are retrieved lazily during lookup.
     * Retrieved rules are cached by the rule storage.
     */
    private seqScanRuleIndexes: number[];

    /**
     * Collection of generic rules.
     * Generic rules essentially works on all websites, unless a specific exception rule is defined for them.
     */
    public genericRules: CosmeticRule[];

    /**
     * Map with allowlist rules indices. Key is the rule content.
     * Values are rule indexes.
     *
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#element-hiding-rules-exceptions}
     */
    private allowlist: Map<string, number[]>;

    /**
     * Storage for the filtering rules.
     */
    private readonly ruleStorage: RuleStorage;

    /**
     * Creates a new instance.
     *
     * @param storage Rules storage. We store "rule indexes" in the lookup table which
     * can be used to retrieve the full rules from the storage.
     */
    constructor(storage: RuleStorage) {
        this.byHostname = new Map();
        this.seqScanRuleIndexes = [];
        this.genericRules = [];
        this.allowlist = new Map();
        this.ruleStorage = storage;
    }

    /**
     * Adds rule to the allowlist map.
     *
     * @param key Can be used any string, but here we use ruleContent, scriptlet content, or scriptlet name.
     * @param storageIdx Index of the rule.
     */
    public addAllowlistRule(key: string, storageIdx: number): void {
        const existingRules = this.allowlist.get(key);
        if (!existingRules) {
            this.allowlist.set(key, [storageIdx]);
            return;
        }
        existingRules.push(storageIdx);
    }

    /**
     * Checks if the rule is a scriptlet rule.
     *
     * @param ruleParts Rule to check.
     *
     * @returns True if the rule is a scriptlet rule.
     */
    private static isScriptletRule(ruleParts: CosmeticRuleParts): boolean {
        return ruleParts.type === CosmeticRuleType.JsInjectionRule
            && ruleParts.text.startsWith(`${ADG_SCRIPTLET_MASK}(`, ruleParts.contentStart)
            && ruleParts.text.endsWith(')', ruleParts.contentEnd);
    }

    /**
     * Adds rule to the appropriate collection.
     *
     * @param ruleParts Rule to add.
     * @param storageIdx Index of the rule in the storage.
     */
    public addRule(ruleParts: CosmeticRuleParts, storageIdx: number): void {
        if (ruleParts.allowlist) {
            if (!CosmeticLookupTable.isScriptletRule(ruleParts)) {
                /*
                 * Store non-scriptlet rules by their canonical content, not by the raw
                 * text slice. The canonical content is the same value the blocking side
                 * uses in isAllowlisted(), so equivalent bodies cancel each other
                 * regardless of attribute quoting or special pseudo-class aliases.
                 * Fall back to the raw content if the rule cannot be retrieved or parsed.
                 */
                const cosmeticRule = this.ruleStorage.retrieveCosmeticRule(storageIdx);
                this.addAllowlistRule(
                    cosmeticRule?.getCanonicalContent()
                        ?? ruleParts.text.slice(ruleParts.contentStart, ruleParts.contentEnd),
                    storageIdx,
                );
                return;
            }

            /*
             * Retrieve the full CosmeticRule to reuse its already-parsed scriptletParams.
             * This avoids a second parser that could diverge from the AGTree-based parsing
             * used for blocking rules. The scriptletParams are populated from the AST during
             * CosmeticRule construction, correctly handling commas inside quoted arguments.
             */
            const cosmeticRule = this.ruleStorage.retrieveCosmeticRule(storageIdx);
            if (!cosmeticRule) {
                return;
            }

            const { scriptletParams } = cosmeticRule;

            /*
             * If only the scriptlet name is specified (no arguments), allowlist by name.
             * For example:
             * - #@%#//scriptlet('set-cookie')
             * Also, there are two special cases here:
             * - #@%#//scriptlet('')
             * - #@%#//scriptlet()
             * See https://github.com/AdguardTeam/Scriptlets/issues/377 for more details.
             */
            if (scriptletParams.args.length === 0) {
                this.addAllowlistRule(scriptletParams.name ?? '', storageIdx);
                return;
            }

            /*
             * If arguments are specified, allowlist by normalized scriptlet content.
             * For example:
             * - #@%#//scriptlet('log', 'arg')
             * Uses scriptletParams.toString() for consistent normalization
             * with the blocking rule's key (built from the AST path in CosmeticRule).
             */
            this.addAllowlistRule(scriptletParams.toString(), storageIdx);

            return;
        }

        if (ruleParts.domainsStart === undefined || ruleParts.domainsEnd === undefined) {
            const cosmeticRule = this.ruleStorage.retrieveCosmeticRule(storageIdx);
            if (cosmeticRule) {
                this.genericRules.push(cosmeticRule);
            }
            return;
        }

        const domainsText = ruleParts.text.slice(ruleParts.domainsStart, ruleParts.domainsEnd);

        // Regexp domains may contain list separators, so use the parsed rule to classify them.
        if (domainsText.includes(SimpleRegex.MASK_REGEX_RULE)) {
            const cosmeticRule = this.ruleStorage.retrieveCosmeticRule(storageIdx);
            if (cosmeticRule) {
                if (cosmeticRule.isGeneric()) {
                    this.genericRules.push(cosmeticRule);
                } else {
                    this.seqScanRuleIndexes.push(storageIdx);
                }
            }
            return;
        }

        // Classic domain lists end at the cosmetic separator; $domain values end inside the modifiers.
        const separator = ruleParts.domainsEnd === ruleParts.separatorStart ? COMMA_SEPARATOR : PIPE_SEPARATOR;
        const domains = domainsText.split(separator).map((d) => d.trim());

        if (!domains.length || domains.every((d) => d.startsWith('~'))) {
            const cosmeticRule = this.ruleStorage.retrieveCosmeticRule(storageIdx);
            if (cosmeticRule) {
                this.genericRules.push(cosmeticRule);
            }
            return;
        }

        if (domains.some(DomainModifier.isWildcardDomain)) {
            this.seqScanRuleIndexes.push(storageIdx);
            return;
        }

        for (const domain of domains) {
            const tldResult = parse(domain);
            // tldResult.domain equals to eTLD domain,
            // e.g. sub.example.uk.org would result in example.uk.org
            const parsedDomain = tldResult.domain || domain;
            const key = fastHash(parsedDomain);
            const rules: number[] = this.byHostname.get(key) || [];
            rules.push(storageIdx);
            this.byHostname.set(key, rules);
        }
    }

    /**
     * Returns all rules of this table, blocking and allowlist, regardless of
     * hostname.
     *
     * The table keeps only storage indexes for domain-scoped and allowlist
     * rules, so the rules are materialized on call. This is build tooling: the
     * matching path never needs the full rule set, and callers that only need
     * a single rule type should use the table of that type.
     *
     * @returns Cosmetic rules of every role; the order is not guaranteed.
     */
    public getAllRules(): CosmeticRule[] {
        const ruleIndexes = new Set<number>();

        for (const indexes of this.byHostname.values()) {
            for (const index of indexes) {
                ruleIndexes.add(index);
            }
        }
        for (const index of this.seqScanRuleIndexes) {
            ruleIndexes.add(index);
        }
        for (const indexes of this.allowlist.values()) {
            for (const index of indexes) {
                ruleIndexes.add(index);
            }
        }

        const rules: CosmeticRule[] = [...this.genericRules];

        for (const index of ruleIndexes) {
            const rule = this.ruleStorage.retrieveCosmeticRule(index);
            if (rule) {
                rules.push(rule);
            }
        }

        return rules;
    }

    /**
     * Finds rules by hostname.
     *
     * @param request Request to check.
     * @param ignorePath If true, the `$path` modifier condition is skipped.
     *
     * @returns Array of matching cosmetic rules.
     */
    public findByHostname(request: Request, ignorePath = false): CosmeticRule[] {
        const result: CosmeticRule[] = [];
        const { subdomains } = request;
        const checkedRuleIndexes = new Set<number>();

        for (let i = 0; i < subdomains.length; i += 1) {
            const subdomain = subdomains[i];
            const rulesIndexes = this.byHostname.get(fastHash(subdomain));

            if (!rulesIndexes || rulesIndexes.length === 0) {
                continue;
            }

            for (const ruleIndex of rulesIndexes) {
                // A stored rule may be indexed under several matching hostname buckets.
                if (checkedRuleIndexes.has(ruleIndex)) {
                    continue;
                }
                checkedRuleIndexes.add(ruleIndex);

                const rule = this.ruleStorage.retrieveRule(ruleIndex, true, false) as CosmeticRule;
                if (rule && !rule.isAllowlist() && rule.match(request, ignorePath)) {
                    result.push(rule);
                }
            }
        }

        for (const ruleIndex of this.seqScanRuleIndexes) {
            // Note: rule storage caches retrieved rules
            const rule = this.ruleStorage.retrieveCosmeticRule(ruleIndex);
            if (rule && !rule.isAllowlist() && rule.match(request, ignorePath)) {
                result.push(rule);
            }
        }

        return result;
    }

    /**
     * Checks if a scriptlet is allowlisted for a request. It looks up the scriptlet
     * by content in the allowlist map and evaluates two conditions:
     * 1. If there's a generic allowlist rule applicable to all sites.
     * 2. If there's a specific allowlist rule that matches the request.
     *
     * @param content Content of the scriptlet. Empty string '' searches for scriptlets allowlisted globally.
     * @param request Request details to match against allowlist rules.
     * @param ignoreExceptionUrlConditions If true, URL conditions of exception
     * rules (`$path`, `$url`) are ignored.
     *
     * @returns True if allowlisted by a matching rule or a generic rule. False otherwise.
     */
    isScriptletAllowlisted = (content: string, request: Request, ignoreExceptionUrlConditions = false) => {
        // check for rules with that content
        const allowlistScriptletRulesIndexes = this.allowlist.get(content);
        if (allowlistScriptletRulesIndexes) {
            const rules = allowlistScriptletRulesIndexes
                .map((i) => this.ruleStorage.retrieveCosmeticRule(i))
                .filter((r): r is CosmeticRule => r !== null);

            // here we check if there is at least one generic allowlist rule
            const hasAllowlistGenericScriptlet = rules.some((r) => r.isGeneric());
            if (hasAllowlistGenericScriptlet) {
                return true;
            }
            // here we check if there is at least one allowlist rule that matches the request
            const hasRuleMatchingRequest = rules.some((r) => r.match(request, ignoreExceptionUrlConditions));
            if (hasRuleMatchingRequest) {
                return true;
            }
        }
        return false;
    };

    /**
     * Checks if the rule is disabled on the specified hostname.
     *
     * @param request Request to check.
     * @param rule Rule to check.
     * @param ignoreExceptionUrlConditions If true, URL conditions of allowlist
     * rules (`$path`, `$url`) are ignored, i.e. an exception applying to any
     * URL of the hostname cancels the rule. Used by checks that run against a
     * synthetic root URL, where those conditions cannot be evaluated.
     *
     * @returns True if the rule is disabled on the specified hostname.
     */
    public isAllowlisted(request: Request, rule: CosmeticRule, ignoreExceptionUrlConditions = false): boolean {
        if (rule.isScriptlet) {
            // Empty string '' is a special case for scriptlet when the allowlist scriptlet has no name
            // e.g. #@%#//scriptlet(); example.org#@%#//scriptlet();
            const EMPTY_SCRIPTLET_NAME = '';
            if (this.isScriptletAllowlisted(EMPTY_SCRIPTLET_NAME, request, ignoreExceptionUrlConditions)) {
                return true;
            }

            // If scriptlet allowlisted by name
            // e.g. #@%#//scriptlet('set-cookie'); example.org#@%#//scriptlet('set-cookie');
            if (rule.scriptletParams.name !== undefined
                && this.isScriptletAllowlisted(rule.scriptletParams.name, request, ignoreExceptionUrlConditions)) {
                return true;
            }

            // If scriptlet allowlisted with args, using normalized scriptlet content for better matching
            // on different quote types (see https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2947)
            // e.g. #@%#//scriptlet("set-cookie", "arg1"); example.org#@%#//scriptlet('set-cookie', 'arg1');
            if (rule.scriptletParams.name !== undefined
                && rule.scriptletParams.args.length > 0
                && this.isScriptletAllowlisted(
                    rule.scriptletParams.toString(),
                    request,
                    ignoreExceptionUrlConditions,
                )) {
                return true;
            }
        }

        const rulesIndexes = this.allowlist.get(rule.getCanonicalContent());
        if (!rulesIndexes) {
            return false;
        }

        for (let j = 0; j < rulesIndexes.length; j += 1) {
            const r = this.ruleStorage.retrieveRule(rulesIndexes[j]) as CosmeticRule;
            if (!r) {
                continue;
            }

            // A `$url` exception cannot be evaluated against the synthetic
            // root URL of the sync-time check — treat it as cancelling the
            // rule, mirroring the `$path` handling of the flag.
            if (ignoreExceptionUrlConditions && r.urlModifier) {
                return true;
            }

            if (r.match(request, ignoreExceptionUrlConditions)) {
                return true;
            }
        }

        return false;
    }
}
