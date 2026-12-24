import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { MediaQueryConverter } from '../../../src/converter/cosmetic/media-query';
import { RuleConversionError } from '../../../src/errors/rule-conversion-error';
import { type ElementHidingRule } from '../../../src/nodes';

describe('MediaQueryConverter', () => {
    test.each([
        '(hover',
        '((hover)',
        '(hover))',
        '(hover)) and (color)',
        'x(hover))',
        '',
    ])('does not negate %j, because its brackets are not pairs', (query) => {
        expect(() => MediaQueryConverter.negate(query)).toThrow(RuleConversionError);
    });

    test.each([
        'all',
        'print',
        'SCREEN',
        'speech',
        'screen  AND  (hover)',
        // A name with an optional value
        '(Hover)',
        '(device-width : 1px)',
        '(aspect-ratio: 16/9)',
        '(width: calc(1px * 2))',
        // A range
        '(width = 1px)',
        '(width < 1px)',
        '(width <= 1px)',
        '(width > 1px)',
        '(width >= 1px)',
        '(1px < width < 2px)',
        '(1px <= width <= 2px)',
        '(2px > width > 1px)',
        '(2px >= width >= 1px)',
    ])('negates %j', (query) => {
        expect(MediaQueryConverter.negate(query)).toBe(`not ${query}`);
    });

    test.each([
        '(hover)and  (color)',
        '(hover)  OR  (color)',
        '(hover) and (not (color))',
        '(hover) and ( NOT  (color))',
        'NOT  (hover)',
        '((hover) and (color) ) or (width: 1px)',
    ])('encloses %j in brackets', (query) => {
        expect(MediaQueryConverter.negate(query)).toBe(`not (${query})`);
    });

    test.each([
        // Words that are not media types
        'and',
        'not',
        'only',
        'or',
        'prints',
        'fingerprint',
        // Browsers do not have this media type any more
        'tv',
        'screen or (hover)',
        // Without white space after the operator
        'not(hover)',
        '(hover) and(color)',
        '(not(hover))',
        // `not` stands before one part
        '( not (hover) and (color))',
        // Not a name with an optional value
        '(-1hover)',
        '(width:)',
        '(width: 1px: 2px)',
        '(width: 1px < 2px)',
        '(width: 1px > 2px)',
        '(width: 1px = 2px)',
        // Not a range
        '(< 1px)',
        '(width <)',
        '(1px < width > 2px)',
        '(1px > width < 2px)',
        '(1px = width = 2px)',
        '(1px <<= 2px)',
        '(1px >>= 2px)',
        '(1px < width < 2px < 3px)',
        '(1px < 2px > width < 3px)',
        '(1px < 2px = width < 3px)',
        '(width: 1px < 2px < 3px)',
        '(1px < width: 2px < 3px)',
        '(1px < 2px < width: 3px)',
        '(3px > width: 2px > 1px)',
        // A character that no condition needs
        '(width: ")',
        "(width: ')",
        '(width: \\)',
        '(width: {)',
        '(width: })',
        '(width: ;)',
        '(width: 1px, 2px)',
        '(width: [)',
        '(width: ])',
        '(width: /*)',
    ])('does not negate %j', (query) => {
        expect(() => MediaQueryConverter.negate(query)).toThrow(RuleConversionError);
    });

    test('rejects an operator without a value', () => {
        const rule = new RuleParserPipeline().parse('##.ad:matches-media(print)') as ElementHidingRule;
        delete rule.modifiers!.children[0].value;

        expect(() => MediaQueryConverter.convert(rule)).toThrow("':matches-media()' needs a media query");
    });
});
