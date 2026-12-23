/**
 * @file Rule parser shared by the converters.
 */

import { RuleParserPipeline } from '../ast-builder/rule-parser';

/**
 * Module-shared pipeline: reused across every conversion so filter-list
 * preparation does not allocate a tokenizer + Int32Array context per line.
 *
 * It parses the raw rule, and then the text of the converted rules, when the
 * nodes of the raw rule are already built. The list converter reads its own
 * context after a conversion, so it has its own pipeline.
 */
export const sharedRuleParser = new RuleParserPipeline();
