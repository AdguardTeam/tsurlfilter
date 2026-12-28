import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { createParserContext, initParserContext, type ParserContext } from '../../src/structural/context';
import { Tokenizer } from '../../src/tokenizer/tokenizer';

import { countOperations } from './measure-shape';

const RULE_COUNT = 100;
const TOKEN_CAPACITY = 1024;

/**
 * Creates a context with the tokens of a list in which every line is the same rule.
 *
 * @param rule Rule text.
 * @param ruleCount Number of rules.
 *
 * @returns Parser context.
 */
function createListContext(rule: string, ruleCount: number): ParserContext {
    const source = `${rule}\n`.repeat(ruleCount);
    const tokenizer = new Tokenizer(TOKEN_CAPACITY);
    tokenizer.tokenizeRange(source, 0, source.length, true);
    const ctx = createParserContext(TOKEN_CAPACITY);
    initParserContext(ctx, source, tokenizer);
    return ctx;
}

/**
 * Counts the operations for all rules of a list that share one parser context.
 *
 * @param rule Rule text. Every line of the list is this rule.
 * @param ruleCount Number of rules.
 *
 * @returns Number of operations.
 */
function countListOperations(rule: string, ruleCount: number): number {
    const parser = new RuleParserPipeline();
    const ctx = createListContext(rule, ruleCount);
    const lineLength = ctx.tokenCount / ruleCount;

    return countOperations(() => {
        for (let startTi = 0; startTi < ctx.tokenCount; startTi += lineLength) {
            // The last token of a line is the line break
            parser.parseRange(ctx, startTi, startTi + lineLength - 1, 0);
        }
    });
}

describe('rules that share one parser context', () => {
    test.each([
        '! Title: Example',
        '[Adblock Plus 2.0]',
        '||example.org^',
        '||example.org^$script,domain=example.com',
        '?price=$5$script',
        '/ads$/$script',
        '||example.org^$removeparam=/a$b=c/',
        'example.org##.ad',
        'example.org,/a##b/##.ad',
        '[$path=/a]example.org##.ad',
        'example.org#$#.ad { color: red; }',
        'example.org#%#//scriptlet("name", "argument")',
        'example.org$$div[id="ad"]',
        'example.org##+js(name, argument)',
    ])('reads only the tokens of %j', (rule) => {
        const operations = countListOperations(rule, RULE_COUNT);

        // More operations for a rule in a longer list are reads of the other rules
        expect(countListOperations(rule, 2 * RULE_COUNT)).toBe(2 * operations);
    });
});
