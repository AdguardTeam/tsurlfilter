import {
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { CosmeticRuleDataReader, NetworkRuleDataReader, RuleKind } from '../../../src/parser';

import { readCosmeticCursorPaths, readNetworkCursorPaths } from './cursor-workloads';

/**
 * Creates a network reader for one rule.
 *
 * @param rule Rule source.
 *
 * @returns Structural reader.
 */
function networkReader(rule: string): NetworkRuleDataReader {
    const structural = new RuleParserPipeline().parseStructural(rule);
    expect(structural.kind).toBe(RuleKind.Network);
    return new NetworkRuleDataReader(structural.ctx);
}

/**
 * Creates a cosmetic reader for one rule.
 *
 * @param rule Rule source.
 *
 * @returns Structural reader.
 */
function cosmeticReader(rule: string): CosmeticRuleDataReader {
    const structural = new RuleParserPipeline().parseStructural(rule);
    expect(structural.kind).toBe(RuleKind.Cosmetic);
    return new CosmeticRuleDataReader(structural.ctx);
}

describe('cursor allocation workload coverage', () => {
    test('network reads include values and the missing-value branch', () => {
        const reader = networkReader('||example.com^$script,domain=example.com');
        const pattern = vi.spyOn(reader, 'getPattern');
        const name = vi.spyOn(reader, 'getModifierName');
        const value = vi.spyOn(reader, 'getModifierValue');

        readNetworkCursorPaths({ populated: reader });

        expect(pattern).toHaveBeenCalledTimes(1);
        expect(name).toHaveBeenCalledWith(0);
        expect(value).toHaveBeenCalledWith(1);
        expect(value).toHaveBeenCalledWith(0);
        expect(reader.getModifierValue(0)).toBeNull();
    });

    test('cosmetic reads include every method and early-return branch', () => {
        const readers = {
            scriptlet: cosmeticReader('example.com##+js(set-constant, a, 1)'),
            emptyDomains: cosmeticReader('##.banner'),
            nonScriptlet: cosmeticReader('example.com##.banner'),
            multiCall: cosmeticReader('example.com#$#foo a; bar b'),
        };
        const body = vi.spyOn(readers.scriptlet, 'getBody');
        const separator = vi.spyOn(readers.scriptlet, 'getSeparator');
        const scriptletDomains = vi.spyOn(readers.scriptlet, 'getDomains');
        const scriptletParams = vi.spyOn(readers.scriptlet, 'getScriptletParams');
        const emptyDomains = vi.spyOn(readers.emptyDomains, 'getDomains');
        const nonScriptlet = vi.spyOn(readers.nonScriptlet, 'getScriptletParams');
        const multiCall = vi.spyOn(readers.multiCall, 'getScriptletParams');

        readCosmeticCursorPaths(readers);

        expect(body).toHaveBeenCalledTimes(1);
        expect(separator).toHaveBeenCalledTimes(1);
        expect(scriptletDomains).toHaveBeenCalledTimes(1);
        expect(scriptletParams).toHaveBeenCalledTimes(1);
        expect(emptyDomains).toHaveBeenCalledTimes(1);
        expect(nonScriptlet).toHaveBeenCalledTimes(1);
        expect(multiCall).toHaveBeenCalledTimes(1);
        expect(readers.emptyDomains.getDomains()).toEqual([]);
        expect(readers.nonScriptlet.getScriptletParams()).toEqual([]);
        expect(readers.multiCall.getScriptletParams()).toEqual([]);
    });
});
