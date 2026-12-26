import { describe, expect, it } from 'vitest';

import { BudgetState, BUNDLE_SCENARIOS, SPECIALIZED_PARSERS } from './bundle-scenarios';
import { CONTRACT_FILES, ContractEntry, ROOT_SLICES } from './contract-entries';
import { ContractModel } from './contract-model';

/**
 * Returns the values that an entry exports.
 *
 * @param entry Export path of the entry.
 *
 * @returns Names.
 */
function getValues(entry: ContractEntry): string[] {
    const file = CONTRACT_FILES[entry];
    if (!file) {
        return [...ROOT_SLICES[entry] ?? []];
    }
    return [...ContractModel.load().getExports(file)].filter(([, { isValue }]) => isValue).map(([name]) => name);
}

describe('bundle scenarios', () => {
    it('have unique names', () => {
        expect(new Set(BUNDLE_SCENARIOS.map(({ name }) => name)).size).toBe(BUNDLE_SCENARIOS.length);
    });

    it.each(BUNDLE_SCENARIOS)('$name imports existing names', ({ imports }) => {
        const missing = Object.entries(imports).flatMap(([entry, names]) => {
            const values = getValues(entry as ContractEntry);
            return (names ?? []).filter((name) => !values.includes(name));
        });

        expect(Object.keys(imports)).not.toHaveLength(0);
        expect(missing).toEqual([]);
    });

    it.each(BUNDLE_SCENARIOS)('$name has numbers only for a limit', ({ budget }) => {
        const hasNumbers = budget.rollup !== null || budget.esbuild !== null;

        expect(hasNumbers).toBe([BudgetState.Fixed, BudgetState.Provisional].includes(budget.state));
    });

    it('know every specialized parser of the root entry', () => {
        const general = ['parseConversionSourceMap', 'parseFilterList', 'parseRule'];
        const parsers = getValues(ContractEntry.Root).filter((name) => /^parse[A-Z]/.test(name));

        expect(parsers.filter((name) => !general.includes(name)).sort()).toEqual([...SPECIALIZED_PARSERS]);
    });

    it('bundle every value of the CSS entry alone', () => {
        const alone = BUNDLE_SCENARIOS.flatMap(({ imports }) => (
            Object.keys(imports).length === 1 ? imports[ContractEntry.Css] ?? [] : []
        ));

        expect([...alone].sort()).toEqual(getValues(ContractEntry.Css).sort());
    });
});
