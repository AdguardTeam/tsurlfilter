import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    Engine,
    NetworkRule,
    Request,
    RequestType,
} from '@adguard/tsurlfilter';

import { POPULAR_TLDS } from '../../../src/constants/popular-tlds';
import { EmptyDomainsError, UnrepresentableDomainsError } from '../../../src/errors/conversion-errors';
import { RuleScanError } from '../../../src/errors/scan-errors';
import { type IFilter } from '../../../src/filter/types';
import { FilterConverter } from '../../../src/filter-converter/filter-converter';
import { re2Validator } from '../../../src/re2-regexp/re2-validator';
import { regexValidatorNode } from '../../../src/re2-regexp/regex-validator-node';

/**
 * Creates a filter from rule texts.
 *
 * @param rules Rule texts.
 *
 * @returns Filter for conversion.
 */
function createFilter(rules: string[]): IFilter {
    const content = rules.join('\n');
    return {
        getId: () => 1,
        getContent: async () => content,
        getRuleByIndex: async (index: number) => {
            let offset = 0;
            for (const rule of rules) {
                if (index === offset) {
                    return rule;
                }
                offset += rule.length + 1;
            }
            throw new Error(`No rule at index ${index}`);
        },
        unloadContent: () => {},
    };
}

describe('IDN integration with DNR domain conditions', () => {
    const converter = new FilterConverter();

    beforeEach(() => {
        vi.spyOn(re2Validator, 'isRegexSupported').mockImplementation(regexValidatorNode);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([false, true])('normalizes and deduplicates both $to lists (source map %s)', async (withSourceMap) => {
        const filter = createFilter([
            '||пример.рф^$domain=cafe\u0301.example|xn--caf-dma.example,'
                + 'to=ПРИМЕР.РФ|xn--e1afmkfd.xn--p1ai|~sub.пример.рф',
        ]);
        const [{ ruleset, errors }] = withSourceMap
            ? await converter.convert([filter], { withSourceMap: true })
            : await converter.convert([filter]);
        expect(errors).toEqual([]);
        const rules = await ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition).toMatchObject({
            urlFilter: '||xn--e1afmkfd.xn--p1ai^',
            initiatorDomains: ['xn--caf-dma.example'],
            requestDomains: ['xn--e1afmkfd.xn--p1ai'],
            excludedRequestDomains: ['sub.xn--e1afmkfd.xn--p1ai'],
        });
    });

    it('emits positive and negative IDN request domains alongside MV2 matching', async () => {
        const text = '/ads^$to=пример.рф|~www.пример.рф';
        const [{ ruleset, errors }] = await converter.convert([createFilter([text])]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        const { requestDomains, excludedRequestDomains } = rules[0].condition;
        expect(requestDomains).toEqual(['xn--e1afmkfd.xn--p1ai']);
        expect(excludedRequestDomains).toEqual(['www.xn--e1afmkfd.xn--p1ai']);

        const networkRule = new NetworkRule(text, 1);
        const hosts = [
            ['xn--e1afmkfd.xn--p1ai', true],
            ['sub.xn--e1afmkfd.xn--p1ai', true],
            ['www.xn--e1afmkfd.xn--p1ai', false],
            ['nested.www.xn--e1afmkfd.xn--p1ai', false],
            ['other.example', false],
        ] as const;

        hosts.forEach(([hostname, expected]) => {
            const covers = (domain: string): boolean => hostname === domain || hostname.endsWith(`.${domain}`);
            // This models domain-list coverage only; it is not browser DNR evaluation.
            const coveredByLists = requestDomains!.some(covers) && !excludedRequestDomains!.some(covers);
            const request = new Request(`https://${hostname}/ads`, 'https://source.example/', RequestType.Script);
            expect(coveredByLists).toBe(expected);
            expect(networkRule.match(request)).toBe(expected);
        });
    });

    it('keeps a negated IDN $to restriction beside the universal wildcard', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||ads.example^$to=*|~cafe\u0301.example']),
        ]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.requestDomains).toBeUndefined();
        expect(rules[0].condition.excludedRequestDomains).toEqual(['xn--caf-dma.example']);
    });

    it('keeps an IDN-only negative $to restriction', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||ads.example^$to=~пример.рф|~xn--e1afmkfd.xn--p1ai']),
        ]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.requestDomains).toBeUndefined();
        expect(rules[0].condition.excludedRequestDomains).toEqual(['xn--e1afmkfd.xn--p1ai']);
    });

    it('documents the DNR limitation for negated bare wildcards beside an IDN', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||ads.example^$to=cafe\u0301.example|~*']),
        ]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.requestDomains).toEqual(['xn--caf-dma.example']);
        // Unlike MV2 for domain names, DNR currently drops ~*.
        expect(rules[0].condition.excludedRequestDomains).toBeUndefined();
    });

    it('expands IDN wildcard TLDs for both positive and negative $to values', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||ads.example^$to=cafe\u0301.*|~sub.cafe\u0301.*']),
        ]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.requestDomains).toEqual(POPULAR_TLDS.map((tld) => `xn--caf-dma.${tld}`));
        expect(rules[0].condition.excludedRequestDomains)
            .toEqual(POPULAR_TLDS.map((tld) => `sub.xn--caf-dma.${tld}`));
    });

    it.each([false, true])('converts numeric Unicode wildcard labels (negative %s)', async (negative) => {
        const text = `*$to=${negative ? '~' : ''}１２７.*`;
        const [{ ruleset, errors }] = await converter.convert([createFilter([text])]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        const { requestDomains, excludedRequestDomains } = rules[0].condition;
        expect(requestDomains).toEqual(negative ? undefined : POPULAR_TLDS.map((tld) => `127.${tld}`));
        expect(excludedRequestDomains).toEqual(negative ? POPULAR_TLDS.map((tld) => `127.${tld}`) : undefined);

        const rule = new NetworkRule(text);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        const hosts = [['127.com', true], ['foo.127.com', true], ['other.com', false]] as const;
        for (const [host, matchesWildcard] of hosts) {
            const request = new Request(`https://${host}/`, 'https://source.example/', RequestType.Script);
            const covers = (domain: string): boolean => host === domain || host.endsWith(`.${domain}`);
            // This checks only the emitted domain lists, not browser DNR evaluation.
            const coveredByLists = (!requestDomains || requestDomains.some(covers))
                && (!excludedRequestDomains || !excludedRequestDomains.some(covers));
            expect(coveredByLists, host).toBe(negative ? !matchesWildcard : matchesWildcard);
            expect(rule.match(request, false), host).toBe(negative ? !matchesWildcard : matchesWildcard);
            expect(rule.match(request, true), host).toBe(negative ? !matchesWildcard : matchesWildcard);
            expect(Boolean(engine.matchRequest(request).basicRule), host)
                .toBe(negative ? !matchesWildcard : matchesWildcard);
        }
    });

    it('preserves numeric and IDN domain conditions and source mappings in both conversion flows', async () => {
        const texts = [
            '*$to=１２７.*',
            '*$to=~１２７.*',
            '*$to=１２７.*|пример.рф|~blocked.１２７.*|~www.пример.рф',
            '*$to=cafe\u0301.*|~blocked.cafe\u0301.*',
        ];
        const [simple] = await converter.convert([createFilter(texts)]);
        const [advanced] = await converter.convert([createFilter(texts)], { withSourceMap: true });
        expect(simple.errors).toEqual([]);
        expect(advanced.errors).toEqual([]);
        const simpleRules = simple.ruleset.getDeclarativeRules();
        const advancedRules = await advanced.ruleset.getDeclarativeRules();
        expect(advancedRules).toStrictEqual(simpleRules);
        expect(advancedRules).toHaveLength(texts.length);

        const wildcardDomains = POPULAR_TLDS.map((tld) => `127.${tld}`);
        const blockedDomains = POPULAR_TLDS.map((tld) => `blocked.127.${tld}`);
        expect(wildcardDomains).toContain('127.com');
        const expectedPermitted = [
            wildcardDomains,
            undefined,
            [...wildcardDomains, 'xn--e1afmkfd.xn--p1ai'],
            POPULAR_TLDS.map((tld) => `xn--caf-dma.${tld}`),
        ];
        const expectedRestricted = [
            undefined,
            wildcardDomains,
            [...blockedDomains, 'www.xn--e1afmkfd.xn--p1ai'],
            POPULAR_TLDS.map((tld) => `blocked.xn--caf-dma.${tld}`),
        ];
        const hosts = [
            ['foo.127.com', 'foo.127.com', [true, false, true, false]],
            ['foo.１２７.com', 'foo.127.com', [true, false, true, false]],
            ['blocked.127.com', 'blocked.127.com', [true, false, false, false]],
            ['пример.рф', 'xn--e1afmkfd.xn--p1ai', [false, true, true, false]],
            ['xn--e1afmkfd.xn--p1ai', 'xn--e1afmkfd.xn--p1ai', [false, true, true, false]],
            ['www.пример.рф', 'www.xn--e1afmkfd.xn--p1ai', [false, true, false, false]],
            ['café.com', 'xn--caf-dma.com', [false, true, false, true]],
            ['xn--caf-dma.com', 'xn--caf-dma.com', [false, true, false, true]],
            ['blocked.café.com', 'blocked.xn--caf-dma.com', [false, true, false, false]],
            ['other.example', 'other.example', [false, true, false, false]],
        ] as const;
        let offset = 0;
        for (const [index, text] of texts.entries()) {
            const sourceIndex = { filterId: 1, sourceRuleIndex: offset };
            // eslint-disable-next-line no-await-in-loop
            const ids = await advanced.ruleset.getDeclarativeRulesIdsBySourceRuleIndex(sourceIndex);
            expect(ids).toHaveLength(1);
            const declarativeRule = advancedRules.find((candidate) => candidate.id === ids[0]);
            expect(declarativeRule).toBeDefined();
            // eslint-disable-next-line no-await-in-loop
            expect(await advanced.ruleset.getSourceRuleIndexes(ids[0])).toEqual([sourceIndex]);
            // eslint-disable-next-line no-await-in-loop
            expect(await advanced.ruleset.getRulesById(ids[0])).toEqual([{ filterId: 1, sourceRule: text }]);
            expect(declarativeRule!.condition.requestDomains).toEqual(expectedPermitted[index]);
            expect(declarativeRule!.condition.excludedRequestDomains).toEqual(expectedRestricted[index]);
            const { requestDomains, excludedRequestDomains } = declarativeRule!.condition;
            const networkRule = new NetworkRule(text);
            const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
            for (const [written, serialized, expected] of hosts) {
                const browserUrl = new URL(`https://${written}/ad`);
                expect(browserUrl.hostname, written).toBe(serialized);
                const covers = (domain: string): boolean => serialized === domain || serialized.endsWith(`.${domain}`);
                // Domain-list coverage is not an assertion about browser DNR evaluation.
                const coveredByLists = (!requestDomains || requestDomains.some(covers))
                    && (!excludedRequestDomains || !excludedRequestDomains.some(covers));
                expect(coveredByLists, serialized).toBe(expected[index]);
                for (const url of [`https://${written}/ad`, browserUrl.href]) {
                    const request = new Request(url, 'https://source.example/', RequestType.Script);
                    expect(networkRule.match(request, false), url).toBe(expected[index]);
                    expect(networkRule.match(request, true), url).toBe(expected[index]);
                    expect(Boolean(engine.matchRequest(request).basicRule), url).toBe(expected[index]);
                }
            }
            offset += text.length + 1;
        }
    });

    it('keeps an IDN $to value when a non-TLD wildcard is dropped', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||ads.example^$to=cafe\u0301.example|foo*|~bar*']),
        ]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.requestDomains).toEqual(['xn--caf-dma.example']);
        expect(rules[0].condition.excludedRequestDomains).toBeUndefined();
    });

    it('rejects an all-dropped positive wildcard beside a negative IDN', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||ads.example^$to=foo*|~пример.рф']),
        ]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
        expect(ruleset.getDeclarativeRules()).toHaveLength(0);
    });

    it.each([
        ['||ads.example^$to=/пример/', EmptyDomainsError],
        ['||ads.example^$to=cafe\u0301.example|/пример/', UnrepresentableDomainsError],
        ['||ads.example^$to=cafe\u0301.example|~/пример/', UnrepresentableDomainsError],
    ])('does not silently drop an IDN $to regexp: %s', async (text, errorType) => {
        const [{ ruleset, errors }] = await converter.convert([createFilter([text])]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toBeInstanceOf(errorType);
        expect(ruleset.getDeclarativeRules()).toHaveLength(0);
    });

    it('normalizes and deduplicates IDN denyallow domains', async () => {
        const [{ ruleset, errors }] = await converter.convert([
            createFilter(['||пример.рф^$denyallow=cafe\u0301.example|xn--caf-dma.example']),
        ]);
        expect(errors).toEqual([]);
        const rules = ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition).toMatchObject({
            urlFilter: '||xn--e1afmkfd.xn--p1ai^',
            excludedRequestDomains: ['xn--caf-dma.example'],
        });
    });

    it.each([
        '||ads.example^$to=пример.рф,denyallow=cafe\u0301.example',
        '||ads.example^$to=~пример.рф,denyallow=cafe\u0301.example',
    ])('rejects the combination of $to and $denyallow for IDNs: %s', async (text) => {
        const [{ ruleset, errors }] = await converter.convert([createFilter([text])]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toBeInstanceOf(RuleScanError);
        expect(errors[0].message).toContain('Modifiers $denyallow and $to cannot be used together');
        expect(ruleset.getDeclarativeRules()).toHaveLength(0);
    });

    it('cancels CSP rules with equivalent Unicode and ASCII domain conditions', async () => {
        const { ruleset, errors } = await converter.convertCspRules([createFilter([
            "||пример.рф^$csp=script-src 'none',to=cafe\u0301.example",
            "@@||xn--e1afmkfd.xn--p1ai^$csp=script-src 'none',to=xn--caf-dma.example",
        ])]);
        expect(errors).toEqual([]);
        expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
    });

    it('compares normalized IDN denyallow values when resolving CSP exceptions', async () => {
        const { ruleset, errors } = await converter.convertCspRules([createFilter([
            "$csp=script-src 'none',denyallow=cafe\u0301.example",
            "@@$csp=script-src 'none',denyallow=xn--caf-dma.example",
        ])]);
        expect(errors).toEqual([]);
        expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
    });

    it('does not cancel CSP rules for distinct IDN target domains', async () => {
        const { ruleset, errors } = await converter.convertCspRules([createFilter([
            "||пример.рф^$csp=script-src 'none',to=cafe\u0301.example",
            "@@||xn--e1afmkfd.xn--p1ai^$csp=script-src 'none',to=other.example",
        ])]);
        const rules = await ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.requestDomains).toEqual(['xn--caf-dma.example']);
        expect(errors).toHaveLength(1);
    });

    it('normalizes a CSP exception domain while preserving the blocker denyallow list', async () => {
        const { ruleset, errors } = await converter.convertCspRules([createFilter([
            "$csp=script-src 'none',denyallow=пример.рф",
            "@@||cafe\u0301.example^$csp=script-src 'none'",
        ])]);
        expect(errors).toEqual([]);
        const rules = await ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(1);
        expect(rules[0].condition.excludedRequestDomains)
            .toEqual(expect.arrayContaining(['xn--e1afmkfd.xn--p1ai', 'xn--caf-dma.example']));
        expect(rules[0].condition.excludedRequestDomains).toHaveLength(2);
    });
});
