import { describe, expect, test } from 'vitest';

import { NetworkRuleAstBuilder } from '../../src/ast-builder';
import { ValueKind } from '../../src/nodes';
import {
    createParserContext,
    initParserContext,
    ModifierListParser,
    ModifierParser,
    NetworkRuleParser,
} from '../../src/parser';
import { Tokenizer } from '../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);
const ctx = createParserContext();

/**
 * Tokenize + parse in one step for convenience.
 *
 * @param source Source string to parse.
 *
 * @returns Preparsed data buffer.
 */
function parse(source: string): Int32Array {
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
    NetworkRuleParser.parse(ctx);
    return ctx.data;
}

describe('parseNetworkRule', () => {
    describe('pattern-only rules (no modifiers)', () => {
        test('simple domain pattern', () => {
            const source = '||example.org^';
            const d = parse(source);

            expect(NetworkRuleParser.isException(d)).toBe(false);
            expect(NetworkRuleParser.hasSeparator(d)).toBe(false);
            expect(ModifierListParser.getCount(d)).toBe(0);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(NetworkRuleParser.patternEquals(source, d, '||example.org^')).toBe(true);
        });

        test('simple URL pattern', () => {
            const source = '/ads/banner.js';
            const d = parse(source);

            expect(NetworkRuleParser.isException(d)).toBe(false);
            expect(NetworkRuleParser.hasSeparator(d)).toBe(false);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('/ads/banner.js');
        });

        test('wildcard pattern', () => {
            const source = '*example*';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('*example*');
            expect(ModifierListParser.getCount(d)).toBe(0);
        });
    });

    describe('exception rules (@@)', () => {
        test('exception rule without modifiers', () => {
            const source = '@@||example.org^';
            const d = parse(source);

            expect(NetworkRuleParser.isException(d)).toBe(true);
            expect(NetworkRuleParser.hasSeparator(d)).toBe(false);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
        });

        test('exception rule with modifiers', () => {
            const source = '@@||example.org^$third-party,script';
            const d = parse(source);

            expect(NetworkRuleParser.isException(d)).toBe(true);
            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('third-party');
            expect(ModifierParser.getName(source, d, 1)).toBe('script');
        });
    });

    describe('separator detection', () => {
        test('rule with single $ separator', () => {
            const source = '||example.org^$third-party';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getSeparatorIndex(d)).toBe(14);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('third-party');
        });

        test('$ inside regex pattern is not a separator', () => {
            const source = '/regex$/';
            const d = parse(source);

            // The $ is followed by / (Slash), not a modifier start
            expect(NetworkRuleParser.hasSeparator(d)).toBe(false);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('/regex$/');
        });

        test.each([
            '/example\\.org\\/price[$~]/',
            '/price[$,]/',
            '/foo[$bar,baz]/',
            '/foo$bar,baz/',
            '/foo$bar=baz/',
        ])('regex dollars are pattern text instead of separators: %s', (source) => {
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(false);
            expect(NetworkRuleParser.getPattern(source, d)).toBe(source);

            const ast = NetworkRuleAstBuilder.parse(source, d);
            expect(ast.pattern.value).toBe(source);
            expect(ast.pattern.kind).toBe(ValueKind.Regex);
        });

        test('a modifier separator after a regex with an internal dollar is preserved', () => {
            const source = '/foo$bar=baz/$script';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('/foo$bar=baz/');
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
        });

        test('a modifier after a path-like prefix is not hidden by regex detection', () => {
            const source = '/some$denyallow=/domainname/,domain=example.com';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('/some');
            expect(ModifierParser.getName(source, d, 0)).toBe('denyallow');
        });

        test('$ separator with regex modifier value', () => {
            const source = '||example.org^$removeparam=/regex$/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/regex$/');
        });

        test('$ at end of non-regex modifier value is not a separator', () => {
            const source = '||example.com^$removeparam=id$';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('id$');
        });

        test('escaped $ inside regex modifier value', () => {
            const source = '||example.com^$removeparam=/^id\\$$/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/^id\\$$/');
        });

        test('escaped backslash followed by $ inside regex modifier value', () => {
            // Real-world rule (TrackParamFilter): the $ is preceded by a
            // backslash and must not be treated as a rule separator.
            const source = '||ad.doubleclick.net/ddm/clk/$removeparam=/^\\\\$ja=/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||ad.doubleclick.net/ddm/clk/');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/^\\\\$ja=/');
        });

        test('complex regex with $ end anchor in modifier value', () => {
            // Real-world rule: $ at end is a regex end anchor, not a rule separator
            const source = '||www.amazon.$removeparam=/^[a-z_]{1,20}=[a-zA-Z0-9._-]{80,}$/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||www.amazon.');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/^[a-z_]{1,20}=[a-zA-Z0-9._-]{80,}$/');
        });

        test('pattern-only rule with $', () => {
            const source = '||example.org/path$value';
            const d = parse(source);

            // $value looks like a modifier: Ident followed by EOF
            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org/path');
            expect(ModifierParser.getName(source, d, 0)).toBe('value');
        });

        test('=/ inside the pattern does not open a regex value', () => {
            const source = '||example.com/?u=/x$script,removeparam=/y/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com/?u=/x');
            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
            expect(ModifierParser.getName(source, d, 1)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 1)).toBe('/y/');
        });

        test('pattern ending in =/ keeps the modifier list', () => {
            // eslint-disable-next-line max-len
            const source = '/^https:\\/\\/[0-9a-z.]+\\/wp-content\\/litespeed\\/js\\/[0-9a-f]{32}\\.js\\?ver=/$script,~third-party,match-case,replace=/function _0x[a-z0-9]{3}536\\(\\)\\{[\\s\\S]*?\\}/function _0x242536(){};/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe(source.slice(0, source.indexOf('$script')));
            expect(ModifierListParser.getCount(d)).toBe(4);
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
            expect(ModifierParser.getName(source, d, 1)).toBe('third-party');
            expect(ModifierParser.isNegated(d, 1)).toBe(true);
            expect(ModifierParser.getName(source, d, 3)).toBe('replace');
        });

        test('f=/ inside the pattern does not open a regex value', () => {
            const source = '||x-trojmiasto.pl/combo/f=/_style/$replace=/(.\\$)/\\$1.banner-maxia/,stylesheet';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||x-trojmiasto.pl/combo/f=/_style/');
            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getName(source, d, 1)).toBe('stylesheet');
        });

        test('whitespace after the separator before a regex modifier', () => {
            const source = '||example.com^$ replace=/a$b/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/a$b/');
        });

        test('whitespace before a regex modifier assignment', () => {
            const source = '||example.com^$replace =/a$b/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/a$b/');
        });

        test('whitespace after a regex modifier assignment', () => {
            const source = '||example.com^$replace= /(a)/$1/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/(a)/$1/');
        });

        test('comma-separated =/ in the pattern does not open a regex value', () => {
            const source = '||example.com/a,b=/c$removeparam=/x/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com/a,b=/c');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/x/');
        });

        test('escaped $ before =/ in the pattern does not open a regex value', () => {
            const source = '/foo\\$b=/$removeparam=/x/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('/foo\\$b=/');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/x/');
        });

        test('$ before | does not start a modifier list', () => {
            const source = '/foo$|bar,b=/$removeparam=/x/';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('/foo$|bar,b=/');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/x/');
        });
    });

    describe('modifier parsing', () => {
        test('single modifier without value', () => {
            const source = '||example.org^$script';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
            expect(ModifierParser.hasValue(d, 0)).toBe(false);
            expect(ModifierParser.getValue(source, d, 0)).toBeNull();
            expect(ModifierParser.isNegated(d, 0)).toBe(false);
        });

        test('multiple modifiers without values', () => {
            const source = '||example.org^$third-party,script,image';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(3);
            expect(ModifierParser.getName(source, d, 0)).toBe('third-party');
            expect(ModifierParser.getName(source, d, 1)).toBe('script');
            expect(ModifierParser.getName(source, d, 2)).toBe('image');
        });

        test('modifier with value', () => {
            const source = '||example.org^$domain=example.com';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('domain');
            expect(ModifierParser.hasValue(d, 0)).toBe(true);
            expect(ModifierParser.getValue(source, d, 0)).toBe('example.com');
        });

        test('mixed modifiers with and without values', () => {
            const source = '||example.org^$third-party,domain=example.com,script';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(3);

            expect(ModifierParser.getName(source, d, 0)).toBe('third-party');
            expect(ModifierParser.hasValue(d, 0)).toBe(false);

            expect(ModifierParser.getName(source, d, 1)).toBe('domain');
            expect(ModifierParser.getValue(source, d, 1)).toBe('example.com');

            expect(ModifierParser.getName(source, d, 2)).toBe('script');
            expect(ModifierParser.hasValue(d, 2)).toBe(false);
        });

        test('negated modifier', () => {
            const source = '||example.org^$~third-party';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('third-party');
            expect(ModifierParser.isNegated(d, 0)).toBe(true);
        });

        test('mixed negated and non-negated modifiers', () => {
            const source = '||example.org^$~third-party,script,~image';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(3);

            expect(ModifierParser.getName(source, d, 0)).toBe('third-party');
            expect(ModifierParser.isNegated(d, 0)).toBe(true);

            expect(ModifierParser.getName(source, d, 1)).toBe('script');
            expect(ModifierParser.isNegated(d, 1)).toBe(false);

            expect(ModifierParser.getName(source, d, 2)).toBe('image');
            expect(ModifierParser.isNegated(d, 2)).toBe(true);
        });

        test('modifier value with pipes (domain list)', () => {
            const source = '||example.org^$domain=example.com|~example.org';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('domain');
            expect(ModifierParser.getValue(source, d, 0)).toBe('example.com|~example.org');
        });

        test('comma inside regex modifier value is not a separator', () => {
            const source = '||example.org^$removeparam=/test,value/,script';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/test,value/');
            expect(ModifierParser.getName(source, d, 1)).toBe('script');
        });

        test('noop modifier $_ is not dropped', () => {
            const source = '||example.org^$_';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('_');
        });

        test('noop modifier $___ is not dropped', () => {
            const source = '||example.org^$___';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('___');
        });

        test('noop modifier $_invalid_ with mixed modifiers survives', () => {
            const source = '||example.org^$_invalid_,script';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('_invalid_');
            expect(ModifierParser.getName(source, d, 1)).toBe('script');
        });
    });

    describe('replace modifier (special value parsing)', () => {
        test('replace with regex value', () => {
            const source = '||example.org^$replace=/foo/bar/i';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/foo/bar/i');
        });

        test('replace with regex value followed by another modifier', () => {
            const source = '||example.org^$replace=/foo/bar/i,script';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/foo/bar/i');
            expect(ModifierParser.getName(source, d, 1)).toBe('script');
        });

        test('replace with apostrophe-quoted value', () => {
            const source = "||example.org^$replace='text',script";
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe("'text'");
            expect(ModifierParser.getName(source, d, 1)).toBe('script');
        });

        test('replace with bracket character class in regex', () => {
            const source = '||example.org^$replace=/[/]//';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/[/]//');
        });

        test('replace with empty replacement', () => {
            const source = '||example.org^$replace=/foo//';
            const d = parse(source);

            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
            expect(ModifierParser.getValue(source, d, 0)).toBe('/foo//');
        });
    });

    describe('utility functions', () => {
        test('hasModifierNamed', () => {
            const source = '||example.org^$third-party,script';
            const d = parse(source);

            expect(ModifierListParser.hasNamed(source, d, 'third-party')).toBe(true);
            expect(ModifierListParser.hasNamed(source, d, 'script')).toBe(true);
            expect(ModifierListParser.hasNamed(source, d, 'image')).toBe(false);
        });

        test('findModifierIndex', () => {
            const source = '||example.org^$third-party,domain=example.com,script';
            const d = parse(source);

            expect(ModifierListParser.findIndex(source, d, 'third-party')).toBe(0);
            expect(ModifierListParser.findIndex(source, d, 'domain')).toBe(1);
            expect(ModifierListParser.findIndex(source, d, 'script')).toBe(2);
            expect(ModifierListParser.findIndex(source, d, 'image')).toBe(-1);
        });

        test('modifierNameEquals', () => {
            const source = '||example.org^$script';
            const d = parse(source);

            expect(ModifierParser.nameEquals(source, d, 0, 'script')).toBe(true);
            expect(ModifierParser.nameEquals(source, d, 0, 'image')).toBe(false);
        });

        test('patternEquals', () => {
            const source = '||example.org^$script';
            const d = parse(source);

            expect(NetworkRuleParser.patternEquals(source, d, '||example.org^')).toBe(true);
            expect(NetworkRuleParser.patternEquals(source, d, '||example.com^')).toBe(false);
        });
    });

    describe('edge cases', () => {
        test('modifiers only (empty pattern)', () => {
            const source = '$script,image';
            const d = parse(source);

            expect(NetworkRuleParser.hasSeparator(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('');
            expect(ModifierListParser.getCount(d)).toBe(2);
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
            expect(ModifierParser.getName(source, d, 1)).toBe('image');
        });

        test('exception with modifiers only', () => {
            const source = '@@$script';
            const d = parse(source);

            expect(NetworkRuleParser.isException(d)).toBe(true);
            expect(NetworkRuleParser.getPattern(source, d)).toBe('');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
        });

        test('leading whitespace is trimmed', () => {
            const source = '  ||example.org^';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
        });

        test('trailing whitespace is trimmed from the pattern', () => {
            const source = '||example.org^  ';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
        });

        test('trailing tab is trimmed from the pattern', () => {
            const source = '||example.org^\t';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
        });

        test('whitespace before the separator is trimmed from the pattern', () => {
            const source = '||example.org^ $script';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(ModifierParser.getName(source, d, 0)).toBe('script');
        });

        test('regex pattern kind survives trailing whitespace trimming', () => {
            for (const source of ['/banner/ ', '/banner/ $script']) {
                const d = parse(source);
                const ast = NetworkRuleAstBuilder.parse(source, d);

                expect(ast.pattern.value).toBe('/banner/');
                expect(ast.pattern.kind).toBe(ValueKind.Regex);
            }
        });

        test('$ inside a regex value is not the separator', () => {
            const source = '||example.org^$replace=/a$b/good/';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
        });

        test('$ and comma inside a regex value do not split the modifier list', () => {
            const source = '||example.com$removeparam=/x$y,z/';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.com');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('removeparam');
        });

        test('$ inside a regex value containing = is not the separator', () => {
            const source = '||example.org^$replace=/a=b$c/good/';
            const d = parse(source);

            expect(NetworkRuleParser.getPattern(source, d)).toBe('||example.org^');
            expect(ModifierListParser.getCount(d)).toBe(1);
            expect(ModifierParser.getName(source, d, 0)).toBe('replace');
        });

        test('buffer reuse across calls', () => {
            const source1 = '||first.org^$script';
            parse(source1);
            expect(NetworkRuleParser.getPattern(source1, ctx.data)).toBe('||first.org^');
            expect(ModifierParser.getName(source1, ctx.data, 0)).toBe('script');

            const source2 = '@@||second.org^$image';
            parse(source2);
            expect(NetworkRuleParser.isException(ctx.data)).toBe(true);
            expect(NetworkRuleParser.getPattern(source2, ctx.data)).toBe('||second.org^');
            expect(ModifierParser.getName(source2, ctx.data, 0)).toBe('image');
        });
    });

    describe('NetworkRuleAstBuilder.parse', () => {
        test('builds AST for simple rule', () => {
            const source = '||example.org^$third-party,script';
            const d = parse(source);
            const ast = NetworkRuleAstBuilder.parse(source, d);

            expect(ast.type).toBe('NetworkRule');
            expect(ast.category).toBe('Network');
            expect(ast.exception).toBe(false);
            expect(ast.pattern.value).toBe('||example.org^');
            expect(ast.modifiers).toBeDefined();
            expect(ast.modifiers!.children).toHaveLength(2);
            expect(ast.modifiers!.children[0].name.value).toBe('third-party');
            expect(ast.modifiers!.children[1].name.value).toBe('script');
        });

        test('builds AST for exception rule', () => {
            const source = '@@||example.org^$domain=example.com';
            const d = parse(source);
            const ast = NetworkRuleAstBuilder.parse(source, d);

            expect(ast.exception).toBe(true);
            expect(ast.pattern.value).toBe('||example.org^');
            expect(ast.modifiers!.children[0].name.value).toBe('domain');
            expect(ast.modifiers!.children[0].value!.value).toBe('example.com');
        });

        test('builds AST for rule without modifiers', () => {
            const source = '||example.org^';
            const d = parse(source);
            const ast = NetworkRuleAstBuilder.parse(source, d);

            expect(ast.pattern.value).toBe('||example.org^');
            expect(ast.modifiers).toBeUndefined();
        });

        test('builds AST with negated modifier', () => {
            const source = '||example.org^$~third-party';
            const d = parse(source);
            const ast = NetworkRuleAstBuilder.parse(source, d);

            expect(ast.modifiers!.children[0].name.value).toBe('third-party');
            expect(ast.modifiers!.children[0].exception).toBe(true);
        });

        test('builds AST with location info', () => {
            const source = '||example.org^$script';
            const d = parse(source);
            const ast = NetworkRuleAstBuilder.parse(source, d, 0, { isLocIncluded: true });

            expect(ast.start).toBe(0);
            expect(ast.end).toBe(source.length);
            expect(ast.pattern.start).toBeDefined();
            expect(ast.pattern.end).toBeDefined();
        });
    });
});
