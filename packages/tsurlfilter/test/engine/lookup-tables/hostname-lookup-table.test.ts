import { describe, expect, it } from 'vitest';

import { HostnameLookupTable } from '../../../src/engine/lookup-tables/hostname-lookup-table';
import { getRuleParts, type NetworkRuleParts } from '../../../src/filterlist/rule-parts';
import { Request } from '../../../src/request';
import { RequestType } from '../../../src/request-type';

import { createRuleStorage, fillLookupTable } from './lookup-table';

describe('Hostname Lookup Table Tests', () => {
    it('adds rule to look up table', () => {
        const ruleStorage = createRuleStorage([]);
        const table = new HostnameLookupTable(ruleStorage);

        expect(table.addRule(getRuleParts('path') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('||*example.org^') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('||example^') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('||example.^') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);

        expect(table.addRule(getRuleParts('||example.org^') as NetworkRuleParts, 0)).toBeTruthy();
        expect(table.getRulesCount()).toBe(1);

        expect(table.addRule(getRuleParts('||example.net/path') as NetworkRuleParts, 0)).toBeTruthy();
        expect(table.getRulesCount()).toBe(2);
    });

    it('rejects a hostname with a port', () => {
        const ruleStorage = createRuleStorage([]);
        const table = new HostnameLookupTable(ruleStorage);

        expect(table.addRule(getRuleParts('||example.com:8080^') as NetworkRuleParts, 0)).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);
    });

    it('rejects a key that is not a plain host', () => {
        const ruleStorage = createRuleStorage([]);
        const table = new HostnameLookupTable(ruleStorage);

        expect(table.addRule(
            getRuleParts('||example.com^Path:8080^$match-case') as NetworkRuleParts,
            0,
        )).toBeFalsy();
        expect(table.getRulesCount()).toBe(0);
    });

    it('matches rules from lookup table', () => {
        const rules = [
            'path',
            '||*example.net^',
            '||example.org^',
            '||example.com/path',
        ];

        const ruleStorage = createRuleStorage(rules);
        const table = new HostnameLookupTable(ruleStorage);

        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(2);

        expect(table.matchAll(new Request('http://other.com/', '', RequestType.Document))).toHaveLength(0);
        expect(table.matchAll(new Request('http://other.com/path', '', RequestType.Document))).toHaveLength(0);
        expect(table.matchAll(new Request('http://example.net/path', '', RequestType.Document))).toHaveLength(0);

        expect(table.matchAll(new Request('http://example.com/path', '', RequestType.Document))).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://example.com/path', 'http://example.com', RequestType.Document)),
        ).toHaveLength(1);
        expect(
            table.matchAll(new Request('http://example.org/path', 'http://example.org', RequestType.Document)),
        ).toHaveLength(1);
    });

    it('matches an upper-case host case-insensitively', () => {
        const rules = [
            '||EXAMPLE.ORG^',
            '||Example.Com/path',
        ];

        const ruleStorage = createRuleStorage(rules);
        const table = new HostnameLookupTable(ruleStorage);

        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(2);

        expect(table.matchAll(new Request('http://example.org/', '', RequestType.Document))).toHaveLength(1);
        expect(table.matchAll(new Request('http://sub.example.org/', '', RequestType.Document))).toHaveLength(1);
        expect(table.matchAll(new Request('http://example.com/path', '', RequestType.Document))).toHaveLength(1);
        expect(table.matchAll(new Request('http://other.com/path', '', RequestType.Document))).toHaveLength(0);
    });

    it('accepts mixed-case hostname patterns and indexes only the hostname', () => {
        const ruleStorage = createRuleStorage([
            '||ExAmPlE.CoM/PaTh',
            '||example.org/PaTh$match-case',
        ]);
        const table = new HostnameLookupTable(ruleStorage);

        expect(HostnameLookupTable.accepts('||EXAMPLE.ORG^')).toBe(true);
        expect(HostnameLookupTable.accepts('||ExAmPlE.CoM/PaTh')).toBe(true);
        expect(HostnameLookupTable.accepts('||*ExAmPlE.CoM^')).toBe(false);
        fillLookupTable(table, ruleStorage);
        expect(table.getRulesCount()).toBe(2);

        expect(table.matchAll(new Request('http://SUB.example.com/path', '', RequestType.Document))).toHaveLength(1);
        expect(table.matchAll(new Request('http://example.org/PaTh', '', RequestType.Document))).toHaveLength(1);
        expect(table.matchAll(new Request('http://example.org/path', '', RequestType.Document))).toHaveLength(0);
    });
});
