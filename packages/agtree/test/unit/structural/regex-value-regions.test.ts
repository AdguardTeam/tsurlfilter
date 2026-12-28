import { describe, expect, test } from 'vitest';

import {
    collectRegexValueRegions,
    findNetworkRuleSeparatorIndex,
    findRegexValueRegion,
    isModifierListStart,
    type RegexValueRegion,
} from '../../../src/structural/network/regex-value-regions';
import { parseAst } from '../../helpers/parse';

describe('collectRegexValueRegions', () => {
    test('covers the pattern and the replacement part', () => {
        const rule = '||example.org^$replace=/(a)/$1/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('stops the replacement scan at a comma', () => {
        const rule = '||example.org^$replace=/a/g,domain=example.com';

        // The `g` after the closing slash is not a replacement part, because
        // the next character is a comma, not a closing slash.
        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/'), rule.indexOf('/g') + 1],
        ]);
    });

    test('ignores escaped slashes', () => {
        const rule = '||example.org^$replace=/a\\/b$c/';

        expect(collectRegexValueRegions(rule)).toHaveLength(1);
    });

    test('scans only the given range', () => {
        const first = '||a.com^$replace=/x$y/';
        const second = '||b.com^$replace=/z$w/';
        const source = `${first}\n${second}`;
        const start = first.length + 1;

        const regions = collectRegexValueRegions(source, start, source.length);

        expect(regions).toHaveLength(1);
        expect(regions[0][0]).toBe(source.indexOf('/z'));
        expect(regions[0][1]).toBe(source.lastIndexOf('/') + 1);
    });

    test('covers an empty regexp', () => {
        expect(collectRegexValueRegions('||a.com^$replace=//')).toEqual([[17, 19]]);
    });

    test('returns no regions when the value has no closing slash', () => {
        expect(collectRegexValueRegions('||a.com^$replace=/abc')).toEqual([]);
    });

    test('ignores a =/ sequence in the pattern', () => {
        const rule = '||example.com/?u=/x$script,removeparam=/y/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/y'), rule.length],
        ]);
    });

    test('ignores a =/ sequence that does not follow a modifier name', () => {
        const rule = '||x-trojmiasto.pl/combo/f=/_style/$replace=/(.\\$)/\\$1.banner-maxia/,stylesheet';

        const regions = collectRegexValueRegions(rule);

        expect(regions).toHaveLength(1);
        expect(regions[0][0]).toBe(rule.indexOf('/(.'));
        expect(regions[0][1]).toBe(rule.lastIndexOf('/') + 1);
    });

    test('opens a region after a comma-separated modifier name', () => {
        const rule = '||example.com^$script,removeparam=/x$y/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('opens a region after a negated modifier name', () => {
        const rule = '||example.com^$~removeparam=/x$y/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('accepts whitespace after the separator', () => {
        const rule = '||example.com^$ replace=/a$b/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/a'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('accepts whitespace before the assignment', () => {
        const rule = '||example.com^$replace =/(a)/$1/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/('), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('accepts whitespace after the assignment', () => {
        const rule = '||example.com^$replace= /(a)/$1/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/('), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('accepts a tab after the assignment', () => {
        const rule = '||example.com^$removeparam=\t/x$y/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('accepts whitespace around a negated modifier name', () => {
        const rule = '||example.com^$ ~removeparam =/x$y/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('ignores a comma-separated =/ sequence before the separator', () => {
        const rule = '||example.com/a,b=/c$removeparam=/x/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('ignores an escaped $ before a =/', () => {
        const rule = '/foo\\$b=/$removeparam=/x/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test('ignores a $ that cannot start a modifier before a ,name=/', () => {
        const rule = '/foo$|bar,b=/$removeparam=/x/';

        expect(collectRegexValueRegions(rule)).toEqual([
            [rule.indexOf('/x'), rule.lastIndexOf('/') + 1],
        ]);
    });

    test.each([
        '/[a$b]/',
        '/[$a-z]/',
        '/a$b/',
    ])('ignores a $ that cannot start a modifier list: %s', (rule) => {
        expect(collectRegexValueRegions(rule)).toEqual([]);
    });

    test.each<[string, string[]]>([
        ['||a^$domain=/b/|/c/', ['/b/', '/c/']],
        ['||a^$domain=/b/i | ~/c/', ['/b/', '/c/']],
        ['||a^$domain=b|/c/,app=/d/', ['/c/', '/d/']],
        ['||a^$domain=/b/c', []],
        ['||a^$domain=/b/c|/d/', ['/d/']],
        ['||a^$domain=~', []],
        ['||a^$header=b:/c/', ['/c/']],
        ['||a^$domain=b:/c/', []],
        ['||a^$urlskip=?b /c/ /d/', ['/c/', '/d/']],
        ['||a^$urlskip=?b|/c/', []],
        ['||a^$domain=?b /c/', []],
        ['||a^$replace=/b/c|/d/', ['/b/c|/']],
        ['||a^$replace=/b/c,app=/d/', ['/b/c,app=/']],
        ['||a^$replace=b|/c/d/', []],
        [String.raw`||a^$path=b\,app=/c/`, []],
        [String.raw`||a^$path=b\|/c/`, []],
        [String.raw`||a^$path=b\$app=/c/`, []],
        ['||a^$b,app=/c/', ['/c/']],
        ['||a^$b=c=/d/', []],
        ['a|/b/', []],
        ['$app=/b/', ['/b/']],
        ['a', []],
        ['', []],
    ])('finds the regexps in %j', (rule, expected) => {
        const texts = (source: string, start: number, end: number): string[] => (
            collectRegexValueRegions(source, start, end).map((region) => source.slice(...region))
        );

        expect(texts(rule, 0, rule.length)).toEqual(expected);
        // The text around the rule does not count
        expect(texts(`$app=/x/${rule}/$app=/y/`, 8, 8 + rule.length)).toEqual(expected);
    });
});

describe('findRegexValueRegion', () => {
    test.each<[RegexValueRegion[]]>([
        [[]],
        [[[2, 5]]],
        [[[2, 5], [5, 7]]],
        [[[2, 5], [7, 9], [12, 15]]],
    ])('finds the region of every offset in %j', (regions) => {
        for (let offset = 0; offset <= 16; offset += 1) {
            expect(findRegexValueRegion(regions, offset))
                .toBe(regions.find(([start, end]) => start <= offset && offset < end));
        }
    });
});

describe('isModifierListStart', () => {
    test.each([
        ['||example.com^$script', true],
        ['||example.com^$script,third-party', true],
        ['||example.com^$ third-party', true],
        ['||example.com^$~third-party', true],
        ['||example.com^$script ', true],
        ['||example.com^$/x/', false],
        ['/foo$|bar/', false],
        ['/(ads\\.js$)/', false],
        ['/foo$', false],
        ['/[a$b]/', false],
        ['/[$a-z]/', false],
        ['/a$b/', false],
        ['||example.com^$script foo', false],
    ])('checks whether %s can start a modifier list', (rule, expected) => {
        expect(isModifierListStart(rule, rule.indexOf('$'))).toBe(expected);
    });

    test('treats the end of the scanned range as the end of the rule', () => {
        const source = '||example.com^$script\n||example.org^';
        const separatorIndex = source.indexOf('$');
        const ruleEnd = source.indexOf('\n');

        expect(isModifierListStart(source, separatorIndex, ruleEnd)).toBe(true);
    });
});

describe('findNetworkRuleSeparatorIndex', () => {
    test.each([
        ['||example.com^$script', 14],
        ['@@||example.com^$script', 16],
        ['||example.com^$badfilter,removeparam=/a$b/', 14],
        ['||example.com^$badfilter,removeparam=/a$b,c/', 14],
        ['||example.com^$domain=example.org| /a$b/', 14],
        ['||example.com^$replace=/(a)/$1/', 14],
        ['/a$/$script', 4],
        ['/a$b,c/$script', 7],
        ['/ads/$domain=/x/', 5],
        ['a$b$c', 3],
        ['a$b=c/', 1],
        ['/foo$bar=baz/', -1],
        [' /foo$bar=baz/', -1],
        ['@@/a[$b,c]/', -1],
        ['/ads[/$a-z,]$/', -1],
        ['@@/ads[/$a-z,]$/', -1],
        ['/ads[/$domain=a.com]x$/', -1],
        ['/ads[/$domain=/x/', 6],
        ['/ads[/$]/$script', 9],
        ['/[/$a,]b/', -1],
        [String.raw`||example.com^\$script`, -1],
        ['||example.com^', -1],
        ['$script', 0],
        [' $script', 1],
        ['$a=/b/,$c', 7],
        ['$a=/b$c,d/', 0],
        ['a$replace=/a/b/$c', 15],
        ['a$b=/c$d/,e', 1],
        ['a$b=/c$d/x$e', 10],
        [String.raw`a$b=c\$d`, 1],
    ])('finds the separator of %s, as the parser does', (rule, expected) => {
        expect(findNetworkRuleSeparatorIndex(rule)).toBe(expected);

        const node = parseAst(rule, { locations: true });
        expect(node).toMatchObject({ pattern: { end: expected === -1 ? rule.length : expected } });
    });

    test.each([
        ['||example.com^$script', 14, -1],
        ['||example.com^$script', 15, -1],
        ['/ads[$a,b/]/', 10, -1],
        ['/a$b,c/d', 7, -1],
        ['a$b=/c$d,e/x', 11, 1],
    ])('scans %s only up to %i', (rule, end, expected) => {
        expect(findNetworkRuleSeparatorIndex(rule, end)).toBe(expected);
    });
});
