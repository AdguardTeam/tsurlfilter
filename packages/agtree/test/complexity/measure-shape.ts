import { appendFileSync } from 'node:fs';

import { expect } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { Platform } from '../../src/compatibility-tables';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { FilterListPipeline } from '../../src/filter-list/pipeline';
import { RuleGenerator } from '../../src/generator';
import { CosmeticRuleType } from '../../src/nodes';
import { getCssInjectionMarkers } from '../../src/utils/css-injection-markers';
import { RuleValidator } from '../../src/validator';
import { growthExponents, measureNativeSearches, measureOperations } from '../setup/measure-operations';

import { COMPLEXITY_SHAPES, type ComplexityShape } from './shapes';

const SIZES = [3_000, 6_000, 12_000] as const;
const MAX_EXPONENT = 1.3;

/**
 * Parser entry point used for a complexity measurement.
 */
export enum ParserEntry {
    Rule = 'rule',
    List = 'list',
    Validator = 'validator',
    Consumers = 'consumers',
}

/**
 * Measurement result retained for diagnostics.
 */
interface ShapeMeasurement {
    /**
     * Counts at n, 2n, and 4n.
     */
    counts: [number, number, number];

    /**
     * Growth exponents between consecutive sizes.
     */
    exponents: [number, number];
}

/**
 * Parses one shape through the selected entry point.
 *
 * @param shape Input shape.
 * @param n Repetition count.
 * @param entry Parser entry point.
 */
export function runShape(shape: ComplexityShape, n: number, entry: ParserEntry): void {
    const input = shape.generate(n);
    if (entry === ParserEntry.Rule) {
        new RuleParserPipeline().parse(input);
    } else if (entry === ParserEntry.Validator) {
        const rule = new RuleParserPipeline().parse(input, { parseHtmlFilteringRuleBodies: true });
        RuleValidator.validate(rule, Platform.AdgOsWindows, new ValidationContext());
    } else if (entry === ParserEntry.Consumers) {
        for (const isParsed of [false, true]) {
            const rule = new RuleParserPipeline().parse(input, {
                parseCssSelectorList: isParsed,
                parseCssDeclarationList: isParsed,
            });
            if (rule.type === CosmeticRuleType.CssInjectionRule) {
                getCssInjectionMarkers(rule.body);
            }
            RuleGenerator.generate(rule);
        }
    } else {
        new FilterListPipeline().parse(`||a.com^\n${input}\n||b.com^`, {
            tolerant: true,
            parseHostRules: shape.isList,
        });
    }
}

/**
 * Returns the parser entry points that can read a shape.
 *
 * @param shape Input shape.
 *
 * @returns Entry points.
 */
export function getParserEntries(shape: ComplexityShape): ParserEntry[] {
    return shape.isList ? [ParserEntry.List] : Object.values(ParserEntry);
}

/**
 * Counts the source steps and the items read by native searches.
 *
 * @param run Operation to measure.
 *
 * @returns Number of operations.
 */
function countOperations(run: () => void): number {
    let steps = 0;
    const searched = measureNativeSearches(() => {
        steps = measureOperations(run);
    });
    return steps + searched;
}

/**
 * Measures one shape through one parser entry point.
 *
 * @param shape Input shape.
 * @param entry Parser entry point.
 *
 * @returns Counts and growth exponents.
 */
function measureShape(shape: ComplexityShape, entry: ParserEntry): ShapeMeasurement {
    const counts = SIZES.map((n) => countOperations(() => runShape(shape, n, entry))) as [
        number,
        number,
        number,
    ];
    return { counts, exponents: growthExponents(counts) };
}

/**
 * Asserts ten identical operation counts at the smallest required size.
 *
 * @param shape Input shape.
 * @param entry Parser entry point.
 */
export function expectDeterministic(shape: ComplexityShape, entry: ParserEntry): void {
    // The compatibility tables keep the result of the first lookup
    countOperations(() => runShape(shape, SIZES[0], entry));
    const counts = Array.from({ length: 10 }, () => countOperations(() => {
        runShape(shape, SIZES[0], entry);
    }));
    expect({ shape: shape.id, entry, counts }).toMatchObject({
        counts: expect.toSatisfy((values: number[]) => new Set(values).size === 1),
    });
}

/**
 * Asserts the linear complexity budget and reports optional machine-readable data.
 *
 * @param shape Input shape.
 * @param entry Parser entry point.
 *
 * @returns Measurement result.
 */
export function expectLinear(shape: ComplexityShape, entry: ParserEntry): ShapeMeasurement {
    const measurement = measureShape(shape, entry);
    if (process.env.AGTREE_COMPLEXITY_REPORT === '1') {
        const line = `${JSON.stringify({ shape: shape.id, entry, ...measurement })}\n`;
        const outputFile = process.env.AGTREE_COMPLEXITY_REPORT_FILE;
        if (outputFile) {
            appendFileSync(outputFile, line, 'utf8');
        } else {
            // eslint-disable-next-line no-console
            console.error(line.trimEnd());
        }
    }
    expect({
        shape: shape.id,
        entry,
        counts: measurement.counts,
        exponents: measurement.exponents,
    }).toMatchObject({
        exponents: [
            expect.toSatisfy((exponent: number) => exponent < MAX_EXPONENT),
            expect.toSatisfy((exponent: number) => exponent < MAX_EXPONENT),
        ],
    });
    return measurement;
}

/**
 * Returns one shape by its stable identifier.
 *
 * @param id Stable shape identifier.
 *
 * @returns Registered shape.
 */
export function requireComplexityShape(id: string): ComplexityShape {
    const shape = COMPLEXITY_SHAPES.find((candidate) => candidate.id === id);
    if (!shape) {
        throw new Error(`Unknown complexity shape: ${id}`);
    }
    return shape;
}
