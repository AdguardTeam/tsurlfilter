import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import XRegExp from 'xregexp';

import { KNOWN_VALIDATORS } from '../../src/compatibility-tables/schemas';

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

        const patterns = vi.mocked(XRegExp).mock.calls.map(([pattern]) => pattern);

        expect(patterns.length).toBeGreaterThan(0);
        expect(patterns.filter((pattern) => typeof pattern === 'string' && KNOWN_VALIDATORS.has(pattern)))
            .toEqual([]);
    });
});
