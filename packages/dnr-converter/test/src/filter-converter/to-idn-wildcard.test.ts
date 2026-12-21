/* eslint-disable no-await-in-loop */
import { describe, expect, it } from 'vitest';

import {
    Engine,
    NetworkRule,
    Request,
    RequestType,
} from '@adguard/tsurlfilter';

import { POPULAR_TLDS } from '../../../src/constants/popular-tlds';
import { type RuleCondition } from '../../../src/declarative-rule';
import { EmptyDomainsError, UnrepresentableDomainsError } from '../../../src/errors/conversion-errors';
import { type IFilter } from '../../../src/filter/types';
import { FilterConverter } from '../../../src/filter-converter/filter-converter';

/**
 * Creates a filter with source offsets into the original text.
 *
 * @param lines Original filter lines.
 *
 * @returns Filter for conversion.
 */
function filter(lines: string[]): IFilter {
    const content = lines.join('\n');
    return {
        getId: () => 42,
        getContent: async () => content,
        getRuleByIndex: async (index) => content.slice(index).split('\n')[0],
        unloadContent: () => {},
    };
}

/**
 * Models the request-domain portion of a DNR condition.
 *
 * @param condition Converted condition.
 * @param host Browser-serialized request hostname.
 *
 * @returns Whether the domain lists accept the host.
 */
function matchesDomains(condition: RuleCondition, host: string): boolean {
    const matches = (domains: string[]) => domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
    return (!condition.requestDomains || matches(condition.requestDomains))
        && (!condition.excludedRequestDomains || !matches(condition.excludedRequestDomains));
}

