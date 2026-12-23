import { expect } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { measureOperations } from '../../setup/measure-operations';
import { expectWorkCountBudget, reportPerformance } from '../baseline';
import { PERFORMANCE_DATASETS, performanceDatasetDigest, type PerformanceFamily } from '../datasets';

let resultSink = 0;

/**
 * Parses one family through the AST path with a fresh pipeline.
 *
 * @param family Dataset family.
 */
function parseFamily(family: PerformanceFamily): void {
    const parser = new RuleParserPipeline();
    for (const rule of PERFORMANCE_DATASETS[family]) {
        try {
            resultSink += parser.parse(rule).type.length;
        } catch {
            resultSink += 1;
        }
    }
}

/**
 * Checks one exact family work count after ten identical runs.
 *
 * @param family Dataset family.
 */
export function expectFamilyWorkCount(family: PerformanceFamily): void {
    const counts = Array.from({ length: 10 }, () => measureOperations(
        () => parseFamily(family),
        false,
    ));
    const steps = counts[0];
    expect({ family, counts }).toMatchObject({
        counts: expect.toSatisfy((values: number[]) => new Set(values).size === 1),
    });
    expect(resultSink).not.toBe(0);
    expectWorkCountBudget(family, steps);
    reportPerformance({
        kind: 'work',
        family,
        rules: PERFORMANCE_DATASETS[family].length,
        digest: performanceDatasetDigest(family),
        steps,
    });
}
