import { describe, expect, it } from 'vitest';

import { RuleConversionError } from '../../src/errors/rule-conversion-error';

import { ConversionTarget, type ConverterConsistencyAdapter, currentConverterAdapter } from './consistency-adapter';
import { RuleViolation, runRuleConsistency } from './consistency-runner';

/**
 * Creates an adapter whose rule conversion paths throw the supplied errors.
 *
 * @param astError Error thrown by the AST path.
 * @param rawError Error thrown by the raw path.
 *
 * @returns Error test adapter.
 */
function throwingAdapter(astError: unknown, rawError: unknown): ConverterConsistencyAdapter {
    return {
        ...currentConverterAdapter,
        convertRule() {
            throw astError;
        },
        convertRawRule() {
            throw rawError;
        },
    };
}

/**
 * Runs one input through two error paths.
 *
 * @param adapter Error test adapter.
 *
 * @returns Rule consistency report.
 */
function runErrorCase(adapter: ConverterConsistencyAdapter) {
    return runRuleConsistency(adapter, ['||example.com^']);
}

describe('converter error equivalence', () => {
    it('compares classes from both error paths', () => {
        const report = runErrorCase(throwingAdapter(
            new RuleConversionError('same'),
            new TypeError('same'),
        ));

        expect(report.violations[RuleViolation.RawAst]).toBe(1);
        expect(report.violations[RuleViolation.ErrorClass]).toBe(1);
    });

    it('compares messages from both error paths', () => {
        const report = runErrorCase(throwingAdapter(
            new RuleConversionError('AST message'),
            new RuleConversionError('raw message'),
        ));

        expect(report.violations[RuleViolation.RawAst]).toBe(1);
        expect(report.violations[RuleViolation.ErrorClass]).toBe(0);
    });

    it('compares ranges from both error paths', () => {
        const report = runErrorCase(throwingAdapter(
            Object.assign(new RuleConversionError('same'), { start: 1, end: 2 }),
            Object.assign(new RuleConversionError('same'), { start: 3, end: 4 }),
        ));

        expect(report.violations[RuleViolation.RawAst]).toBe(1);
        expect(report.violations[RuleViolation.ErrorClass]).toBe(0);
    });

    it('validates each error class when both paths have the same error', () => {
        const report = runErrorCase(throwingAdapter(
            new TypeError('same'),
            new TypeError('same'),
        ));

        expect(report.violations[RuleViolation.RawAst]).toBe(0);
        expect(report.violations[RuleViolation.ErrorClass]).toBe(2);
    });

    it('accepts equal documented errors', () => {
        const report = runErrorCase(throwingAdapter(
            new RuleConversionError('same'),
            new RuleConversionError('same'),
        ));

        expect(report.violations[RuleViolation.RawAst]).toBe(0);
        expect(report.violations[RuleViolation.ErrorClass]).toBe(0);
    });

    it('validates the thrown class when only one path fails', () => {
        const report = runErrorCase({
            ...currentConverterAdapter,
            convertRule(rule) {
                return { result: [rule], isConverted: false };
            },
            convertRawRule() {
                throw new TypeError('raw failure');
            },
        });

        expect(report.violations[RuleViolation.RawAst]).toBe(1);
        expect(report.violations[RuleViolation.ErrorClass]).toBe(1);
    });
});

describe('converter target validation', () => {
    it('validates modifiers against uBlock Origin', () => {
        const adapter: ConverterConsistencyAdapter = {
            ...currentConverterAdapter,
            convertRule(rule) {
                return { result: [rule], isConverted: true };
            },
            convertRawRule(source) {
                return { result: [source], isConverted: true };
            },
        };
        const report = runRuleConsistency(
            adapter,
            ['||example.com^$app=example.exe'],
            ConversionTarget.Ubo,
        );

        expect(report.violations[RuleViolation.Target]).toBe(1);
    });
});
