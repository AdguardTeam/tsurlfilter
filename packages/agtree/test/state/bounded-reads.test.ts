import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import type { ParseOptions } from '../../src/options/parse-options';
import { ruleParserTestAccess } from '../../src/testing';
import type { Tokenizer } from '../../src/tokenizer/tokenizer';
import { allCases } from '../cases';

import { readFixtureLines } from './fixtures';

const FULL_OPTIONS: ParseOptions = {
    isLocIncluded: true,
    parseHtmlFilteringRuleBodies: true,
    parseCssSelectorList: true,
    parseCssDeclarationList: true,
    parseHostRules: true,
};

/**
 * Every n-th fixture line is read. Guarded reads are slow.
 */
const FIXTURE_STEP = 40;

/**
 * Wraps a token buffer so that a read outside of the current tokens is reported.
 *
 * @param buffer Token buffer.
 * @param tokenCount Number of valid tokens.
 * @param report Called with the index of every wrong read.
 *
 * @returns Guarded buffer.
 */
function guard<T extends Uint8Array | Uint32Array>(
    buffer: T,
    tokenCount: number,
    report: (index: number) => void,
): T {
    return new Proxy(buffer, {
        get(target, key) {
            if (typeof key === 'string' && /^-?\d+$/.test(key)) {
                const index = Number(key);
                if (index < 0 || index >= tokenCount) {
                    report(index);
                }
                return target[index];
            }
            const value = Reflect.get(target, key, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}

/**
 * Creates a parser that reports every token read outside of the current rule.
 *
 * @param reads Receives the source location of every wrong read.
 *
 * @returns Parser with guarded token buffers.
 */
function createGuardedParser(reads: Set<string>): RuleParserPipeline {
    const parser = new RuleParserPipeline();
    const tokenizer = ruleParserTestAccess.getTokenizer(parser);
    const tokenizeRange = tokenizer.tokenizeRange.bind(tokenizer);
    let { types, ends } = tokenizer;

    const report = (): void => {
        const frame = new Error().stack?.split('\n').find((line) => line.includes('/src/')) ?? 'unknown';
        reads.add(frame.replace(/^.*\/src\//, 'src/').replace(/\)$/, ''));
    };

    tokenizer.tokenizeRange = (...args: Parameters<Tokenizer['tokenizeRange']>): number => {
        // The tokenizer writes to the real buffers.
        tokenizer.types = types;
        tokenizer.ends = ends;
        const tokenCount = tokenizeRange(...args);
        types = tokenizer.types;
        ends = tokenizer.ends;
        tokenizer.types = guard(types, tokenCount, report);
        tokenizer.ends = guard(ends, tokenCount, report);
        return tokenCount;
    };

    return parser;
}

/**
 * Collects the source locations that read a token outside of the rule.
 *
 * @param inputs Rules to parse. Errors are ignored.
 *
 * @returns Source locations, sorted.
 */
function collectWrongReads(inputs: Iterable<string>): string[] {
    const reads = new Set<string>();
    const parser = createGuardedParser(reads);
    for (const input of inputs) {
        for (const options of [{}, FULL_OPTIONS]) {
            try {
                parser.parse(input, options);
            } catch {
                // Only the token reads matter here.
            }
        }
    }
    return [...reads].sort();
}

describe('token reads', () => {
    it('stay inside every case and every beginning of it', () => {
        const inputs = new Set<string>();
        for (const { input } of allCases) {
            // A rule can end after any character, so every lookahead meets the end.
            for (let end = Math.min(input.length, 200); end > 0; end -= 1) {
                inputs.add(input.slice(0, end));
            }
            inputs.add(input);
        }

        expect(collectWrongReads(inputs)).toEqual([]);
    }, 300_000);

    it.each(['ag-base', 'ubo-filters'] as const)('stay inside the rules of %s', (fixture) => {
        const lines = readFixtureLines(fixture).filter((_, index) => index % FIXTURE_STEP === 0);

        expect(collectWrongReads(lines)).toEqual([]);
    }, 300_000);
});
