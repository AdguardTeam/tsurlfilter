import { describe, expect, it } from 'vitest';

import type { ParserCapacity } from '../../src/ast-builder/capacity';
import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import { capacityOverrides } from '../../src/testing';
import { KnownIssues } from '../known-issues';

import { parseOutcome, uniqueFixtureLines } from './fixtures';
import knownViolations from './known-violations.json';

const known = KnownIssues.checkRecords(knownViolations);

const MINIMAL_CAPACITIES: ParserCapacity[] = [
    capacityOverrides.minimal,
    { tokenCapacity: 8, itemCapacity: 0, secondaryCapacity: 0 },
    { tokenCapacity: 1, itemCapacity: 0, secondaryCapacity: 0 },
];

const FULL_OPTIONS: ParseOptions = {
    isLocIncluded: true,
    parseHtmlFilteringRuleBodies: true,
    parseCssSelectorList: true,
    parseCssDeclarationList: true,
    parseHostRules: true,
};

/**
 * Creates rules that cross each structural buffer boundary.
 *
 * @returns Boundary rule inputs.
 */
function boundaryInputs(): string[] {
    const inputs: string[] = [];
    for (const count of [1, 2, 3, 4, 5, 8, 16, 17, 32, 33, 63, 64, 65, 127, 128, 129, 200]) {
        inputs.push(`||a.com^$${Array.from({ length: count }, (_, i) => `m${i}=v${i}`).join(',')}`);
        inputs.push(`${Array.from({ length: count }, (_, i) => `d${i}.com`).join(',')}##.x`);
        inputs.push(`a.com,b.com#%#//scriptlet(${Array.from(
            { length: count },
            (_, i) => `'a${i}'`,
        ).join(', ')})`);
        inputs.push(`example.com#$#${Array.from({ length: count }, (_, i) => `s${i} a${i}`).join('; ')}`);
    }
    for (const body of [
        'div:style(color: red)',
        'div:remove()',
        ':matches-path(/a) div',
        ':matches-path(/a) div:style(color: red)',
        ':matches-media((min-width: 1px)) div:remove()',
        ':matches-path(/a) :matches-media((min-width: 1px)) div',
        ':not(:matches-path(/a)) :matches-media((min-width: 1px)) div:style(color: red)',
    ]) {
        inputs.push(`a.com,b.com##${body}`, `##${body}`, `a.com,b.com,c.com,d.com#@#${body}`);
    }
    return inputs;
}

/**
 * Compares fresh parser results under capacity overrides.
 *
 * @param inputs Inputs to compare.
 * @param capacities Capacity overrides.
 * @param options Parse options.
 *
 * @returns Inputs with at least one capacity-dependent result.
 */
function capacityViolations(
    inputs: string[],
    capacities: ParserCapacity[],
    options?: ParseOptions,
): string[] {
    const failures = new Set<string>();
    for (const input of inputs) {
        const expected = parseOutcome(new RuleParserPipeline(), input, options);
        for (const capacity of capacities) {
            const actual = parseOutcome(new RuleParserPipeline(capacity), input, options);
            if (actual !== expected) {
                failures.add(input);
            }
        }
    }
    return [...failures];
}

describe('parser capacity independence', () => {
    it('keeps every committed fixture rule independent of minimal capacities', () => {
        const inputs = uniqueFixtureLines();
        const failures = new Set([
            ...capacityViolations(inputs, MINIMAL_CAPACITIES),
            ...capacityViolations(inputs, MINIMAL_CAPACITIES.slice(0, 2), FULL_OPTIONS),
        ]);

        expect(
            failures.size,
            `${known.capacityFixtures.issue}: ${known.capacityFixtures.invariant}`,
        ).toBe(known.capacityFixtures.count);
    }, 300_000);

    it('keeps boundary rules independent when growth occurs at every point', () => {
        const inputs = boundaryInputs();
        const capacities: ParserCapacity[] = [...MINIMAL_CAPACITIES];
        for (let capacity = 1; capacity <= 96; capacity += 1) {
            capacities.push({ tokenCapacity: capacity });
        }
        for (let capacity = 0; capacity <= 12; capacity += 1) {
            capacities.push(
                { itemCapacity: capacity },
                { secondaryCapacity: capacity },
                { tokenCapacity: 4, itemCapacity: capacity, secondaryCapacity: capacity },
            );
        }

        const failures = capacityViolations(inputs, capacities, FULL_OPTIONS);
        expect(
            failures.length,
            `${known.capacityGrowthAtEveryPoint.issue}: ${known.capacityGrowthAtEveryPoint.invariant}`,
        ).toBe(known.capacityGrowthAtEveryPoint.count);
    });

    it('never changes a successful AST or reports a syntax error when growth is disabled', () => {
        const failures: string[] = [];
        const capacities: ParserCapacity[] = [
            { itemCapacity: 1, grow: false },
            { secondaryCapacity: 1, grow: false },
            { tokenCapacity: 8, grow: false },
        ];
        for (const input of boundaryInputs()) {
            const expected = parseOutcome(new RuleParserPipeline(), input);
            if (expected.includes('"error":')) {
                continue;
            }
            for (const capacity of capacities) {
                const parser = new RuleParserPipeline(capacity);
                try {
                    const actual = JSON.stringify(parser.parse(input));
                    if (actual !== expected) {
                        failures.push(input);
                    }
                } catch (error) {
                    if (error instanceof AdblockSyntaxError) {
                        failures.push(input);
                    }
                }
            }
        }

        const uniqueFailures = [...new Set(failures)];
        expect(
            uniqueFailures.length,
            `${known.capacityGrowthDisabled.issue}: ${known.capacityGrowthDisabled.invariant}`,
        ).toBe(known.capacityGrowthDisabled.count);
    });
});