describe('$to wildcard IDN conversion', () => {
    const converter = new FilterConverter();
    const expand = (prefix: string) => POPULAR_TLDS.map((tld) => `${prefix}.${tld}`);

    it.each([false, true])('matches MV2 on serialized hosts (source map %s)', async (withSourceMap) => {
        const cases = [
            { value: '１２７。*', included: expand('127'), excluded: undefined },
            { value: '~１２７。*', included: undefined, excluded: expand('127') },
            { value: 'пример。*', included: expand('xn--e1afmkfd'), excluded: undefined },
            { value: '~пример。*', included: undefined, excluded: expand('xn--e1afmkfd') },
            {
                value: '１２７。*|пример.рф|~blocked.１２７．*|~www.пример.рф',
                included: [...expand('127'), 'xn--e1afmkfd.xn--p1ai'],
                excluded: [...expand('blocked.127'), 'www.xn--e1afmkfd.xn--p1ai'],
            },
            {
                value: 'cafe\u0301｡*|~blocked.cafe\u0301.*',
                included: expand('xn--caf-dma'),
                excluded: expand('blocked.xn--caf-dma'),
            },
        ];
        const hosts = [
            'foo.127.com', 'blocked.127.com', 'foo.１２７.com', 'other.example',
            'пример.com', 'sub.xn--e1afmkfd.com', 'пример.рф', 'www.пример.рф',
            'café.com', 'blocked.café.com',
        ];

        for (const { value, included, excluded } of cases) {
            const text = `*$to=${value}`;
            const [{ ruleset, errors }] = await converter.convert([filter([text])], { withSourceMap });
            expect(errors, text).toEqual([]);
            const converted = await ruleset.getDeclarativeRules();
            expect(converted, text).toHaveLength(1);
            const { condition } = converted[0];
            expect(condition.requestDomains, text).toEqual(included);
            expect(condition.excludedRequestDomains, text).toEqual(excluded);

            const direct = new NetworkRule(text);
            const engine = Engine.createSync({ filters: [{ id: 42, content: text }] });
            for (const host of hosts) {
                const url = new URL(`https://${host}/ad`);
                const request = new Request(url.href, 'https://source.example/', RequestType.Script);
                const expected = matchesDomains(condition, url.hostname);
                expect(direct.match(request, false), `${text} ${url.href}`).toBe(expected);
                expect(direct.match(request, true), `${text} ${url.href}`).toBe(expected);
                expect(Boolean(engine.matchRequest(request).basicRule), `${text} ${url.href}`).toBe(expected);
            }
        }
    });

    it.each([false, true])('normalizes all dot variants and numeric labels (source map %s)', async (withSourceMap) => {
        for (const dot of ['.', '。', '．', '｡']) {
            for (const [written, ascii] of [['１２７', '127'], ['０３７７', '0377'], ['０ｘｆｆ', '0xff']]) {
                const text = `*$to=${written}${dot}*|~blocked${dot}${written}${dot}*`;
                const [{ ruleset, errors }] = await converter.convert([filter([text])], { withSourceMap });
                expect(errors, text).toEqual([]);
                const [rule] = await ruleset.getDeclarativeRules();
                expect(rule.condition.requestDomains, text).toEqual(expand(ascii));
                expect(rule.condition.excludedRequestDomains, text).toEqual(expand(`blocked.${ascii}`));
            }
        }
    });

    it('retains original source offsets and text for both converted rules', async () => {
        const lines = ['! header', '*$to=１２７。*', '*$to=~пример｡*'];
        const [{ ruleset, errors }] = await converter.convert([filter(lines)], { withSourceMap: true });
        expect(errors).toEqual([]);
        const rules = await ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(2);
        for (const [index, text] of lines.slice(1).entries()) {
            const rule = rules[index];
            const offset = lines.slice(0, index + 1).join('\n').length + 1;
            expect(await ruleset.getSourceRuleIndexes(rule.id)).toEqual([{ sourceRuleIndex: offset, filterId: 42 }]);
            expect(await ruleset.getRulesById(rule.id)).toEqual([{ sourceRule: text, filterId: 42 }]);
            expect(await ruleset.getDeclarativeRulesIdsBySourceRuleIndex({ sourceRuleIndex: offset, filterId: 42 }))
                .toEqual([rule.id]);
        }
    });

    it.each([false, true])('keeps $badfilter written identity (source map %s)', async (withSourceMap) => {
        for (const [badfilter, count] of [['１２７。*', 0], ['127.*', 1]] as const) {
            const lines = ['*$to=１２７。*', `*$to=${badfilter},badfilter`];
            const [{ ruleset, errors }] = await converter.convert([filter(lines)], { withSourceMap });
            expect(errors).toEqual([]);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(count);
        }
    });

    it.each([false, true])('keeps target-domain exclusions (source map %s)', async (withSourceMap) => {
        const [{ ruleset, errors }] = await converter.convert([
            filter(['*$document,domain=~blocked.example,to=~１２７。*']),
        ], { withSourceMap });
        expect(errors).toEqual([]);
        const rules = await ruleset.getDeclarativeRules();
        expect(rules).toHaveLength(2);
        const target = rules.find((rule) => !rule.condition.excludedInitiatorDomains);
        expect(target?.condition.excludedRequestDomains).toEqual([...expand('127'), 'blocked.example']);
    });

    it('uses the same matching form for CSP exception coverage', async () => {
        const lines = [
            "*$csp=script-src 'none',to=１２７。*",
            '@@*$csp,to=127.*',
        ];
        const { ruleset, errors } = await converter.convertCspRules([filter(lines)]);
        expect(errors).toEqual([]);
        expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
    });

    it.each([false, true])('preserves unsafe wildcard handling (source map %s)', async (withSourceMap) => {
        for (const [value, error] of [
            ['foo*', EmptyDomainsError],
            ['*.example.com', EmptyDomainsError],
            ['/foo/', EmptyDomainsError],
            ['example.com|~/foo/', UnrepresentableDomainsError],
            ['１２７.foo\u200b.café.*', EmptyDomainsError],
        ] as const) {
            const [{ ruleset, errors }] = await converter.convert([filter([`*$to=${value}`])], { withSourceMap });
            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(error);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        }
        const [{ ruleset, errors }] = await converter.convert([
            filter(['*$to=example.com|~１２７.foo\u200b.café.*|~foo*']),
        ], { withSourceMap });
        expect(errors).toEqual([]);
        const [rule] = await ruleset.getDeclarativeRules();
        expect(rule.condition.requestDomains).toEqual(['example.com']);
        expect(rule.condition.excludedRequestDomains).toBeUndefined();
    });
});
