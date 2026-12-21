import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { RE2 } from '@adguard/re2-wasm';
import { SimpleRegex } from '@adguard/tsurlfilter';

import { RuleActionType } from '../../../src/declarative-rule/rule-action';
import { type RuleCondition } from '../../../src/declarative-rule/rule-condition';
import {
    EmptyDomainsError,
    UnrepresentableDomainsError,
    UnsupportedModifierError,
    UnsupportedRegexpError,
} from '../../../src/errors/conversion-errors';
import {
    EmptyOrNegativeNumberOfRulesError,
    NegativeNumberOfRulesError,
    ResourcesPathError,
} from '../../../src/errors/converter-options-errors';
import { RuleScanError } from '../../../src/errors/scan-errors';
import { UnavailableFilterSourceError } from '../../../src/errors/unavailable-sources-errors';
import { Filter } from '../../../src/filter/filter';
import { type IFilter } from '../../../src/filter/types';
import { FilterConverter } from '../../../src/filter-converter/filter-converter';
import { re2Validator } from '../../../src/re2-regexp/re2-validator';
import { regexValidatorNode } from '../../../src/re2-regexp/regex-validator-node';

/**
 * Creates a test IFilter from an array of rule strings.
 *
 * @param rules Array of rule text strings.
 * @param filterId Filter list ID.
 *
 * @returns IFilter mock.
 */
const createFilter = (rules: string[], filterId = 0): IFilter => {
    const content = rules.join('\n');

    return {
        getId: () => filterId,
        getContent: async () => content,
        getRuleByIndex: async () => '',
        unloadContent: () => {},
    };
};

/**
 * Creates a matcher for the URL pattern of a converted DNR condition.
 *
 * @param condition Converted DNR condition.
 *
 * @returns Matcher using RE2 for regex filters and the shared basic-pattern syntax for URL filters.
 */
const createUrlMatcher = (condition: RuleCondition): RegExp | RE2 => {
    const { urlFilter, regexFilter, isUrlFilterCaseSensitive } = condition;
    const flags = isUrlFilterCaseSensitive ? '' : 'i';
    return regexFilter
        ? new RE2(regexFilter, `${flags}u`)
        : new RegExp(SimpleRegex.patternToRegexp(urlFilter!), flags);
};

