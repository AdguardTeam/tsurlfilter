import { describe, expect, test } from 'vitest';

import { RuleGenerator } from '../../../src/generator';
import { CosmeticRuleType } from '../../../src/nodes';
import { type CssInjectionMarkers, getCssInjectionMarkers } from '../../../src/utils/css-injection-markers';
import { parseAst } from '../../helpers/parse';

const PREFIX = 'example.com#$?#.ad { ';

/**
 * Reads the markers of a CSS-injection rule.
 *
 * @param text Rule text.
 *
 * @returns Markers of the rule.
 */
const getMarkers = (text: string): CssInjectionMarkers => {
    const rule = parseAst(text);
    if (rule.type !== CosmeticRuleType.CssInjectionRule) {
        throw new Error(`Expected a CSS-injection rule, received ${rule.type}`);
    }
    return getCssInjectionMarkers(rule.body);
};

describe('removal declaration', () => {
    test.each([
        ['remove: true !important;', 'remove: true;'],
        ['remove:true ! IMPORTANT', 'remove: true'],
        ['/* a */ remove: true', 'remove: true'],
        [
            'color: red; /* ; */ remove /**/: true !important; top: 0 !important',
            'color: red; remove: true; top: 0 !important',
        ],
        ['remove: true /* a */;', 'remove: true;'],
        ['remove: true; margin: 0/**/1px;', 'remove: true; margin: 0 1px;'],
        ['remove: true; color: rgb(0/* ( */,0,0) /**/ ;', 'remove: true; color: rgb(0 ,0,0);'],
        ['remove: true; a: url(b/*c) /* d */;', 'remove: true; a: url(b/*c);'],
        [String.raw`remove: true; /* \*/ a: b;`, 'remove: true; a: b;'],
        ['remove: true; a: b); /* c */ remove: true !important;', 'remove: true; a: b); remove: true;'],
        ['remove: true /* a */ /* b */ ; top: 0 /* c */', 'remove: true; top: 0'],
        ['/* a */ /* b */ remove: true; margin: 0/* c */ 1px;', 'remove: true; margin: 0 1px;'],
        [
            'content: "/* a */;remove: true !important"; remove: true !important',
            'content: "/* a */;remove: true !important"; remove: true',
        ],
        ['background: url(a;b!c); remove: true;', 'background: url(a;b!c); remove: true;'],
        ['remove:true;padding:0', 'remove:true;padding:0'],
        // With a comment in its value, `debug` is not on, so it is left out
        ['remove: true; debug: true/**/', 'remove: true'],
        ['remove: true /* a */; debug:/* b */global;', 'remove: true;'],
        ['debug: true/* a */; remove: true; margin: 0;', 'remove: true; margin: 0;'],
        // Only the first `debug` counts
        ['remove: true; debug: true/**/; debug: true;', 'remove: true;'],
        ['remove: true; debug: true; debug: global/**/;', 'remove: true; debug: true; debug: global;'],
        // An escaped space is a part of the value, also before the `;` and the `!important`
        [String.raw`font-family: b\ ; remove: true !important`, String.raw`font-family: b\ ; remove: true`],
        [
            String.raw`font-family: b\ !important; remove: true/**/`,
            String.raw`font-family: b\  !important; remove: true`,
        ],
        ['remove: true; /* a */ debug/* b */: true;', 'remove: true; debug: true;'],
        ['remove: true; margin/* a */: 0; padding /* b */ : 0;', 'remove: true; margin: 0; padding: 0;'],
    ])('is written for Extended CSS: %s', (declarations, expected) => {
        const rule = parseAst(`${PREFIX}${declarations} }`);

        expect(rule).toMatchObject({ body: { remove: true } });

        const text = RuleGenerator.generate(rule);

        expect(text).toBe(`${PREFIX}${expected} }`);
        expect(RuleGenerator.generate(parseAst(text))).toBe(text);
        // Extended CSS rejects a rule that has both
        expect(text.includes('/*') && text.includes('*/') && !text.includes('"')).toBe(false);
        expect(getMarkers(text)).toEqual(getMarkers(`${PREFIX}${declarations} }`));
    });

    test.each([
        'remove: true /* a */;',
        'remove: true; margin/* a */: 0;',
        '/* a */ debug: true/**/; margin: 0 /* b */ 1px; remove: true ! important;',
    ])('is the same after the declarations are parsed: %s', (declarations) => {
        const text = RuleGenerator.generate(parseAst(`${PREFIX}${declarations} }`));

        expect(RuleGenerator.generate(parseAst(text, { bodies: { declarations: true } }))).toBe(text);
    });

    test.each([
        'remove true;',
        'remove:',
        'remove',
        'removed: true;',
        'remove: true-ish;',
        'remove: true1; a: b;',
        'a: remove: true;',
        '(remove: true);',
        'a { remove: true; }',
    ])('is not %s', (declarations) => {
        const input = `${PREFIX}${declarations} }`;
        const rule = parseAst(input);

        expect(getMarkers(input).remove).toBe(false);
        expect(RuleGenerator.generate(rule)).toBe(input);
    });

    test.each([
        'remove: true !x;',
        'remove: true !;',
        'remove: true !important x;',
        'remove: true x;',
        'remove: false;',
        'remove: 1;',
    ])('has an invalid value in %s', (declarations) => {
        expect(() => parseAst(`${PREFIX}${declarations} }`)).toThrow("Invalid 'remove' property value");
    });

    test('is written for a body without declarations', () => {
        const rule = parseAst(`${PREFIX}remove: true; }`);
        if (rule.type !== CosmeticRuleType.CssInjectionRule) {
            throw new Error(`Expected a CSS-injection rule, received ${rule.type}`);
        }
        const { type, selectorList } = rule.body;

        expect(RuleGenerator.generate({ ...rule, body: { type, selectorList, remove: true } }))
            .toBe(`${PREFIX}remove: true; }`);
        expect(RuleGenerator.generate({ ...rule, body: { type, selectorList } })).toBe(`${PREFIX} }`);
    });

    test('does not change a rule that does not remove the element', () => {
        const input = `${PREFIX}/* a */ color: red !important }`;

        expect(RuleGenerator.generate(parseAst(input))).toBe(input);
    });
});
