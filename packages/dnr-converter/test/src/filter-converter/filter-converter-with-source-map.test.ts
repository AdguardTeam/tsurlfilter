import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { ResourceType, RuleActionType } from '../../../src/declarative-rule';
import { UnsupportedRegexpError } from '../../../src/errors/conversion-errors';
import {
    EmptyOrNegativeNumberOfRulesError,
    NegativeNumberOfRulesError,
    ResourcesPathError,
} from '../../../src/errors/converter-options-errors';
import { type IFilter } from '../../../src/filter/types';
import { FilterConverter } from '../../../src/filter-converter/filter-converter';
import { re2Validator } from '../../../src/re2-regexp/re2-validator';
import { regexValidatorNode } from '../../../src/re2-regexp/regex-validator-node';
import { Rule } from '../../../src/rule/rule';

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
        getRuleByIndex: async (index: number) => {
            const lines = content.split('\n');
            let offset = 0;
            for (const line of lines) {
                if (offset === index) {
                    return line;
                }
                offset += line.length + 1;
            }
            throw new Error(`No rule at index ${index}`);
        },
        getContent: async (): Promise<string> => content,
        unloadContent: () => {},
    };
};

/**
 * Creates a test IFilter which reports whether the user trusts it.
 *
 * @param rules Array of rule text strings.
 * @param filterId Filter list ID.
 * @param trusted Whether the filter is trusted.
 *
 * @returns IFilter mock.
 */
const createFilterWithTrust = (rules: string[], filterId: number, trusted: boolean): IFilter => ({
    ...createFilter(rules, filterId),
    isTrusted: () => trusted,
});

