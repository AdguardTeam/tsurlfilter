import { expect } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { CosmeticRuleDataReader, NetworkRuleDataReader, RuleKind } from '../../../src/parser';
import { AllocationPath, expectAllocationBudget, reportPerformance } from '../baseline';
import { PERFORMANCE_DATASETS, performanceDatasetDigest, PerformanceFamily } from '../datasets';
import { measureAllocation } from '../measure-allocation';

let resultSink = 0;

/**
 * Parses one family through the structural cursor path.
 *
 * @param family Dataset family.
 */
function parseCursorFamily(family: PerformanceFamily): void {
    const parser = new RuleParserPipeline();
    for (const rule of PERFORMANCE_DATASETS[family]) {
        try {
            const structural = parser.parseStructural(rule);
            resultSink += structural.kind;
            if (structural.kind === RuleKind.Network) {
                const reader = new NetworkRuleDataReader(structural.ctx);
                resultSink += Number(reader.exception) + reader.modifierCount;
                for (let index = 0; index < reader.modifierCount; index += 1) {
                    resultSink += Number(reader.isModifierNegated(index));
                }
            } else if (structural.kind === RuleKind.Cosmetic) {
                const reader = new CosmeticRuleDataReader(structural.ctx);
                resultSink += Number(reader.exception) + reader.domainCount + reader.separatorKind;
                resultSink += Number(reader.hasModifiers) + Number(reader.isScriptlet);
            }
        } catch {
            resultSink += 1;
        }
    }
}

/**
 * Parses one family through the AST path.
 *
 * @param family Dataset family.
 */
function parseAstFamily(family: PerformanceFamily): void {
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
 * Measures one parser path and applies its baseline.
 *
 * @param path Parser path.
 */
export async function expectMixedFamilyAllocation(path: AllocationPath): Promise<void> {
    const family = PerformanceFamily.Mixed;
    const run = path === AllocationPath.Cursor ? parseCursorFamily : parseAstFamily;
    const measurement = await measureAllocation(() => run(family));
    reportPerformance({
        kind: 'allocation',
        family,
        path,
        rules: PERFORMANCE_DATASETS[family].length,
        digest: performanceDatasetDigest(family),
        bytes: measurement.bytes,
        stable: measurement.stable,
        samples: measurement.stable ? undefined : measurement.samples,
    });
    expect({ family, path, ...measurement }).toMatchObject({
        stable: true,
    });
    expect(resultSink).not.toBe(0);
    expectAllocationBudget(family, path, measurement.bytes);
}
