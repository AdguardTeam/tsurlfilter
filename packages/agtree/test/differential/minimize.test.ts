import { describe, expect, it } from 'vitest';

import { CanonicalField } from '../../scripts/differential/canon';
import { DifferenceMinimizer, type MinimizerDifference } from '../../scripts/differential/minimize';
import { DifferenceSignature } from '../../scripts/differential/signature';

const TARGET: MinimizerDifference = {
    field: CanonicalField.NetPattern,
    family: 'network/network',
    signature: '-a+',
};

describe('direction-aware minimizer predicate', () => {
    it('rejects a reversed difference and a missing field', () => {
        const evaluate = (input: string): MinimizerDifference | null => {
            if (input === 'same') {
                return TARGET;
            }
            if (input === 'reverse') {
                return { ...TARGET, signature: DifferenceSignature.diff('abc', 'abcXYZ') };
            }
            if (input === 'other-field') {
                return { ...TARGET, field: CanonicalField.NetIsRegex };
            }
            return null;
        };
        const predicate = DifferenceMinimizer.predicate(evaluate, TARGET);

        expect(predicate('same')).toBe(true);
        expect(predicate('reverse')).toBe(false);
        expect(predicate('other-field')).toBe(false);
        expect(predicate('none')).toBe(false);
    });
});

describe('difference minimization', () => {
    it('removes whole modifiers before character-level ddmin', () => {
        const input = '||example.com^$domain=example.org,script';
        const evaluations: string[] = [];
        const predicate = (candidate: string): boolean => {
            evaluations.push(candidate);
            return candidate.startsWith('||') && candidate.includes('$') && /[$,][a-z]+/u.test(candidate);
        };

        const result = DifferenceMinimizer.minimize(input, predicate);

        expect(evaluations[0]).toBe(input);
        expect(evaluations[1]).toBe('||example.com^');
        expect(result.tokenInput).toBe('||example.com^$script');
        expect(result.input.length).toBeLessThan(result.tokenInput.length);
        expect(result.input.length).toBeLessThan(input.length);
        expect(predicate(result.input)).toBe(true);
        expect(evaluations.indexOf('||example.com^$script')).toBeGreaterThan(0);
        expect(result.input).toContain('$');
    });

    it('supports a scriptlet argument token pre-pass', () => {
        const input = "example.com#%#//scriptlet('first', 'second', 'third')";
        const candidates = DifferenceMinimizer.tokenCandidates(input);

        expect(candidates).toContain("example.com#%#//scriptlet('first', 'second')");
        expect(candidates).toContain("example.com#%#//scriptlet('first', 'third')");
    });

    it('orders candidates of equal length without locale rules', () => {
        const candidates = DifferenceMinimizer.tokenCandidates('||example.com^$b,B,ä');

        expect(candidates.filter((candidate) => candidate.length === '||example.com^$b,B'.length)).toEqual([
            '||example.com^$B,ä',
            '||example.com^$b,B',
            '||example.com^$b,ä',
        ]);
    });

    it('never deletes text required by the predicate and reaches one-minimality', () => {
        const predicate = (candidate: string): boolean => candidate.includes('keep');
        const result = DifferenceMinimizer.minimize('prefix-keep-suffix', predicate);

        expect(result.input).toBe('keep');
        for (let index = 0; index < result.input.length; index += 1) {
            const shorter = `${result.input.slice(0, index)}${result.input.slice(index + 1)}`;
            expect(predicate(shorter)).toBe(false);
        }
    });

    it('is deterministic including its predicate call sequence', () => {
        const predicate = (candidate: string): boolean => candidate.includes('ab') && candidate.endsWith('z');
        const firstCalls: string[] = [];
        const secondCalls: string[] = [];
        const first = DifferenceMinimizer.minimize('xxabqyyz', (candidate) => {
            firstCalls.push(candidate);
            return predicate(candidate);
        });
        const second = DifferenceMinimizer.minimize('xxabqyyz', (candidate) => {
            secondCalls.push(candidate);
            return predicate(candidate);
        });

        expect(first).toEqual(second);
        expect(firstCalls).toEqual(secondCalls);
        expect(first.input).toBe('abz');
    });

    it('rejects an input that does not reproduce the target discrepancy', () => {
        expect(() => DifferenceMinimizer.minimize('abc', () => false)).toThrow(/reproduce|difference/i);
    });
});
