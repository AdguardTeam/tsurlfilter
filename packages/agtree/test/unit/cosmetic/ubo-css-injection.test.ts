/* eslint-disable max-len */
import { describe, expect, it } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { AdgCssInjectionGenerator } from '../../../src/generator/css/adg-css-injection-generator';
import {
    CosmeticRuleType,
    type CssInjectionRule,
    ListNodeType,
    NodeType,
    type SelectorList,
} from '../../../src/nodes';
import { walk } from '../../../src/walker';
import { DialectConfiguration } from '../../cases/_schema';
import {
    type CaseParseOptions,
    listSourceRanges,
    type NodeRange,
    parseAst,
} from '../../helpers/parse';

/**
 * Text of the parts of a uBO CSS injection rule.
 */
interface ExpectedParts {
    /**
     * Selector without the lifted modifiers and actions.
     */
    selector: string;

    /**
     * Argument of `:style()`.
     */
    declarations?: string;

    /**
     * Argument of `:matches-media()`.
     */
    media?: string;

    /**
     * Whether an odd number of `:not()` wraps the media query.
     */
    negated?: true;

    /**
     * Whether the rule uses `:remove()`.
     */
    remove?: true;

    /**
     * Lifted rule modifiers as `name=value`, with `~` for negated ones.
     */
    modifiers?: string[];
}

type BodyOptions = NonNullable<CaseParseOptions['bodies']>;

const PARSED: BodyOptions = { selectors: true, declarations: true };

/**
 * Parses a complete uBO CSS injection rule.
 *
 * @param input Rule text.
 * @param options Parse options.
 *
 * @returns Parsed rule.
 */
function parseRule(input: string, options?: CaseParseOptions): CssInjectionRule {
    const rule = parseAst(input, options);
    if (rule.type !== CosmeticRuleType.CssInjectionRule) {
        throw new Error(`Expected a CSS injection rule, got ${rule.type}`);
    }
    return rule;
}

