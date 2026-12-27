import { describe, expect, it } from 'vitest';

import { DialectConfiguration } from '../../cases/_schema';
import { DialectSets } from '../../cases/dialects/_sets';

describe('dialect sets', () => {
    const result = { error: { code: 'DialectNotAccepted', at: '#$#' } } as const;

    it.each([
        [DialectConfiguration.AdGuard, DialectSets.WITHOUT_ADGUARD, DialectSets.withoutAdGuard(result)],
        [DialectConfiguration.Ubo, DialectSets.WITHOUT_UBO, DialectSets.withoutUbo(result)],
        [DialectConfiguration.Abp, DialectSets.WITHOUT_ABP, DialectSets.withoutAbp(result)],
    ])('contain every configuration without %s', (dialect, names, overrides) => {
        // The name of a configuration consists of its dialects: `adguard+ubo`.
        const expected = Object.values(DialectConfiguration)
            .filter((name) => name !== DialectConfiguration.Default && !name.split('+').includes(dialect));

        expect(names).toEqual(expected);
        expect(overrides).toEqual(Object.fromEntries(expected.map((name) => [name, result])));
    });
});
