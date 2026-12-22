import { CommittedCorpus, type CorpusCase, CorpusCaseKind } from './corpus';
import expectedErrors from './expected-errors.json';
import type { CorpusOption } from './options';

/**
 * One committed rejection expectation.
 */
export interface ExpectedError {
    /**
     * Stable corpus case identifier.
     */
    id: string;

    /**
     * SHA-256 of the exact input text.
     */
    sha256: string;

    /**
     * Option sets that reject the input.
     */
    options: CorpusOption[];

    /**
     * Reviewed reason for the rejection.
     */
    reason: string;
}

const EXPECTED = expectedErrors as ExpectedError[];

/**
 * Checks exact rejection expectations and collects reproducible records.
 */
export class ExpectedErrors {
    /**
     * Observed rejection by corpus case identifier.
     */
    private readonly actual = new Map<string, {
        /**
         * SHA-256 of the rejected input.
         */
        sha256: string;

        /**
         * Option sets that rejected the input.
         */
        options: Set<CorpusOption>;

        /**
         * Corpus input kind.
         */
        kind: CorpusCaseKind;
    }>();

    /**
     * Verdict mismatches found during the run.
     */
    private readonly mismatches: string[] = [];

    /**
     * Records one parse verdict and compares it with the committed expectation.
     *
     * @param corpusCase Corpus input.
     * @param option Active option set.
     * @param rejected Whether parsing threw.
     */
    public record(corpusCase: CorpusCase, option: CorpusOption, rejected: boolean): void {
        if (rejected) {
            const current = this.actual.get(corpusCase.id) ?? {
                sha256: CommittedCorpus.hash(corpusCase.input),
                options: new Set<CorpusOption>(),
                kind: corpusCase.kind,
            };
            current.options.add(option);
            this.actual.set(corpusCase.id, current);
        }
        const expected = EXPECTED.find((entry) => entry.id === corpusCase.id);
        if (!expected) {
            if (rejected) {
                this.mismatches.push(`${corpusCase.id}: unexpected rejection in ${option}`);
            }
            return;
        }
        if (expected.sha256 !== CommittedCorpus.hash(corpusCase.input)) {
            this.mismatches.push(`${corpusCase.id}: fixture text changed without rebaseline`);
            return;
        }
        const shouldReject = expected.options.includes(option);
        if (shouldReject !== rejected) {
            this.mismatches.push(
                `${corpusCase.id}: expected ${shouldReject ? 'rejection' : 'acceptance'} in ${option} `
                + `(${expected.reason}), received ${rejected ? 'rejection' : 'acceptance'}`,
            );
        }
    }

    /**
     * Returns all current rejections as deterministic expectation records.
     *
     * @returns Sorted expected-error records.
     */
    public records(): ExpectedError[] {
        return [...this.actual]
            .map(([id, value]) => ({
                id,
                sha256: value.sha256,
                options: [...value.options].sort(),
                reason: value.kind === CorpusCaseKind.Fixture
                    ? 'Reviewed syntax rejection in the committed fixture'
                    : 'Seeded syntax mutation rejection',
            }))
            .sort((left, right) => left.id.localeCompare(right.id));
    }

    /**
     * Returns verdict mismatches and stale expectation options.
     *
     * @param option Active option set.
     * @param isPartial Whether only a part of the corpus was checked. An
     * expectation without a rejection is not stale then.
     *
     * @returns Human-readable differences.
     */
    public differences(option: CorpusOption, isPartial = false): string[] {
        const differences = [...this.mismatches];
        if (isPartial) {
            return differences.sort();
        }
        for (const expected of EXPECTED) {
            const actual = this.actual.get(expected.id);
            if (expected.options.includes(option) && !actual?.options.has(option)) {
                differences.push(`${expected.id}: stale expected rejection in ${option}; remove or update the entry`);
            }
        }
        return [...new Set(differences)].sort();
    }
}