describe('FilterConverter (withSourceMap: true)', () => {
    const converter = new FilterConverter();
    const withSourceMapOptions = { withSourceMap: true } as const;

    describe('convertCspRules', () => {
        it('reports a failed blocker once and keeps it out of resolution', async () => {
            // The rule parses as a CSP rule, but its regexp cannot be
            // expressed in DNR, so the preflight rejects it and it cannot
            // cancel anything.
            const filter = createFilter([
                "/a(b)\\1/$csp=script-src 'none'",
                '@@||example.com^$csp',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(UnsupportedRegexpError);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('skips an unreadable filter and reports it instead of failing', async () => {
            const unreadableFilter: IFilter = {
                getId: () => 1,
                getRuleByIndex: async () => '',
                getContent: async () => {
                    throw new Error('offline');
                },
                unloadContent: () => {},
            };
            const blockingFilter = createFilter([
                "||example.com^$csp=script-src 'none'",
            ], 2);

            const { ruleset, errors } = await converter.convertCspRules([
                unreadableFilter,
                blockingFilter,
            ]);

            expect(errors).toHaveLength(1);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(1);
        });

        it('converts a cross-filter CSP exception to excludedRequestDomains', async () => {
            const blockingFilter = createFilter([
                "$csp=script-src 'none'",
            ], 1);
            const exceptionFilter = createFilter([
                "@@||cdn.example.com^$csp=script-src 'none'",
            ], 2);

            const { ruleset, errors } = await converter.convertCspRules([
                blockingFilter,
                exceptionFilter,
            ]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.excludedRequestDomains).toEqual(['cdn.example.com']);
            expect(errors).toHaveLength(0);
        });

        it('converts a CSP rule where csp is not the first modifier', async () => {
            const filter = createFilter([
                "*$document,csp=script-src-attr 'none'",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(errors).toHaveLength(0);
        });

        it('converts a CSP alias rule where the alias is not the first modifier', async () => {
            const filter = createFilter([
                '*$document,inline-script',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(errors).toHaveLength(0);
        });

        it('removes a CSP rule negated by a $badfilter rule', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none'",
                "||example.com^$csp=script-src 'none',badfilter",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });

        it('removes a CSP rule negated by an exception with the same condition', async () => {
            const filter = createFilter([
                '||playzone.cz^$csp=child-src *',
                '@@||playzone.cz^$csp=child-src *',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });

        it('removes a valued CSP rule negated by a value-less exception', async () => {
            const filter = createFilter([
                '||playzone.cz^$csp=child-src *',
                '@@||playzone.cz^$csp',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });

        it('removes a CSP rule negated by an identical exact URL exception', async () => {
            const filter = createFilter([
                "|https://example.com/path|$csp=script-src 'none'",
                "@@|https://example.com/path|$csp=script-src 'none'",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });

        it('keeps a case-sensitive CSP rule when the $match-case exception cannot match', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',match-case",
                '@@||EXAMPLE.COM^$csp,match-case',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(errors).toHaveLength(0);
        });

        it('converts a Unicode domain anchor to a valid punycode URL filter', async () => {
            const filter = createFilter([
                "||b\u00fccher.localtest.me^$csp=script-src 'none'",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||xn--bcher-kva.localtest.me^');
            expect(errors).toHaveLength(0);
        });

        it('keeps an explicit port out of the punycoded hostname', async () => {
            const filter = createFilter([
                "||b\u00fccher.localtest.me:8080^$csp=script-src 'none'",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||xn--bcher-kva.localtest.me:8080^');
            expect(errors).toHaveLength(0);
        });

        it('keeps an explicit port for an ASCII hostname', async () => {
            const filter = createFilter([
                "||example.com:8080^$csp=script-src 'none'",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||example.com:8080^');
            expect(errors).toHaveLength(0);
        });

        it('cancels a blocking rule with an excluded $domain condition', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',domain=~foo.com",
                '@@||example.com^$csp',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });

        it('keeps a blocking rule when the exception excludes another domain', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',domain=~foo.com",
                '@@||example.com^$csp,domain=~bar.com',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            // A rule with an excluded-only `$domain` also gets the additional
            // document rule, so the header is appended on browser-started
            // navigations, which have no initiator.
            expect(declarativeRules).toHaveLength(2);
            expect(declarativeRules[0].condition.excludedInitiatorDomains).toEqual(['foo.com']);
            expect(declarativeRules[1].condition.resourceTypes).toEqual([ResourceType.MainFrame]);
            expect(declarativeRules[1].condition.excludedRequestDomains).toEqual(['foo.com']);
            expect(errors).toHaveLength(1);
        });

        it('does not exclude a domain from a blocker with an additional main_frame rule', async () => {
            const filter = createFilter([
                "$csp=script-src 'none',domain=a.com",
                '@@||a.com^$csp,domain=a.com',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            // The exception matches `$domain` by the initiator only, so
            // excluding `a.com` would also drop the policy from a navigation
            // to `a.com` without an initiator.
            expect(declarativeRules).toHaveLength(2);
            declarativeRules.forEach(({ condition }) => {
                expect(condition.excludedRequestDomains).toBeUndefined();
            });
            expect(errors).toHaveLength(1);
        });

        it('excludes a domain by an exception with $domain from a blocker without a main_frame rule', async () => {
            const filter = createFilter([
                "$csp=script-src 'none',subdocument,domain=a.com",
                '@@||b.com^$csp,domain=a.com',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.excludedRequestDomains).toEqual(['b.com']);
            expect(errors).toHaveLength(0);
        });

        it('excludes a domain from a main_frame blocker when the target domains do not overlap', async () => {
            const filter = createFilter([
                "$csp=script-src 'none',domain=a.com|b.com",
                '@@||cdn.example.com^$csp,domain=a.com|b.com',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            // `cdn.example.com` cannot intersect `requestDomains [a.com,b.com]`
            // of the additional rule, and the base rule is covered by the
            // initiator coverage, so the exclusion is resolvable.
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(2);
            expect(declarativeRules[0].condition.excludedRequestDomains).toEqual(['cdn.example.com']);
            expect(declarativeRules[1].condition.requestDomains).toEqual(['a.com', 'b.com']);
            expect(declarativeRules[1].condition.excludedRequestDomains).toEqual(['cdn.example.com']);
        });

        it('resolves the source rule of a selected line by its original offset', async () => {
            const filter = createFilter([
                '||ads.example^',
                '||tracker.example^',
                "||example.com^$csp=script-src 'none'",
                '||another.example^',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(await ruleset.getRulesById(declarativeRules[0].id)).toEqual([
                { filterId: 1, sourceRule: "||example.com^$csp=script-src 'none'" },
            ]);
        });

        it('converts rules with CSP aliases', async () => {
            const filter = createFilter([
                '||example.com^$inline-script',
                '||example.org^$inline-font',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(2);
        });

        it('does not parse filters without CSP-related rules', async () => {
            const filter = createFilter([
                '||csp.example.com^',
                'invalid rule',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);

            expect(errors).toHaveLength(0);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('leaves a rule with a higher-priority action to the regular pass', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',redirect=noopjs",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter], '/resources');

            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });

        it('reports a rule combining $csp with $cookie', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',cookie",
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(1);
        });

        it('reports a blocking rule with an empty $csp directive', async () => {
            const filter = createFilter(['||example.com^$csp'], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(1);
        });

        it('accepts an allowlist rule with an empty $csp directive', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none'",
                '@@||example.com^$csp',
            ], 1);

            const { ruleset, errors } = await converter.convertCspRules([filter]);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(0);
        });
    });

    describe('convert (per-filter mode)', () => {
        it('can exclude CSP rules from regular source-map conversion', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none'",
                '||ads.example^',
            ], 1);

            const [{ ruleset, errors }] = await converter.convert([filter], {
                excludeCspRules: true,
                withSourceMap: true,
            });
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||ads.example^');
            expect(errors).toHaveLength(0);
        });

        it('reports a broken CSP rule once when CSP rules are excluded', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',removeparam=x",
            ], 1);

            const [{ errors }] = await converter.convert([filter], {
                excludeCspRules: true,
                withSourceMap: true,
            });

            expect(errors).toHaveLength(0);
        });

        it('keeps a rule combining $csp with $redirect in the regular conversion', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',redirect=noopjs",
            ], 1);

            const [{ ruleset, errors }] = await converter.convert([filter], {
                excludeCspRules: true,
                withSourceMap: true,
                resourcesPath: '/resources',
            });
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action).toEqual({
                type: RuleActionType.Redirect,
                redirect: { extensionPath: '/resources/noopjs.js' },
            });
        });

        it('leaves a rule combining $csp with $cookie to the CSP pass', async () => {
            // The regular pass skips scanning errors of CSP-related lines: the
            // CSP pass scans the same line and reports it once.
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',cookie",
            ], 1);

            const [{ ruleset, errors }] = await converter.convert([filter], {
                excludeCspRules: true,
                withSourceMap: true,
            });
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(0);
        });

        it('reports a broken CSP rule when CSP rules are not excluded', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',removeparam=x",
            ], 1);

            const [{ errors }] = await converter.convert([filter], {
                withSourceMap: true,
            });

            expect(errors).toHaveLength(1);
        });

        it('converts network rules to declarative rules', async () => {
            const filter = createFilter(['||example.org^']);
            const [{ ruleset, errors, limitations }] = await converter.convert([filter], withSourceMapOptions);

            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules.length).toBeGreaterThanOrEqual(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||example.org^');
            expect(errors).toBeDefined();
            expect(limitations).toBeDefined();
        });

        it('assigns a rule set id based on filter id', async () => {
            const filterId = 42;
            const filter = createFilter(['||example.org^'], filterId);
            const [{ ruleset }] = await converter.convert([filter], withSourceMapOptions);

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
            const [{ ruleset }] = await converter.convert([filter], withSourceMapOptions);
            const declarativeRules = await ruleset.getDeclarativeRules();

            // Three valid network rules should produce 3 declarative rules
            expect(declarativeRules).toHaveLength(3);
        });

        it('returns original rule text for specified declarative rule', async () => {
            const filter = createFilter([
                '||example.com^',
                '||example.net^',
            ]);
            const [{ ruleset }] = await converter.convert([filter], withSourceMapOptions);

            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(2);

            const sources = await ruleset.getRulesById(declarativeRules[0].id);
            const originalRules = sources.map(({ sourceRule }) => sourceRule);
            expect(originalRules).toEqual(expect.arrayContaining(['||example.com^']));
        });

        it('returns counters', async () => {
            const filter = createFilter([
                '||example.com^',
                '@@||example.io^',
            ]);
            const [{ ruleset }] = await converter.convert([filter], withSourceMapOptions);

            expect(ruleset.getSafeRulesCount()).toStrictEqual(2);
        });

        it('does not throw on conversion errors', async () => {
            const filter = createFilter([
                '||example.com^',
                // Unsupported modifier will produce a conversion error
                '||example.org^$ping',
            ]);
            const [{ ruleset }] = await converter.convert([filter], withSourceMapOptions);

            // At least the valid rule should be converted
            expect(ruleset.getSafeRulesCount()).toBeGreaterThanOrEqual(1);
        });

        it.each([
            {
                caseName: 'an unknown modifier in a user rule',
                filterId: 0,
                ruleText: 'test$whatever,domain=example.org',
            },
            {
                caseName: 'an unknown modifier in an allowlist rule',
                filterId: 0,
                ruleText: '@@test$whatever,domain=example.org',
            },
            {
                caseName: 'the unsupported $xmlprune modifier in a filter rule',
                filterId: 2,
                ruleText: '/manifest.mpd$xmlprune=/MPD/Period[contains(@id\\,\'ad-\')],domain=hulu.com',
            },
            {
                caseName: 'the deprecated and unsupported $webrtc modifier',
                filterId: 2,
                ruleText: '||example.com^$webrtc,domain=example.org',
            },
        ])('rejects $caseName instead of discarding it', async ({ filterId, ruleText }) => {
            const filter = createFilter([ruleText], filterId);
            const [{ ruleset, errors }] = await converter.convert([filter], withSourceMapOptions);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
            expect(errors).toHaveLength(1);
        });

        it('keeps rules with noop modifiers', async () => {
            const filter = createFilter(['test$_,___,domain=example.org']);
            const [{ ruleset, errors }] = await converter.convert([filter], withSourceMapOptions);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(1);
            expect(errors).toHaveLength(0);
        });

        it('returns separate results per filter', async () => {
            const filter1 = createFilter(['||example.com^'], 1);
            const filter2 = createFilter(['||example.net^'], 2);

            const results = await converter.convert([filter1, filter2], withSourceMapOptions);

            expect(results).toHaveLength(2);
            expect(results[0].ruleset.getId()).toBe(FilterConverter.getRulesetId(1));
            expect(results[1].ruleset.getId()).toBe(FilterConverter.getRulesetId(2));
        });
    });

    describe('convert (combine mode)', () => {
        it('merges multiple filters into one combined ruleset', async () => {
            const filter1 = createFilter(['||example.com^'], 1);
            const filter2 = createFilter(['||example.net^'], 2);

            const [{ ruleset }] = await converter.convert(
                [filter1, filter2],
                { combine: true, withSourceMap: true },
            );

            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(2);
            expect(ruleset.getId()).toBe(FilterConverter.COMBINED_RULESET_ID);
        });

        it('reports a broken CSP rule once when CSP rules are excluded', async () => {
            const filter = createFilter([
                "||example.com^$csp=script-src 'none',removeparam=x",
            ], 1);

            const [{ errors }] = await converter.convert([filter], {
                combine: true,
                excludeCspRules: true,
                withSourceMap: true,
            });

            expect(errors).toHaveLength(0);
        });
    });

    describe('convert (with explicit $badfilter rules)', () => {
        it('keeps a rule whose value-bearing modifier value differs from the $badfilter rule', async () => {
            const filter = createFilter(['||example.com^$removeparam=bar']);
            const [badfilterRule] = Rule.createFromText(1, 0, '||example.com^$removeparam=foo,badfilter');

            const [{ ruleset }] = await converter.convert(
                [filter],
                { withSourceMap: true, badFilterRules: [badfilterRule] },
            );

            const declarativeRules = await ruleset.getDeclarativeRules();
            // Asserting the surviving rule as well, otherwise the check would
            // pass for the wrong reason when `badFilterRules` is ignored.
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action).toStrictEqual({
                type: 'redirect',
                redirect: { transform: { queryTransform: { removeParams: ['bar'] } } },
            });
        });

        it('negates a rule with the same value-bearing modifier value', async () => {
            const filter = createFilter(['||example.com^$removeparam=foo']);
            const [badfilterRule] = Rule.createFromText(1, 0, '||example.com^$removeparam=foo,badfilter');

            const [{ ruleset }] = await converter.convert(
                [filter],
                { withSourceMap: true, badFilterRules: [badfilterRule] },
            );

            const declarativeRules = await ruleset.getDeclarativeRules();
            expect(declarativeRules).toHaveLength(0);
        });
    });

    describe('computeRulesToDisable', () => {
        it('returns empty array when no static rulesets', async () => {
            const filter = createFilter(['||example.com^']);
            const [{ ruleset }] = await converter.convert([filter], withSourceMapOptions);

            const result = await converter.computeRulesToDisable([ruleset], []);

            expect(result).toStrictEqual([]);
        });

        it('applies $badfilter from static rulesets to dynamic rules', async () => {
            // Convert a static ruleset first
            const staticFilter = createFilter(['||example.com^'], 10);
            const [{ ruleset: staticRuleset }] = await converter.convert([staticFilter], withSourceMapOptions);

            // Dynamic filter with rules that might be negated
            const dynamicFilter = createFilter(['||example.net^'], 20);
            const [{ ruleset: dynamicRuleset }] = await converter.convert([dynamicFilter], withSourceMapOptions);

            const result = await converter.computeRulesToDisable([dynamicRuleset], [staticRuleset]);

            // No rules to disable since the dynamic filter doesn't negate the static one
            expect(result).toStrictEqual([]);
        });

        it('disables both declarative rules produced for a $domain rule', async () => {
            const staticFilter = createFilter(
                ["*$document,csp=script-src-attr 'none',domain=example.com"],
                10,
            );
            const [{ ruleset: staticRuleset }] = await converter.convert([staticFilter], withSourceMapOptions);

            const dynamicFilter = createFilter(
                ["*$document,csp=script-src-attr 'none',domain=example.com,badfilter"],
                20,
            );
            const [{ ruleset: dynamicRuleset }] = await converter.convert([dynamicFilter], withSourceMapOptions);

            const result = await converter.computeRulesToDisable([dynamicRuleset], [staticRuleset]);

            expect(result).toHaveLength(1);
            expect(result[0].rulesetId).toBe(staticRuleset.getId());
            expect(result[0].disableRuleIds).toHaveLength(2);
        });
    });

    describe('filter trust', () => {
        /**
         * Rules which only trusted filters may apply, in forms that are
         * convertible to DNR, including aliases.
         */
        const TRUSTED_ONLY_RULES = [
            '||example.com^$urltransform=/a/b/',
            '||example.com^$removeparam=foo',
            '||example.com^$queryprune=foo',
            '||example.com^$removeheader=x-custom',
            '||example.com^$redirect=noopjs',
            '||example.com^$rewrite=abp-resource:blank-js',
            '||example.com^$empty',
            '||example.com^$mp4',
            '||example.com^$cookie',
            '||example.com^$permissions=camera=()',
            "||example.com^$csp=script-src 'none'",
            '||example.com^$inline-script',
            '||example.com^$inline-font',
        ];

        const BLOCKING_RULE = '||ads.example.org^';

        const options = { withSourceMap: true, resourcesPath: '/resources' } as const;

        beforeEach(() => {
            vi.spyOn(re2Validator, 'isRegexSupported').mockImplementation(regexValidatorNode);
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it.each(TRUSTED_ONLY_RULES)('converts a trusted-only rule of a trusted filter: %s', async (rule) => {
            const filter = createFilterWithTrust([rule], 1, true);

            const [{ ruleset, errors }] = await converter.convert([filter], options);

            expect(errors).toHaveLength(0);
            expect(await ruleset.getDeclarativeRules()).toHaveLength(1);
        });

        it('converts trusted-only rules of a filter which does not report its trust', async () => {
            const filter = createFilter(['||example.com^$removeparam=foo'], 1);

            const [{ ruleset }] = await converter.convert([filter], options);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(1);
        });

        it('skips trusted-only rules of an untrusted filter without errors', async () => {
            const filter = createFilterWithTrust([...TRUSTED_ONLY_RULES, BLOCKING_RULE], 1, false);

            const [{ ruleset, errors }] = await converter.convert([filter], options);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action.type).toBe(RuleActionType.Block);
            expect(declarativeRules[0].condition.urlFilter).toBe(BLOCKING_RULE);
        });

        it('skips a rule of an untrusted filter when any of its modifiers is trusted-only', async () => {
            const filter = createFilterWithTrust([
                '||example.com^$script,redirect=noopjs',
            ], 1, false);

            const [{ ruleset }] = await converter.convert([filter], options);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(0);
        });

        it('keeps other modifiers available to an untrusted filter', async () => {
            const filter = createFilterWithTrust([
                '||example.com^$script,third-party',
                '||example.net^$method=post',
                '@@||example.org^$document',
            ], 1, false);

            const [{ ruleset }] = await converter.convert([filter], options);

            expect(await ruleset.getDeclarativeRules()).toHaveLength(3);
        });

        it('applies trust to each filter separately in the combine mode', async () => {
            const trustedFilter = createFilterWithTrust(['||example.com^$removeparam=trusted'], 1, true);
            const untrustedFilter = createFilterWithTrust(['||example.com^$removeparam=untrusted'], 2, false);

            const [{ ruleset }] = await converter.convert(
                [trustedFilter, untrustedFilter],
                { ...options, combine: true },
            );
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action.redirect).toEqual({
                transform: { queryTransform: { removeParams: ['trusted'] } },
            });
        });

        it('does not let an untrusted filter cancel trusted-only rules', async () => {
            const trustedFilter = createFilterWithTrust(['||example.com^$removeparam=foo'], 1, true);
            const untrustedFilter = createFilterWithTrust([
                '||example.com^$removeparam=foo,badfilter',
                '@@||example.com^$removeparam=foo',
            ], 2, false);

            const [{ ruleset, errors }] = await converter.convert(
                [trustedFilter, untrustedFilter],
                { ...options, combine: true },
            );
            const declarativeRules = await ruleset.getDeclarativeRules();

            // A converted `$removeparam` exception would give an error.
            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].action.type).toBe(RuleActionType.Redirect);
            expect(ruleset.getBadFilterRules()).toHaveLength(0);
        });

        it('does not count skipped rules towards the limit of scanned rules', async () => {
            const filter = createFilterWithTrust([
                // Two skipped rules fill the scan limit, which is
                // `maxNumberOfRules` with a 10% margin, rounded up.
                '||example.com^$removeparam=foo',
                '||example.com^$removeparam=bar',
                BLOCKING_RULE,
            ], 1, false);

            const [{ ruleset }] = await converter.convert([filter], { ...options, maxNumberOfRules: 1 });
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe(BLOCKING_RULE);
        });

        it('skips CSP rules of an untrusted filter in the CSP pass', async () => {
            const trustedFilter = createFilterWithTrust(["||example.com^$csp=script-src 'none'"], 1, true);
            const untrustedFilter = createFilterWithTrust([
                "||example.net^$csp=script-src 'none'",
                '@@||example.com^$csp',
            ], 2, false);

            const { ruleset, errors } = await converter.convertCspRules([trustedFilter, untrustedFilter]);
            const declarativeRules = await ruleset.getDeclarativeRules();

            expect(errors).toHaveLength(0);
            expect(declarativeRules).toHaveLength(1);
            expect(declarativeRules[0].condition.urlFilter).toBe('||example.com^');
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
                { maxNumberOfRules: 2, withSourceMap: true },
            );

            const declarativeRules = await ruleset.getDeclarativeRules();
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

        it('throws error if the CSP resources path does not start with a slash', async () => {
            const filter = createFilter(["||example.org^$csp=script-src 'none'"]);
            const resourcesPath = 'path';
            const convert = async (): Promise<void> => {
                await converter.convertCspRules([filter], resourcesPath);
            };

            const msg = 'Path to web accessible resources should '
                + `start with a leading slash: ${resourcesPath}`;
            await expect(convert).rejects.toThrow(new ResourcesPathError(msg));
        });

        it('throws error if the CSP resources path ended with a slash', async () => {
            const filter = createFilter(["||example.org^$csp=script-src 'none'"]);
            const resourcesPath = '/path/';
            const convert = async (): Promise<void> => {
                await converter.convertCspRules([filter], resourcesPath);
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
