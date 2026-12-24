import { describe, expect, it } from 'vitest';

import { DomainsLookupTable } from '../../../src/engine/lookup-tables/domains-lookup-table';
import { getRuleParts, type NetworkRuleParts } from '../../../src/filterlist/rule-parts';
import { Request } from '../../../src/request';
import { RequestType } from '../../../src/request-type';

import { createRuleStorage, fillLookupTable } from './lookup-table';

describe('Domains Lookup Table Tests', () => {
    it('adds rule to look up table', () => {
        const ruleStorage = createRuleStorage([]);
        const table = new DomainsLookupTable(ruleStorage);

        expect(table.addRule(getRuleParts('path') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('||example.org^') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('path$domain=~example.com') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('path$domain=example.*') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('example.com$domain=/example/') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('path$domain=example.com') as NetworkRuleParts, 0)).toBeTruthy();
        expect(table.getRulesCount()).toBe(1);
    });

    it('keeps a separator inside a regexp literal and rejects the rule', () => {
        const ruleStorage = createRuleStorage([]);
        const table = new DomainsLookupTable(ruleStorage);

        // `/foo|bar/` is one pattern: a raw split would tear it into two plain
        // domains, both accepted by `accepts()`, and the rule would be filed
        // under keys that never match.
        expect(table.addRule(getRuleParts('path$domain=/foo|bar/') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);
    });

    it('rejects a $domain list the parser refuses instead of splitting it raw', () => {
        const ruleStorage = createRuleStorage([]);
        const table = new DomainsLookupTable(ruleStorage);

        // `|foo.com|bar.com` starts with a separator: `NetworkRule` refuses
        // such a rule too, so filing it under the raw pieces would only keep a
        // dead rule in the table.
        expect(table.addRule(getRuleParts('path$domain=|foo.com|bar.com') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);
    });

    it('files a normalized $domain under the keys a request produces', () => {
        const rules = [
            'path$domain=FOO.COM',
            'path$domain=foo.com | bar.com',
        ];

        const ruleStorage = createRuleStorage(rules);
        const table = new DomainsLookupTable(ruleStorage);

        fillLookupTable(table, ruleStorage);

        const matches = (url: string): number => (
            table.matchAll(new Request(url, url, RequestType.Document)).length
        );

        // The parser trims the value and lowercases a plain domain; the raw
        // text would file `FOO.COM` and ` bar.com` under unreachable keys.
        expect(matches('http://foo.com/path')).toBe(2);
        expect(matches('http://bar.com/path')).toBe(1);
        expect(matches('http://other.com/path')).toBe(0);
    });

    it('matches rules from lookup table', () => {
        const rules = [
            'path',
            '||example.net^',
            'path$domain=~example.net',
            'path$domain=test.*',
            'path$domain=example.com',
            'path$domain=example.org',
        ];

        const ruleStorage = createRuleStorage(rules);
        const table = new DomainsLookupTable(ruleStorage);

        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(2);

        expect(table.matchAll(new Request('http://other.com/', '', RequestType.Document))).toHaveLength(0);
        expect(table.matchAll(new Request('http://other.com/path', '', RequestType.Document))).toHaveLength(0);
        expect(table.matchAll(new Request('http://example.net/path', '', RequestType.Document))).toHaveLength(0);
        expect(table.matchAll(new Request('http://example.com/path', '', RequestType.Document))).toHaveLength(0);

        expect(
            table.matchAll(new Request('http://example.com/path', 'http://example.com', RequestType.Document)),
        ).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://example.org/path', 'http://example.org', RequestType.Document)),
        ).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://test.com/path', 'http://example.org', RequestType.Document)),
        ).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://test.com/path', 'http://sub.example.org', RequestType.Document)),
        ).toHaveLength(1);
    });

    it('matches an upper-case domain value case-insensitively', () => {
        const rules = [
            'path$domain=EXAMPLE.COM',
        ];

        const ruleStorage = createRuleStorage(rules);
        const table = new DomainsLookupTable(ruleStorage);

        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(1);

        expect(
            table.matchAll(new Request('http://example.com/path', 'http://example.com', RequestType.Document)),
        ).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://example.org/path', 'http://example.org', RequestType.Document)),
        ).toHaveLength(0);
    });

    it('accepts and indexes mixed-case domains with restrictions', () => {
        const rule = 'path$domain=EXAMPLE.COM|~Blocked.Example.Com';
        const ruleStorage = createRuleStorage([rule]);
        const table = new DomainsLookupTable(ruleStorage);

        expect(DomainsLookupTable.accepts(['EXAMPLE.COM', '~Blocked.Example.Com'])).toBe(true);
        expect(DomainsLookupTable.accepts(['~EXAMPLE.COM'])).toBe(false);
        expect(DomainsLookupTable.accepts(['EXAMPLE.COM', '/foo|bar/'])).toBe(false);
        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(1);

        expect(
            table.matchAll(new Request('http://other.com/path', 'http://SUB.Example.Com', RequestType.Document)),
        ).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://other.com/path', 'http://BLOCKED.example.com', RequestType.Document)),
        ).toHaveLength(0);
        expect(
            table.matchAll(new Request('http://other.com/path', 'http://other.org', RequestType.Document)),
        ).toHaveLength(0);
    });

    it('returns only unique rule', () => {
        const rules = [
            'path$domain=base.com|a.base.com|b.base.com',
        ];

        const ruleStorage = createRuleStorage(rules);
        const table = new DomainsLookupTable(ruleStorage);

        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(1);

        expect(
            table.matchAll(new Request('http://base.com/path', 'http://base.com/', RequestType.Document)),
        ).toHaveLength(1);
    });
});
