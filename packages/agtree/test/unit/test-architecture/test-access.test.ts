import { readFileSync } from 'node:fs';

import { parseConfigFileTextToJson } from 'typescript';
import { describe, expect, it } from 'vitest';

import { capacityOverrides, poison } from '../../../src/testing';

describe('test-only access scaffold', () => {
    it('poisons only the requested buffer range', () => {
        const buffer = new Int32Array(4);

        expect(poison(buffer, 0x5a, 1, 3)).toBe(buffer);
        expect([...buffer]).toEqual([0, 0x5a, 0x5a, 0]);
    });

    it('provides independent frozen minimal capacity overrides', () => {
        expect(capacityOverrides.minimal).toEqual({
            tokenCapacity: 1,
            itemCapacity: 1,
            secondaryCapacity: 1,
            grow: true,
        });
        expect(capacityOverrides.growthAtEveryPoint).toEqual(capacityOverrides.minimal);
        expect(capacityOverrides.growthAtEveryPoint).not.toBe(capacityOverrides.minimal);
        expect(Object.isFrozen(capacityOverrides.minimal)).toBe(true);
        expect(Object.isFrozen(capacityOverrides.growthAtEveryPoint)).toBe(true);
    });

    it('strips test-only declarations from the build', () => {
        const path = new URL('../../../tsconfig.build.json', import.meta.url);
        const source = readFileSync(path, 'utf8');
        const { config: tsconfig, error } = parseConfigFileTextToJson(path.pathname, source);

        expect(error).toBeUndefined();
        expect(tsconfig.compilerOptions.stripInternal).toBe(true);
        expect(tsconfig.exclude).toContain('src/testing/**');
    });
});
