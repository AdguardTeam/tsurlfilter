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
        'x(hover))',
        '',
    ])('does not negate %j, because its brackets are not pairs', (query) => {
        expect(() => MediaQueryConverter.negate(query)).toThrow(RuleConversionError);
    });

    test('rejects an operator without a value', () => {
        const rule = new RuleParserPipeline().parse('##.ad:matches-media(print)') as ElementHidingRule;
        delete rule.modifiers!.children[0].value;

        expect(() => MediaQueryConverter.convert(rule)).toThrow("':matches-media()' needs a media query");
    });
});