describe('uBO CSS injection', () => {
    it.each<[string, ExpectedParts]>([
        ['##body:style(padding: 0;)', { selector: 'body', declarations: 'padding: 0;' }],
        [
            'example.com##h1:style(background-color: blue !important)',
            { selector: 'h1', declarations: 'background-color: blue !important' },
        ],
        [
            '##body[style="opacity: 0;"]:style(opacity: 1 !important;)',
            { selector: 'body[style="opacity: 0;"]', declarations: 'opacity: 1 !important;' },
        ],
        ['##.ads:remove()', { selector: '.ads', remove: true }],
        // An escaped space and a no-break space belong to the name
        ['##.ads\\ :remove()', { selector: '.ads\\ ', remove: true }],
        ['##.ads\\\\ :remove()', { selector: '.ads\\\\', remove: true }],
        ['##.ads\u00a0:style(top: 0)', { selector: '.ads\u00a0', declarations: 'top: 0' }],
        ['gorhill.github.io###pcf #a18 .fail:remove()', { selector: '#pcf #a18 .fail', remove: true }],
        [
            '##body:matches-media((min-width: 1024px) and (max-width: 1920px)):style(padding: 0 !important;)',
            {
                selector: 'body',
                declarations: 'padding: 0 !important;',
                media: '(min-width: 1024px) and (max-width: 1920px)',
            },
        ],
        [
            '##.ad:matches-media((max-width: 600px)):remove()',
            { selector: '.ad', media: '(max-width: 600px)', remove: true },
        ],
        ['#@#body:style(padding: 0;)', { selector: 'body', declarations: 'padding: 0;' }],
        ['example.com#@#.ads:remove()', { selector: '.ads', remove: true }],
        [
            'example.com,~example.net#@#:matches-path(/something) body > .container:has-text(/ad/):matches-media((min-width: 1024px) and (max-width: 1920px)):style(padding: 0 !important;)',
            {
                selector: 'body > .container:has-text(/ad/)',
                declarations: 'padding: 0 !important;',
                media: '(min-width: 1024px) and (max-width: 1920px)',
                modifiers: ['matches-path=/something'],
            },
        ],
        ['##body:style()', { selector: 'body', declarations: '' }],
        ['##body:style(   )', { selector: 'body', declarations: '' }],
        ['##:style(padding: 0)', { selector: '', declarations: 'padding: 0' }],
        [
            '##:matches-media((min-width:1024px)):style(color:red)',
            { selector: '', declarations: 'color:red', media: '(min-width:1024px)' },
        ],
        ['##body:style(padding: 0 !important;)', { selector: 'body', declarations: 'padding: 0 !important;' }],
        ['##body:remove()', { selector: 'body', remove: true }],
        ['##h1::before:style(padding: 0;)', { selector: 'h1::before', declarations: 'padding: 0;' }],
        ['##body:style(color red)', { selector: 'body', declarations: 'color red' }],
        [
            '##body:style(a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17)',
            {
                selector: 'body',
                declarations: 'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17',
            },
        ],
        [
            "example.com##div[title='ab']:style(color:red)",
            { selector: "div[title='ab']", declarations: 'color:red' },
        ],
        [
            "example.com##:matches-path(/x) div[title='ab']:style(color:red)",
            { selector: "div[title='ab']", declarations: 'color:red', modifiers: ['matches-path=/x'] },
        ],
        [
            '##div:matches-media((min-width: 100px)) .foo:style(color:red)',
            { selector: 'div .foo', declarations: 'color:red', media: '(min-width: 100px)' },
        ],
        ['##div:not(.ad):style(color:red)', { selector: 'div:not(.ad)', declarations: 'color:red' }],
        [
            '##div:matches-path(/x)[title="ab" i]:style(color:red)',
            { selector: 'div[title="ab" i]', declarations: 'color:red', modifiers: ['matches-path=/x'] },
        ],
        [
            '##div:matches-path(/x).foo:remove()',
            { selector: 'div.foo', remove: true, modifiers: ['matches-path=/x'] },
        ],
        [
            '##div[title=":matches-path(/x)"]:style(color:red)',
            { selector: 'div[title=":matches-path(/x)"]', declarations: 'color:red' },
        ],
        [
            '##div[title=":matches-path(/x)"]:style(color:blue)',
            { selector: 'div[title=":matches-path(/x)"]', declarations: 'color:blue' },
        ],
        [
            '##div[title=":matches-media((min-width: 100px))"]:style(color:blue)',
            { selector: 'div[title=":matches-media((min-width: 100px))"]', declarations: 'color:blue' },
        ],
        [
            '##div[title=":style(color:red)"]:style(color:blue)',
            { selector: 'div[title=":style(color:red)"]', declarations: 'color:blue' },
        ],
        [
            '##div[title=":remove()"]:style(color:blue)',
            { selector: 'div[title=":remove()"]', declarations: 'color:blue' },
        ],
        [
            "##div[title=':matches-path(/x)']:style(color:blue)",
            { selector: "div[title=':matches-path(/x)']", declarations: 'color:blue' },
        ],
        [
            "##div[title=':matches-media((min-width: 100px))']:style(color:blue)",
            { selector: "div[title=':matches-media((min-width: 100px))']", declarations: 'color:blue' },
        ],
        [
            "##div[title=':style(color:red)']:style(color:blue)",
            { selector: "div[title=':style(color:red)']", declarations: 'color:blue' },
        ],
        [
            "##div[title=':remove()']:style(color:blue)",
            { selector: "div[title=':remove()']", declarations: 'color:blue' },
        ],
        [
            '##div[title=":matches-path(/x)"]:matches-media((min-width: 100px)):style(color:red)',
            {
                selector: 'div[title=":matches-path(/x)"]',
                declarations: 'color:red',
                media: '(min-width: 100px)',
            },
        ],
        [
            '##div[title="a\\":matches-path(/x)\\"b"]:style(color:red)',
            { selector: 'div[title="a\\":matches-path(/x)\\"b"]', declarations: 'color:red' },
        ],
        ['##div:style(content: ":remove()")', { selector: 'div', declarations: 'content: ":remove()"' }],
        [
            "##div:style(content: ':matches-path(/x)')",
            { selector: 'div', declarations: "content: ':matches-path(/x)'" },
        ],
        [
            "##div:matches-path(/'/):style(color:red)",
            { selector: 'div', declarations: 'color:red', modifiers: ["matches-path=/'/"] },
        ],
        [
            '##div:matches-path(/[(]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[(]/'] },
        ],
        [
            '##div:matches-path(/[)]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[)]/'] },
        ],
        [
            '##div:matches-path(/[)]/i):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[)]/i'] },
        ],
        [
            '##div:matches-path(/[)]/im):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[)]/im'] },
        ],
        [
            '##div:matches-path(/[)]/imu):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[)]/imu'] },
        ],
        [
            '##div:not(:matches-path(/[(]/i)):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['~matches-path=/[(]/i'] },
        ],
        [
            '##div:matches-path(/[a)b]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[a)b]/'] },
        ],
        [
            '##div:matches-path(/[))]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[))]/'] },
        ],
        [
            '##div:matches-path(/[)(]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[)(]/'] },
        ],
        [
            '##div:matches-path(/[a-z)(]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[a-z)(]/'] },
        ],
        [
            '##div:not(:matches-path(/[)(]/)):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['~matches-path=/[)(]/'] },
        ],
        [
            '##div:matches-path(/[a-z)]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[a-z)]/'] },
        ],
        [
            '##div:matches-path(/[\\])]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/[\\])]/'] },
        ],
        [
            '##div:matches-path(/^/[(]/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/^/[(]/'] },
        ],
        [
            '##div:not(:matches-path(/[)]/)):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['~matches-path=/[)]/'] },
        ],
        [
            '##div:matches-path(/foo):style(background:url(/))',
            { selector: 'div', declarations: 'background:url(/)', modifiers: ['matches-path=/foo'] },
        ],
        [
            '##div:matches-path(/foo[):has-text(/]/):style(color:red)',
            { selector: 'div:has-text(/]/)', declarations: 'color:red', modifiers: ['matches-path=/foo['] },
        ],
        [
            'example.com##div:matches-path(/[/):style(background:url(/x[abc]/))',
            { selector: 'div', declarations: 'background:url(/x[abc]/)', modifiers: ['matches-path=/[/'] },
        ],
        ["##div:has-text(It's):style(color:red)", { selector: "div:has-text(It's)", declarations: 'color:red' }],
        [
            "##div:has-text(It's):matches-media((min-width: 100px)):style(color:red)",
            { selector: "div:has-text(It's)", declarations: 'color:red', media: '(min-width: 100px)' },
        ],
        [
            "##div:unknown(It's):style(content:'x')",
            { selector: "div:unknown(It's)", declarations: "content:'x'" },
        ],
        [
            "##div:has-text(It's):style(content:'x')",
            { selector: "div:has-text(It's)", declarations: "content:'x'" },
        ],
        [
            "##.banner:has-text(Don't):style(background-image: url('a.png'))",
            { selector: ".banner:has-text(Don't)", declarations: "background-image: url('a.png')" },
        ],
        [
            "##div:matches-path(/can't/):style(content:'x')",
            { selector: 'div', declarations: "content:'x'", modifiers: ["matches-path=/can't/"] },
        ],
        [
            "##div:matches-path(/can't/):style(background:url('a.png'))",
            { selector: 'div', declarations: "background:url('a.png')", modifiers: ["matches-path=/can't/"] },
        ],
        [
            "##div:has-text(Don't)[title='x']:style(color:red)",
            { selector: "div:has-text(Don't)[title='x']", declarations: 'color:red' },
        ],
        [
            "##.ad:has-text(/it's/)[title='x']:style(color:red)",
            { selector: ".ad:has-text(/it's/)[title='x']", declarations: 'color:red' },
        ],
        [
            "##div:has-text(It's)[title='x']:matches-media((min-width: 1px)):style(color:red)",
            { selector: "div:has-text(It's)[title='x']", declarations: 'color:red', media: '(min-width: 1px)' },
        ],
        [
            "##div:has-text(It's):matches-media((max-width: 600px)):has-text(Don't):style(color:red)",
            {
                selector: "div:has-text(It's):has-text(Don't)",
                declarations: 'color:red',
                media: '(max-width: 600px)',
            },
        ],
        [
            "##div:has-text([It's])[title='x']:style(content:'y')",
            { selector: "div:has-text([It's])[title='x']", declarations: "content:'y'" },
        ],
        [
            "##div:has-text([)[title='x']:has-text(It's):style(content:'y')",
            { selector: "div:has-text([)[title='x']:has-text(It's)", declarations: "content:'y'" },
        ],
        [
            "##div:matches-path(/[/)[title='x']:style(content:'y')",
            { selector: "div[title='x']", declarations: "content:'y'", modifiers: ['matches-path=/[/'] },
        ],
        [
            "##div:has-text([It's]):matches-media((min-width: 1px)):style(color:red)",
            { selector: "div:has-text([It's])", declarations: 'color:red', media: '(min-width: 1px)' },
        ],
        [
            '##div:has-text(:remove()):style(color:red)',
            { selector: 'div:has-text(:remove())', declarations: 'color:red' },
        ],
        [
            "##div:matches-path(/[']/):style(content:'x')",
            { selector: 'div', declarations: "content:'x'", modifiers: ["matches-path=/[']/"] },
        ],
        [
            '##div:matches-path(/:remove()/):style(color:red)',
            { selector: 'div', declarations: 'color:red', modifiers: ['matches-path=/:remove()/'] },
        ],
        [
            '##div:has-text("Great :("):style(color:red)',
            { selector: 'div:has-text("Great :(")', declarations: 'color:red' },
        ],
        [
            '##div:has-text(") Great"):style(color:red)',
            { selector: 'div:has-text(") Great")', declarations: 'color:red' },
        ],
        [
            "##div:has-text('Great :('):style(color:red)",
            { selector: "div:has-text('Great :(')", declarations: 'color:red' },
        ],
        [
            '##div:has-text("It\'s (fine)"):style(color:red)',
            { selector: 'div:has-text("It\'s (fine)")', declarations: 'color:red' },
        ],
        [
            '##div:xpath(//div[@title="("]):style(color:red)',
            { selector: 'div:xpath(//div[@title="("])', declarations: 'color:red' },
        ],
        [
            "##a[title='Don't']:style(background:url('x.png'))",
            { selector: "a[title='Don't']", declarations: "background:url('x.png')" },
        ],
        ["##a[title='x]:style(content:'y')", { selector: "a[title='x]", declarations: "content:'y'" }],
        ['##div[data-v="]"]:style(color:red)', { selector: 'div[data-v="]"]', declarations: 'color:red' }],
        [
            '##div :matches-path(/x) .foo:style(color:red)',
            { selector: 'div  .foo', declarations: 'color:red', modifiers: ['matches-path=/x'] },
        ],
        ['##div\t.foo:style(color:red)', { selector: 'div\t.foo', declarations: 'color:red' }],
        ['##div\f.foo:style(color:red)', { selector: 'div\f.foo', declarations: 'color:red' }],
        [
            '##div:style(color:red;background:blue)',
            { selector: 'div', declarations: 'color:red;background:blue' },
        ],
        [
            '##body:not(:matches-media((min-width: 750px))):style(color: red)',
            {
                selector: 'body', declarations: 'color: red', media: '(min-width: 750px)', negated: true,
            },
        ],
        [
            '##body:matches-media((min-width: 750px)):style(color: red)',
            { selector: 'body', declarations: 'color: red', media: '(min-width: 750px)' },
        ],
        [
            '##body:not(:not(:matches-media((min-width: 750px)))):style(color: red)',
            { selector: 'body', declarations: 'color: red', media: '(min-width: 750px)' },
        ],
        [
            '##body:not(:not(:not(:matches-media((min-width: 750px))))):style(color: red)',
            {
                selector: 'body', declarations: 'color: red', media: '(min-width: 750px)', negated: true,
            },
        ],
        [
            'dawn.fi##:not(:matches-path(/^/$/)) .header:not(:matches-media((min-width: 750px))) + div[class] + div[class] .mobile-top-ad:style(margin: -10px auto !important)',
            {
                selector: '.header + div[class] + div[class] .mobile-top-ad',
                declarations: 'margin: -10px auto !important',
                media: '(min-width: 750px)',
                negated: true,
                modifiers: ['~matches-path=/^/$/'],
            },
        ],
    ])('splits %j', (input, expected) => {
        const { body, modifiers } = parseRule(input);

        expect(body).toEqual({
            type: NodeType.CssInjectionRuleBody,
            selectorList: { type: NodeType.Raw, value: expected.selector },
            ...(expected.declarations !== undefined && {
                declarationList: { type: NodeType.Raw, value: expected.declarations },
            }),
            ...(expected.media !== undefined && {
                mediaQueryList: { type: NodeType.Value, value: expected.media },
            }),
            ...(expected.negated && { mediaQueryNegated: true }),
            ...(expected.remove && { remove: true }),
        });
        expect(modifiers?.children.map(({ name, value, exception }) => (
            `${exception ? '~' : ''}${name.value}=${value?.value}`
        ))).toEqual(expected.modifiers);
    });

    it('does not lift modifier-like text from a string inside :not()', () => {
        const input = '##div:not([title=":matches-path(/x)"])';

        const rule = parseAst(input);

        expect(rule).toMatchObject({
            type: CosmeticRuleType.ElementHidingRule,
            body: { selectorList: { type: NodeType.Raw, value: input.slice(2) } },
        });
        expect(rule).not.toHaveProperty('modifiers');
    });

    it.each([
        ['##body:style(padding: 0) div', ':style() and :remove() can only be used at the end of the selector'],
        ['##body:style(padding: 0):remove()', ':style() and :remove() can only be used at the end of the selector'],
        ['##div:has(:style(color: red))', ':style() cannot be nested inside a pseudo-class'],
        ['##body:remove(something)', ':remove() does not accept an argument'],
        ['##div:not(:style(color: red))', ':style() cannot be nested inside a pseudo-class'],
        ['##div:not(:style(color:red))', ':style() cannot be nested inside a pseudo-class'],
        [
            '[$path=/something]example.com##.foo:style(color: red)',
            'Cannot mix AdGuard modifier list [$...] with uBO pseudo-class modifiers',
        ],
    ])('rejects %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(AdblockSyntaxError);
        expect(() => parseAst(input)).toThrow(message);
    });

    it('rejects :style() when uBO rules are disabled', () => {
        expect(() => parseAst('##body:style(padding: 0;)', {}, DialectConfiguration.AdGuardAbp))
            .toThrow(/uBO-specific rules is disabled/);
    });

    it.each<[string, BodyOptions, string, string | undefined]>([
        ['##body:style(padding: 0;)', { selectors: true, declarations: false }, 'SelectorList', 'Raw'],
        [
            '##body:style(padding: 0 !important;)',
            { selectors: false, declarations: true },
            'Raw',
            'CssDeclarationList',
        ],
        ['##body:remove()', { selectors: false, declarations: true }, 'Raw', undefined],
        [
            '##body:style(padding: 0;)',
            { selectors: true, declarations: true },
            'SelectorList',
            'CssDeclarationList',
        ],
        ['##h1::before:style(padding: 0;)', { selectors: true, declarations: false }, 'Raw', 'Raw'],
        ['##body:style(color red)', { selectors: false, declarations: true }, 'Raw', 'Raw'],
        [
            '##body:style(a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17)',
            { selectors: false, declarations: true },
            'Raw',
            'Raw',
        ],
        ['##body:style(padding: 0;)', {}, 'Raw', 'Raw'],
        ['##body:style(padding: 0 !important;)', {}, 'Raw', 'Raw'],
    ])('chooses the node types of %s with %j', (input, bodies, selectorType, declarationType) => {
        const { body } = parseRule(input, { bodies });

        expect(body.selectorList.type).toBe(selectorType);
        expect(body.declarationList?.type).toBe(declarationType);
    });

    it.each<[string, 'selectorList' | 'declarationList', string]>([
        ['##h1::before:style(padding: 0;)', 'selectorList', 'h1::before'],
        ['##body:style(color red)', 'declarationList', 'color red'],
        ["##body:style(background: url(can't.png))", 'declarationList', "background: url(can't.png)"],
    ])('keeps the part of %s that cannot be parsed raw: %s', (input, part, value) => {
        expect(parseRule(input, { bodies: PARSED }).body[part]).toEqual({ type: NodeType.Raw, value });
    });

    it('keeps declarations over the capacity raw', () => {
        const declarations = 'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17';

        expect(parseRule(`##body:style(${declarations})`, { bodies: { declarations: true } }).body.declarationList)
            .toEqual({ type: NodeType.Raw, value: declarations });
    });

    it.each([
        ['##body:not(:matches-media((min-width: 750px))):style(color: red)', '@media not (min-width: 750px) { body { color: red } }'],
        ['##body:matches-media((min-width: 750px)):style(color: red)', '@media (min-width: 750px) { body { color: red } }'],
    ])('generates the AdGuard body of %s', (input, expected) => {
        expect(AdgCssInjectionGenerator.generate(parseRule(input).body)).toBe(expected);
    });
});

