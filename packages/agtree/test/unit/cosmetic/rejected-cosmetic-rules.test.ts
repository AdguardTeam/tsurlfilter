/**
 * @file Messages of cosmetic rules that the parser must reject.
 *
 * The compliance cases of these rules are marked as known failures, because the
 * errors have no code yet. They would also pass if the parser accepted the rule,
 * so this file checks the error itself.
 */

import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { parseAst } from '../../helpers/parse';

describe('rejected cosmetic rules', () => {
    test.each([
        [
            'cos-scriptlet-call-005',
            'example.com#%#//scriptlet()',
            'Invalid ADG scriptlet call, no scriptlet name specified',
        ],
        [
            'cos-scriptlet-call-006',
            'example.com#%#//scriptlet( )',
            'Invalid ADG scriptlet call, no scriptlet name specified',
        ],
        [
            'cos-js-call-015',
            'example.com##+js (foo)',
            'Invalid uBO scriptlet call, whitespace is not allowed after the scriptlet call mask',
        ],
        ['cos-hiding-007', 'example.com ## .ads', 'White space is not allowed in the domain list'],
        ['cos-snippet-007', 'example.com#$#log {}', 'CSS injection declaration list is empty'],
        [
            'cos-css-snippet-005',
            "#$#.banner { remove: true; content: '}'",
            'Missing closing brace in CSS injection body',
        ],
        ['cos-ubo-remove-002', '##body:remove(something)', ':remove() does not accept an argument'],
    ])('%s: %s', (_, input, message) => {
        const parse = () => parseAst(input);

        expect(parse).toThrow(AdblockSyntaxError);
        expect(parse).toThrow(expect.objectContaining({ message }));
    });
});
