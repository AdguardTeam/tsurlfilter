import { appendFileSync } from 'node:fs';

import { expect } from 'vitest';

import { PERFORMANCE_DATASETS, performanceDatasetDigest, type PerformanceFamily } from './datasets';
import rawBaselines from './perf-baselines.json';

/**
 * One exact work-count baseline.
 */
interface WorkCountBaseline {
    /**
     * Number of parsed rules.
     */
    rules: number;

    /**
     * SHA-256 digest of the selected rules.
     */
    digest: string;

    /**
     * Measured function entries and loop iterations.
     */
    steps: number;
}

/**
 * One exact allocation baseline.
 */
interface AllocationBaseline {
    /**
     * Number of parsed rules.
     */
    rules: number;

    /**
     * SHA-256 digest of the selected rules.
     */
    digest: string;

    /**
     * GC-free heap growth for the whole dataset.
     */
    bytes: number;
}

/**
 * Committed performance baseline file.
 */
interface PerformanceBaselines {
    /**
     * Schema identifier.
     */
    format: string;

    /**
     * Work counts keyed by family.
     */
    workCounts: Partial<Record<PerformanceFamily, WorkCountBaseline>>;

    /**
     * Allocation totals keyed by family and parser path.
     */
    allocations: Record<string, AllocationBaseline>;
}

/**
 * Parser paths with allocation baselines.
 */
export enum AllocationPath {
    Cursor = 'cursor',
    Ast = 'ast',
}

/**
 * Whether to print measurements without comparing them with the baselines.
 */
export const PERFORMANCE_REPORT_ONLY = process.env.AGTREE_PERF_REPORT === '1';

const baselines = rawBaselines as PerformanceBaselines;

/**
 * Prints one machine-readable measurement in report mode.
 *
 * @param report Measurement data.
 */
export function reportPerformance(report: Record<string, unknown>): void {
    if (!PERFORMANCE_REPORT_ONLY) {
        return;
    }
    const line = `${JSON.stringify(report)}\n`;
    const outputFile = process.env.AGTREE_PERF_REPORT_FILE;
    if (outputFile) {
        appendFileSync(outputFile, line, 'utf8');
    } else {
        // eslint-disable-next-line no-console
        console.error(line.trimEnd());
    }
}

/**
 * Checks a work count against its exact baseline and +2% budget.
 *
 * @param family Measured family.
 * @param steps Measured operation count.
 */
export function expectWorkCountBudget(family: PerformanceFamily, steps: number): void {
    const baseline = baselines.workCounts[family];
    if (PERFORMANCE_REPORT_ONLY) {
        return;
    }
    expect(baseline, `Missing work-count baseline for ${family}`).toBeDefined();
    expect({
        family,
        rules: PERFORMANCE_DATASETS[family].length,
        digest: performanceDatasetDigest(family),
    }).toEqual({
        family,
        rules: baseline!.rules,
        digest: baseline!.digest,
    });
    expect({
        family,
        baseline: baseline!.steps,
        actual: steps,
        limit: Math.ceil(baseline!.steps * 1.02),
    }).toMatchObject({
        actual: expect.toSatisfy((actual: number) => actual <= Math.ceil(baseline!.steps * 1.02)),
    });
}

/**
 * Checks an allocation total against its exact baseline and +5% budget.
 *
 * @param family Measured family.
 * @param path Parser path.
 * @param bytes Measured GC-free heap growth.
 */
export function expectAllocationBudget(family: PerformanceFamily, path: AllocationPath, bytes: number): void {
    if (PERFORMANCE_REPORT_ONLY) {
        return;
    }
    const key = `${path}:${family}`;
    const baseline = baselines.allocations[key];
    expect(baseline, `Missing allocation baseline for ${key}`).toBeDefined();
    expect({
        family,
        path,
        rules: PERFORMANCE_DATASETS[family].length,
        digest: performanceDatasetDigest(family),
    }).toEqual({
        family,
        path,
        rules: baseline!.rules,
        digest: baseline!.digest,
    });
    expect({
        family,
        path,
        baseline: baseline!.bytes,
        actual: bytes,
        limit: Math.ceil(baseline!.bytes * 1.05),
    }).toMatchObject({
        actual: expect.toSatisfy((actual: number) => actual <= Math.ceil(baseline!.bytes * 1.05)),
    });
}