describe('uBO CSS injection with parsed selectors', () => {
    // Text inside a string must stay an attribute value.
    it.each([
        ["example.com##div[title='ab']:style(color:red)", 'ab'],
        ["example.com##:matches-path(/x) div[title='ab']:style(color:red)", 'ab'],
        ['##div:matches-path(/x)[title="ab" i]:style(color:red)', 'ab'],
        ['##div[title=":matches-path(/x)"]:style(color:red)', ':matches-path(/x)'],
        ['##div[title=":matches-path(/x)"]:style(color:blue)', ':matches-path(/x)'],
        [
            '##div[title=":matches-media((min-width: 100px))"]:style(color:blue)',
            ':matches-media((min-width: 100px))',
        ],
        ['##div[title=":style(color:red)"]:style(color:blue)', ':style(color:red)'],
        ['##div[title=":remove()"]:style(color:blue)', ':remove()'],
        ["##div[title=':matches-path(/x)']:style(color:blue)", ':matches-path(/x)'],
        [
            "##div[title=':matches-media((min-width: 100px))']:style(color:blue)",
            ':matches-media((min-width: 100px))',
        ],
        ["##div[title=':style(color:red)']:style(color:blue)", ':style(color:red)'],
        ["##div[title=':remove()']:style(color:blue)", ':remove()'],
        [
            '##div[title=":matches-path(/x)"]:matches-media((min-width: 100px)):style(color:red)',
            ':matches-path(/x)',
        ],
    ])('reads the attribute value of %s', (input, value) => {
        const selectorList = parseRule(input, { bodies: PARSED }).body.selectorList as SelectorList;

        expect(selectorList.children).toHaveLength(1);
        expect(selectorList.children[0].children[1]).toMatchObject({
            type: NodeType.AttributeSelector,
            value: { value },
        });
    });
});

