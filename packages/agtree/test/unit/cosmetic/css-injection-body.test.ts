import { describe, expect, it } from 'vitest';

import {
    CosmeticRuleType,
    type CssInjectionRule,
    type CssInjectionRuleBody,
    type Node,
    NodeType,
    ValueKind,
} from '../../../src/nodes';
import { DialectConfiguration } from '../../cases/_schema';
import {
    type CaseParseOptions,
    generateRule,
    parseAst,
    parseCssInjectionComponent,
} from '../../helpers/parse';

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
     * Declaration list.
     */
    declarations?: string;

    /**
     * Removal flag, present only in removal rules.
     */
    remove?: true;
}

/**
 * Expected parts of the most common removal block.
 */
const REMOVAL = { declarations: 'remove: true;', remove: true } as const;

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
        ['example.com#$#.ads { remove: true; }', '#$#', { selector: '.ads', ...REMOVAL }],
        ['#$?#.ads:-abp-has(.inner) { remove: true; }', '#$?#', { selector: '.ads:-abp-has(.inner)', ...REMOVAL }],
        ['#$#.textad { remove: true; }', '#$#', { selector: '.textad', ...REMOVAL }],
        // An unclosed quote in brackets does not hide the closing brace
        [
            "#$#body { background: url(can't.png) }",
            '#$#',
            { selector: 'body', declarations: "background: url(can't.png)" },
        ],
        ['#$?#div:contains(cookies) { remove: true; }', '#$?#', { selector: 'div:contains(cookies)', ...REMOVAL }],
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
        ['.ad { color: red /* } */; }', { selector: '.ad', declarations: 'color: red /* } */;' }],
        ['.ad /* { */ { color: red; }', { selector: '.ad /* { */', declarations: 'color: red;' }],
        ['div[data-x="{"] { padding: 0; }', { selector: 'div[data-x="{"]', declarations: 'padding: 0;' }],
        ["div[data-x='{'] { padding: 0; }", { selector: "div[data-x='{']", declarations: 'padding: 0;' }],
    ])('ignores a brace inside a string or a comment: %s', (input, expected) => {
        expectBody(parseCssInjectionComponent(input), expected);
    });

    it.each<[string, string, string]>([
        ['.textad { remove: true; }', '.textad', 'remove: true;'],
        ['.ad {remove:true;}', '.ad', 'remove:true;'],
        ['.ad { remove: true !important; }', '.ad', 'remove: true !important;'],
        ['.ad { /* a */ remove /* b */ : true }', '.ad', '/* a */ remove /* b */ : true'],
        ['.ad { remove:   true ; }', '.ad', 'remove:   true ;'],
        ['.ad { remove: true; display: none; }', '.ad', 'remove: true; display: none;'],
        [".banner { remove: true; content: '}' }", '.banner', "remove: true; content: '}'"],
    ])('detects the removal declaration in %s', (input, selector, declarations) => {
        expectBody(parseCssInjectionComponent(input), { selector, declarations, remove: true });
    });

    it.each<[string, BodyText]>([
        ['body { display: none !important; }', { selector: 'body', declarations: 'display: none !important;' }],
        [".x { content: 'remove: true' }", { selector: '.x', declarations: "content: 'remove: true'" }],
        ['.x { content: "remove: true" }', { selector: '.x', declarations: 'content: "remove: true"' }],
        ['.ad { no-remove: true; }', { selector: '.ad', declarations: 'no-remove: true;' }],
        ['.ad { (remove: true) }', { selector: '.ad', declarations: '(remove: true)' }],
        ['.ad { remove: true-ish }', { selector: '.ad', declarations: 'remove: true-ish' }],
        ['.ad { /* remove: true */ color: red }', { selector: '.ad', declarations: '/* remove: true */ color: red' }],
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
        ['.textad { remove: true false; }', "Invalid 'remove' property value 'true false'"],
        ['.textad { remove: yes; }', "Invalid 'remove' property value 'yes'"],
        ['{ padding: 0; }', 'CSS injection selector list is empty'],
        ['body { }', 'CSS injection declaration list is empty'],
        ['body { ; }', 'CSS injection declaration list is empty'],
        ['body {;;}', 'CSS injection declaration list is empty'],
        ['body { /* x */ }', 'CSS injection declaration list is empty'],
        ['body { ; /* x */ ; }', 'CSS injection declaration list is empty'],
        ['.ad { color: red /* } */', 'Missing closing brace in CSS injection body'],
        ['@media print { @media screen { body { padding: 0; } } }', "A nested '@media' is not supported"],
        ['@supports (a: b) { body { padding: 0; } }', "Unsupported at-rule '@supports', only '@media' is supported"],
        ['@media { body { padding: 0; } }', 'Media query list is empty'],
    ])('rejects %j', (input, message) => {
        expect(() => parseCssInjectionComponent(input)).toThrow(message);
    });

    it.each([
        ['#$?#abp-snippet', 'Missing opening brace'],
        ['#@$?#abp-snippet', 'Missing opening brace'],
        ['#$#.ad { color: red /* } */', 'Missing closing brace'],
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

    it.each([
        ['{ color: red; }', [['color', 'red']], true],
        ['{ color: red }', [['color', 'red']], false],
        ['{ remove: true; debug: true; }', [['remove', 'true'], ['debug', 'true']], true],
        ['{ remove: true-ish }', [['remove', 'true-ish']], false],
        ['{ content: "a; color: red" }', [['content', '"a; color: red"']], false],
        ['{ color: red /* ; */ }', [['color', 'red /* ; */']], false],
        ["{ content: ')'; color: red }", [['content', "')'"], ['color', 'red']], false],
    ])('splits the declarations of %s', (block, declarations, trailingSemicolon) => {
        const input = `#$#.ad ${block}`;
        const rule = parseRule(input, options);
        const { declarationList } = rule.body;

        if (declarationList?.type !== NodeType.CssDeclarationList) {
            throw new Error('The declarations are not parsed');
        }
        expect(declarationList.children.map(({ property, value }) => [property.value, value.value]))
            .toEqual(declarations);
        expect(declarationList.trailingSemicolon).toBe(trailingSemicolon);
        expect(generateRule(rule)).toBe(input);
    });

    it('does not split a declaration at a `;` in a nested block', () => {
        const { declarationList } = parseRule('#$#body { --a: { b: c; d: e }; f: g }', options).body;

        expect(declarationList).toMatchObject({
            children: [
                { property: { value: '--a' }, value: { value: '{ b: c; d: e }' } },
                { property: { value: 'f' }, value: { value: 'g' } },
            ],
        });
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

describe('comments in a CSS injection body', () => {
    it.each([
        ['.ad', String.raw`color: red /* \*/;`],
        ['.ad', String.raw`color: red /* \*/; content: "}"`],
        [String.raw`.ad /* \*/`, 'color: red'],
        ['.ad', 'color: rgb(0 /* ( */, 0, 0);'],
        ['.ad', 'color: rgb(0 /* )}" */, 0, 0);'],
        ['.ad:not(/* ( */ .x)', 'color: red;'],
        ['.ad:not(/* "{ */ .x)', 'color: red;'],
        ['.ad:not(.x) /* { */', 'color: red;'],
        ['.ad', 'color: red /* } */;'],
        ['.ad:not(url(a) /* ( */ .x)', 'color: red;'],
        // Not a comment
        ['.ad:xpath(//*[@id="a"])', 'color: red;'],
        ['.ad:contains(/*)', 'color: red /* a */;'],
        ['.ad:xpath(url(a)/*b)', 'color: red /* a */;'],
        ['.ad', 'background: URL( https://example.com/*a); color: red /* a */;'],
        ['.ad:not(/* .x)', 'color: rgb(0 /* , 0, 0);'],
    ])('reads the selector %s and the declarations %s', (selector, declarations) => {
        const input = `#$#${selector} { ${declarations} }`;

        for (const parsed of [false, true]) {
            const rule = parseRule(input, { bodies: { declarations: parsed } });

            expect(rule.body.selectorList).toMatchObject({ value: selector });
            expect(generateRule(rule)).toBe(input);
        }
    });
});
