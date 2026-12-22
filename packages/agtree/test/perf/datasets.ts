import { createHash } from 'node:crypto';

import agBase from '../fixtures/ag-base.txt?raw';
import uboFilters from '../fixtures/ubo-filters.txt?raw';

/**
 * Families with an exact work-count baseline.
 */
export enum PerformanceFamily {
    NetworkPlain = 'network-plain',
    NetworkModifiers = 'network-modifiers',
    ElementHiding = 'element-hiding',
    Scriptlets = 'scriptlets',
    Comments = 'comments',
    Mixed = 'mixed',
}

/**
 * Number of rules in every interim family dataset.
 */
export const PERFORMANCE_DATASET_SIZE = 10_000;

const SOURCE_LINES = `${agBase}\n${uboFilters}`.split(/\r?\n/).filter((line) => line.length > 0);

/**
 * Selects a family using only its source text.
 *
 * @param line Filter rule source.
 *
 * @returns Family name, or null for another rule category.
 */
function classify(line: string): PerformanceFamily | null {
    if (line.startsWith('!')) {
        return PerformanceFamily.Comments;
    }
    if (line.includes('#%#//scriptlet') || line.includes('##+js(')) {
        return PerformanceFamily.Scriptlets;
    }
    if (['##', '#@#', '#?#', '#@?#'].some((separator) => line.includes(separator))) {
        return PerformanceFamily.ElementHiding;
    }
    if (line.startsWith('||') || line.startsWith('@@||')) {
        return line.includes('$') ? PerformanceFamily.NetworkModifiers : PerformanceFamily.NetworkPlain;
    }
    return null;
}

/**
 * Selects an evenly spaced deterministic sample and repeats small families.
 *
 * @param family Family to select.
 *
 * @returns Exactly 10,000 rules.
 */
function selectFamily(family: PerformanceFamily): readonly string[] {
    const candidates = SOURCE_LINES.filter((line) => classify(line) === family);
    if (candidates.length === 0) {
        throw new Error(`No performance rules found for ${family}`);
    }
    return Array.from({ length: PERFORMANCE_DATASET_SIZE }, (_, index) => {
        if (candidates.length < PERFORMANCE_DATASET_SIZE) {
            return candidates[index % candidates.length];
        }
        return candidates[Math.floor((index * candidates.length) / PERFORMANCE_DATASET_SIZE)];
    });
}

const FAMILY_DATASETS = {
    [PerformanceFamily.NetworkPlain]: selectFamily(PerformanceFamily.NetworkPlain),
    [PerformanceFamily.NetworkModifiers]: selectFamily(PerformanceFamily.NetworkModifiers),
    [PerformanceFamily.ElementHiding]: selectFamily(PerformanceFamily.ElementHiding),
    [PerformanceFamily.Scriptlets]: selectFamily(PerformanceFamily.Scriptlets),
    [PerformanceFamily.Comments]: selectFamily(PerformanceFamily.Comments),
} as const;

/**
 * Families with an exact work-count baseline.
 */
export const WORK_COUNT_FAMILIES = Object.freeze([
    PerformanceFamily.NetworkPlain,
    PerformanceFamily.NetworkModifiers,
    PerformanceFamily.ElementHiding,
    PerformanceFamily.Scriptlets,
    PerformanceFamily.Comments,
] as const);

const MIXED_SOURCES = WORK_COUNT_FAMILIES.map((family) => FAMILY_DATASETS[family]);

/**
 * Frozen interim datasets derived from the committed fixtures.
 * The mixed dataset contains 2,000 rules from every work-count family.
 * The benchmark datasets of the comparison tools will replace them.
 */
export const PERFORMANCE_DATASETS: Readonly<Record<PerformanceFamily, readonly string[]>> = Object.freeze({
    ...FAMILY_DATASETS,
    [PerformanceFamily.Mixed]: Array.from({ length: PERFORMANCE_DATASET_SIZE }, (_, index) => {
        const familyIndex = index % WORK_COUNT_FAMILIES.length;
        const ruleIndex = Math.floor(index / WORK_COUNT_FAMILIES.length);
        return MIXED_SOURCES[familyIndex][ruleIndex];
    }),
});

/**
 * Hashes one dataset to detect fixture changes.
 *
 * @param family Dataset family.
 *
 * @returns SHA-256 digest of the selected rules.
 */
export function performanceDatasetDigest(family: PerformanceFamily): string {
    return createHash('sha256').update(PERFORMANCE_DATASETS[family].join('\n')).digest('hex');
}