describe('uBO CSS injection parts without a value', () => {
    const options: CaseParseOptions = { bodies: PARSED, locations: true };

    it('gives an empty :style() no location', () => {
        expect(parseRule('##.a:style()', options).body.declarationList).toEqual({ type: NodeType.Raw, value: '' });
    });

    it.each(['##.a:matches-media():remove()', '##.a:not(:matches-path( )):style(top: 0)'])(
        'rejects %s, where a modifier has no value',
        (input) => {
            expect(() => parseRule(input, options)).toThrow(/\(\) needs a value/);
        },
    );

    it('has an empty domain list for a generic rule', () => {
        expect(parseRule('##.a:remove()', options).domains).toEqual({
            type: ListNodeType.DomainList,
            separator: ',',
            children: [],
        });
    });

    it.each<[string, true | undefined]>([
        ['##.a:matches-path(/x):remove()', undefined],
        ['##.a:not(:matches-path(/x)):remove()', true],
    ])('sets the exception flag of the modifier in %s to %s', (input, exception) => {
        expect(parseRule(input, options).modifiers?.children[0].exception).toBe(exception);
    });

    it('locates the rule with the whitespace around it, and the body without it', () => {
        const rule = parseRule(' ##.a:remove() ', options);

        expect(rule).toMatchObject({ start: 0, end: 15, body: { start: 3, end: 14 } });
    });
});

