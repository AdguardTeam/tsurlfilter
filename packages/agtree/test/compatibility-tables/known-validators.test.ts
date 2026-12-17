import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import XRegExp from 'xregexp';

import { KNOWN_VALIDATORS, modifierDataSchema } from '../../src/compatibility-tables/schemas';
import { CUSTOM_VALUE_FORMAT_MAP } from '../../src/validator/value';

vi.mock('xregexp', { spy: true });

describe('Modifiers compatibility table data loader', () => {
    it('does not compile known validator names as regular expressions', async () => {
        // Imported dynamically so the loader runs after the mock history is cleared for this test
        const { modifiersCompatibilityTableData } = await import(
            '../../src/compatibility-tables/compatibility-table-data'
        );

        const valueFormats = modifiersCompatibilityTableData.shared
            .flatMap((row) => row.shared)
            .map((record) => record.valueFormat);

        expect(valueFormats).toContain('pipe_separated_domains');
        expect(valueFormats).toContain('referrerpolicy_value');

        const patterns = vi.mocked(XRegExp).mock.calls.map(([pattern]) => pattern);

        expect(patterns.length).toBeGreaterThan(0);
        expect(patterns).not.toContain('referrerpolicy_value');
        expect(patterns.filter((pattern) => typeof pattern === 'string' && KNOWN_VALIDATORS.has(pattern)))
            .toEqual([]);
    });

    it('lists every custom value format validator as a known validator', () => {
        expect(Object.keys(CUSTOM_VALUE_FORMAT_MAP).filter((name) => !KNOWN_VALIDATORS.has(name)))
            .toEqual([]);
    });
});

describe('Modifier data schema', () => {
    it('rejects value_format_flags for the referrerpolicy_value validator', () => {
        const result = modifierDataSchema.safeParse({
            name: 'referrerpolicy',
            assignable: true,
            value_format: 'referrerpolicy_value',
            value_format_flags: 'i',
        });

        expect(result.success).toBe(false);
        expect(result.error?.issues.map(({ message }) => message))
            .toContain('value_format_flags are not allowed for known validators');
    });
});
