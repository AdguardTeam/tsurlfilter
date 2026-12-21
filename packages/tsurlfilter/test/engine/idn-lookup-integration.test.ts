import { describe, expect, it } from 'vitest';

import { Engine } from '../../src/engine/engine';
import { DomainsLookupTable } from '../../src/engine/lookup-tables/domains-lookup-table';
import { HostnameLookupTable } from '../../src/engine/lookup-tables/hostname-lookup-table';
import { type ILookupTable } from '../../src/engine/lookup-tables/lookup-table';
import { getRuleTable, RULE_TABLE_ORDER, RuleTable } from '../../src/engine/lookup-tables/rule-table';
import { SeqScanLookupTable } from '../../src/engine/lookup-tables/seq-scan-lookup-table';
import { TrieLookupTable } from '../../src/engine/lookup-tables/trie-lookup-table';
import { getRuleParts, type NetworkRuleParts } from '../../src/filterlist/rule-parts';
import { ScannerType } from '../../src/filterlist/scanner/scanner-type';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { NetworkRule } from '../../src/rules/network-rule';
import { SimpleRegex } from '../../src/rules/simple-regex';
import { Idn } from '../../src/utils/idn';

import { createRuleStorage } from './lookup-tables/lookup-table';

describe('IDN lookup table integration', () => {
    it.each([
        ['||пример.рф^', RuleTable.Hostname],
        ['||ПРИМЕР.РФ/Ad$match-case', RuleTable.Hostname],
        ['||例え。テスト^', RuleTable.Hostname],
        ['||é。рф^', RuleTable.Hostname],
        ['||пример.рф:8080^', RuleTable.Shortcut],
        ['||é^', RuleTable.Shortcut],
        ['||é^$domain=example.com', RuleTable.Shortcut],
        ['@@é。$document,domain=example.com', RuleTable.Shortcut],
        ['é^$domain=example.com', RuleTable.Domains],
        ['é^$domain=~example.com', RuleTable.Seqscan],
        ['@@/\\d+$/$document,domain=пример.рф', RuleTable.Domains],
        ['@@/\\d+$/$document,domain=пример.*', RuleTable.Seqscan],
        ['@@/\\d+$/$document,domain=/foo\\|bar/', RuleTable.Seqscan],
        ['@@/\\d+$/$document,domain=пример.рф|~/foo\\|bar/', RuleTable.Domains],
        ['||пример.*^', RuleTable.Shortcut],
        ['@@/пример/$document', RuleTable.Seqscan],
        ['||EXAMPLE.ORG^', RuleTable.Hostname],
        ['||example.org:8080^', RuleTable.Shortcut],
    ])('reports the table that actually accepts %s', (text, expected) => {
        const storage = createRuleStorage([text]);
        const scanner = storage.createRuleStorageScanner(ScannerType.NetworkRules);
        expect(scanner.scan()).toBe(true);
        const indexed = scanner.getRuleParts()!;
        const tables: Record<RuleTable, ILookupTable> = {
            [RuleTable.Hostname]: new HostnameLookupTable(storage),
            [RuleTable.Shortcut]: new TrieLookupTable(storage),
            [RuleTable.Domains]: new DomainsLookupTable(storage),
            [RuleTable.Seqscan]: new SeqScanLookupTable(storage),
        };
        const parts = indexed.ruleParts as NetworkRuleParts;
        const rule = new NetworkRule(text, 1);
        const domains = [
            ...(rule.getPermittedDomains() ?? []),
            ...(rule.getRestrictedDomains() ?? []).map((domain) => `~${domain}`),
        ];

        expect(new HostnameLookupTable(storage).addRule(parts, indexed.index))
            .toBe(HostnameLookupTable.accepts(rule.getPattern()));
        expect(new TrieLookupTable(storage).addRule(parts, indexed.index))
            .toBe(TrieLookupTable.accepts(rule.getPattern()));
        expect(new DomainsLookupTable(storage).addRule(parts, indexed.index)).toBe(DomainsLookupTable.accepts(domains));
        const actual = RULE_TABLE_ORDER.find((table) => tables[table].addRule(parts, indexed.index));

        expect(actual).toBe(expected);
        expect(getRuleTable(rule)).toBe(actual);
    });

    it('classifies a short written IDN using its converted shortcut', () => {
        const text = '@@é。$document,domain=example.com';
        const rule = new NetworkRule(text, 1);
        const pattern = rule.getPattern();
        const converted = Idn.normalizePattern(pattern);
        const table = new TrieLookupTable(createRuleStorage([text]));
        const writtenShortcut = SimpleRegex.extractShortcut(pattern);
        const convertedShortcut = SimpleRegex.extractShortcut(converted);

        expect(pattern).toBe('é。');
        expect(writtenShortcut.length).toBeLessThan(SimpleRegex.MIN_SHORTCUT_LENGTH);
        expect(convertedShortcut.length).toBeGreaterThanOrEqual(SimpleRegex.MIN_SHORTCUT_LENGTH);
        // Reproduce the old predicate, which checked the written shortcut.
        expect(writtenShortcut.length >= SimpleRegex.MIN_SHORTCUT_LENGTH).toBe(false);
        expect(table.addRule(getRuleParts(text) as NetworkRuleParts, 0)).toBe(true);
        expect(TrieLookupTable.accepts(pattern)).toBe(true);
        expect(getRuleTable(rule)).toBe(RuleTable.Shortcut);
    });

    it('matches normalized hostname keys without changing path case', () => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: '||ПРИМЕР.РФ/Ad$match-case' }] });
        const match = (host: string, path: string) => engine.matchRequest(new Request(
            `https://${host}${path}`,
            'https://example.org/',
            RequestType.Script,
        )).basicRule;

        for (const host of ['xn--e1afmkfd.xn--p1ai', 'sub.xn--e1afmkfd.xn--p1ai', 'ПРИМЕР.РФ']) {
            expect(match(host, '/Ad')).not.toBeNull();
            expect(match(host, '/ad')).toBeNull();
        }
        expect(match('example.org', '/Ad')).toBeNull();
    });

    it('indexes Unicode dot hostnames under their browser representation', () => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: '||é。рф^' }] });
        const match = (host: string) => engine.matchRequest(new Request(
            `https://${host}/`,
            'https://example.org/',
            RequestType.Script,
        )).basicRule;

        expect(match('é。рф')).not.toBeNull();
        expect(match('xn--9ca.xn--p1ai')).not.toBeNull();
        expect(match('sub.xn--9ca.xn--p1ai')).not.toBeNull();
        expect(match('example.org')).toBeNull();
    });

    it('indexes positive and restricted IDN domains in mixed case', () => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: '*$domain= ПРИМЕР.РФ |~SUB.ПРИМЕР.РФ' }],
        });
        const match = (source: string) => engine.matchRequest(new Request(
            'https://example.org/',
            `https://${source}/`,
            RequestType.Script,
        )).basicRule;

        expect(match('пример.рф')).not.toBeNull();
        expect(match('xn--e1afmkfd.xn--p1ai')).not.toBeNull();
        expect(match('sub.пример.рф')).toBeNull();
        expect(match('sub.xn--e1afmkfd.xn--p1ai')).toBeNull();
        expect(match('example.org')).toBeNull();
    });

    it('indexes the original Unicode spelling using the same IDNA mapping as the modifier', () => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: '*$domain=ΟΣ-abc.gr' }] });
        const match = (source: string) => engine.matchRequest(new Request(
            'https://example.org/',
            `https://${source}/`,
            RequestType.Script,
        )).basicRule;

        expect(match('xn---abc-zndy.gr')).not.toBeNull();
        expect(match('xn---abc-znds.gr')).toBeNull();
    });

    it('indexes equivalent IDN domain spellings once', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: '*$domain=café.example|cafe\u0301.example|~sub.café.example,csp=script-src none',
            }],
        });
        const matches = (source: string) => engine.matchRequest(new Request(
            'https://example.org/',
            `https://${source}/`,
            RequestType.Document,
        )).cspRules ?? [];

        expect(matches('café.example')).toHaveLength(1);
        expect(matches('xn--caf-dma.example')).toHaveLength(1);
        expect(matches('sub.café.example')).toHaveLength(0);
        expect(matches('sub.xn--caf-dma.example')).toHaveLength(0);
    });
});