describe('uBO CSS injection selectors around modifiers', () => {
    it.each<[string, NodeRange[]]>([
        // A modifier before the selector
        ['##:matches-path(/x).a:remove()', [
            ['ComplexSelector', '.a', 19, 21],
            ['ClassSelector', '.a', 19, 21],
        ]],
        ['##:matches-path(/x)  .a:remove()', [
            ['ComplexSelector', '.a', 21, 23],
            ['ClassSelector', '.a', 21, 23],
        ]],
        ['##:matches-path(/x) :matches-media(print) .a:remove()', [
            ['ComplexSelector', '.a', 42, 44],
            ['ClassSelector', '.a', 42, 44],
        ]],
        // A modifier after the selector
        ['##.a:matches-path(/x):remove()', [
            ['ComplexSelector', '.a', 2, 4],
            ['ClassSelector', '.a', 2, 4],
        ]],
        ['##.a :matches-path(/x) :remove()', [
            ['ComplexSelector', '.a', 2, 4],
            ['ClassSelector', '.a', 2, 4],
        ]],
        // The whitespace on both sides of a modifier is one combinator
        ['##.a :matches-path(/x) .b:remove()', [
            ['ComplexSelector', '.a :matches-path(/x) .b', 2, 25],
            ['ClassSelector', '.a', 2, 4],
            ['SelectorCombinator', ' ', 4, 5],
            ['ClassSelector', '.b', 23, 25],
        ]],
        ['##.a :matches-path(/x):matches-media(print).b:remove()', [
            ['ComplexSelector', '.a :matches-path(/x):matches-media(print).b', 2, 45],
            ['ClassSelector', '.a', 2, 4],
            ['SelectorCombinator', ' ', 4, 5],
            ['ClassSelector', '.b', 43, 45],
        ]],
        // The whitespace around a combinator is not a combinator
        ['##.a :matches-path(/x) > .b:remove()', [
            ['ComplexSelector', '.a :matches-path(/x) > .b', 2, 27],
            ['ClassSelector', '.a', 2, 4],
            ['SelectorCombinator', '>', 23, 24],
            ['ClassSelector', '.b', 25, 27],
        ]],
        ['##.a > :matches-path(/x) .b:remove()', [
            ['ComplexSelector', '.a > :matches-path(/x) .b', 2, 27],
            ['ClassSelector', '.a', 2, 4],
            ['SelectorCombinator', '>', 5, 6],
            ['ClassSelector', '.b', 25, 27],
        ]],
        // A modifier next to a comma
        ['##.a:matches-path(/x) , .b:remove()', [
            ['ComplexSelector', '.a', 2, 4],
            ['ClassSelector', '.a', 2, 4],
            ['ComplexSelector', '.b', 24, 26],
            ['ClassSelector', '.b', 24, 26],
        ]],
        ['##.a, :matches-path(/x) .b:remove()', [
            ['ComplexSelector', '.a', 2, 4],
            ['ClassSelector', '.a', 2, 4],
            ['ComplexSelector', '.b', 24, 26],
            ['ClassSelector', '.b', 24, 26],
        ]],
        // The whole wrapper of a negated modifier is left out, another `:not()` stays
        ['##.a:not(:matches-path(/x)):not(.b):remove()', [
            ['ComplexSelector', '.a:not(:matches-path(/x)):not(.b)', 2, 35],
            ['ClassSelector', '.a', 2, 4],
            ['PseudoClassSelector', ':not(.b)', 27, 35],
            ['Value', 'not', 28, 31],
            ['Value', '.b', 32, 34],
        ]],
    ])('locates the selectors of %s', (input, expected) => {
        const { selectorList } = parseRule(input, { bodies: PARSED, locations: true }).body;

        expect(selectorList.type).toBe(NodeType.SelectorList);
        expect(listSourceRanges(input, selectorList).slice(1)).toEqual(expected);
    });

    it.each([
        ['##:matches-path(/x):remove()', ''],
        ['##.a, :matches-path(/x):remove()', '.a,'],
        ['##:matches-path(/x), .a:remove()', ', .a'],
        ['##.a > :matches-path(/x):remove()', '.a >'],
        // Doubled quotes are an escape only in the HTML filtering rules of AdGuard
        ['##[a="b""c"]:remove()', '[a="b""c"]'],
        // The names on both sides of a modifier are not joined to one name
        ['##.a:matches-path(/x)div:remove()', '.adiv'],
    ])('keeps the selector of %s raw: %j', (input, value) => {
        expect(parseRule(input, { bodies: PARSED }).body.selectorList).toEqual({ type: NodeType.Raw, value });
    });

    it('reads a non-breaking space as part of a name, like in an AdGuard rule', () => {
        const [ubo, adg] = ['##.a\u00a0:style(top: 0)', '#$#.a\u00a0{ top: 0 }'].map(
            (input) => parseRule(input, { bodies: PARSED }).body.selectorList,
        );

        expect(ubo).toMatchObject({ children: [{ children: [{ value: 'a\u00a0' }] }] });
        expect(ubo).toEqual(adg);
    });
});

