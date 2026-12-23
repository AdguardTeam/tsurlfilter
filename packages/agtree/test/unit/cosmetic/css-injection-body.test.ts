import { describe, expect, it } from 'vitest';

import { EmptyDeclarationListError } from '../../../src/errors/empty-declaration-list-error';
import {
    CosmeticRuleType,
    type CssInjectionRule,
    type CssInjectionRuleBody,
    type Node,
    NodeType,
    ValueKind,
} from '../../../src/nodes';
import { DialectConfiguration } from '../../cases/_schema';
import { type CaseParseOptions, parseAst, parseCssInjectionComponent } from '../../helpers/parse';

/**
 * Text of the parts of a CSS injection body.
 */
interface BodyText {
    /**
     * Media query list, when the body has an `@media` wrapper.
     */
    media?: string;

    /**
     * Selector list.
     */
    selector: string;

    /**
     * Declaration list, absent from removal rules.
     */
    declarations?: string;

    /**
     * Removal flag, present only in removal rules.
     */
    remove?: true;
}

const MEDIA = '(min-height: 1024px) and (max-height: 1920px)';

/**
 * Parses a complete CSS injection rule.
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

/**
 * Checks that an unparsed body has exactly the expected parts.
 *
 * @param body Parsed body.
 * @param expected Expected parts.
 */
function expectBody(body: CssInjectionRuleBody, expected: BodyText): void {
    expect(body).toEqual({
        type: NodeType.CssInjectionRuleBody,
        selectorList: { type: NodeType.Raw, value: expected.selector, kind: ValueKind.CssSelector },
        ...(expected.media !== undefined && {
            mediaQueryList: { type: NodeType.Value, value: expected.media },
        }),
        ...(expected.declarations !== undefined && {
            declarationList: { type: NodeType.Raw, value: expected.declarations, kind: ValueKind.CssDeclaration },
        }),
        ...(expected.remove && { remove: true }),
    });
}

/**
 * Reads the source text covered by a located node.
 *
 * @param input Rule text.
 * @param node Located node.
 *
 * @returns Source text and its offsets.
 */
function located(input: string, node: Node | undefined): [string, number, number] {
    const { start = -1, end = -1 } = node ?? {};
    return [input.slice(start, end), start, end];
}

