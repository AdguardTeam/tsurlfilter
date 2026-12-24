import { describe, expect, test } from 'vitest';

import { RuleGenerator } from '../../../src/generator';
import { parseAst } from '../../helpers/parse';

const PREFIX = 'example.com#$?#.ad { ';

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
    ])('is written for Extended CSS: %s', (declarations, expected) => {
        const rule = parseAst(`${PREFIX}${declarations} }`);

        expect(rule).toMatchObject({ body: { remove: true } });

        const text = RuleGenerator.generate(rule);

        expect(text).toBe(`${PREFIX}${expected} }`);
        expect(RuleGenerator.generate(parseAst(text))).toBe(text);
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
