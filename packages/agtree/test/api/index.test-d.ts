import {
    expectAssignable,
    expectError,
    expectNotType,
    expectType,
} from 'tsd';

import {
    type AnyCosmeticRule,
    type AnyRule,
    NodeType,
    type NetworkRule,
    NetworkRuleType,
    type ParseOptions,
    type ParserCapacity,
    type RawRule,
    RuleCategory,
    RuleParserPipeline,
} from '../../dist/types/index.js';

const parser = new RuleParserPipeline();
const rule = parser.parse('||example.com^$script');

expectType<AnyRule>(rule);
expectNotType<any>(rule);
expectAssignable<AnyRule>({} as RawRule);

if (rule.type === NetworkRuleType.NetworkRule) {
    expectType<NetworkRule>(rule);
    expectType<string>(rule.pattern.value);
}

if (rule.category === RuleCategory.Cosmetic) {
    expectType<AnyCosmeticRule>(rule);
}

expectAssignable<ParseOptions>({ isLocIncluded: true });
expectAssignable<ParserCapacity>({ tokenCapacity: 1, grow: true });
expectError(parser.parse('||example.com^', { isLocIncuded: true }));
expectError(new RuleParserPipeline({ tokenCapcity: 1 }));
expectType<'RawRule'>(NodeType.RawRule);
