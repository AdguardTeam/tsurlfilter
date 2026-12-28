import { readFileSync } from 'node:fs';

import { type RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import type { ParseOptions } from '../../src/options/parse-options';
import { type FilterListPipeline } from '../../src/parser/filter-list-parser';

/**
 * Error fields exposed by current parser errors.
 */
interface ParserErrorFields extends Error {
    /**
     * Inclusive error start, when available.
     */
    start?: number;

    /**
     * Exclusive error end, when available.
     */
    end?: number;
}

/**
 * Reads one committed fixture as logical lines.
 *
 * @param name Fixture base name.
 *
 * @returns Fixture lines.
 */
export function readFixtureLines(name: 'ag-base' | 'ubo-filters'): string[] {
    return readFileSync(new URL(`../fixtures/${name}.txt`, import.meta.url), 'utf8').split(/\r?\n/);
}

/**
 * Reads unique non-empty lines from both committed fixtures.
 *
 * @returns Unique fixture lines in stable order.
 */
export function uniqueFixtureLines(): string[] {
    return [...new Set([
        ...readFixtureLines('ag-base'),
        ...readFixtureLines('ubo-filters'),
    ].filter((line) => line.trim() !== ''))];
}

/**
 * Selects a stable fixture sample and includes the supplied boundary inputs.
 *
 * @param interval Sampling interval.
 * @param boundaries Inputs that must occur in the sample.
 *
 * @returns Stable sample without duplicate inputs.
 */
export function fixtureSample(interval: number, boundaries: string[] = []): string[] {
    const lines = uniqueFixtureLines().filter((_, index) => index % interval === 0);
    return [...new Set([...lines, ...boundaries])];
}

/**
 * Captures an AST or the public fields of a parser error.
 *
 * @param parser Parser to call.
 * @param input Rule source.
 * @param options Parse options.
 *
 * @returns Stable success or error representation.
 */
export function parseOutcome(parser: RuleParserPipeline, input: string, options?: ParseOptions): string {
    try {
        return JSON.stringify(parser.parse(input, options));
    } catch (error) {
        const fields = error as ParserErrorFields;
        return JSON.stringify({
            error: fields.constructor.name,
            message: fields.message,
            start: fields.start,
            end: fields.end,
        });
    }
}

/**
 * Captures child node types from tolerant list parsing.
 *
 * @param parser List parser to call.
 * @param input List source.
 *
 * @returns Stable child type list or error representation.
 */
export function listTypeOutcome(parser: FilterListPipeline, input: string): string {
    try {
        return JSON.stringify(parser.parse(input, { tolerant: true }).children.map((child) => child.type));
    } catch (error) {
        return JSON.stringify({
            error: (error as Error).constructor.name,
            message: (error as Error).message,
        });
    }
}