describe('uBO CSS injection locations', () => {
    // Ranges refer to the original rule, also after a modifier is cut out.
    it.each<[string, BodyOptions, NodeRange[]]>([
        [
            '##body:style(padding: 0;)',
            { selectors: false, declarations: false },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'body:style(padding: 0;)', 2, 25],
                ['Raw', 'body:style(padding: 0;)', 2, 25],
                ['Raw', 'padding: 0;', 13, 24],
            ],
        ],
        [
            "example.com##div[title='ab']:style(color:red)",
            { selectors: true, declarations: true },
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['CssInjectionRuleBody', "div[title='ab']:style(color:red)", 13, 45],
                ['SelectorList', "div[title='ab']:style(color:red)", 13, 45],
                ['ComplexSelector', "div[title='ab']", 13, 28],
                ['TypeSelector', 'div', 13, 16],
                ['AttributeSelector', "[title='ab']", 16, 28],
                ['Value', 'title', 17, 22],
                ['Value', '=', 22, 23],
                ['Value', 'ab', 24, 26],
                ['CssDeclarationList', 'color:red', 35, 44],
                ['CssDeclaration', 'color:red', 35, 44],
                ['Value', 'color', 35, 40],
                ['Value', 'red', 41, 44],
            ],
        ],
        [
            "example.com##:matches-path(/x) div[title='ab']:style(color:red)",
            { selectors: true, declarations: true },
            [
                ['ModifierList', ":matches-path(/x) div[title='ab']:style(color:red)", 13, 63],
                ['Modifier', ':matches-path(/x)', 13, 30],
                ['Value', 'matches-path', 14, 26],
                ['Value', '/x', 27, 29],
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['CssInjectionRuleBody', ":matches-path(/x) div[title='ab']:style(color:red)", 13, 63],
                ['SelectorList', ":matches-path(/x) div[title='ab']:style(color:red)", 13, 63],
                ['ComplexSelector', "div[title='ab']", 31, 46],
                ['TypeSelector', 'div', 31, 34],
                ['AttributeSelector', "[title='ab']", 34, 46],
                ['Value', 'title', 35, 40],
                ['Value', '=', 40, 41],
                ['Value', 'ab', 42, 44],
                ['CssDeclarationList', 'color:red', 53, 62],
                ['CssDeclaration', 'color:red', 53, 62],
                ['Value', 'color', 53, 58],
                ['Value', 'red', 59, 62],
            ],
        ],
        [
            '##div:matches-media((min-width: 100px)) .foo:style(color:red)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div:matches-media((min-width: 100px)) .foo:style(color:red)', 2, 61],
                ['SelectorList', 'div:matches-media((min-width: 100px)) .foo:style(color:red)', 2, 61],
                ['ComplexSelector', 'div:matches-media((min-width: 100px)) .foo', 2, 44],
                ['TypeSelector', 'div', 2, 5],
                ['SelectorCombinator', ' ', 39, 40],
                ['ClassSelector', '.foo', 40, 44],
                ['Value', '(min-width: 100px)', 20, 38],
                ['CssDeclarationList', 'color:red', 51, 60],
                ['CssDeclaration', 'color:red', 51, 60],
                ['Value', 'color', 51, 56],
                ['Value', 'red', 57, 60],
            ],
        ],
        [
            '##div:not(.ad):style(color:red)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div:not(.ad):style(color:red)', 2, 31],
                ['SelectorList', 'div:not(.ad):style(color:red)', 2, 31],
                ['ComplexSelector', 'div:not(.ad)', 2, 14],
                ['TypeSelector', 'div', 2, 5],
                ['PseudoClassSelector', ':not(.ad)', 5, 14],
                ['Value', 'not', 6, 9],
                ['Value', '.ad', 10, 13],
                ['CssDeclarationList', 'color:red', 21, 30],
                ['CssDeclaration', 'color:red', 21, 30],
                ['Value', 'color', 21, 26],
                ['Value', 'red', 27, 30],
            ],
        ],
        [
            '##div:matches-path(/x)[title="ab" i]:style(color:red)',
            { selectors: true, declarations: true },
            [
                ['ModifierList', 'div:matches-path(/x)[title="ab" i]:style(color:red)', 2, 53],
                ['Modifier', ':matches-path(/x)', 5, 22],
                ['Value', 'matches-path', 6, 18],
                ['Value', '/x', 19, 21],
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div:matches-path(/x)[title="ab" i]:style(color:red)', 2, 53],
                ['SelectorList', 'div:matches-path(/x)[title="ab" i]:style(color:red)', 2, 53],
                ['ComplexSelector', 'div:matches-path(/x)[title="ab" i]', 2, 36],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title="ab" i]', 22, 36],
                ['Value', 'title', 23, 28],
                ['Value', '=', 28, 29],
                ['Value', 'ab', 30, 32],
                ['Value', 'i', 34, 35],
                ['CssDeclarationList', 'color:red', 43, 52],
                ['CssDeclaration', 'color:red', 43, 52],
                ['Value', 'color', 43, 48],
                ['Value', 'red', 49, 52],
            ],
        ],
        [
            '##div:matches-path(/x).foo:remove()',
            { selectors: true, declarations: true },
            [
                ['ModifierList', 'div:matches-path(/x).foo:remove()', 2, 35],
                ['Modifier', ':matches-path(/x)', 5, 22],
                ['Value', 'matches-path', 6, 18],
                ['Value', '/x', 19, 21],
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div:matches-path(/x).foo:remove()', 2, 35],
                ['SelectorList', 'div:matches-path(/x).foo:remove()', 2, 35],
                ['ComplexSelector', 'div:matches-path(/x).foo', 2, 26],
                ['TypeSelector', 'div', 2, 5],
                ['ClassSelector', '.foo', 22, 26],
            ],
        ],
        [
            '##div[title=":matches-path(/x)"]:style(color:red)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div[title=":matches-path(/x)"]:style(color:red)', 2, 49],
                ['SelectorList', 'div[title=":matches-path(/x)"]:style(color:red)', 2, 49],
                ['ComplexSelector', 'div[title=":matches-path(/x)"]', 2, 32],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title=":matches-path(/x)"]', 5, 32],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':matches-path(/x)', 13, 30],
                ['CssDeclarationList', 'color:red', 39, 48],
                ['CssDeclaration', 'color:red', 39, 48],
                ['Value', 'color', 39, 44],
                ['Value', 'red', 45, 48],
            ],
        ],
        [
            '##div[title=":matches-path(/x)"]:style(color:blue)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div[title=":matches-path(/x)"]:style(color:blue)', 2, 50],
                ['SelectorList', 'div[title=":matches-path(/x)"]:style(color:blue)', 2, 50],
                ['ComplexSelector', 'div[title=":matches-path(/x)"]', 2, 32],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title=":matches-path(/x)"]', 5, 32],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':matches-path(/x)', 13, 30],
                ['CssDeclarationList', 'color:blue', 39, 49],
                ['CssDeclaration', 'color:blue', 39, 49],
                ['Value', 'color', 39, 44],
                ['Value', 'blue', 45, 49],
            ],
        ],
        [
            '##div[title=":matches-media((min-width: 100px))"]:style(color:blue)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                [
                    'CssInjectionRuleBody',
                    'div[title=":matches-media((min-width: 100px))"]:style(color:blue)',
                    2,
                    67,
                ],
                ['SelectorList', 'div[title=":matches-media((min-width: 100px))"]:style(color:blue)', 2, 67],
                ['ComplexSelector', 'div[title=":matches-media((min-width: 100px))"]', 2, 49],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title=":matches-media((min-width: 100px))"]', 5, 49],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':matches-media((min-width: 100px))', 13, 47],
                ['CssDeclarationList', 'color:blue', 56, 66],
                ['CssDeclaration', 'color:blue', 56, 66],
                ['Value', 'color', 56, 61],
                ['Value', 'blue', 62, 66],
            ],
        ],
        [
            '##div[title=":style(color:red)"]:style(color:blue)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div[title=":style(color:red)"]:style(color:blue)', 2, 50],
                ['SelectorList', 'div[title=":style(color:red)"]:style(color:blue)', 2, 50],
                ['ComplexSelector', 'div[title=":style(color:red)"]', 2, 32],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title=":style(color:red)"]', 5, 32],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':style(color:red)', 13, 30],
                ['CssDeclarationList', 'color:blue', 39, 49],
                ['CssDeclaration', 'color:blue', 39, 49],
                ['Value', 'color', 39, 44],
                ['Value', 'blue', 45, 49],
            ],
        ],
        [
            '##div[title=":remove()"]:style(color:blue)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div[title=":remove()"]:style(color:blue)', 2, 42],
                ['SelectorList', 'div[title=":remove()"]:style(color:blue)', 2, 42],
                ['ComplexSelector', 'div[title=":remove()"]', 2, 24],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title=":remove()"]', 5, 24],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':remove()', 13, 22],
                ['CssDeclarationList', 'color:blue', 31, 41],
                ['CssDeclaration', 'color:blue', 31, 41],
                ['Value', 'color', 31, 36],
                ['Value', 'blue', 37, 41],
            ],
        ],
        [
            "##div[title=':matches-path(/x)']:style(color:blue)",
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', "div[title=':matches-path(/x)']:style(color:blue)", 2, 50],
                ['SelectorList', "div[title=':matches-path(/x)']:style(color:blue)", 2, 50],
                ['ComplexSelector', "div[title=':matches-path(/x)']", 2, 32],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', "[title=':matches-path(/x)']", 5, 32],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':matches-path(/x)', 13, 30],
                ['CssDeclarationList', 'color:blue', 39, 49],
                ['CssDeclaration', 'color:blue', 39, 49],
                ['Value', 'color', 39, 44],
                ['Value', 'blue', 45, 49],
            ],
        ],
        [
            "##div[title=':matches-media((min-width: 100px))']:style(color:blue)",
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                [
                    'CssInjectionRuleBody',
                    "div[title=':matches-media((min-width: 100px))']:style(color:blue)",
                    2,
                    67,
                ],
                ['SelectorList', "div[title=':matches-media((min-width: 100px))']:style(color:blue)", 2, 67],
                ['ComplexSelector', "div[title=':matches-media((min-width: 100px))']", 2, 49],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', "[title=':matches-media((min-width: 100px))']", 5, 49],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':matches-media((min-width: 100px))', 13, 47],
                ['CssDeclarationList', 'color:blue', 56, 66],
                ['CssDeclaration', 'color:blue', 56, 66],
                ['Value', 'color', 56, 61],
                ['Value', 'blue', 62, 66],
            ],
        ],
        [
            "##div[title=':style(color:red)']:style(color:blue)",
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', "div[title=':style(color:red)']:style(color:blue)", 2, 50],
                ['SelectorList', "div[title=':style(color:red)']:style(color:blue)", 2, 50],
                ['ComplexSelector', "div[title=':style(color:red)']", 2, 32],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', "[title=':style(color:red)']", 5, 32],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':style(color:red)', 13, 30],
                ['CssDeclarationList', 'color:blue', 39, 49],
                ['CssDeclaration', 'color:blue', 39, 49],
                ['Value', 'color', 39, 44],
                ['Value', 'blue', 45, 49],
            ],
        ],
        [
            "##div[title=':remove()']:style(color:blue)",
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', "div[title=':remove()']:style(color:blue)", 2, 42],
                ['SelectorList', "div[title=':remove()']:style(color:blue)", 2, 42],
                ['ComplexSelector', "div[title=':remove()']", 2, 24],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', "[title=':remove()']", 5, 24],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':remove()', 13, 22],
                ['CssDeclarationList', 'color:blue', 31, 41],
                ['CssDeclaration', 'color:blue', 31, 41],
                ['Value', 'color', 31, 36],
                ['Value', 'blue', 37, 41],
            ],
        ],
        [
            '##div[title=":matches-path(/x)"]:matches-media((min-width: 100px)):style(color:red)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                [
                    'CssInjectionRuleBody',
                    'div[title=":matches-path(/x)"]:matches-media((min-width: 100px)):style(color:red)',
                    2,
                    83,
                ],
                [
                    'SelectorList',
                    'div[title=":matches-path(/x)"]:matches-media((min-width: 100px)):style(color:red)',
                    2,
                    83,
                ],
                ['ComplexSelector', 'div[title=":matches-path(/x)"]', 2, 32],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[title=":matches-path(/x)"]', 5, 32],
                ['Value', 'title', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', ':matches-path(/x)', 13, 30],
                ['Value', '(min-width: 100px)', 47, 65],
                ['CssDeclarationList', 'color:red', 73, 82],
                ['CssDeclaration', 'color:red', 73, 82],
                ['Value', 'color', 73, 78],
                ['Value', 'red', 79, 82],
            ],
        ],
        [
            '##div:style(content: ":remove()")',
            { selectors: false, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div:style(content: ":remove()")', 2, 33],
                ['Raw', 'div:style(content: ":remove()")', 2, 33],
                ['CssDeclarationList', 'content: ":remove()"', 12, 32],
                ['CssDeclaration', 'content: ":remove()"', 12, 32],
                ['Value', 'content', 12, 19],
                ['Value', '":remove()"', 21, 32],
            ],
        ],
        [
            "##div:style(content: ':matches-path(/x)')",
            { selectors: false, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', "div:style(content: ':matches-path(/x)')", 2, 41],
                ['Raw', "div:style(content: ':matches-path(/x)')", 2, 41],
                ['CssDeclarationList', "content: ':matches-path(/x)'", 12, 40],
                ['CssDeclaration', "content: ':matches-path(/x)'", 12, 40],
                ['Value', 'content', 12, 19],
                ['Value', "':matches-path(/x)'", 21, 40],
            ],
        ],
        [
            '##div :matches-path(/x) .foo:style(color:red)',
            { selectors: true, declarations: true },
            [
                ['ModifierList', 'div :matches-path(/x) .foo:style(color:red)', 2, 45],
                ['Modifier', ':matches-path(/x)', 6, 23],
                ['Value', 'matches-path', 7, 19],
                ['Value', '/x', 20, 22],
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div :matches-path(/x) .foo:style(color:red)', 2, 45],
                ['SelectorList', 'div :matches-path(/x) .foo:style(color:red)', 2, 45],
                ['ComplexSelector', 'div :matches-path(/x) .foo', 2, 28],
                ['TypeSelector', 'div', 2, 5],
                ['SelectorCombinator', ' ', 5, 6],
                ['ClassSelector', '.foo', 24, 28],
                ['CssDeclarationList', 'color:red', 35, 44],
                ['CssDeclaration', 'color:red', 35, 44],
                ['Value', 'color', 35, 40],
                ['Value', 'red', 41, 44],
            ],
        ],
        [
            '##div\t.foo:style(color:red)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div\t.foo:style(color:red)', 2, 27],
                ['SelectorList', 'div\t.foo:style(color:red)', 2, 27],
                ['ComplexSelector', 'div\t.foo', 2, 10],
                ['TypeSelector', 'div', 2, 5],
                ['SelectorCombinator', '\t', 5, 6],
                ['ClassSelector', '.foo', 6, 10],
                ['CssDeclarationList', 'color:red', 17, 26],
                ['CssDeclaration', 'color:red', 17, 26],
                ['Value', 'color', 17, 22],
                ['Value', 'red', 23, 26],
            ],
        ],
        [
            '##div\f.foo:style(color:red)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div\f.foo:style(color:red)', 2, 27],
                ['SelectorList', 'div\f.foo:style(color:red)', 2, 27],
                ['ComplexSelector', 'div\f.foo', 2, 10],
                ['TypeSelector', 'div', 2, 5],
                ['SelectorCombinator', '\f', 5, 6],
                ['ClassSelector', '.foo', 6, 10],
                ['CssDeclarationList', 'color:red', 17, 26],
                ['CssDeclaration', 'color:red', 17, 26],
                ['Value', 'color', 17, 22],
                ['Value', 'red', 23, 26],
            ],
        ],
        [
            '##div:style(color:red;background:blue)',
            { selectors: true, declarations: true },
            [
                ['Value', '##', 0, 2],
                ['CssInjectionRuleBody', 'div:style(color:red;background:blue)', 2, 38],
                ['SelectorList', 'div:style(color:red;background:blue)', 2, 38],
                ['ComplexSelector', 'div', 2, 5],
                ['TypeSelector', 'div', 2, 5],
                ['CssDeclarationList', 'color:red;background:blue', 12, 37],
                ['CssDeclaration', 'color:red', 12, 21],
                ['Value', 'color', 12, 17],
                ['Value', 'red', 18, 21],
                ['CssDeclaration', 'background:blue', 22, 37],
                ['Value', 'background', 22, 32],
                ['Value', 'blue', 33, 37],
            ],
        ],
    ])('locates the nodes of %j', (input, bodies, expected) => {
        const rule = parseRule(input, { bodies, locations: true });

        const ranges = listSourceRanges(input, rule);
        const walked: NodeRange[] = [];
        walk(rule, {
            enter: ({ type, start, end }) => {
                if (start !== undefined && end !== undefined) {
                    walked.push([type, input.slice(start, end), start, end]);
                }
            },
        });

        expect(ranges).toEqual([[rule.type, input, 0, input.length], ...expected]);
        // The walker reaches the same nodes, in its own order.
        expect(walked).toHaveLength(ranges.length);
        expect(walked).toEqual(expect.arrayContaining(ranges));
    });
});
