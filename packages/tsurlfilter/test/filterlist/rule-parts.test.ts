import { describe, expect, test } from 'vitest';

import {
    type CosmeticRuleParts,
    CosmeticRuleType,
    getRuleParts,
    type HostRuleParts,
    type NetworkRuleParts,
    RuleCategory,
} from '../../src/filterlist/rule-parts';

describe('getRuleParts', () => {
    test('ignores empty, short, and comment rules', () => {
        expect(getRuleParts('')).toBeNull();
        expect(getRuleParts('a')).toBeNull();
        expect(getRuleParts('! adblock-like comment')).toBeNull();
        expect(getRuleParts('# hosts-like comment')).toBeNull();
        expect(getRuleParts('# comment ## b')).toBeNull();
        expect(getRuleParts('# a.com #@# .ad')).toBeNull();
        expect(getRuleParts('  #\ta.com##.ad')).toBeNull();
        expect(getRuleParts('#### Section ####')).toBeNull();
    });

    test('parses simple cosmetic rule', () => {
        const rule = 'example.com##.ad';
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Cosmetic);
        expect(parts!.allowlist).toBeFalsy();
        expect(parts!.type).toBe(CosmeticRuleType.ElementHidingRule);
        expect(rule.slice(parts!.contentStart, parts!.contentEnd)).toBe('.ad');
        expect(rule.slice(parts!.separatorStart, parts!.separatorEnd)).toBe('##');
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('example.com');
    });

    test('parses allowlist cosmetic rule', () => {
        const rule = 'example.com#@#.ad';
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Cosmetic);
        expect(parts!.allowlist).toBeTruthy();
        expect(parts!.type).toBe(CosmeticRuleType.ElementHidingRule);
        expect(rule.slice(parts!.contentStart, parts!.contentEnd)).toBe('.ad');
        expect(rule.slice(parts!.separatorStart, parts!.separatorEnd)).toBe('#@#');
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('example.com');
    });

    test('parses cosmetic rule with modifiers', () => {
        const rule = '[$domain=example.com]##.ad';
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Cosmetic);
        expect(parts!.allowlist).toBeFalsy();
        expect(parts!.type).toBe(CosmeticRuleType.ElementHidingRule);
        expect(rule.slice(parts!.contentStart, parts!.contentEnd)).toBe('.ad');
        expect(rule.slice(parts!.separatorStart, parts!.separatorEnd)).toBe('##');
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('example.com');
    });

    test('parses cosmetic rule with modifiers 2', () => {
        const rule = '[$path=/AdguardTeam]github.com##body';
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Cosmetic);
        expect(parts!.allowlist).toBeFalsy();
        expect(parts!.type).toBe(CosmeticRuleType.ElementHidingRule);
        expect(rule.slice(parts!.contentStart, parts!.contentEnd)).toBe('body');
        expect(rule.slice(parts!.separatorStart, parts!.separatorEnd)).toBe('##');
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('github.com');
    });

    test('reads a domain with one character before white space', () => {
        const rule = 'a ##.ad';
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts.category).toBe(RuleCategory.Cosmetic);
        expect(rule.slice(parts.domainsStart, parts.domainsEnd)).toBe('a');
    });

    test.each([
        '||example.com#@b',
        '||example.com#@%b',
        '||example.com#@?b',
        '||example.com#$b',
        '||example.com#%b',
        '||example.com#?b',
    ])('does not take the start of a separator in %s for a separator', (rule) => {
        expect(getRuleParts(rule)?.category).toBe(RuleCategory.Network);
    });

    test('does not return domains for a cosmetic rule without domains', () => {
        const parts = getRuleParts('[$path=/a] ##.ad') as CosmeticRuleParts;

        expect(parts.category).toBe(RuleCategory.Cosmetic);
        expect(parts.domainsStart).toBeUndefined();
    });

    test('parses HTML cosmetic rule', () => {
        const rule = 'example.com$$.ad';
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts).not.toBeNull();
        expect(parts.category).toBe(RuleCategory.Cosmetic);
        expect(parts.allowlist).toBe(false);
        expect(parts.type).toBe(CosmeticRuleType.HtmlFilteringRule);
        expect(rule.slice(parts.separatorStart, parts.separatorEnd)).toBe('$$');
    });

    test('does not parse obviously invalid cosmetic rule', () => {
        const rule = '[domain=example.com]##.ad';
        const parts = getRuleParts(rule);

        expect(parts).toBeNull();
    });

    test.each([
        '[$path=/page##.ad',
        '[ $path=/page]##.ad',
    ])('does not parse %s, because its modifier list is not valid', (rule) => {
        expect(getRuleParts(rule)).toBeNull();
    });

    test.each([
        ['example.com ##.ad', '##'],
        ['example.com #@#.ad', '#@#'],
        ['[$path=/a] example.com\t##.ad', '##'],
    ])('ignores the white space before the separator of %s', (rule, separator) => {
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts.category).toBe(RuleCategory.Cosmetic);
        expect(rule.slice(parts.separatorStart, parts.separatorEnd)).toBe(separator);
        expect(rule.slice(parts.domainsStart, parts.domainsEnd)).toBe('example.com');
    });

    test('ignore cosmetic rules if `ignoreCosmetic` is set', () => {
        const rule = 'example.com##.ad$param';
        const parts = getRuleParts(rule, true);

        expect(parts).toBeNull();
    });

    test('parses basic network rule', () => {
        const rule = '||example.com^';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(parts!.allowlist).toBeFalsy();
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
    });

    test('parses allowlist network rule', () => {
        const rule = '@@||example.com^';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(parts!.allowlist).toBeTruthy();
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
    });

    test('parses network rule with modifiers', () => {
        const rule = '||example.com^$third-party';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(parts!.allowlist).toBeFalsy();
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('third-party');
    });

    test('parses network rule with domains', () => {
        const rule = '||example.com^$domain=example.net';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(parts!.allowlist).toBeFalsy();
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('domain=example.net');
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('example.net');
    });

    test('parses complex network rule', () => {
        const rule = '@@||example.com^$third-party,domain=example.net|example.org,script';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(parts!.allowlist).toBeTruthy();
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe(
            'third-party,domain=example.net|example.org,script',
        );
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('example.net|example.org');
    });

    test('parses $replace with $ anchor and trailing value', () => {
        // The $ inside the regex /foo$/ must not be mistaken for the separator.
        const rule = '||example.org^$replace=/foo$/bar/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.org^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace=/foo$/bar/');
    });

    test('parses $replace with $ anchor and empty replacement', () => {
        // The $ inside the regex /foo$/ must not be mistaken for the separator
        // even when the replacement is empty (strip-suffix rule).
        const rule = '||example.org^$replace=/foo$//';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.org^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace=/foo$//');
    });

    test('parses $removeparam with $ in the middle of a regex', () => {
        // The $ inside /x$y/ must not be mistaken for the separator.
        const rule = '||example.com$removeparam=/x$y/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=/x$y/');
    });

    test('parses $removeparam with escaped $ inside a regex', () => {
        // The escaped \$ inside the regex must not be mistaken for the separator.
        const rule = '||example.com$removeparam=/x\\$y/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=/x\\$y/');
    });

    test('keeps a regex anchor after an escaped $ out of cosmetic detection', () => {
        // F-003: `\$` plus the `$` anchor form `$$`, which used to turn the
        // rule into an HTML filtering rule, so the engine never applied it.
        const rule = '||example.com^$removeparam=/^id\\$$/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=/^id\\$$/');
    });

    test.each([
        ['||example.com^$removeparam=/^id$$/', 'removeparam=/^id$$/', 'undefined'],
        ['a^$removeparam=/a##b/,domain=example.org', 'removeparam=/a##b/,domain=example.org', 'example.org'],
        ['$path=/a[##/],domain=x/,domain=y.org', 'path=/a[##/],domain=x/,domain=y.org', 'y.org'],
    ])('does not take a separator in a regexp value of %s for a cosmetic one', (rule, modifiers, domains) => {
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts.modifiersStart, parts.modifiersEnd)).toBe(modifiers);
        expect(parts.domainsStart === undefined ? 'undefined' : rule.slice(parts.domainsStart, parts.domainsEnd))
            .toBe(domains);
    });

    test.each([
        ['[$path=/a|b##c/]example.com##.ad', '##', CosmeticRuleType.ElementHidingRule, false, 'example.com'],
        ['[$path=/a]b##c/]example.com##.ad', '##', CosmeticRuleType.ElementHidingRule, false, 'b'],
        ['[$path=/a|b##c/]example.com#@#.ad', '#@#', CosmeticRuleType.ElementHidingRule, true, 'example.com'],
        ['[$path=/a|b##c/]example.com#$#a { b: c }', '#$#', CosmeticRuleType.CssInjectionRule, false, 'example.com'],
        ['[$path=/a|b##c/]example.com#@$?#a { b: c }', '#@$?#', CosmeticRuleType.CssInjectionRule, true, 'example.com'],
        ['[$path=/a|b##c/]example.com#%#a', '#%#', CosmeticRuleType.JsInjectionRule, false, 'example.com'],
        ['[$path=/a|b##c/]example.com$$a', '$$', CosmeticRuleType.HtmlFilteringRule, false, 'example.com'],
        ['[$path=/a|b##c/]example.com$@$a', '$@$', CosmeticRuleType.HtmlFilteringRule, true, 'example.com'],
        ['/a##b/##.ad', '##', CosmeticRuleType.ElementHidingRule, false, '/a##b/'],
        ['/a##b/,example.com#@%#c', '#@%#', CosmeticRuleType.JsInjectionRule, true, '/a##b/,example.com'],
        ['[$app=a##b]example.com##.ad', '##', CosmeticRuleType.ElementHidingRule, false, 'example.com'],
        // A domain can contain a `]`
        ['[$path=/a]/b[c]/##.ad', '##', CosmeticRuleType.ElementHidingRule, false, '/b[c]/'],
        ['[$path=/a][::1]##.ad', '##', CosmeticRuleType.ElementHidingRule, false, '[::1]'],
        // The body can contain other separators
        ['example.com$$div:contains(a$$b)', '$$', CosmeticRuleType.HtmlFilteringRule, false, 'example.com'],
        ['example.com$@$div:contains(a$$b)', '$@$', CosmeticRuleType.HtmlFilteringRule, true, 'example.com'],
        ['example.com$$div[a="x##y"]', '$$', CosmeticRuleType.HtmlFilteringRule, false, 'example.com'],
        ['example.com$@$div[a="x#@#y"]', '$@$', CosmeticRuleType.HtmlFilteringRule, true, 'example.com'],
    ])('finds the same cosmetic separator as the parser in %s', (rule, separator, type, allowlist, domains) => {
        const parts = getRuleParts(rule) as CosmeticRuleParts;

        expect(parts).toMatchObject({ category: RuleCategory.Cosmetic, type, allowlist });
        expect(rule.slice(parts.separatorStart, parts.separatorEnd)).toBe(separator);
        expect(rule.slice(parts.domainsStart, parts.domainsEnd)).toBe(domains);
    });

    test.each([
        ['/a[$b,c]/', '/a[$b,c]/', null],
        ['@@/a[$b,c]/', '/a[$b,c]/', null],
        ['/a[$b,c]/$script', '/a[$b,c]/', 'script'],
        ['||example.com^$script,removeparam=/a$b/', '||example.com^', 'script,removeparam=/a$b/'],
        ['||example.com^$domain=example.org| /a$b/', '||example.com^', 'domain=example.org| /a$b/'],
        ['/ads/$domain=/x/', '/ads/', 'domain=/x/'],
    ])('finds the same modifier list as the parser in %s', (rule, pattern, modifiers) => {
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts.patternStart, parts.patternEnd)).toBe(pattern);
        expect(modifiers === null || rule.slice(parts.modifiersStart, parts.modifiersEnd) === modifiers).toBe(true);
        expect(parts.modifiersStart === undefined).toBe(modifiers === null);
    });

    test('parses $replace with $ in the middle of a regex', () => {
        // The $ inside /a$b/ in the pattern part must not be mistaken for the separator.
        const rule = '||example.org^$replace=/a$b/good/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.org^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace=/a$b/good/');
    });

    test('parses $replace with capture group reference in replacement', () => {
        // The $ in $1 (capture group reference in the replacement string)
        // must not be mistaken for the separator.
        const rule = '||example.com^$replace=/(a)/$1/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace=/(a)/$1/');
    });

    test('parses $replace with $ anchor, capture group, and flags', () => {
        // Combination: $ anchor in pattern, $1 in replacement, and g flag.
        const rule = '||example.org^$replace=/(a)$/$1/g';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.org^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace=/(a)$/$1/g');
    });

    test('keeps a $ inside a regex value that also contains =', () => {
        // The `=` inside the pattern must not end the regex-region scan early.
        const rule = '||example.org^$replace=/a=b$c/good/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.org^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace=/a=b$c/good/');
    });

    test('parses a rule whose pattern contains =/', () => {
        // `?u=/` is part of the pattern, not a regex modifier value.
        const rule = '||example.com/?u=/x$script,removeparam=/y/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com/?u=/x');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('script,removeparam=/y/');
    });

    test('parses a rule whose pattern contains f=/', () => {
        // Real-world rule: `combo/f=/` must not open a regex value that
        // swallows the `$replace` separator.
        const rule = '||x-trojmiasto.pl/combo/f=/_style/$replace=/(.\\$)/\\$1.banner-maxia/,stylesheet';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||x-trojmiasto.pl/combo/f=/_style/');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd))
            .toBe('replace=/(.\\$)/\\$1.banner-maxia/,stylesheet');
    });

    test('keeps the whole rule as the pattern when every $ is inside a regex literal', () => {
        // There is no modifier separator here: both `$` are regex anchors.
        // `-1` means "no modifier list", so the whole rule stays the pattern.
        const rule = '/a$/b$/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe(rule);
    });

    test('keeps a regex rule with escaped $ and no modifier list', () => {
        // `/a\$b\$c/` has two escaped `$` and no modifier list. Returning
        // `null` here made the engine drop a rule that RuleFactory parses.
        const rule = '/a\\$b\\$c/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe(rule);
    });

    test('parses a regex value with whitespace after the separator', () => {
        const rule = '||example.com^$ replace=/a$b/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe(' replace=/a$b/');
    });

    test('parses a regex value with whitespace before the assignment', () => {
        const rule = '||example.com^$replace =/a$b/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace =/a$b/');
    });

    test('parses a regex value with whitespace after the assignment', () => {
        const rule = '||example.com^$replace= /(a)/$1/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('replace= /(a)/$1/');
    });

    test('parses a removeparam regex value with whitespace after the assignment', () => {
        const rule = '||example.com^$removeparam= /x$y/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam= /x$y/');
    });

    test('parses a regex value with a tab after the assignment', () => {
        const rule = '||example.com^$removeparam=\t/x$y/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com^');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=\t/x$y/');
    });

    test('parses a rule whose pattern contains a comma followed by =/', () => {
        // A comma starts a modifier only after the `$` separator, so
        // `a,b=/c` is part of the pattern here. The `$y` inside the
        // removeparam value forces the regex-aware scan.
        const rule = '||example.com/a,b=/c$removeparam=/x$y/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.com/a,b=/c');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=/x$y/');
    });

    test('parses a rule with an escaped $ before =/', () => {
        const rule = '/foo\\$b=/$removeparam=/x/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('/foo\\$b=/');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=/x/');
    });

    test('parses a rule with $| in the pattern', () => {
        const rule = '/foo$|bar,b=/$removeparam=/x/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('/foo$|bar,b=/');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=/x/');
    });

    test('keeps a regex pattern ending in $/', () => {
        const rule = '/ads\\/banner\\.js$/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe(rule);
    });

    test('keeps a regex pattern with an escaped $', () => {
        const rule = '/a\\$b/';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe(rule);
    });

    test('keeps the separator in a rule with an escaped $ in the modifier value', () => {
        const rule = '/foo.php$removeparam=a\\$b';
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('/foo.php');
        expect(rule.slice(parts!.modifiersStart, parts!.modifiersEnd)).toBe('removeparam=a\\$b');
    });

    test.each([
        '/ads\\.js$|banner/',
        '/(ads\\.js$)/',
        '/a\\.js$|b\\.js$/',
        '/\\/[a-f0-9]{32}\\.js(?:$|\\?)/',
        '/[a$b]/',
        '/[$a-z]/',
        '/a$b/',
    ])('keeps a regex pattern whose $ cannot start a modifier list: %s', (rule) => {
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe(rule);
        expect(parts!.modifiersStart).toBeUndefined();
    });

    test('finds the separator in a long rule with many $ inside a regex', () => {
        // Regression: the per-`$` backward/forward scan was quadratic here.
        // `a$` is repeated rather than `$` so the value does not contain `$$`,
        // which is a cosmetic separator. The timeout catches a quadratic scan:
        // the linear implementation finishes in milliseconds.
        const rule = `||example.org^$replace=/${'a$'.repeat(50_000)}/x/`;
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts!.patternStart, parts!.patternEnd)).toBe('||example.org^');
        expect(parts!.modifiersStart).toBe('||example.org^$'.length);
    }, 5_000);

    test('parses host rules if `ignoreHosts` is false', () => {
        const rule = '127.0.0.1 example.com alias # hosts-like comment';
        const parts = getRuleParts(rule, false, false) as HostRuleParts;

        expect(parts).not.toBeNull();
        expect(parts!.category).toBe(RuleCategory.Host);
        expect(rule.slice(parts!.domainsStart, parts!.domainsEnd)).toBe('example.com alias');
        expect(rule.slice(parts!.ipStart, parts!.ipEnd)).toBe('127.0.0.1');
    });

    test.each([
        ['example.com #foo##bar', undefined, 'example.com'],
        ['  0.0.0.0 example.com\talias ##.ad ', '0.0.0.0', 'example.com\talias'],
        ['example.com', undefined, 'example.com'],
    ])('returns the parts of the host rule %s', (rule, ip, domains) => {
        const parts = getRuleParts(rule, false, false) as HostRuleParts;

        expect(parts.category).toBe(RuleCategory.Host);
        expect(rule.slice(parts.domainsStart, parts.domainsEnd)).toBe(domains);
        expect(parts.ipStart === undefined ? undefined : rule.slice(parts.ipStart, parts.ipEnd)).toBe(ip);
    });

    test('does not read a line without a hostname as a host rule', () => {
        expect(getRuleParts('example.com example.org', false, false)!.category).toBe(RuleCategory.Network);
        expect(getRuleParts('example.com##.ad', false, false)!.category).toBe(RuleCategory.Cosmetic);
    });

    test.each([
        ['$domain=/a{1,2}/,script', '/a{1,2}/'],
        ['$domain=x.org|/a,b/i | y.org', 'x.org|/a,b/i | y.org'],
        ['$removeparam=/x,domain=y/,domain=x.org', 'x.org'],
        ['$app=domain,domain=x.org', 'x.org'],
        ['$script, domain = x.org,image', ' x.org'],
        [String.raw`$replace=/a\,domain=b/c/,domain=x.org`, 'x.org'],
        ['$subdomain=x.org', undefined],
        ['$domainx=a.com', undefined],
        [String.raw`$app=a\,domain=x.org`, undefined],
        [String.raw`$app=a\,domain=x.org,domain=y.org`, 'y.org'],
        // The white space after the rule is not escaped
        ['$domain=x.org\\ ', 'x.org\\'],
        ['$header=a:/x,y/,header=b:/z,domain=w/,domain=x.org', 'x.org'],
        ['$app=domain', undefined],
    ])('finds the $domain value of %s', (modifiers, value) => {
        const rule = `||example.com^${modifiers}`;
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts.domainsStart === undefined ? undefined : rule.slice(parts.domainsStart, parts.domainsEnd))
            .toBe(value);
    });

    test.each([
        [String.raw`||example.com^\$$script`, String.raw`||example.com^\$`, 'script'],
        [String.raw`||example.com^\##a$script`, String.raw`||example.com^\##a`, 'script'],
    ])('does not take the escaped separator of %s for a cosmetic one', (rule, pattern, modifiers) => {
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(parts.category).toBe(RuleCategory.Network);
        expect(rule.slice(parts.patternStart, parts.patternEnd)).toBe(pattern);
        expect(rule.slice(parts.modifiersStart, parts.modifiersEnd)).toBe(modifiers);
    });

    test('finds $domain after many regexp values', () => {
        // The timeout catches a search that starts at the first value again for
        // every modifier. The linear one finishes in milliseconds.
        const rule = `||example.com^$${'header=a:/x/,'.repeat(100_000)}domain=x.org`;
        const parts = getRuleParts(rule) as NetworkRuleParts;

        expect(rule.slice(parts.domainsStart, parts.domainsEnd)).toBe('x.org');
    }, 5_000);
});
