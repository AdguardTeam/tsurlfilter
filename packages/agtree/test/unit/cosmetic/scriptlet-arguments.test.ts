/* eslint-disable max-len */
import { describe, expect, it } from 'vitest';

import { CosmeticRuleType, NodeType, type ScriptletInjectionRule } from '../../../src/nodes';
import { QuoteType } from '../../../src/shared/quotes';
import { DialectConfiguration } from '../../cases/_schema';
import { generateRule, listSourceRanges, parseAst } from '../../helpers/parse';

/**
 * Expected argument: a plain string without quotes, a quoted value, or `null`
 * for an empty argument.
 */
type ExpectedArgument = string | { value: string; quoteType: QuoteType } | null;

const single = (value: string): ExpectedArgument => ({ value, quoteType: QuoteType.Single });
const double = (value: string): ExpectedArgument => ({ value, quoteType: QuoteType.Double });
const backtick = (value: string): ExpectedArgument => ({ value, quoteType: QuoteType.Backtick });

/**
 * Parses a complete scriptlet rule.
 *
 * @param input Rule text.
 *
 * @returns Parsed rule.
 */
function parseRule(input: string): ScriptletInjectionRule {
    const rule = parseAst(input);
    if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
        throw new Error(`Expected a scriptlet rule, got ${rule.type}`);
    }
    return rule;
}

