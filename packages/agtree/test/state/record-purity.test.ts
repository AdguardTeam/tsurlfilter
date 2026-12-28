import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import type { ParseOptions } from '../../src/options/parse-options';
import { selectorListDataOffset } from '../../src/structural/context';
import type { RuleKind } from '../../src/structural/rule';
import { ruleParserTestAccess } from '../../src/testing';
import { allCases } from '../cases';

import { uniqueFixtureLines } from './fixtures';

const ALL_OPTIONS: ParseOptions = {
    isLocIncluded: true,
    parseHtmlFilteringRuleBodies: true,
    parseCssSelectorList: true,
    parseCssDeclarationList: true,
    parseHostRules: true,
};

const OPTION_SETS: Record<string, ParseOptions> = {
    'no options': {},
    locations: { isLocIncluded: true },
    selectors: { parseCssSelectorList: true },
    declarations: { parseCssDeclarationList: true },
    'CSS and HTML bodies': {
        parseCssSelectorList: true,
        parseCssDeclarationList: true,
        parseHtmlFilteringRuleBodies: true,
    },
    'host rules': { parseHostRules: true },
    'all options': ALL_OPTIONS,
    'all options without uBlock Origin rules': { ...ALL_OPTIONS, parseUboSpecificRules: false },
    'all options without Adblock Plus rules': { ...ALL_OPTIONS, parseAbpSpecificRules: false },
    'all options without cosmetic rules': { ...ALL_OPTIONS, ignoreCosmetic: true },
    'all options without network rules': { ...ALL_OPTIONS, ignoreNetwork: true },
};

const INPUTS = [...new Set([...uniqueFixtureLines(), ...allCases.map(({ input }) => input)])];

/**
 * Builds the rule that the parser has read.
 *
 * @param parser Parser that has read the rule.
 * @param input Rule source.
 * @param kind Rule kind.
 * @param options Parse options.
 *
 * @returns Rule or message of the error, as text.
 */
function build(parser: RuleParserPipeline, input: string, kind: RuleKind, options: ParseOptions): string {
    try {
        return JSON.stringify(parser.parseFromCurrentCtx(input, kind, options));
    } catch (error) {
        return `error: ${(error as Error).message}`;
    }
}

/**
 * Compares two arrays without a call per element, because the test reads every fixture line many times.
 *
 * @param left First array.
 * @param right Second array.
 *
 * @returns Whether the arrays have the same elements.
 */
function isEqual(left: Int32Array, right: Int32Array): boolean {
    const [leftBytes, rightBytes] = [left, right].map((array) => (
        new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    ));
    return Buffer.compare(leftBytes, rightBytes) === 0;
}

describe('building a rule', () => {
    it.each(Object.entries(OPTION_SETS))('does not change its record with %s', (_name, options) => {
        const parser = new RuleParserPipeline();
        const ctx = ruleParserTestAccess.getContext(parser);
        const failures: string[] = [];

        for (const input of INPUTS) {
            let kind: RuleKind;
            try {
                kind = parser.parseStructural(input, options).kind;
            } catch {
                // An invalid rule has no record.
                continue;
            }

            // The records end where the region for selectors starts. Builders may write to this region, so only
            // the second node shows whether a rule with selectors in its record is still the same.
            const record = ctx.data.slice(0, selectorListDataOffset(ctx));
            const first = build(parser, input, kind, options);
            const second = build(parser, input, kind, options);

            if (first !== second || !isEqual(record, ctx.data.subarray(0, record.length))) {
                failures.push(input);
            }
        }

        expect(failures).toEqual([]);
    });
});
