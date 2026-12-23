import { describe, expect, it } from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { type CanonicalRecord } from '../../scripts/differential/canon';
import { type AnalyzedDifference, DifferenceClusterer } from '../../scripts/differential/cluster';
import { UboMinimizer } from '../../scripts/differential/commands/ubo-minimize';
import { compare } from '../../scripts/differential/compare';
import { ReferenceKind } from '../../scripts/differential/explainers';
import { DifferenceMinimizer } from '../../scripts/differential/minimize';
import { OperationStatus } from '../../scripts/shared/status';

const adapter = new AgTreeAstAdapter();

/**
 * Builds a reference canonical record with a differing network pattern.
 *
 * @param text Candidate line.
 *
 * @returns Reference canonical record.
 */
const referenceFor = (text: string): CanonicalRecord => {
    const candidate = adapter.toCanonical([text])[0];
    if (candidate.cls !== 'network' || candidate.accepted !== true) {
        return candidate;
    }
    return { ...candidate, 'net.pattern': '||reference.example^' };
};

/**
 * Analyzes one direction-aware difference.
 *
 * @param text Candidate line.
 *
 * @returns Analyzed difference, or null.
 */
const analyze = (text: string): AnalyzedDifference | null => {
    const left = referenceFor(text);
    const right = adapter.toCanonical([text])[0];
    return DifferenceClusterer.analyze({
        input: text,
        reference: ReferenceKind.Ubo,
        adapter: 'ast',
        leftRecord: left,
        rightRecord: right,
        comparison: compare(left, right),
        provenance: { file: '<minimize>', line: 1, text },
        corpusRevision: '<minimize>',
        aspect: AdapterAspect.Canonical,
    });
};

describe('uBO minimizer shared engine parity', () => {
    it.each([
        '||example.com/some/path$third-party,script',
        '||example.com/a?b=1&c=2$domain=example.org|~static.example.net',
    ])('produces the same minimized input as synchronous minimization for %s', async (input) => {
        const target = analyze(input);
        expect(target).not.toBeNull();
        const predicate = (candidate: string): boolean => {
            const analyzed = analyze(candidate);
            return analyzed !== null
                && analyzed.field === target!.field
                && analyzed.family === target!.family
                && analyzed.signature === target!.signature;
        };
        const sync = DifferenceMinimizer.minimize(input, predicate);
        const batches: string[][] = [];
        const outcome = await UboMinimizer.minimize({
            input,
            adapter,
            adapterName: 'ast',
            field: target!.field,
            family: target!.family,
            signature: target!.signature,
            evaluate: async (lines) => {
                batches.push([...lines]);
                return {
                    status: OperationStatus.Passed,
                    records: lines.map((line) => ({ canonical: referenceFor(line) })),
                };
            },
        });

        expect(outcome.input).toBe(sync.input);
        expect(outcome.input).toBeDefined();
        expect(outcome.input!.length).toBeLessThan(input.length);
        expect(outcome.tests).toBeGreaterThan(0);
        expect(batches.some((batch) => batch.length > 1)).toBe(true);
        expect(batches.reduce((total, batch) => total + batch.length, 0)).toBe(outcome.tests);
        expect(predicate(outcome.input!)).toBe(true);
    });

    it('matches the synchronous result through the shared batched API', async () => {
        const input = '||example.com/some/path$script';
        const predicate = (candidate: string): boolean => analyze(candidate) !== null;
        const sync = DifferenceMinimizer.minimize(input, predicate);
        const batched = await DifferenceMinimizer.minimizeBatched(input, async (candidates) => (
            candidates.map(predicate)
        ));

        expect(batched.input).toBe(sync.input);
        expect(batched.tokenInput).toBe(sync.tokenInput);
    });

    it('stops at the evaluation budget without returning an unverified original', async () => {
        const input = '||example.com/some/path$third-party,script';
        const target = analyze(input)!;
        let calls = 0;
        const outcome = await UboMinimizer.minimize({
            input,
            adapter,
            adapterName: 'ast',
            field: target.field,
            family: target.family,
            signature: target.signature,
            maxTests: 1,
            evaluate: async (lines) => {
                calls += 1;
                return {
                    status: OperationStatus.Passed,
                    records: lines.map((line) => ({ canonical: referenceFor(line) })),
                };
            },
        });

        expect(outcome.tests).toBe(1);
        expect(calls).toBe(1);
        expect(outcome.input).toBeUndefined();
        expect(outcome.reason).toMatch(/shorter|stopped/i);
    });

    it('returns an unavailable reason when reference evaluation fails', async () => {
        const input = '||example.com/some/path$third-party';
        const target = analyze(input)!;
        const outcome = await UboMinimizer.minimize({
            input,
            adapter,
            adapterName: 'ast',
            field: target.field,
            family: target.family,
            signature: target.signature,
            evaluate: async () => ({
                status: OperationStatus.InfraUnavailable,
                error: 'reference sandbox unavailable',
                records: [],
            }),
        });

        expect(outcome.input).toBeUndefined();
        expect(outcome.reason).toBe('reference sandbox unavailable');
    });
});