describe('CSS injection rule parts', () => {
    it.each<[string, string, BodyText]>([
        ['#$#body { padding: 0; }', '#$#', { selector: 'body', declarations: 'padding: 0;' }],
        ['#@$#body { padding: 0; }', '#@$#', { selector: 'body', declarations: 'padding: 0;' }],
        [
            'example.com,~example.net#$#body { padding: 0; }',
            '#$#',
            { selector: 'body', declarations: 'padding: 0;' },
        ],
        [
            'example.com,~example.net#@$#body { padding: 0; }',
            '#@$#',
            { selector: 'body', declarations: 'padding: 0;' },
        ],
        [
            '#$?#body:-abp-has(.ad) { padding: 0; }',
            '#$?#',
            { selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
        [
            '#@$?#body:-abp-has(.ad) { padding: 0; }',
            '#@$?#',
            { selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
        [
            'example.com,~example.net#$?#body:-abp-has(.ad) { padding: 0; }',
            '#$?#',
            { selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
        [
            '#$#@media (min-height: 1024px) and (max-height: 1920px) { body { padding: 0; } }',
            '#$#',
            { media: MEDIA, selector: 'body', declarations: 'padding: 0;' },
        ],
        [
            `example.com,~example.net#$#@media ${MEDIA} { body { padding: 0; } }`,
            '#$#',
            { media: MEDIA, selector: 'body', declarations: 'padding: 0;' },
        ],
        [
            `#$?#@media ${MEDIA} { body:-abp-has(.ad) { padding: 0; } }`,
            '#$?#',
            { media: MEDIA, selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
        [
            `example.com,~example.net#$?#@media ${MEDIA} { body:-abp-has(.ad) { padding: 0; } }`,
            '#$?#',
            { media: MEDIA, selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
        [
            `example.com,~example.net#@$?#@media ${MEDIA} { body:-abp-has(.ad) { padding: 0; } }`,
            '#@$?#',
            { media: MEDIA, selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
        ['example.com#$#.ads { remove: true; }', '#$#', { selector: '.ads', remove: true }],
        ['#$?#.ads:-abp-has(.inner) { remove: true; }', '#$?#', { selector: '.ads:-abp-has(.inner)', remove: true }],
        ['#$#.textad { remove: true; }', '#$#', { selector: '.textad', remove: true }],
        ['#$?#div:contains(cookies) { remove: true; }', '#$?#', { selector: 'div:contains(cookies)', remove: true }],
    ])('splits %s', (input, separator, expected) => {
        const rule = parseRule(input);

        expect(rule.separator.value).toBe(separator);
        expectBody(rule.body, expected);
    });

    it('locates every part of a plain rule', () => {
        const input = '#$#body { padding: 0; }';
        const rule = parseRule(input, { locations: true });

        expect(located(input, rule)).toEqual([input, 0, 23]);
        expect(located(input, rule.separator)).toEqual(['#$#', 0, 3]);
        expect(located(input, rule.body)).toEqual(['body { padding: 0; }', 3, 23]);
        expect(located(input, rule.body.selectorList)).toEqual(['body', 3, 7]);
        expect(located(input, rule.body.declarationList)).toEqual(['padding: 0;', 10, 21]);
    });

    it('locates the separator after a domain list', () => {
        const input = 'example.com#$#body { padding: 0; }';
        const rule = parseRule(input, { locations: true });

        expect(located(input, rule)).toEqual([input, 0, input.length]);
        expect(located(input, rule.separator)).toEqual(['#$#', 11, 14]);
    });

    it('locates the media query list', () => {
        const input = '#$#@media (min-height: 1024px) { body { padding: 0; } }';
        const rule = parseRule(input, { locations: true });

        expect(located(input, rule.body.mediaQueryList)).toEqual(['(min-height: 1024px)', 10, 30]);
    });

    it('keeps a block after ## as a selector when ABP rules are disabled', () => {
        const rule = parseAst('##.banner { display: none; }', {}, DialectConfiguration.AdGuardUbo);

        expect(rule).toMatchObject({
            type: CosmeticRuleType.ElementHidingRule,
            body: { selectorList: { type: NodeType.Raw, value: '.banner { display: none; }' } },
        });
    });
});

describe('CSS injection body', () => {
    it.each<[string, BodyText]>([
        ['body { padding: 0; }', { selector: 'body', declarations: 'padding: 0;' }],
        ['body:-abp-has(.ad) { padding: 0; }', { selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' }],
        ['body { padding: 0; margin: 0; }', { selector: 'body', declarations: 'padding: 0; margin: 0;' }],
        [
            'body { background-color: #333!important; }',
            { selector: 'body', declarations: 'background-color: #333!important;' },
        ],
        ['  body  {  padding: 0;  }', { selector: 'body', declarations: 'padding: 0;' }],
        [
            '@media (min-height: 1024px) and (max-height: 1920px) { body { padding: 0; } }',
            { media: MEDIA, selector: 'body', declarations: 'padding: 0;' },
        ],
        [
            '@media (min-height: 1024px) and (max-height: 1920px) { body:-abp-has(.ad) { padding: 0; } }',
            { media: MEDIA, selector: 'body:-abp-has(.ad)', declarations: 'padding: 0;' },
        ],
    ])('splits %j', (input, expected) => {
        expectBody(parseCssInjectionComponent(input), expected);
    });

    it.each<[string, BodyText]>([
        ['body { padding: 0; }', { selector: 'body', declarations: 'padding: 0;' }],
        [
            '@media screen { body { padding: 0; } }',
            { media: 'screen', selector: 'body', declarations: 'padding: 0;' },
        ],
    ])('splits %j after the ambiguous #$# separator', (input, expected) => {
        expectBody(parseCssInjectionComponent(input, {}, '#$#'), expected);
    });

    it('keeps a trailing colon in the declaration list', () => {
        // A real-world typo writes `!important:` for `!important;`. Consumers
        // such as AGLint must still see it.
        expectBody(parseCssInjectionComponent('.single-cta-wrapper { display: none !important: }'), {
            selector: '.single-cta-wrapper',
            declarations: 'display: none !important:',
        });
    });

    it.each<[string, BodyText]>([
        [
            // eslint-disable-next-line max-len
            "main > div:has(> div > div > script:contains(blockId: 'R-A)) { position: absolute !important; top: -9999px !important; }",
            {
                selector: "main > div:has(> div > div > script:contains(blockId: 'R-A))",
                declarations: 'position: absolute !important; top: -9999px !important;',
            },
        ],
        [
            "@media screen { main:contains(blockId: 'R-A)) { color: red; } }",
            { media: 'screen', selector: "main:contains(blockId: 'R-A))", declarations: 'color: red;' },
        ],
    ])('finds the braces after an unterminated quote in parentheses: %s', (input, expected) => {
        expectBody(parseCssInjectionComponent(input), expected);
    });

    it.each<[string, BodyText]>([
        ['div[data-x="{"] { padding: 0; }', { selector: 'div[data-x="{"]', declarations: 'padding: 0;' }],
        ["div[data-x='{'] { padding: 0; }", { selector: "div[data-x='{']", declarations: 'padding: 0;' }],
    ])('ignores a brace inside a string: %s', (input, expected) => {
        expectBody(parseCssInjectionComponent(input), expected);
    });

    it.each<[string, string]>([
        ['.textad { remove: true; }', '.textad'],
        ['.ad { remove:   true ; }', '.ad'],
        ['.ad { remove: true; display: none; }', '.ad'],
        [".banner { remove: true; content: '}' }", '.banner'],
    ])('detects the removal declaration in %s', (input, selector) => {
        expectBody(parseCssInjectionComponent(input), { selector, remove: true });
    });

    it.each<[string, BodyText]>([
        ['body { display: none !important; }', { selector: 'body', declarations: 'display: none !important;' }],
        [".x { content: 'remove: true' }", { selector: '.x', declarations: "content: 'remove: true'" }],
        ['.x { content: "remove: true" }', { selector: '.x', declarations: 'content: "remove: true"' }],
        ['.ad { no-remove: true; }', { selector: '.ad', declarations: 'no-remove: true;' }],
    ])('does not treat %s as a removal', (input, expected) => {
        expectBody(parseCssInjectionComponent(input), expected);
    });

    it.each<[string, string]>([
        ['.ad " { remove: true; }', 'Missing opening brace in CSS injection body'],
        ['body padding: 0;', 'Missing opening brace in CSS injection body'],
        ['abp-snippet', 'Missing opening brace in CSS injection body'],
        [".banner { remove: true; content: '}'", 'Missing closing brace in CSS injection body'],
        ['.x { content: "abc }', 'Missing closing brace in CSS injection body'],
        ['.a { color: red } garbage', 'Unexpected content after the declaration block'],
        ['@media screen { .a { color: red } garbage }', 'Unexpected content after the declaration block'],
        ['.textad { remove: false; }', "Invalid 'remove' property value 'false'"],
        ['.textad { remove: yes; }', "Invalid 'remove' property value 'yes'"],
        ['{ padding: 0; }', 'CSS injection selector list is empty'],
        ['@media { body { padding: 0; } }', 'Media query list is empty'],
    ])('rejects %j', (input, message) => {
        expect(() => parseCssInjectionComponent(input)).toThrow(message);
    });

    it('rejects an empty declaration list with a typed error', () => {
        expect(() => parseCssInjectionComponent('body { }')).toThrow(EmptyDeclarationListError);
        expect(() => parseCssInjectionComponent('body { }')).toThrow('CSS injection declaration list is empty');
    });

    it.each([
        ['#$?#abp-snippet', 'Missing opening brace'],
        ['#@$?#abp-snippet', 'Missing opening brace'],
        ['#$#.textad { remove: false; }', "the 'remove' property only accepts the value 'true'"],
    ])('rejects the complete rule %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(message);
    });

    it('rejects a snippet when ABP rules are disabled', () => {
        expect(() => parseAst('#$#abort-on-property-read foo', {}, DialectConfiguration.AdGuardUbo))
            .toThrow('ABP-specific rules are disabled by the parseAbpSpecificRules option');
    });

    it('accepts CSS injection when ABP rules are disabled', () => {
        expect(parseAst('#$#body { padding: 0; }', {}, DialectConfiguration.AdGuardUbo).type)
            .toBe(CosmeticRuleType.CssInjectionRule);
    });
});

describe('CSS injection with parsed selectors', () => {
    const options: CaseParseOptions = { bodies: { selectors: true } };

    it.each([
        ['#$#body { padding: 0; }', [NodeType.TypeSelector]],
        ['#$#div.class { color: red; }', [NodeType.TypeSelector, NodeType.ClassSelector]],
        [
            '#$#div.class > span { color: red; }',
            [NodeType.TypeSelector, NodeType.ClassSelector, NodeType.SelectorCombinator, NodeType.TypeSelector],
        ],
    ])('parses the selector of %s', (input, types) => {
        const { selectorList } = parseRule(input, options).body;

        expect(selectorList).toMatchObject({
            type: 'SelectorList',
            children: [{ type: NodeType.ComplexSelector, children: types.map((type) => ({ type })) }],
        });
    });

    it('parses the selector inside @media', () => {
        const { body } = parseRule('#$#@media (max-width: 768px) { body { padding: 0; } }', options);

        expect(body.mediaQueryList?.value).toBe('(max-width: 768px)');
        expect(body.selectorList.type).toBe('SelectorList');
    });

    it('keeps a pseudo-element selector raw', () => {
        expectBody(parseRule('#$#h1::before { color: red }', options).body, {
            selector: 'h1::before',
            declarations: 'color: red',
        });
    });
});

describe('CSS injection with parsed declarations', () => {
    const options: CaseParseOptions = { bodies: { declarations: true } };

    it.each([
        ['#$#body { padding: 0; }', { property: { value: 'padding' }, value: { value: '0' } }],
        ['#$#body { padding: 0 !important; }', { property: { value: 'padding' }, important: true }],
        ['#$#@media (max-width: 768px) { body { padding: 0; } }', { property: { value: 'padding' } }],
    ])('parses the declaration of %s', (input, declaration) => {
        expect(parseRule(input, options).body.declarationList).toMatchObject({
            type: 'CssDeclarationList',
            children: [declaration],
        });
    });

    it('omits the declaration list of a removal rule', () => {
        expectBody(parseRule('#$#body { remove: true; }', options).body, { selector: 'body', remove: true });
    });

    it('keeps malformed declarations raw', () => {
        expectBody(parseRule('#$#body { color red }', options).body, {
            selector: 'body',
            declarations: 'color red',
        });
    });

    it('parses selectors and declarations together', () => {
        const { body } = parseRule('#$#body { padding: 0; }', { bodies: { selectors: true, declarations: true } });

        expect(body.selectorList).toMatchObject({
            type: 'SelectorList',
            children: [{ type: NodeType.ComplexSelector }],
        });
        expect(body.declarationList).toMatchObject({
            type: 'CssDeclarationList',
            children: [{ property: { value: 'padding' } }],
        });
    });
});
