import type { CorpusOption } from '../corpus/options';
import type { InvariantId } from '../invariants/invariants';
import { type KnownIssue, KnownIssues } from '../known-issues';

import cap from './regressions/CAP.json';
import gen from './regressions/GEN-OK.json';
import pad from './regressions/META-PAD.json';
import text from './regressions/RT-TEXT.json';

/**
 * Regression replay status.
 */
export enum RegressionStatus {
    Known = 'known',
    Fixed = 'fixed',
}

/**
 * Self-contained fuzz regression record.
 */
export interface RegressionCase {
    /**
     * Exact input text.
     */
    input: string;

    /**
     * Active option set.
     */
    options: CorpusOption;

    /**
     * Invariant identifier.
     */
    invariant: InvariantId;

    /**
     * Exact deterministic signature.
     */
    signature: string;

    /**
     * Issue behind the defect.
     */
    issue: KnownIssue;

    /**
     * Whether the defect is current or fixed.
     */
    status: RegressionStatus;

    /**
     * Semantic provenance.
     */
    origin: string;
}

/**
 * All committed replay records.
 */
export const REGRESSION_CASES = KnownIssues.checkRecords([
    ...text,
    ...gen,
    ...cap,
    ...pad,
]) as RegressionCase[];
