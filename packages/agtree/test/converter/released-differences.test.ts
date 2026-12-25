import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { RuleConverter } from '../../src/converter';
import { RuleGenerator } from '../../src/generator';

/**
 * Generated texts of one conversion.
 */
interface ConvertedTexts {
    /**
     * Rules converted to AdGuard syntax.
     */
    adg: () => string[];

    /**
     * Rules converted to uBlock Origin syntax.
     */
    ubo: () => string[];
}

const pipeline = new RuleParserPipeline();

/**
 * Parses a rule and exposes both conversions as text.
 *
 * @param rule Rule text.
 *
 * @returns Lazy conversions.
 */
const convert = (rule: string): ConvertedTexts => ({
    adg: () => RuleConverter.convertToAdg(pipeline.parse(rule, { isLocIncluded: true })).result
        .map((node) => RuleGenerator.generate(node)),
    ubo: () => RuleConverter.convertToUbo(pipeline.parse(rule, { isLocIncluded: true })).result
        .map((node) => RuleGenerator.generate(node)),
});

// These contracts back the reviewed differences from the previous AGTree versions in
// `test/differential/known-differences/`. Keep the titles in sync with `regressionTest`.
describe('conversion differences from previous AGTree versions', () => {
    it('quotes the uBlock Origin text argument of element hiding rules', () => {
        expect(convert('example.com#?#div:contains(ad)').ubo()).toEqual(["example.com##div:has-text('ad')"]);
        expect(convert("example.com#?#div:contains(it's)").ubo()).toEqual([
            String.raw`example.com##div:has-text('it\'s')`,
        ]);
    });

    it.each([
        ['prevent-window-open', 'prevent-window-open'],
        ['prevent-setTimeout', 'prevent-setTimeout'],
        ['prevent-setInterval', 'prevent-setInterval'],
        ['prevent-requestAnimationFrame', 'prevent-requestAnimationFrame'],
        ['prevent-addEventListener', 'prevent-addEventListener'],
        ['prevent-xhr', 'prevent-xhr'],
        ['prevent-bab', 'prevent-bab'],
    ])('uses the current uBlock Origin name of the %s scriptlet', (adg, ubo) => {
        expect(convert(`example.com#%#//scriptlet('${adg}')`).ubo()).toEqual([`example.com##+js(${ubo})`]);
    });

    it.each([
        ['noeval', 'noeval'],
        ['prevent-popads-net', 'popads'],
        ['prevent-navigation', 'prevent-navigation'],
    ])('converts the %s scriptlet that had no uBlock Origin counterpart', (adg, ubo) => {
        expect(convert(`example.com#%#//scriptlet('${adg}')`).ubo()).toEqual([`example.com##+js(${ubo})`]);
    });

    it('keeps the priority of a redirect for uBlock Origin', () => {
        expect(convert('||example.com^$script,redirect=noopjs:99').ubo()).toEqual([
            '||example.com^$script,redirect=noop.js:99',
        ]);
    });

    // waits for an update of the compatibility data
    it.fails('[library-defect] uses the uBlock Origin resource name of the amazon-apstag scriptlet', () => {
        expect(convert("example.com#%#//scriptlet('amazon-apstag')").ubo()).toEqual([
            'example.com##+js(amazon_apstag)',
        ]);
    });

    it('does not convert a scriptlet to a removed uBlock Origin scriptlet', () => {
        expect(() => convert("example.com#%#//scriptlet('googletagservices-gpt')").ubo()).toThrow(
            /not supported in uBlock Origin/,
        );
    });

    it('decodes escaped quotes of AdGuard scriptlet parameters for uBlock Origin', () => {
        expect(convert(String.raw`example.com#%#//scriptlet('remove-attr', 'onerror', 'img[src=\'x\']')`).ubo())
            .toEqual(["example.com##+js(remove-attr, onerror, img[src='x'])"]);
    });

    it('keeps the quotes and white space of AdGuard scriptlet parameters for uBlock Origin', () => {
        expect(convert("example.com#%#//scriptlet('remove-node-text', 'script', '\"a\"')").ubo())
            .toEqual(["example.com##+js(remove-node-text, script, '\"a\"')"]);
        expect(convert("example.com#%#//scriptlet('set-constant', 'a ', 'true')").ubo())
            .toEqual(["example.com##+js(set-constant, 'a ', true)"]);
    });

    it('converts plain uBlock Origin HTML text to a case-insensitive AdGuard pattern', () => {
        expect(convert('example.com##^script:has-text(a.b)').adg()).toEqual([
            String.raw`example.com$$script:contains(/a\.b/i)`,
        ]);
        expect(convert("example.com##^script:has-text('ad')").adg()).toEqual(['example.com$$script:contains(/ad/i)']);
    });

    it('rejects an AdGuard HTML text argument that uBlock Origin reads differently', () => {
        expect(() => convert('example.com$$script:contains("ad")').ubo()).toThrow(
            /not valid in uBlock Origin/,
        );
    });

    it('rejects an AdGuard HTML filtering rule with a modifier that uBlock Origin does not have', () => {
        expect(() => convert('[$url=||example.org/page]$$div').ubo()).toThrow(
            'uBlock Origin HTML filtering rules do not support cosmetic rule modifiers.',
        );
    });

    it('accepts has-text in AdGuard HTML filtering rules', () => {
        expect(convert('example.com$$div:has-text(ad)').ubo()).toEqual(['example.com##^div:has-text(ad)']);
        expect(convert('example.com$$div:has-text(ad)').adg()).toEqual(['example.com$$div:contains(ad)']);
    });

    it('splits HTML length limits above the PCRE2 quantifier limit', () => {
        expect(convert('example.com$$script[tag-content="ad"][min-length="100"][max-length="80000"]').adg()).toEqual([
            'example.com$$script:contains(ad):contains(/^(?=.{100})(?!.{65535}.{14466}).*/s)',
        ]);
    });

    it('converts redirect resources by the current names of both products', () => {
        expect(convert('||example.com^$script,redirect=popads.net.js').adg()).toEqual([
            '||example.com^$script,redirect=prevent-popads-net',
        ]);
        expect(convert('||example.com^$script,redirect=popads.net.js').ubo()).toEqual([
            '||example.com^$script,redirect=popads.js',
        ]);
    });

    it.each([
        ['noopvast-2.0', 'noop-vast2.xml'],
        ['noopvast-3.0', 'noop-vast3.xml'],
        ['noopvast-4.0', 'noop-vast4.xml'],
        ['noopvmap-1.0', 'noop-vmap1.xml'],
    ])('writes the uBlock Origin names of VAST and VMAP resources: %s', (adg, ubo) => {
        expect(convert(`||example.com^$xmlhttprequest,redirect=${adg}`).ubo()).toEqual([
            `||example.com^$xhr,redirect=${ubo}`,
        ]);
    });

    it('rejects a redirect resource without an AdGuard equivalent', () => {
        expect(() => convert('||example.com^$script,redirect=hd-main.js').adg()).toThrow(
            "Redirect resource 'hd-main.js' has no AdGuard equivalent",
        );
    });

    it('rejects an operator without an AdGuard equivalent', () => {
        expect(() => convert('example.com##.ad:others()').adg()).toThrow(
            "Pseudo-class ':others()' has no AdGuard equivalent",
        );
    });

    it('rejects a converted rule with two domain lists', () => {
        const error = "The rule has more than one 'domain' modifier";

        expect(() => convert('||example.com^$xhr,domain=example.com,domain=example.org').adg()).toThrow(error);
        // Nothing else to convert in this rule
        expect(() => convert('||example.com^$domain=example.com,domain=example.org').adg()).toThrow(error);
    });

    it.each([
        'example.com#$#unknown-snippet a',
        'example.com##+js(trusted-replace-xhr-response, a, b)',
        'example.com##+js(rpnt, script, a, b)',
    ])('rejects the %s call without an AdGuard equivalent', (rule) => {
        expect(() => convert(rule).adg()).toThrow('has no AdGuard equivalent');
    });

    // waits for an update of the compatibility data
    it.fails('[library-defect] converts the nobab scriptlet to a name that AdGuard knows', () => {
        expect(convert('example.com##+js(nobab)').adg()).toEqual(["example.com#%#//scriptlet('prevent-bab')"]);
    });

    // waits for an update of the compatibility data
    it.fails('[library-defect] converts the google-ima3-dai scriptlet', () => {
        expect(convert("example.com#%#//scriptlet('google-ima3-dai')").ubo()).toEqual([
            'example.com##+js(google-ima-dai)',
        ]);
    });

    it('uses double quotes around an argument with an escaped closing quote', () => {
        expect(convert(String.raw`example.com##+js(aeld, , '\')`).adg()).toEqual([
            String.raw`example.com#%#//scriptlet("ubo-aeld", "", "'\'")`,
        ]);
    });

    it('rejects a media query with an Extended CSS selector', () => {
        expect(() => convert('example.com##.ad:has-text(x):matches-media((min-width: 1px))').adg()).toThrow(
            'do not support media queries',
        );
    });

    it('keeps the backslashes of a path regular expression', () => {
        expect(convert(String.raw`[$path=/^\/$/]example.com##.ad`).ubo()).toEqual([
            String.raw`example.com##:matches-path(/^\/$/) .ad`,
        ]);
    });

    it('converts $from to $domain', () => {
        expect(convert('||example.com^$from=example.org').adg()).toEqual(['||example.com^$domain=example.org']);
    });

    it('does not repeat a resource type that the source rule already has', () => {
        expect(convert('||example.com^$xmlhttprequest,redirect=noopjson').ubo()).toEqual([
            '||example.com^$xhr,redirect=noop.json',
        ]);
    });

    it('adds no resource types to a redirect that already has one', () => {
        expect(convert('||example.com^$xhr,redirect=nooptext').ubo()).toEqual(['||example.com^$xhr,redirect=noop.txt']);
        expect(convert('||example.com^$xhr,redirect=noopjs').ubo()).toEqual(['||example.com^$xhr,redirect=noop.js']);
    });

    it('merges AdGuard special attributes into one text pattern', () => {
        expect(convert('example.com$$script[wildcard="*a*b*"][max-length="500"]').adg()).toEqual([
            'example.com$$script:contains(/^(?=.{0,500}$)(?=.*a.*b.*$).*/s)',
        ]);
        expect(convert('example.com$$script[tag-content="a.b(\'c\')"][max-length="500"]').adg()).toEqual([
            String.raw`example.com$$script:contains(/^(?=.{0,500}$)(?=.*a\.b\('c'\)).*/s)`,
        ]);
    });

    it('converts AdGuard special attributes to uBlock Origin patterns', () => {
        expect(convert('example.com$$script[tag-content="a\'b"]').ubo()).toEqual([
            String.raw`example.com##^script:has-text(/a\x27b/)`,
        ]);
        expect(convert('example.com$$script[wildcard="*a*b*"]').ubo()).toEqual([
            String.raw`example.com##^script:has-text(/^[\s\S]*a[\s\S]*b[\s\S]*$/)`,
        ]);
    });

    it('keeps legacy doubled quotes of a special attribute after another attribute', () => {
        const rule = 'example.com$$li[class="ad"][tag-content="""text"""][max-length="2000"]';

        expect(convert(rule).adg()).toEqual([
            'example.com$$li[class="ad"]:contains(/^(?=.{0,2000}$)(?=.*"text").*/s)',
        ]);
        expect(convert(rule).ubo()).toEqual([
            String.raw`example.com##^li[class="ad"]:has-text(/\x22text\x22/)`,
        ]);
    });

    it.each([
        'example.com$$script:contains((function(a)',
        'example.com$$script:contains(ad)$important',
        'example.com$$script:contains(ad),domain=example.org',
    ])('keeps the AdGuard HTML rule %s without an error', (rule) => {
        expect(convert(rule).adg()).toEqual([rule]);
    });

    it('uses the extended separator for the remove-attr action', () => {
        expect(convert('example.com##.ad:remove-attr(href)').adg()).toEqual(['example.com#?#.ad:remove-attr(href)']);
    });
});
