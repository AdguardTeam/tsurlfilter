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
        // With a comment in its value, `debug` is not on, so the comment stays
        ['remove: true; debug: true/**/', 'remove: true; debug: true/**/'],
        ['remove: true /* a */; debug:/* b */global;', 'remove: true; debug:/* b */global;'],
        ['remove: true; /* a */ debug/* b */: true;', 'remove: true; debug : true;'],
    ])('is written for Extended CSS: %s', (declarations, expected) => {
        const rule = parseAst(`${PREFIX}${declarations} }`);

        expect(rule).toMatchObject({ body: { remove: true } });

        const text = RuleGenerator.generate(rule);

        expect(text).toBe(`${PREFIX}${expected} }`);
        expect(RuleGenerator.generate(parseAst(text))).toBe(text);
        expect(getMarkers(text)).toEqual(getMarkers(`${PREFIX}${declarations} }`));
    });

    test('is the same after the declarations are parsed', () => {
        const text = RuleGenerator.generate(parseAst(`${PREFIX}remove: true /* a */; }`));

        expect(RuleGenerator.generate(parseAst(text, { bodies: { declarations: true } }))).toBe(text);
    });

    test('does not change a rule that does not remove the element', () => {
        const input = `${PREFIX}/* a */ color: red !important }`;

        expect(RuleGenerator.generate(parseAst(input))).toBe(input);
    });
});
