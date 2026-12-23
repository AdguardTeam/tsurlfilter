import {
    beforeAll,
    describe,
    expect,
    test,
} from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { CosmeticRuleDataReader, NetworkRuleDataReader } from '../../../src/parser';
import { reportPerformance } from '../baseline';
import { type AllocationMeasurement, measureAllocation } from '../measure-allocation';

import { readCosmeticCursorPaths, readNetworkCursorPaths } from './cursor-workloads';

let resultSink = 0;

/**
 * Creates a reader with an independent parser context.
 *
 * @param rule Cosmetic rule source.
 *
 * @returns Reader that remains valid beside the other cases.
 */
function createCosmeticReader(rule: string): CosmeticRuleDataReader {
    return new CosmeticRuleDataReader(new RuleParserPipeline().parseStructural(rule).ctx);
}

describe('cursor read-path allocation', () => {
    let network: AllocationMeasurement;
    let cosmetic: AllocationMeasurement;

    beforeAll(async () => {
        const networkParser = new RuleParserPipeline();
        const networkStructural = networkParser.parseStructural('||example.com^$script,domain=example.com');
        const networkReader = new NetworkRuleDataReader(networkStructural.ctx);
        network = await measureAllocation(() => {
            for (let index = 0; index < 10_000; index += 1) {
                resultSink += readNetworkCursorPaths({ populated: networkReader });
            }
        });

        const cosmeticReaders = {
            scriptlet: createCosmeticReader('example.com##+js(set-constant, a, 1)'),
            emptyDomains: createCosmeticReader('##.banner'),
            nonScriptlet: createCosmeticReader('example.com##.banner'),
            multiCall: createCosmeticReader('example.com#$#foo a; bar b'),
        };
        cosmetic = await measureAllocation(() => {
            for (let index = 0; index < 10_000; index += 1) {
                resultSink += readCosmeticCursorPaths(cosmeticReaders);
            }
        });
        reportPerformance({ kind: 'cursor-read', path: 'network', ...network });
        reportPerformance({ kind: 'cursor-read', path: 'cosmetic', ...cosmetic });
    });

    test('network read samples are identical in 10 runs', () => {
        expect(network).toMatchObject({ stable: true });
    });

    test('cosmetic read samples are identical in 10 runs', () => {
        expect(cosmetic).toMatchObject({ stable: true });
    });

    test.fails('[cursor-allocations] network cursor reads allocate no bytes — remove known if this passes', () => {
        expect(network.bytes).toBe(0);
    });

    test.fails('[cursor-allocations] cosmetic cursor reads allocate no bytes — remove known if this passes', () => {
        expect(cosmetic.bytes).toBe(0);
    });

    test('the read results are observable', () => {
        expect(resultSink).not.toBe(0);
    });
});
