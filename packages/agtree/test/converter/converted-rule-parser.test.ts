import {
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { ConvertedRuleParser } from '../../src/converter/converted-rule-parser';
import { CONVERTER_PARSE_OPTIONS } from '../../src/converter/parse-options';
import { RawRuleConverter } from '../../src/converter/raw-rule';
import { RuleConverter } from '../../src/converter/rule';
import { sharedRuleParser } from '../../src/converter/shared-rule-parser';
import { RuleConversionError } from '../../src/errors/rule-conversion-error';
import { type AnyRule, type NetworkRule, RuleCategory } from '../../src/nodes';
import { ruleParserTestAccess } from '../../src/testing';

/**
 * Creates a network rule whose text is a comment.
 *
 * @returns Rule node that no parser gives.
 */
const createCommentLikeRule = (): NetworkRule => {
    const rule = new RuleParserPipeline().parse('||example.com^$script') as NetworkRule;
    rule.pattern.value = '! a';
    return rule;
};

describe('ConvertedRuleParser', () => {
    test.each([
        ['parse', ConvertedRuleParser.parse],
        ['generate', ConvertedRuleParser.generate],
    ])('%s rejects a rule that gets another meaning', (_, read) => {
        const rule = createCommentLikeRule();

        expect(() => read(rule, [rule])).toThrow(
            new RuleConversionError('The converted rule is not valid: it has another meaning'),
        );
    });

    test.each([
        ['parse', ConvertedRuleParser.parse],
        ['generate', ConvertedRuleParser.generate],
    ])('%s does not change an error that is not a syntax error', (_, read) => {
        // The rule has no properties that the generator needs
        const rule = { category: RuleCategory.Network } as AnyRule;

        expect(() => read(rule, [rule])).not.toThrow(RuleConversionError);
        expect(() => read(rule, [rule])).toThrow();
    });

    test.each([true, false])('keeps the detail level of an HTML filtering body, parsed: %s', (isParsed) => {
        const rule = new RuleParserPipeline().parse('example.com##^script:has-text(a)', {
            ...CONVERTER_PARSE_OPTIONS,
            parseHtmlFilteringRuleBodies: isParsed,
        });
        const [converted] = RuleConverter.convertToAdg(rule).result;

        expect(converted).toMatchObject({
            body: { type: isParsed ? 'HtmlFilteringRuleBody' : 'Raw' },
        });
    });

    test.each([
        ['example.com##+js(aopr, a)', 0],
        ['example.com##+js(aopr, a):matches-path(/b)', 1],
        ['example.com##^script:has-text(a)', 1],
    ])('reads the text of the converted rule again only if it can be invalid: %s', (text, times) => {
        const rule = new RuleParserPipeline().parse(text, CONVERTER_PARSE_OPTIONS);
        const converted = RuleConverter.convertToAdg(rule).result;
        const read = vi.spyOn(sharedRuleParser, 'parseStructural');

        ConvertedRuleParser.generate(rule, converted);

        expect(read).toHaveBeenCalledTimes(times);
        read.mockRestore();
    });

    test.each([
        ['RuleConverter', (text: string) => RuleConverter.convertToAdg(new RuleParserPipeline().parse(text))],
        ['RawRuleConverter', (text: string) => RawRuleConverter.convertToAdg(text)],
    ])('%s does not keep the text of the last rule', (_, convert) => {
        convert('||example.com^$3p');
        convert('||example.com^');

        expect(ruleParserTestAccess.getContext(sharedRuleParser).source).toBe('');
    });

    test('leaves a raw rule as it is', () => {
        const rule: AnyRule = { type: 'RawRule', category: RuleCategory.Raw, raw: 'a##b' } as unknown as AnyRule;

        expect(RuleConverter.convertToAdg(rule)).toEqual({ result: [rule], isConverted: false });
    });
});
