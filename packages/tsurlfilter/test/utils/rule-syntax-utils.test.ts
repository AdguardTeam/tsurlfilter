import { describe, expect, it } from 'vitest';

import { RuleSyntaxUtils } from '../../src/utils/rule-syntax-utils';

describe('RuleSyntaxUtils', () => {
    it('removes rules matched by permitted domains', () => {
        const cosmeticRule = 'example.org##h1';
        const nonMatchingCosmeticRule = 'example.com##h1';
        const networkRule = '||example.org/favicon.ico^$domain=example.org';
        const nonMatchingNetworkRule = '||example.org/favicon.ico^$domain=example.com';

        const domain = 'https://example.org/path';

        expect(RuleSyntaxUtils.isRuleForUrl(cosmeticRule, domain)).toBeTruthy();
        expect(RuleSyntaxUtils.isRuleForUrl(nonMatchingCosmeticRule, domain)).toBeFalsy();
        expect(RuleSyntaxUtils.isRuleForUrl(networkRule, domain)).toBeTruthy();
        expect(RuleSyntaxUtils.isRuleForUrl(nonMatchingNetworkRule, domain)).toBeFalsy();
    });

    it('removes rules matched by permitted third-level domains', () => {
        const cosmeticRule = 'subdomain.example.org##h1';
        const nonMatchingCosmeticRule = 'subdomain.example.com##h1';
        const networkRule = '||example.org/favicon.ico^$domain=subdomain.example.org';
        const nonMatchingNetworkRule = '||example.org/favicon.ico^$domain=subdomain.example.com';

        const url = 'https://subdomain.example.org/path';

        expect(RuleSyntaxUtils.isRuleForUrl(cosmeticRule, url)).toBeTruthy();
        expect(RuleSyntaxUtils.isRuleForUrl(nonMatchingCosmeticRule, url)).toBeFalsy();
        expect(RuleSyntaxUtils.isRuleForUrl(networkRule, url)).toBeTruthy();
        expect(RuleSyntaxUtils.isRuleForUrl(nonMatchingNetworkRule, url)).toBeFalsy();
    });

    it.each([
        // uBlock Origin and Adblock Plus
        'example.com##+js(aopr, a)',
        'example.com#$#log a',
        'example.com#$#abort-on-property-read a',
        'example.com##.ad:style(color: red)',
        'example.com##.ad:remove()',
        'example.com##^script:has-text(a)',
        'example.com##^div',
        'example.com##^responseheader(location)',
        'example.com##.ad:matches-path(/a)',
        'example.com##.ad:matches-media(print)',
        '||example.org^$from=example.com',
        'example.com/path##.ad',
        '||example.org^$3p,domain=example.com',
        // Without an AdGuard equivalent
        '||example.org^$from=example.com,redirect=unknown.js',
        String.raw`[$domain=example.com|/a\,b/]##+js(rpnt, a)`,
        'example.com##+js(nowoif)',
        'example.com##+js(rpnt, a, b)',
        'example.com##.ad:others()',
        '||example.org^$script,redirect=unknown.js,domain=example.com',
        // AdGuard
        '[$path=/a]example.com##.ad',
        '[$domain=example.com]##.ad',
        'example.com$$div[a="b"]',
        "example.com#%#//scriptlet('log')",
        '@@||example.org^$domain=example.com',
        '[$domain]example.com##.ad',
        '[$domain=example.com]##+js(unknown)',
        '[$app=example.net]example.com##+js(unknown)',
    ])('finds the domain of %s', (rule) => {
        expect(RuleSyntaxUtils.isRuleForUrl(rule, 'https://example.com/')).toBe(true);
        expect(RuleSyntaxUtils.isRuleForDomain(rule, 'sub.example.com')).toBe(true);
        expect(RuleSyntaxUtils.isRuleForUrl(rule, 'https://example.net/')).toBe(false);
        expect(RuleSyntaxUtils.isRuleForDomain(rule, 'example.net')).toBe(false);
    });

    it.each([
        '',
        '! example.com##.ad',
        '##.ad:remove()',
        '##+js(nowoif)',
        '~example.com##+js(nowoif)',
        '||example.com^',
        '||example.org^$from=~example.com',
        '0.0.0.0 example.com',
        'example.com##+js',
        '||example.org^$app=example.com',
        '[$app=example.com]##+js(unknown)',
    ])('finds no domain in %s', (rule) => {
        expect(RuleSyntaxUtils.isRuleForDomain(rule, 'example.com')).toBe(false);
    });
});