describe('scriptlet arguments', () => {
    it.each<[string, ExpectedArgument[][]]>([
        ["example.com#%#//scriptlet('scriptlet0', 'arg0')", [[single('scriptlet0'), single('arg0')]]],
        ["example.com#@%#//scriptlet('foo')", [[single('foo')]]],
        ['example.com#@%#//scriptlet()', []],
        ['example.com#@%#//scriptlet( )', []],
        ['#@%#//scriptlet()', []],
        ['example.com#@#+js()', []],
        ["example.com#%#//scriptlet('foo')", [[single('foo')]]],
        ['example.com#%#//scriptlet("foo", "bar")', [[double('foo'), double('bar')]]],
        ["example.com#%#//scriptlet('a\\'b')", [[single("a'b")]]],
        [
            "example.com#%#//scriptlet('scriptlet0', 'arg0', 'arg1')",
            [[single('scriptlet0'), single('arg0'), single('arg1')]],
        ],
        ["#%#//scriptlet('foo')", [[single('foo')]]],
        ["example.com,example.org#%#//scriptlet('foo')", [[single('foo')]]],
        ["example.com#%# //scriptlet('foo')", [[single('foo')]]],
        ['example.com##+js(foo, bar)', [['foo', 'bar']]],
        ['example.com#@#+js(foo)', [['foo']]],
        ['example.com##+js()', []],
        ['example.com##+js( )', []],
        ['example.com##+js(a,,c)', [['a', null, 'c']]],
        ['example.com##+js(a,)', [['a', null]]],
        ['example.com##+js(a, b\\ , c)', [['a', 'b\\', 'c']]],
        ['example.com##+js(a, b\\\t, c)', [['a', 'b\\', 'c']]],
        ['example.com##+js(scriptlet0, arg00\\,arg01, arg1)', [['scriptlet0', 'arg00\\,arg01', 'arg1']]],
        ["example.com##+js('scriptlet0', 'arg0')", [[single('scriptlet0'), single('arg0')]]],
        ['example.com##script:inject(foo)', [['foo']]],
        ['example.com## +js(foo)', [['foo']]],
        ["example.com##+js(foo, 'bar, 'baz)", [['foo', "'bar", "'baz"]]],
        ['example.com##+js(foo, `bar`)', [['foo', backtick('bar')]]],
        ['example.com#$#snippet0 arg0', [['snippet0', 'arg0']]],
        ['example.com#@$#snippet0 arg0', [['snippet0', 'arg0']]],
        ['example.com#$#snippet0 arg0; snippet1', [['snippet0', 'arg0'], ['snippet1']]],
        ['example.com#$#snippet0 arg0 arg1 arg2', [['snippet0', 'arg0', 'arg1', 'arg2']]],
        ['example.com#$#snippet0', [['snippet0']]],
        ['#$#snippet0 arg0', [['snippet0', 'arg0']]],
        ['example.com#$#log /{}/', [['log', '/{}/']]],
        ['example.com#$#log /[{]/ a', [['log', '/[{]/', 'a']]],
        ['example.com#$#hide-if-contains a{b .x', [['hide-if-contains', 'a{b', '.x']]],
        ['example.com#$#log {5; log b', [['log', '{5'], ['log', 'b']]],
        ["example.com#$#log 'a'b'c'", [['log', "'a'b'c'"]]],
        ["example.com#$#log 'a{' b", [['log', single('a{'), 'b']]],
        ['example.com#$#ul:has(li)', [['ul:has(li)']]],
        ['example.com#$#abort-on-property-read a; log b;', [['abort-on-property-read', 'a'], ['log', 'b']]],
        ['example.com#$#x /a{1,2}/; y z', [['x', '/a{1,2}/'], ['y', 'z']]],
        ['example.com#$#x /[a-z]{5,11}$/', [['x', '/[a-z]{5,11}$/']]],
        [
            'example.com#$#abort-on-property-read a; json-prune {b} c',
            [['abort-on-property-read', 'a'], ['json-prune', '{b}', 'c']],
        ],
        ["a.com#$#x /[^\\\\/]+/ '#'", [['x', '/[^\\\\/]+/', single('#')]]],
        ['a.com#$#x /a\\\\/b/ next', [['x', '/a\\\\/b/', 'next']]],
        [
            "pdftoshokan.com#$#replace-outbound-value atob /^https?:\\/\\/[^\\\\/]+\\/v1\\/link\\.php\\?.*idzone=.*$/ '#'",
            [
                [
                    'replace-outbound-value',
                    'atob',
                    '/^https?:\\/\\/[^\\\\/]+\\/v1\\/link\\.php\\?.*idzone=.*$/',
                    single('#'),
                ],
            ],
        ],
        [
            'open.spotify.com#$#replace-argument RegExp.prototype.test 0 /^data:audio\\\\/mpeg.*/ https://',
            [['replace-argument', 'RegExp.prototype.test', '0', '/^data:audio\\\\/mpeg.*/', 'https://']],
        ],
        ['a.com#$#x /\\\\/ next', [['x', '/\\\\/ next']]],
        ['a.com#$#x \\\\ next', [['x', '\\\\', 'next']]],
        ["a.com##+js(acs, Math, '\\x)", [['acs', 'Math', "'\\x"]]],
        ["lnk2.cc##+js(aeld, , '\\')", [['aeld', null, "'\\'"]]],
        [
            "ashemaletube.*##+js(rpnt, script, /vastURL:.*?'\\,/, vastURL: ''\\,)",
            [['rpnt', 'script', "/vastURL:.*?'\\,/", "vastURL: ''\\,"]],
        ],
        ["tribunnews.com##+js(acs, Math, ='\\x)", [['acs', 'Math', "='\\x"]]],
        ['example.com##+js(foo)', [['foo']]],
        ['[$domain=example.com]example.org##+js(foo)', [['foo']]],
        ["[$app=com.test]example.com#%#//scriptlet('bar')", [[single('bar')]]],
    ])('splits the calls and arguments of %s', (input, calls) => {
        expect(parseRule(input).body).toEqual({
            type: NodeType.ScriptletInjectionRuleBody,
            children: calls.map((args) => ({
                type: NodeType.ParameterList,
                children: args.map((argument) => (typeof argument === 'string'
                    ? { type: NodeType.Parameter, value: argument, quoteType: QuoteType.None }
                    : argument && { type: NodeType.Parameter, ...argument })),
            })),
            trailingSemicolon: input.endsWith(';'),
        });
    });

    it.each([
        ["example.com#@%#//scriptlet('foo')", '#@%#'],
        ['example.com##+js(foo, bar)', '##'],
        ['example.com#@#+js(foo)', '#@#'],
        ['example.com#$#snippet0 arg0', '#$#'],
        ['example.com#@$#snippet0 arg0', '#@$#'],
    ])('reads the separator of %s', (input, separator) => {
        expect(parseRule(input).separator.value).toBe(separator);
    });

    it.each([
        ['[$domain=example.com]example.org##+js(foo)', 'domain', 'example.com'],
        ["[$app=com.test]example.com#%#//scriptlet('bar')", 'app', 'com.test'],
    ])('keeps the modifier list of %s', (input, name, value) => {
        expect(parseRule(input).modifiers?.children).toMatchObject([{ name: { value: name }, value: { value } }]);
    });

    it.each([
        ['##+js(x, b\\)', ['x', 'b\\']],
        ['##+js(b\\)', ['b\\']],
        ['##+js(x, b\\):matches-path(/page)', ['x', 'b\\']],
        ['example.org##+js(a, "x):matches-path(/p)")', ['a', 'x):matches-path(/p)']],
        ["##+js(a, 'x):matches-path(/p)', b):matches-path(/page)", ['a', 'x):matches-path(/p)', 'b']],
        ['##+js(a, `x):matches-path(/p)` ):matches-path(/page)', ['a', 'x):matches-path(/p)']],
        // The quote does not end before a separator, so it is a plain character
        ["##+js(a, it's):matches-path(/page)", ['a', "it's"]],
        ["##+js(a, 'x):matches-path(/it's)", ['a', "'x"]],
        // Only a quote at the start of an argument opens a string
        ["##+js('a):matches-path(/b')", ['a):matches-path(/b']],
        ["##+js(a, it's):matches-path(/b')", ['a', "it's"]],
        ['##+js(x, a:matches-path(b))', ['x', 'a:matches-path(b)']],
    ])('finds the end of the call of %s', (input, expected) => {
        const [call] = parseRule(input).body.children;

        expect(call.children.map((parameter) => parameter?.value)).toEqual(expected);
    });

    it.each([
        ['example.org##+js(aopr, a):matches-path(/page)', '/page'],
        ['example.org##+js(aopr, a):matches-path( /a b )', '/a b'],
        ['example.org##+js():matches-path(/x(y)/)', '/x(y)/'],
        ['example.org##+js(aopr, a):matches-path(/a(b):style(c)/)', '/a(b):style(c)/'],
        ['example.org##+js(a, b):matches-path(/a[):style(b]x/)', '/a[):style(b]x/'],
        ['example.org##+js(a, b):matches-path(/a[):style(b]x/ )', '/a[):style(b]x/'],
        ['example.org##+js(a, b):matches-path(/a[):style(b]x/i)', '/a[):style(b]x/i'],
        ['example.org##+js(a, b):matches-path(/[a):style(]b/)', '/[a):style(]b/'],
        // Not the start of another modifier
        ['example.org##+js(a, b):matches-path(/a) style(b)', '/a) style(b'],
        ['example.org##+js(a, b):matches-path(/a):stylesheet)', '/a):stylesheet'],
        [String.raw`example.org##+js(aopr, a):matches-path(/a[)]\):style(b/)`, String.raw`/a[)]\):style(b/`],
    ])('reads the path modifier of %s', (input, value) => {
        expect(parseRule(input).modifiers?.children.map((modifier) => [
            modifier.name.value,
            modifier.value?.value,
        ])).toEqual([['matches-path', value]]);
    });

    it('locates the path modifier of a call', () => {
        const input = '##+js(a, b):matches-path(/a)';

        expect(listSourceRanges(input, parseAst(input, { locations: true })).slice(1, 5)).toEqual([
            ['ModifierList', ':matches-path(/a)', 11, 28],
            ['Modifier', ':matches-path(/a)', 11, 28],
            ['Value', 'matches-path', 12, 24],
            ['Value', '/a', 25, 27],
        ]);
    });

    it.each([
        ['example.org##+js(aopr, a):matches-path()', ':matches-path() needs a value'],
        ['example.org##+js(aopr, a):matches-path( )', ':matches-path() needs a value'],
        [
            'example.org##+js(aopr, a):matches-path(/p):matches-media((min-width: 1px))',
            'only a :matches-path() can stand after it',
        ],
        ['example.org##+js(aopr, a):matches-path(/p):style(color: red)', 'only a :matches-path() can stand after it'],
        ['example.org##+js(aopr, a):matches-path(/p):remove()', 'only a :matches-path() can stand after it'],
        ['example.org##+js(aopr, a):matches-path(/p/):style(a: url(/b/))', 'only a :matches-path() can stand after it'],
        ['example.org##+js(aopr, a):matches-path(/p[a]):style(b/)', 'only a :matches-path() can stand after it'],
    ])('rejects the modifiers of %s', (input, message) => {
        expect(() => parseRule(input)).toThrow(`Invalid uBO scriptlet call, ${message}`);
    });

    it.each([
        '##+js(aopr, a):matches-path(/a):matches-path(/b)',
        '##+js(aopr, a):matches-path(/a/):matches-path(/b/)',
        '##+js(x, a):matches-path(b):matches-path(/page)',
    ])('rejects a second path modifier: %s', (input) => {
        expect(() => parseRule(input)).toThrow('Duplicate uBO modifier: :matches-path()');
    });

    it.each([
        "example.com#$#log 'a'b'c'",
        String.raw`example.com#$#log 'a\'b' "c'd"`,
        "example.com#$#log a'b c'd",
        'example.com#$#hide-if-contains /[/{]/ .x',
    ])('keeps the arguments of %s', (input) => {
        expect(generateRule(parseRule(input))).toBe(input);
    });

    it('locates the parts of a scriptlet rule', () => {
        const input = "example.com#%#//scriptlet('foo')";

        expect(listSourceRanges(input, parseAst(input, { locations: true }))).toEqual([
            ['ScriptletInjectionRule', "example.com#%#//scriptlet('foo')", 0, 32],
            ['DomainList', 'example.com', 0, 11],
            ['Domain', 'example.com', 0, 11],
            ['Value', '#%#', 11, 14],
            ['ScriptletInjectionRuleBody', "//scriptlet('foo')", 14, 32],
            ['ParameterList', "'foo'", 26, 31],
            ['Parameter', "'foo'", 26, 31],
        ]);
    });

    it.each([
        ['example.com#%#//scriptlet(\'foo\', "bar")', /inconsistent quotes/i],
        ['example.com#%#//scriptlet(foo)', /expected quote/i],
        ["example.com#%#//scriptlet('foo'", /no closing parenthes/i],
        ["example.com#%#//scriptlet ('foo')", /whitespace is not allowed after the scriptlet call mask/i],
        ["example.com#%#//scriptlet('foo)", /unclosed parameter/i],
        ["example.com#%#//scriptlet('a', 'b\\')", /unclosed parameter/i],
        ['example.com##+js(, arg0)', /no scriptlet name/i],
        ['example.com##+js(foo', /no closing parenthes/i],
        ['example.com##+js', /no opening parenthes/i],
        ['##+js (foo)', /whitespace is not allowed after the scriptlet call mask/i],
        ['example.com#%#//scriptlet()', /no scriptlet name/i],
        ['example.com#%#//scriptlet( )', /no scriptlet name/i],
        ['example.com#$#;', /empty abp snippet call/i],
        ['example.com#$#log a;; log b', /empty abp snippet call/i],
        ['example.com#$#; log a', /empty abp snippet call/i],
        ['[$path=/a]##+js(foo):matches-path(/b)', /cannot mix/i],
    ])('rejects %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(message);
    });

    it.each([
        ['example.com##+js(foo)', DialectConfiguration.AdGuardAbp, /uBO scriptlet rules are disabled/i],
        ['example.com#$#snippet0', DialectConfiguration.AdGuardUbo, /ABP.*rules.*disabled|ABP-specific/i],
        ['example.com#$#snippet0 arg0', DialectConfiguration.AdGuardUbo, /ABP.*rules.*disabled|ABP-specific/i],
    ])('rejects %s in the %s configuration', (input, configuration, message) => {
        expect(() => parseAst(input, {}, configuration)).toThrow(message);
    });

    it.each(['example.com##+jsnotascriptlet', 'example.com##+js-name'])('reads %s as element hiding', (input) => {
        expect(parseAst(input)).toMatchObject({
            type: CosmeticRuleType.ElementHidingRule,
            body: { selectorList: { value: input.slice('example.com##'.length) } },
        });
    });
});