describe('FilterConverter', () => {
    const converter = new FilterConverter();

    beforeEach(() => {
        vi.spyOn(re2Validator, 'isRegexSupported').mockImplementation(regexValidatorNode);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('convert (single filter)', () => {
        it.each(['жкхнсо.рф', 'xn--f1aijeow.xn--p1ai'])('converts only the host of %s', async (host) => {
            const ascii = 'xn--f1aijeow.xn--p1ai';
            const filter = createFilter([
                `||${host}^*/blocked.js`,
                `@@||${host}^$document`,
                `||ads.example^$domain=${host}`,
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);
            expect(errors).toEqual([]);
            expect(ruleset.getDeclarativeRules().map(({ condition }) => condition)).toEqual(expect.arrayContaining([
                expect.objectContaining({ urlFilter: `||${ascii}^*/blocked.js` }),
                expect.objectContaining({ urlFilter: `||${ascii}^` }),
                expect.objectContaining({ urlFilter: '||ads.example^', initiatorDomains: [ascii] }),
            ]));
        });

        it.each([
            ['*://пример.рф^', '*://xn--e1afmkfd.xn--p1ai^'],
            ['|https://user:pass@пример.рф/Ad', '|https://user:pass@xn--e1afmkfd.xn--p1ai/Ad'],
            ['||пример.рф#fragment', '||xn--e1afmkfd.xn--p1ai#fragment'],
            ['|https://ПРИМЕР.РФ:8080/Ad?x=A$match-case', '|https://xn--e1afmkfd.xn--p1ai:8080/Ad?x=A'],
            ['||cafe\u0301.example^', '||xn--caf-dma.example^'],
            ['||cafe\u0301.*^', '||xn--caf-dma.*^'],
        ])('keeps URL syntax around the IDN in %s', async (text, expected) => {
            const [{ ruleset, errors }] = await converter.convert([createFilter([text])]);
            expect(errors).toEqual([]);
            expect(ruleset.getDeclarativeRules()[0].condition.urlFilter).toBe(expected);
        });

        it.each([false, true])('preserves distinct IDNs under partial badfilter (source map %s)', async (map) => {
            const filter = createFilter([
                '||example.com^$domain=ΟΣ-abc.gr|ος-abc.gr|foo.com',
                '||example.com^$domain=ος-abc.gr,badfilter',
            ]);
            const [{ ruleset, errors }] = map
                ? await converter.convert([filter], { withSourceMap: true })
                : await converter.convert([filter]);
            expect(errors).toEqual([]);
            const [rule] = await ruleset.getDeclarativeRules();
            expect(rule.condition.initiatorDomains?.slice().sort())
                .toEqual(['foo.com', 'xn---abc-zndy.gr']);
        });

        it('uses browser IDNA mapping for the excluded host of a CSP exception', async () => {
            const filter = createFilter(["$csp=script-src 'none'", "@@||cafe\u0301.example^$csp=script-src 'none'"]);
            const { ruleset, errors } = await converter.convertCspRules([filter]);
            expect(errors).toEqual([]);
            const [rule] = await ruleset.getDeclarativeRules();
            expect(rule.condition.excludedRequestDomains).toEqual(['xn--caf-dma.example']);
        });

        it('maps the same Unicode host consistently in patterns and modifiers', async () => {
            const filter = createFilter(['||ΟΣ-abc.gr^$domain=ΟΣ-abc.gr,to=~sub.ΟΣ-abc.gr']);
            const [{ ruleset, errors }] = await converter.convert([filter]);
            expect(errors).toEqual([]);
            expect(ruleset.getDeclarativeRules()[0].condition).toMatchObject({
                urlFilter: '||xn---abc-zndy.gr^',
                initiatorDomains: ['xn---abc-zndy.gr'],
                excludedRequestDomains: ['sub.xn---abc-zndy.gr'],
            });
        });

        it('converts network rules to declarative rules', async () => {
            const filter = createFilter(['||example.org^']);
            const [{ ruleset, errors, limitations }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules.length).toBeGreaterThanOrEqual(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||example.org^');
            expect(errors).toBeDefined();
            expect(limitations).toBeDefined();
        });

        it('converts a non-ASCII path to an ASCII-only urlFilter', async () => {
            const filter = createFilter(['||example.com/путь']);
            const [{ ruleset }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter)
                .toBe('||example.com/%D0%BF%D1%83%D1%82%D1%8C');
        });

        it('converts a non-ASCII path of an unanchored pattern to percent-encoding', async () => {
            const filter = createFilter(['example.com/путь']);
            const [{ ruleset }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter)
                .toBe('example.com/%D0%BF%D1%83%D1%82%D1%8C');
        });

        it('converts a non-ASCII hostname of an unanchored pattern to punycode', async () => {
            const filter = createFilter(['пример.рф^']);
            const [{ ruleset }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('xn--e1afmkfd.xn--p1ai^');
        });

        it('reports a broken $badfilter line once in the regular pass', async () => {
            // The CSP pass does not select `$badfilter` lines any more, so the
            // regular conversion owns their errors.
            const filter = createFilter(['||example.com^$badfilter,unknown']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('reports an unclosed regexp literal in $domain and drops the rule', async () => {
            const filter = createFilter([String.raw`||example.org^$domain=~/a\/|example.org`]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(RuleScanError);
            expect(errors[0].message).toContain('Unclosed regexp literal, no closing delimiter found');
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            String.raw`||example.org^$domain=~/a\/`,
            '||example.org^$domain=~//',
            '||example.org^$denyallow=/',
            String.raw`||example.org^$denyallow=/a\/`,
            String.raw`||example.org^$domain=/a\/`,
        ])('reports a slash-led domain value that is not a regexp literal: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(RuleScanError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            '||example.org^$domain=/a[/',
            '||example.org^$denyallow=/(/',
        ])('reports a regexp domain literal that does not compile: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(RuleScanError);
            expect(errors[0].message).toContain('Invalid regular expression as domain pattern');
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            ['||example.org^$domain=~*.example.com', 'Wildcards are only supported for top-level domains'],
            ['||example.org^$domain=*.example.com', 'Wildcards are only supported for top-level domains'],
            ['||example.org^$denyallow=*.example.com', '$denyallow does not support wildcards'],
            ['||example.org^$denyallow=example.*', '$denyallow does not support wildcards'],
        ])('reports an unsupported wildcard: %s', async (text, message) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(RuleScanError);
            expect(errors[0].message).toContain(message);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('drops a trailing wildcard that matches no host and keeps the other domains', async () => {
            const filter = createFilter(['||example.org^$domain=example.com|foo*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['example.com']);
        });

        it.each([
            '||example.org^$domain=foo*',
            '||example.org^$domain=*',
        ])('reports a permitted $domain list that loses every domain: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            '||example.org^$to=foo*',
            '||example.org^$to=*.example.com',
            '||example.org^$to=/foo/',
        ])('reports a permitted $to list that DNR cannot represent: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            String.raw`||ads^$to=/ex[0-9]+\.com/`,
        ])('reports a permitted $to regexp that DNR cannot represent: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            String.raw`||ads^$to=~/ex[0-9]+\.com/`,
            String.raw`||ads^$to=example.com|/ex[0-9]+\.org/`,
        ])('reports a partial or restricted $to regexp that DNR cannot represent: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(UnrepresentableDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps a permitted $to list that loses a wildcard matching no host', async () => {
            const filter = createFilter(['||ads^$to=example.com|foo*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const [declarativeRule] = await ruleset.getDeclarativeRules();
            expect(declarativeRule.condition.requestDomains).toEqual(['example.com']);
        });

        it.each([
            '||ads^$to=*|example.com',
            String.raw`||ads^$to=*|/ex[0-9]+\.com/`,
        ])('keeps a permitted $to list that contains a bare wildcard: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const [declarativeRule] = await ruleset.getDeclarativeRules();
            expect(declarativeRule.condition.requestDomains).toBeUndefined();
        });

        it('keeps both the permitted and the negated $to lists', async () => {
            const filter = createFilter(['||ads^$to=example.com|~evil.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const [declarativeRule] = await ruleset.getDeclarativeRules();
            expect(declarativeRule.condition.requestDomains).toEqual(['example.com']);
            expect(declarativeRule.condition.excludedRequestDomains).toEqual(['evil.com']);
        });

        it('reports a permitted $to regexp that is lost beside a negated list', async () => {
            const filter = createFilter(['||ads^$to=/foo/|example.com|~evil.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(UnrepresentableDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps the permitted $to list beside a negated wildcard that matches no host', async () => {
            const filter = createFilter(['||ads^$to=example.com|~foo*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const [declarativeRule] = await ruleset.getDeclarativeRules();
            expect(declarativeRule.condition.requestDomains).toEqual(['example.com']);
            expect(declarativeRule.condition.excludedRequestDomains).toBeUndefined();
        });

        it('reports a permitted $to wildcard that matches no host beside another', async () => {
            const filter = createFilter(['||ads^$to=foo*|~bar*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('reports a permitted $to regexp beside a negated wildcard that matches no host', async () => {
            const filter = createFilter(['||ads^$to=/foo/|~bar*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps requestDomains for a plain permitted $to value', async () => {
            const filter = createFilter(['||ads^$to=example.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.requestDomains).toEqual(['example.com']);
        });

        it('keeps a permitted $to wildcard that matches every host', async () => {
            const filter = createFilter(['||example.org^$to=*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.requestDomains).toBeUndefined();
        });

        it('reports a permitted $to list that loses every entry beside a negated one', async () => {
            const filter = createFilter(['||example.org^$to=~example.com|foo*']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps only excludedRequestDomains for a negated $to list', async () => {
            const filter = createFilter(['||example.org^$to=~sub.one.evil.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.requestDomains).toBeUndefined();
            expect(declarativeRules[0].condition.excludedRequestDomains).toEqual(['sub.one.evil.com']);
        });

        it('reports a negated $to regexp that DNR cannot represent', async () => {
            const filter = createFilter(['||ads^$to=example.com|~/foo/']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(UnrepresentableDomainsError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it.each([
            '||ads^$to=~a.com,denyallow=b.com',
            '||ads^$to=a.com,denyallow=b.com',
        ])('reports $denyallow combined with $to and converts nothing: %s', async (text) => {
            const filter = createFilter([text]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(RuleScanError);
            expect(errors[0].message).toContain('Modifiers $denyallow and $to cannot be used together');
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps a negated $to list without $denyallow', async () => {
            const filter = createFilter(['||ads^$to=~a.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const [declarativeRule] = await ruleset.getDeclarativeRules();
            expect(declarativeRule.condition.requestDomains).toBeUndefined();
            expect(declarativeRule.condition.excludedRequestDomains).toEqual(['a.com']);
        });

        it('keeps $denyallow without $to', async () => {
            const filter = createFilter(['||ads^$denyallow=b.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const [declarativeRule] = await ruleset.getDeclarativeRules();
            expect(declarativeRule.condition.excludedRequestDomains).toEqual(['b.com']);
        });

        it('still converts a plain domain value', async () => {
            const filter = createFilter(['||example.org^$domain=example.com']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['example.com']);
        });

        it('treats an escaped closing slash in the pattern as a basic rule', async () => {
            const filter = createFilter([String.raw`/a\/$script`]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe(String.raw`/a\/`);
            expect(declarativeRules[0].condition.regexFilter).toBeUndefined();
            expect(ruleset.getRegexpRulesCount()).toBe(0);
        });

        it('treats an unescaped closing slash in the pattern as a regexp rule', async () => {
            const filter = createFilter([String.raw`/a\\/$script`]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.regexFilter).toBe(String.raw`a\\`);
            expect(ruleset.getRegexpRulesCount()).toBe(1);
        });

        it('converts a non-ASCII hostname of a wildcard subdomain to punycode', async () => {
            const filter = createFilter(['||*.пример.рф^']);
            const [{ ruleset }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('*.xn--e1afmkfd.xn--p1ai^');
        });

        it('converts a non-ASCII hostname with an internal wildcard to punycode', async () => {
            const filter = createFilter(['||foo*.пример.рф^']);
            const [{ ruleset }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||foo*.xn--e1afmkfd.xn--p1ai^');
        });

        it('converts value-less $removeparam into a strip-all-query redirect, not a block', async () => {
            const filter = createFilter(['||example.org^$removeparam']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action).toEqual({
                type: 'redirect',
                redirect: {
                    transform: {
                        query: '',
                    },
                },
            });
            expect(declarativeRules[0].condition.urlFilter).toBe('||example.org^');
            expect(declarativeRules[0].condition.resourceTypes).toEqual(['main_frame', 'sub_frame']);
        });

        it('converts value-less $removeparam with $domain into a strip-all-query redirect, not a block', async () => {
            const filter = createFilter(['$removeparam,domain=example.org']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(2);
            expect(declarativeRules[0].action).toEqual({
                type: 'redirect',
                redirect: {
                    transform: {
                        query: '',
                    },
                },
            });
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['example.org']);
            expect(declarativeRules[0].condition.resourceTypes).toEqual(['main_frame', 'sub_frame']);
            expect(declarativeRules[1].action).toEqual(declarativeRules[0].action);
            expect(declarativeRules[1].condition).toMatchObject({
                requestDomains: ['example.org'],
                resourceTypes: ['main_frame'],
            });
            expect(declarativeRules[1].condition.initiatorDomains).toBeUndefined();
        });

        it('converts $removeparam with a value into a query transform', async () => {
            const filter = createFilter(['||example.org^$removeparam=utm_source']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action).toEqual({
                type: 'redirect',
                redirect: {
                    transform: {
                        queryTransform: {
                            removeParams: ['utm_source'],
                        },
                    },
                },
            });
        });

        it('keeps a rule whose value-bearing modifier value differs from the $badfilter value', async () => {
            const filter = createFilter([
                '||example.org^$removeparam=foo',
                '||example.org^$removeparam=bar,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action).toEqual({
                type: 'redirect',
                redirect: {
                    transform: {
                        queryTransform: {
                            removeParams: ['foo'],
                        },
                    },
                },
            });
        });

        it('removes a rule whose value-bearing modifier value matches the $badfilter value', async () => {
            const filter = createFilter([
                '||example.org^$removeparam=foo',
                '||example.org^$removeparam=foo,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps a rule on the domains that a $domain badfilter does not cancel', async () => {
            const filter = createFilter([
                '||example.org^$domain=foo.com|bar.com',
                '||example.org^$domain=foo.com,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['bar.com']);
        });

        it('excludes a subdomain that a $domain badfilter cancels', async () => {
            const filter = createFilter([
                '||example.org^$domain=foo.com|bar.com',
                '||example.org^$domain=foo.com|sub.bar.com,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['bar.com']);
            expect(declarativeRules[0].condition.excludedInitiatorDomains).toEqual(['sub.bar.com']);
        });

        it('excludes a concrete entry that a kept wildcard TLD entry covers', async () => {
            const filter = createFilter([
                '||example.org^$domain=example.*|example.com',
                '||example.org^$domain=example.com,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).not.toContain('example.com');
            expect(declarativeRules[0].condition.initiatorDomains).toContain('example.org');
            expect(declarativeRules[0].condition.excludedInitiatorDomains).toEqual(['example.com']);
        });

        it('excludes a wildcard entry that only overlaps a kept plain entry', async () => {
            const filter = createFilter([
                '||example.org^$domain=foo.com|example.com',
                '||example.org^$domain=foo.com|sub.example.*,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['example.com']);
            expect(declarativeRules[0].condition.excludedInitiatorDomains).toContain('sub.example.com');
        });

        it('excludes a plain entry that only overlaps a kept wildcard entry', async () => {
            const filter = createFilter([
                '||example.org^$domain=foo.com|sub.example.*',
                '||example.org^$domain=foo.com|example.com,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toContain('sub.example.com');
            expect(declarativeRules[0].condition.excludedInitiatorDomains).toEqual(['example.com']);
        });

        it('reports an empty-domains error when narrowing leaves only regexp domains', async () => {
            const filter = createFilter([
                '/some$domain=example.com|/^ads\\./',
                '/some$domain=example.com,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            // DNR cannot express a regexp domain, so the narrowed rule would
            // match everywhere. The converter reports it instead of converting it.
            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(EmptyDomainsError);
            // The message names the narrowed list, not only the original rule.
            expect((errors[0] as EmptyDomainsError).message).toContain('"/^ads\\./"');
        });

        it('removes a rule that a $domain badfilter cancels for every domain', async () => {
            const filter = createFilter([
                '||example.org^$domain=foo.com',
                '||example.org^$domain=foo.com|bar.com,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('removes a rule that a regexp $domain badfilter could cancel on a kept domain', async () => {
            const filter = createFilter([
                '||example.org^$domain=example.com|/foo/',
                '||example.org^$domain=/foo/,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            // DNR cannot exclude a regexp domain, so the narrowed rule would
            // apply on the domains that the badfilter cancels. The converter
            // cancels the rule completely instead.
            expect(errors).toHaveLength(0);
            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('removes a rule when a later regexp $domain badfilter covers a kept domain', async () => {
            const filter = createFilter([
                '||example.org^$domain=a.com|b.com',
                '||example.org^$domain=a.com,badfilter',
                '||example.org^$domain=a.com|/b/,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps a rule when a later regexp $domain badfilter matches only a removed domain', async () => {
            const filter = createFilter([
                '||example.org^$domain=a.com|b.com',
                '||example.org^$domain=a.com,badfilter',
                '||example.org^$domain=a.com|/^a\\.com$/,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['b.com']);
        });

        it('keeps an exception rule narrowed when a regexp $domain badfilter covers a kept domain', async () => {
            const filter = createFilter([
                '||example.org^',
                '@@||example.org^$domain=a.com|b.com|/foo/',
                '@@||example.org^$domain=a.com|/foo/,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(2);

            const exception = declarativeRules.find((rule) => rule.action.type === RuleActionType.Allow);
            expect(exception?.condition.initiatorDomains).toEqual(['b.com']);
        });

        it('keeps a rule when a literal regexp only covers an excluded subdomain', async () => {
            const filter = createFilter([
                '||example.org^$domain=bar.com|baz.com',
                '||example.org^$domain=baz.com|sub.bar.com|/^sub\\.bar\\.com$/,badfilter',
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.initiatorDomains).toEqual(['bar.com']);
            expect(declarativeRules[0].condition.excludedInitiatorDomains).toEqual(['sub.bar.com']);
        });

        it('does not convert a $badfilter rule that also carries a convertible modifier', async () => {
            const filter = createFilter([
                "||example.org^$csp=script-src 'self'",
                "||example.org^$csp=script-src 'none',badfilter",
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            // Only the target rule is converted; the $badfilter rule must not
            // become a rule that appends its own directive.
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action).toEqual({
                type: 'modifyHeaders',
                responseHeaders: [{
                    header: 'Content-Security-Policy',
                    operation: 'append',
                    value: "script-src 'self'",
                }],
            });
        });

        it('negates a $csp rule whose value matches the $badfilter value', async () => {
            const filter = createFilter([
                "||example.org^$csp=script-src 'self'",
                "||example.org^$csp=script-src 'self',badfilter",
            ]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toHaveLength(0);
            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('adds a main_frame rule that matches $domain against the request URL for a $csp rule', async () => {
            const filter = createFilter(["*$document,csp=script-src-attr 'none',domain=example.org"]);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(2);

            const initiatorRule = declarativeRules.find((rule) => rule.condition.initiatorDomains);
            expect(initiatorRule?.condition).toMatchObject({
                initiatorDomains: ['example.org'],
                resourceTypes: ['main_frame'],
            });

            const targetRule = declarativeRules.find((rule) => rule.condition.requestDomains);
            expect(targetRule?.condition).toMatchObject({
                requestDomains: ['example.org'],
                resourceTypes: ['main_frame'],
            });
            expect(targetRule?.condition.initiatorDomains).toBeUndefined();
            expect(targetRule?.action).toEqual(initiatorRule?.action);
        });

        it.each([
            ['first', '?cvid=tracking&q=adguard', '?q=adguard'],
            ['middle', '?q=adguard&cvid=tracking&form=QBRE', '?q=adguard&form=QBRE'],
            ['last', '?q=adguard&cvid=tracking', '?q=adguard'],
            ['only', '?cvid=tracking', ''],
        ])('removes a named parameter in the %s query position', async (_, query, expectedQuery) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);

            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);
            const url = new URL(`https://bing.com/search${query}`);

            expect(regexp.test(url.href)).toBe(true);
            const removeParams = declarativeRule.action.redirect?.transform?.queryTransform?.removeParams;
            expect(removeParams).toEqual(['cvid']);
            removeParams!.forEach((param) => url.searchParams.delete(param));
            expect(url.href).toBe(`https://bing.com/search${expectedQuery}`);
            expect(regexp.test(url.href)).toBe(false);
        });

        it.each([
            { name: 'simple default', withSourceMap: false, matchCase: false },
            { name: 'simple match-case', withSourceMap: false, matchCase: true },
            { name: 'source-map default', withSourceMap: true, matchCase: false },
            { name: 'source-map match-case', withSourceMap: true, matchCase: true },
        ])('preserves long named parameter rules when generated RE2 exceeds its budget ($name)', async ({
            withSourceMap,
            matchCase,
        }) => {
            const pattern = '||subdomain.example-long-domain.co.uk/path/segment^';
            const rule = `${pattern}$removeparam=cvid${matchCase ? ',match-case' : ''}`;
            const filter = createFilter([rule]);
            const [{ ruleset, errors }] = withSourceMap
                ? await converter.convert([filter], { withSourceMap: true })
                : await converter.convert([filter]);

            expect(errors).toEqual([]);
            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            expect(ruleset.getRegexpRulesCount()).toBe(0);

            const [declarativeRule] = declarativeRules;
            const regexp = createUrlMatcher(declarativeRule.condition);
            const removeParams = declarativeRule.action.redirect?.transform?.queryTransform?.removeParams;
            expect(removeParams).toEqual(['cvid']);
            expect(regexp.test('https://subdomain.example-long-domain.co.uk/PATH/SEGMENT?q=keep&cvid=tracking'))
                .toBe(!matchCase);

            for (const query of ['?q=keep&cvid=tracking&control=keep', '?q=keep&cvid=tracking']) {
                const url = new URL(`https://subdomain.example-long-domain.co.uk/path/segment${query}`);
                expect(regexp.test(url.href)).toBe(true);
                removeParams!.forEach((param) => url.searchParams.delete(param));
                expect(regexp.test(url.href)).toBe(false);
            }
        });

        it('preserves removal rule restrictions after a generated RE2 rejection', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter([
                    '||subdomain.example-long-domain.co.uk/path/segment^$removeparam=cvid,'
                    + 'domain=origin.example,to=subdomain.example-long-domain.co.uk,important,xmlhttprequest',
                ]),
            ]);

            expect(errors).toEqual([]);
            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);
            const [declarativeRule] = declarativeRules;
            expect(declarativeRule.condition.initiatorDomains).toEqual(['origin.example']);
            expect(declarativeRule.condition.requestDomains).toEqual(['subdomain.example-long-domain.co.uk']);
            expect(declarativeRule.condition.resourceTypes).toEqual(['xmlhttprequest']);
            expect(declarativeRule.priority).toBeGreaterThan(1_000_000);
            expect(declarativeRule.action.redirect?.transform?.queryTransform?.removeParams).toEqual(['cvid']);
            const regexp = createUrlMatcher(declarativeRule.condition);
            expect(regexp.test('https://subdomain.example-long-domain.co.uk/path/segment?q=keep&cvid=tracking'))
                .toBe(true);
            expect(regexp.test('https://subdomain.example-long-domain.co.uk/path/segment?q=keep')).toBe(false);
        });

        it('keeps unsupported source regex rules as conversion errors', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter([
                    '/(?<=test)example/$removeparam=cvid',
                    '/(?<=test)example/$script',
                ]),
            ]);

            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(2);
            errors.forEach((error) => expect(error).toBeInstanceOf(UnsupportedRegexpError));
        });

        it.each([
            'https://bing.com/search?q=adguard',
            'https://bing.com/search?other_cvid=tracking',
            'https://bing.com/search?cvid_extra=tracking',
            'https://bing.com/search/cvid=tracking?control=keep',
            'https://bing.com/search?control=keep#cvid=tracking',
            'https://bing.com/search#?cvid=tracking',
            'https://bing.com/search?q=?cvid=tracking',
            'https://bing.com:8443/search?cvid=tracking',
            'https://bing.com/searchother?cvid=tracking',
            'https://bing.com/other?cvid=tracking',
            'https://other.example/search?cvid=tracking',
        ])('keeps named parameter removal scoped for %s', async (url) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);

            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);

            expect(regexp.test(url)).toBe(false);
        });

        it.each([
            '||bing.com^$removeparam=cvid',
            '|https://bing.com/search^$removeparam=cvid',
            '||bing.com/search^$removeparam=%63vid',
        ])('matches the first parameter for %s', async (rule) => {
            const [{ ruleset, errors }] = await converter.convert([createFilter([rule])]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);

            expect(regexp.test('https://bing.com/search?cvid=tracking&q=adguard')).toBe(true);
            expect(regexp.test('https://bing.com/search?q=adguard')).toBe(false);
        });

        it.each([
            'https://www.bing.com/search?cvid=tracking',
            'https://bing.com/search/subpage?cvid=tracking',
        ])('retains the original scope for %s', async (url) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);

            expect(regexp.test(url)).toBe(true);
        });

        it.each([
            ['search^', 'https://example.test/?q=search&x=1&cvid=tracking'],
            ['bing.com^', 'https://example.test/?q=bing.com&x=1&cvid=tracking'],
        ])('retains an unanchored %s pattern match inside the query', async (pattern, requestUrl) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter([`${pattern}$removeparam=cvid`]),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);
            const url = new URL(requestUrl);

            expect(new RegExp(SimpleRegex.patternToRegexp(pattern)).test(url.href)).toBe(true);
            expect(url.searchParams.has('cvid')).toBe(true);
            expect(regexp.test(url.href)).toBe(true);
            url.searchParams.delete('cvid');
            expect(regexp.test(url.href)).toBe(false);
        });

        it.each([
            'https://example.test/?q=search?cvid=tracking',
            'https://example.test/?q=search?cvid=tracking&control=keep',
            'https://example.test/?q=search?cvid=tracking#fragment',
        ])('does not treat a nested question mark as the query boundary for %s', async (requestUrl) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);
            const url = new URL(requestUrl);

            expect(url.searchParams.has('cvid')).toBe(false);
            expect(regexp.test(url.href)).toBe(false);
        });

        it('keeps a no-op higher-priority rule from masking a real parameter removal', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter([
                    'search^$removeparam=cvid,important',
                    '||other.example^$removeparam=form',
                ]),
            ]);
            expect(errors).toEqual([]);
            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(2);
            const url = new URL('https://other.example/?return=search?cvid=tracking&form=drop');
            expect(url.searchParams.has('cvid')).toBe(false);
            expect(url.searchParams.has('form')).toBe(true);

            const matchingRules = declarativeRules.filter((rule) => (
                createUrlMatcher(rule.condition).test(url.href)
            ));
            expect(matchingRules).toHaveLength(1);
            expect(matchingRules[0].action.redirect?.transform?.queryTransform?.removeParams).toEqual(['form']);
        });

        it.each([
            'https://user:pass@bing.com/search?q=hello&cvid=tracking',
            'https://user:pass@bing.com/search?cvid=tracking&q=hello',
            'https://user:pass@bing.com/search?cvid=tracking',
            'https://user@bing.com/search?q=hello&cvid=tracking',
            'https://:pass@bing.com/search?q=hello&cvid=tracking',
            'https://user:pass@www.bing.com/search?q=hello&cvid=tracking',
        ])('retains domain-anchor matches for a request with credentials: %s', async (requestUrl) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);
            const url = new URL(requestUrl);

            expect(url.hostname === 'bing.com' || url.hostname.endsWith('.bing.com')).toBe(true);
            expect(url.searchParams.has('cvid')).toBe(true);
            expect(regexp.test(url.href)).toBe(true);
            url.searchParams.delete('cvid');
            expect(regexp.test(url.href)).toBe(false);
        });

        it.each([
            'https://bing.com@other.example/search?q=hello&cvid=tracking',
            'https://user:pass@bing.com.evil.example/search?q=hello&cvid=tracking',
            'https://user:pass@bing.com/other?q=hello&cvid=tracking',
            'https://user:pass@bing.com/search?q=hello',
        ])('preserves domain and path scope with credentials for %s', async (requestUrl) => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const url = new URL(requestUrl);

            expect(createUrlMatcher(declarativeRule.condition).test(url.href)).toBe(false);
        });

        it('keeps a domain-only named parameter rule on the native URL filter', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();

            expect(declarativeRule.condition.urlFilter).toBe('||bing.com^*^cvid=');
            expect(declarativeRule.condition.regexFilter).toBeUndefined();
            expect(ruleset.getRegexpRulesCount()).toBe(0);
        });

        it('keeps a scheme-anchored named parameter rule without a path on the native URL filter', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['|https://bing.com^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();

            expect(declarativeRule.condition.urlFilter).toBe('|https://bing.com^*^cvid=');
            expect(declarativeRule.condition.regexFilter).toBeUndefined();
            expect(ruleset.getRegexpRulesCount()).toBe(0);
        });

        it('uses a regexp for a named parameter rule with a path', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();

            expect(declarativeRule.condition.urlFilter).toBeUndefined();
            expect(declarativeRule.condition.regexFilter).toBeDefined();
            expect(ruleset.getRegexpRulesCount()).toBe(1);
        });

        it('matches a domain-only rule when the parameter is the first one', async () => {
            const [{ ruleset }] = await converter.convert([createFilter(['||bing.com^$removeparam=cvid'])]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const matcher = createUrlMatcher(declarativeRule.condition);

            expect(matcher.test('https://bing.com/?cvid=tracking&q=adguard')).toBe(true);
            expect(matcher.test('https://bing.com/search?cvid=tracking&q=adguard')).toBe(true);
        });

        it('matches a domain-only rule when the parameter is in the middle', async () => {
            const [{ ruleset }] = await converter.convert([createFilter(['||bing.com^$removeparam=cvid'])]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const matcher = createUrlMatcher(declarativeRule.condition);

            expect(matcher.test('https://bing.com/search?q=adguard&cvid=tracking&form=QBRE')).toBe(true);
        });

        it('matches a domain-only rule when the parameter is the last one', async () => {
            const [{ ruleset }] = await converter.convert([createFilter(['||bing.com^$removeparam=cvid'])]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const matcher = createUrlMatcher(declarativeRule.condition);

            expect(matcher.test('https://bing.com/search?q=adguard&cvid=tracking')).toBe(true);
        });

        it('matches a domain-only rule when the parameter is the only one', async () => {
            const [{ ruleset }] = await converter.convert([createFilter(['||bing.com^$removeparam=cvid'])]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const matcher = createUrlMatcher(declarativeRule.condition);

            expect(matcher.test('https://bing.com/search?cvid=tracking')).toBe(true);
        });

        it('stops matching a domain-only rule once the parameter is removed', async () => {
            const [{ ruleset }] = await converter.convert([createFilter(['||bing.com^$removeparam=cvid'])]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const matcher = createUrlMatcher(declarativeRule.condition);

            expect(matcher.test('https://bing.com/search?q=adguard')).toBe(false);
            expect(matcher.test('https://bing.com/search?other_cvid=tracking')).toBe(false);
            expect(matcher.test('https://other.example/search?cvid=tracking')).toBe(false);
        });

        it('retains an at-sign as a separator within the request path', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const url = new URL('https://bing.com/search@sub?cvid=tracking');

            expect(createUrlMatcher(declarativeRule.condition).test(url.href)).toBe(true);
        });

        it('escapes punctuation in named parameters', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter(['||bing.com/search^$removeparam=cvid.foo']),
            ]);
            expect(errors).toEqual([]);
            const [declarativeRule] = ruleset.getDeclarativeRules();
            const regexp = createUrlMatcher(declarativeRule.condition);

            expect(regexp.test('https://bing.com/search?cvid.foo=tracking')).toBe(true);
            expect(regexp.test('https://bing.com/search?cvidXfoo=tracking')).toBe(false);
        });

        it.each([
            ['||bing.com/search$removeparam=cvid', 1],
            ['$removeparam=cvid,domain=bing.com', 2],
            ['||bing.com/search^$removeparam', 1],
            ['||bing.com/search^$removeparam=cvid|form', 1],
            ['||bing.com/search*^$removeparam=cvid', 1],
            ['||bing.com/search?q=adguard^$removeparam=cvid', 1],
            ['||bing.com/search#fragment^$removeparam=cvid', 1],
            ['||bing.com/search^path^$removeparam=cvid', 1],
        ])('keeps %s rules within the non-regex rule quota', async (rule, expectedRulesCount) => {
            const [{ ruleset, errors }] = await converter.convert([createFilter([rule])]);
            expect(errors).toEqual([]);
            expect(ruleset.getDeclarativeRules()).toHaveLength(expectedRulesCount);
            expect(ruleset.getRegexpRulesCount()).toBe(0);
        });

        it('chains named parameter redirects without repeating a completed removal', async () => {
            const [{ ruleset, errors }] = await converter.convert([
                createFilter([
                    '||bing.com/search^$removeparam=cvid',
                    '||bing.com/search^$removeparam=form',
                ]),
            ]);
            expect(errors).toEqual([]);
            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(2);
            const url = new URL('https://bing.com/search?cvid=tracking&q=adguard&form=QBRE');

            for (let hop = 0; hop < 2; hop += 1) {
                const matchingRules = declarativeRules.filter((rule) => (
                    createUrlMatcher(rule.condition).test(url.href)
                ));
                expect(matchingRules).toHaveLength(2 - hop);
                const [matchingRule] = matchingRules;
                const removeParams = matchingRule.action.redirect?.transform?.queryTransform?.removeParams;
                expect(removeParams).toHaveLength(1);
                removeParams!.forEach((param) => url.searchParams.delete(param));
            }

            expect(url.href).toBe('https://bing.com/search?q=adguard');
            expect(declarativeRules.some((rule) => createUrlMatcher(rule.condition).test(url.href))).toBe(false);
        });

        it('reports a conversion error (not a block) for an undecodable $removeparam value', async () => {
            const filter = createFilter(['||example.org^$removeparam=%zz']);
            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(UnsupportedModifierError);
        });

        it('applies an unanchored $urltransform pattern to the query string', async () => {
            vi.spyOn(re2Validator, 'isRegexSupported').mockResolvedValueOnce(true);

            const filter = createFilter([
                '||safebooru.org^$urltransform=/order%3A/sort%3A/i',
            ]);
            const requestUrl = 'https://safebooru.org/index.php?page=post&s=list&tags=order%3ascore';
            const expectedUrl = 'https://safebooru.org/index.php?page=post&s=list&tags=sort%3Ascore';

            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toEqual([]);

            const [declarativeRule] = ruleset.getDeclarativeRules();
            const { regexFilter, isUrlFilterCaseSensitive } = declarativeRule.condition;
            const regexSubstitution = declarativeRule.action.redirect?.regexSubstitution;

            expect(regexFilter).toBeDefined();
            expect(regexSubstitution).toBeDefined();

            const flags = isUrlFilterCaseSensitive === false ? 'i' : '';
            const regexp = new RegExp(regexFilter!, flags);
            const jsSubstitution = regexSubstitution!.replace(/\\([0-9])/g, '$$$1');

            expect(requestUrl.replace(regexp, jsSubstitution)).toBe(expectedUrl);
        });

        it('converts an escaped comma in $urltransform to a literal comma', async () => {
            const filter = createFilter([
                String.raw`||example.org^$urltransform=/\/list\/(\d{1\,3})\,(\d+)/\/list\/\$2\,\$1/,important`,
            ]);
            const requestUrl = 'https://example.org/list/12,3456?x=1';
            const expectedUrl = 'https://example.org/list/3456,12?x=1';

            const [{ ruleset, errors }] = await converter.convert([filter]);

            expect(errors).toEqual([]);

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(1);

            const [{ condition, action }] = declarativeRules;
            const matches = createUrlMatcher(condition).exec(requestUrl);
            const redirectUrl = action.redirect?.regexSubstitution?.replace(
                /\\([0-9])/g,
                (_, group) => matches?.[Number(group)] ?? '',
            );

            expect(redirectUrl).toBe(expectedUrl);
        });

        it('assigns a rule set id based on filter id', async () => {
            const filterId = 42;
            const filter = createFilter(['||example.org^'], filterId);
            const [{ ruleset }] = await converter.convert([filter]);

            expect(ruleset.getId()).toBe(FilterConverter.getRulesetId(filterId));
        });

        it('handles empty lines in filter list', async () => {
            const filter = createFilter([
                '||example.org^',
                '',
                '||example.com^',
                '',
                '',
                '||example.net^',
            ]);
            const [{ ruleset }] = await converter.convert([filter]);
            const declarativeRules = ruleset.getDeclarativeRules();

            // Three valid network rules should produce 3 declarative rules
            expect(declarativeRules).toHaveLength(3);
        });

        it('returns counters', async () => {
            const filter = createFilter([
                '||example.com^',
                '@@||example.io^',
            ]);
            const [{ ruleset }] = await converter.convert([filter]);

            expect(ruleset.getSafeRulesCount()).toStrictEqual(2);
        });

        it('does not throw on conversion errors', async () => {
            const filter = createFilter([
                '||example.com^',
                // Unsupported modifier will produce a conversion error
                '||example.org^$ping',
            ]);
            const [{ ruleset }] = await converter.convert([filter]);

            // At least the valid rule should be converted
            expect(ruleset.getSafeRulesCount()).toBeGreaterThanOrEqual(1);
        });
    });

    describe('convert (combined)', () => {
        it('converts multiple filters into one combined ruleset', async () => {
            const filter1 = createFilter(['||example.com^'], 1);
            const filter2 = createFilter(['||example.net^'], 2);

            const [{ ruleset }] = await converter.convert(
                [filter1, filter2],
                { combine: true },
            );

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(2);
            expect(ruleset.getId()).toBe(FilterConverter.COMBINED_RULESET_ID);
        });
    });

    describe('empty filters (fresh install)', () => {
        // Reproduces AG-55141: on a fresh install the user rules (0), allowlist
        // (100) and blocking-page trusted domains (-10) dynamic filters are all
        // empty. They must convert to zero rules without producing errors.
        it('converts empty filters to zero rules without errors', async () => {
            const userRules = createFilter([], 0);
            const allowlist = createFilter([], 100);
            const trustedDomains = createFilter([], -10);

            const [{ ruleset, errors }] = await converter.convert(
                [allowlist, trustedDomains, userRules],
                { combine: true },
            );
            const declarativeRules = ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(ruleset.getSafeRulesCount()).toBe(0);
            expect(declarativeRules).toHaveLength(0);
        });

        it('converts non-empty filters while ignoring empty ones, without errors', async () => {
            const emptyUserRules = createFilter([], 0);
            const allowlist = createFilter(['||example.org^'], 100);

            const [{ ruleset, errors }] = await converter.convert(
                [allowlist, emptyUserRules],
                { combine: true },
            );
            const declarativeRules = ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules.length).toBeGreaterThan(0);
        });

        it('rejects with UnavailableFilterSourceError when a filter source is genuinely unavailable', async () => {
            const failingFilter = new Filter(
                100,
                async () => {
                    throw new Error('source failure');
                },
            );

            await expect(converter.convert([failingFilter], { combine: true }))
                .rejects.toThrow(UnavailableFilterSourceError);
        });
    });

    describe('respects limitations', () => {
        it('limits max number of rules', async () => {
            const filter = createFilter([
                '||example1.com^',
                '||example2.com^',
                '||example3.com^',
            ]);
            const [{ ruleset, limitations }] = await converter.convert(
                [filter],
                { maxNumberOfRules: 2 },
            );

            const declarativeRules = ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(2);
            expect(limitations.length).toBeGreaterThanOrEqual(1);
        });
    });

    describe('checks converter options', () => {
        it('throws error when empty resources path provided', async () => {
            const filter = createFilter(['||example.org^']);
            const resourcesPath = '';
            const convert = async (): Promise<void> => {
                await converter.convert([filter], { resourcesPath });
            };

            const msg = 'Path to web accessible resources should '
                + `start with a leading slash: ${resourcesPath}`;
            await expect(convert).rejects.toThrow(new ResourcesPathError(msg));
        });

        it('throws error if the resources path does not start with a slash', async () => {
            const filter = createFilter(['||example.org^']);
            const resourcesPath = 'path';
            const convert = async (): Promise<void> => {
                await converter.convert([filter], { resourcesPath });
            };

            const msg = 'Path to web accessible resources should '
                + `start with a leading slash: ${resourcesPath}`;
            await expect(convert).rejects.toThrow(new ResourcesPathError(msg));
        });

        it('throws error if the resources path ended with a slash', async () => {
            const filter = createFilter(['||example.org^']);
            const resourcesPath = '/path/';
            const convert = async (): Promise<void> => {
                await converter.convert([filter], { resourcesPath });
            };

            const msg = 'Path to web accessible resources should '
                + `not end with a slash: ${resourcesPath}`;
            await expect(convert).rejects.toThrow(new ResourcesPathError(msg));
        });

        it('throws error if max number of rules is equal to or less than 0', async () => {
            const filter = createFilter(['||example.org^']);
            const maxNumberOfRules = 0;
            const convert = async (): Promise<void> => {
                await converter.convert([filter], { maxNumberOfRules });
            };

            const msg = 'Maximum number of rules cannot be equal or less than 0';
            await expect(convert).rejects.toThrow(new EmptyOrNegativeNumberOfRulesError(msg));
        });

        it('throws error if max number of regexp rules is less than 0', async () => {
            const filter = createFilter(['||example.org^']);
            const maxNumberOfRegexpRules = -1;
            const convert = async (): Promise<void> => {
                await converter.convert([filter], { maxNumberOfRegexpRules });
            };

            const msg = 'Maximum number of regexp rules cannot be less than 0';
            await expect(convert).rejects.toThrow(new NegativeNumberOfRulesError(msg));
        });

        it('throws error if max number of unsafe rules is less than 0', async () => {
            const filter = createFilter(['||example.org^']);
            const maxNumberOfUnsafeRules = -1;
            const convert = async (): Promise<void> => {
                await converter.convert([filter], { maxNumberOfUnsafeRules });
            };

            const msg = 'Maximum number of unsafe rules cannot be less than 0';
            await expect(convert).rejects.toThrow(new NegativeNumberOfRulesError(msg));
        });
    });
});
