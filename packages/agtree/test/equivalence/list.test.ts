import { describe, expect, it } from 'vitest';

import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { FilterListPipeline } from '../../src/filter-list/pipeline';
import { type AnyRule, NodeType } from '../../src/nodes';
import { KnownIssues } from '../known-issues';
import { readFixtureLines } from '../state/fixtures';

import knownViolations from './known-violations.json';

const known = KnownIssues.checkRecords(knownViolations);

const FULL_OPTIONS: ParseOptions = {
    isLocIncluded: true,
    parseHtmlFilteringRuleBodies: true,
    parseCssSelectorList: true,
    parseCssDeclarationList: true,
    parseHostRules: true,
};

interface ListComparison {
    /**
     * Actual number of list children.
     */
    children: number;

    /**
     * Expected number of list children.
     */
    expectedChildren: number;

    /**
     * Number of children that differ from per-line parsing.
     */
    mismatches: number;

    /**
     * First differing input and actual child type.
     */
    first?: string;
}

/**
 * Serializes a node without source locations.
 *
 * @param node Node to serialize.
 *
 * @returns Plain node representation.
 */
function withoutLocations(node: AnyRule): string {
    return JSON.stringify(node, (key, value) => (
        key === 'start' || key === 'end' ? undefined : value
    ));
}

/**
 * Captures the per-line parse result used as the list reference.
 *
 * @param input Rule input.
 * @param options Parse options.
 *
 * @returns Plain AST or invalid-rule representation.
 */
function perLine(input: string, options?: ParseOptions): string {
    try {
        return withoutLocations(new RuleParserPipeline().parse(input, options));
    } catch (error) {
        return `INVALID ${(error as Error).message}`;
    }
}

/**
 * Captures one tolerant list child in the per-line representation.
 *
 * @param child List child.
 *
 * @returns Plain AST or invalid-rule representation.
 */
function childKey(child: AnyRule): string {
    return child.type === NodeType.InvalidRule
        ? `INVALID ${child.error.message}`
        : withoutLocations(child);
}

/**
 * Compares a list variant with fresh per-line parses.
 *
 * @param lines Logical lines without terminators.
 * @param separator Line terminator.
 * @param options Parse options.
 * @param bom Whether to prepend a byte-order mark.
 * @param trailing Whether to append a final terminator.
 *
 * @returns List comparison summary.
 */
function compareList(
    lines: string[],
    separator: string,
    options?: ParseOptions,
    bom = false,
    trailing = false,
): ListComparison {
    const source = `${bom ? '\ufeff' : ''}${lines.join(separator)}${trailing ? separator : ''}`;
    const list = new FilterListPipeline().parse(source, { ...options, tolerant: true });
    const result: ListComparison = {
        children: list.children.length,
        expectedChildren: lines.length + (trailing ? 1 : 0),
        mismatches: 0,
    };
    for (let index = 0; index < Math.min(lines.length, list.children.length); index += 1) {
        if (childKey(list.children[index]) !== perLine(lines[index], options)) {
            result.mismatches += 1;
            if (result.first === undefined) {
                result.first = `${index}: ${JSON.stringify(lines[index])} -> ${list.children[index].type}`;
            }
        }
    }
    if (trailing && list.children.length === result.expectedChildren) {
        const last = list.children.at(-1);
        if (last?.type !== NodeType.EmptyRule) {
            result.mismatches += 1;
        }
    }
    return result;
}

describe('list and per-line equivalence', () => {
    for (const fixture of ['ag-base', 'ubo-filters'] as const) {
        for (const [optionName, options] of Object.entries({ default: {}, full: FULL_OPTIONS })) {
            it(`keeps ${fixture} equal under ${optionName} options`, () => {
                const result = compareList(readFixtureLines(fixture), '\n', options);

                expect(result).toMatchObject({ children: result.expectedChildren, mismatches: 0 });
            }, 300_000);
        }
    }

    it('keeps shifted list locations equal to per-line locations', () => {
        const lines = readFixtureLines('ubo-filters');
        const list = new FilterListPipeline().parse(lines.join('\n'), {
            ...FULL_OPTIONS,
            tolerant: true,
        });
        const failures: number[] = [];
        let offset = 0;
        for (const [index, line] of lines.entries()) {
            let expected: string | undefined;
            try {
                expected = JSON.stringify(new RuleParserPipeline().parse(line, FULL_OPTIONS));
            } catch {
                expected = undefined;
            }
            if (expected !== undefined) {
                const lineOffset = offset;
                const actual = JSON.stringify(list.children[index], (key, value) => (
                    (key === 'start' || key === 'end') && typeof value === 'number'
                        ? value - lineOffset
                        : value
                ));
                if (actual !== expected) {
                    failures.push(index);
                }
            }
            offset += line.length + 1;
        }

        expect(failures).toEqual([]);
    }, 300_000);
});

describe('line-ending equivalence', () => {
    it('keeps all 17 list variants equal to per-line parsing', () => {
        const lines = readFixtureLines('ubo-filters');
        const separators = {
            LF: '\n', CRLF: '\r\n', CR: '\r', FF: '\f',
        };
        const failures: string[] = [];
        let runs = 0;
        for (const [name, separator] of Object.entries(separators)) {
            for (const bom of [false, true]) {
                for (const trailing of [false, true]) {
                    runs += 1;
                    const result = compareList(lines, separator, {}, bom, trailing);
                    if (result.mismatches > 0 || result.children !== result.expectedChildren) {
                        failures.push(`${name}${bom ? '+BOM' : ''}${trailing ? '+trailing' : ''}`);
                    }
                }
            }
        }
        runs += 1;
        const separatorValues = Object.values(separators);
        const mixedLines = lines.map((line, index) => `${line}${separatorValues[index % 4]}`);
        const mixed = new FilterListPipeline().parse(mixedLines.join(''), { tolerant: true });
        let mixedMismatches = 0;
        for (const [index, line] of lines.entries()) {
            if (!mixed.children[index] || childKey(mixed.children[index]) !== perLine(line)) {
                mixedMismatches += 1;
            }
        }
        if (mixedMismatches > 0 || mixed.children.length !== lines.length + 1) {
            failures.push('mixed');
        }

        expect(runs).toBe(17);
        expect(
            failures.length,
            `${known.lineEndingVariants.issue}: ${known.lineEndingVariants.invariant}`,
        ).toBe(known.lineEndingVariants.count);
    }, 300_000);

    it('trims a trailing carriage return from every non-empty uBO fixture line', () => {
        const lines = readFixtureLines('ubo-filters').filter((line) => line.trim() !== '');
        const failures: string[] = [];
        for (const line of lines) {
            if (perLine(`${line}\r`) !== perLine(line)) {
                failures.push(line);
            }
        }

        expect(
            failures.length,
            `${known.trailingCarriageReturns.issue}: ${known.trailingCarriageReturns.invariant}`,
        ).toBe(known.trailingCarriageReturns.count);
    }, 300_000);
});
