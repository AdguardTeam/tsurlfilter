/**
 * @file Tests for the single rule parser pipeline shared by all tsurlfilter
 * rule entry points (T-040(b), F-012, A08-C07).
 */

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CosmeticEngine } from '../../src/engine/cosmetic-engine/cosmetic-engine';
import { Engine } from '../../src/engine/engine';
import { NetworkEngine } from '../../src/engine/network-engine';
import { CosmeticRule } from '../../src/rules/cosmetic-rule';
import { HostRule } from '../../src/rules/host-rule';
import { NetworkRule } from '../../src/rules/network-rule';
import { RuleFactory } from '../../src/rules/rule-factory';
import { sharedRuleParser } from '../../src/rules/shared-parser';

/**
 * Builds a network rule with `count` domains, close to the token cap.
 *
 * @param count Number of domains.
 *
 * @returns Rule text.
 */
const capRule = (count: number): string => `||example.org^$domain=${Array.from(
    { length: count },
    (_, i) => `d${i}.com`,
).join('|')}`;

/**
 * Token buffer capacity of the shared pipeline.
 *
 * @returns Capacity in tokens.
 */
const tokenCapacity = (): number => (sharedRuleParser as unknown as {
    tokenizer: { types: Uint8Array };
}).tokenizer.types.length;

/**
 * Source string currently retained by the shared pipeline.
 *
 * @returns Retained source.
 */
const retainedSource = (): string => (sharedRuleParser as unknown as {
    ctx: { source: string };
}).ctx.source;

describe('shared rule parser pipeline', () => {
    it('backs every rule entry point', () => {
        // Four separate pipelines each retained the peak buffers of the
        // largest rule they parsed; one instance retains one peak.
        expect((RuleFactory as unknown as { PARSER: unknown }).PARSER).toBe(sharedRuleParser);
        expect((NetworkRule as unknown as { PARSER: unknown }).PARSER).toBe(sharedRuleParser);
        expect((CosmeticRule as unknown as { PARSER: unknown }).PARSER).toBe(sharedRuleParser);
        expect((HostRule as unknown as { PARSER: unknown }).PARSER).toBe(sharedRuleParser);
    });

    it.each([
        { createAsync: false },
        { createAsync: true },
    ])('Engine construction releases buffers it uses (async: $createAsync)', async ({ createAsync }) => {
        const initialCapacity = tokenCapacity();
        const domains = Array.from({ length: 5000 }, (_, i) => `~domain${i}.example`).join(',');
        const source = `${domains}##.advert`;

        const engine = createAsync
            ? await Engine.createAsync({ filters: [{ id: 1, content: source }] })
            : Engine.createSync({ filters: [{ id: 1, content: source }] });

        expect(engine.getRulesCount()).toBe(1);
        expect(tokenCapacity()).toBe(initialCapacity);
        expect(retainedSource()).toBe('');
    });

    it('async failure cleanup waits for the other engine builder', async () => {
        const initialCapacity = tokenCapacity();
        let releaseSibling!: () => void;
        const siblingGate = new Promise<void>((resolve) => { releaseSibling = resolve; });
        const siblingDone = (async () => {
            await siblingGate;
            RuleFactory.createRule(capRule(52_000), 1);
        })();

        vi.spyOn(NetworkEngine, 'createAsync').mockRejectedValue(new Error('network engine failed'));
        vi.spyOn(CosmeticEngine, 'createAsync').mockImplementation(async () => {
            await siblingDone;
            return undefined as unknown as CosmeticEngine;
        });

        try {
            const creation = Engine.createAsync({ filters: [] });
            const rejection = expect(creation).rejects.toThrow('network engine failed');

            // Let the rejecting builder reach the cleanup before the sibling
            // parses. The cleanup must still wait for `siblingDone`.
            await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
            releaseSibling();
            await siblingDone;
            await rejection;

            expect(tokenCapacity()).toBe(initialCapacity);
            expect(retainedSource()).toBe('');
        } finally {
            releaseSibling();
            vi.restoreAllMocks();
            sharedRuleParser.reset();
        }
    });

    it('Engine creation releases the buffers grown by a large rule', () => {
        const initialCapacity = tokenCapacity();

        expect(RuleFactory.createRule(capRule(52_000), 1)).toBeInstanceOf(NetworkRule);
        expect(tokenCapacity()).toBeGreaterThan(initialCapacity);
        expect(retainedSource().length).toBeGreaterThan(0);

        const engine = Engine.createSync({ filters: [{ id: 1, content: '||ads.example^\n' }] });

        expect(engine.getRulesCount()).toBe(1);
        expect(tokenCapacity()).toBe(initialCapacity);
        expect(retainedSource()).toBe('');
    });
});
