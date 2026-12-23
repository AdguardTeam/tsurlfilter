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
            'color: red;  remove: true; top: 0 !important',
        ],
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

    test('does not change a rule that does not remove the element', () => {
        const input = `${PREFIX}/* a */ color: red !important }`;

        expect(RuleGenerator.generate(parseAst(input))).toBe(input);
    });
});
