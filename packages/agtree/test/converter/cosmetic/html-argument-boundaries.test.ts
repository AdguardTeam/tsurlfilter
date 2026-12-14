import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { RuleConverter } from '../../../src/converter/rule';
import { RuleGenerator } from '../../../src/generator';
import { type HtmlFilteringRule } from '../../../src/nodes';

const parser = new RuleParserPipeline();

describe.each([false, true])(
    'HTML filtering conversion — parseHtmlFilteringRuleBodies: %s',
    (parseHtmlFilteringRuleBodies) => {
        test.each([
            {
                actual: 'example.com##^div:has-text(/a[)]b/)',
                expected: 'example.com$$div:contains(/a[)]b/)',
            },
            {
                actual: 'example.com##^div:contains(/a[)]b/)',
                expected: 'example.com$$div:contains(/a[)]b/)',
            },
        ])('converts $actual', ({ actual, expected }) => {
            const rule = parser.parse(actual, { parseHtmlFilteringRuleBodies }) as HtmlFilteringRule;
            const converted = RuleConverter.convertToAdg(rule);

            expect(converted.result.map(RuleGenerator.generate)).toEqual([expected]);
        });
    },
);
