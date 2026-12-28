import { describe, expect, it } from 'vitest';

import { REGION_DOMAINS, REGION_MODIFIERS, REGION_SCRIPTLET_BODY } from '../../../src/errors/capacity-overflow-error';
import { MAX_DOMAIN_CAPACITY, MAX_MODIFIER_CAPACITY, MAX_SCRIPTLET_BODY_CAPACITY } from '../../../src/limits';
import { createParserContext, growCtxRegion } from '../../../src/structural/context';

describe('growCtxRegion', () => {
    it.each([
        ['modifiers', REGION_MODIFIERS, MAX_MODIFIER_CAPACITY, 'maxMods'],
        ['domains', REGION_DOMAINS, MAX_DOMAIN_CAPACITY, 'maxDomains'],
        ['scriptlet arguments', REGION_SCRIPTLET_BODY, MAX_SCRIPTLET_BODY_CAPACITY, 'maxScriptletBody'],
    ] as const)('gives the needed space for the %s up to the hard cap', (_, region, hardCap, key) => {
        const ctx = createParserContext(16);
        const initial = ctx[key];

        // The region doubles, so many small steps do not copy it every time
        expect(growCtxRegion(ctx, region, initial + 1)).toBe(true);
        expect(ctx[key]).toBe(initial * 2);

        expect(growCtxRegion(ctx, region, initial * 5)).toBe(true);
        expect(ctx[key]).toBe(initial * 5);

        expect(growCtxRegion(ctx, region, hardCap + 1)).toBe(false);
        expect(ctx[key]).toBe(initial * 5);

        expect(growCtxRegion(ctx, region, hardCap)).toBe(true);
        expect(ctx[key]).toBe(hardCap);
    });
});
