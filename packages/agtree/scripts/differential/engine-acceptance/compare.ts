import {
    AcceptanceStatus,
    type AgTreeAcceptanceAdapter,
    AgTreeValidatorKind,
    type EngineAcceptanceAdapter,
    type EngineAcceptanceCase,
    EngineAcceptanceDriftDirection,
    type EngineAcceptanceDriftRow,
    EngineAcceptanceProduct,
} from './types';

/**
 * Acceptance-only comparison between current AGTree and the released engine.
 */
export class EngineAcceptanceComparison {
    /**
     * Compares every input for both products and both AGTree validator paths.
     *
     * @param cases Generated inputs.
     * @param agTree Current AGTree adapter.
     * @param engine Released-engine adapter.
     *
     * @returns Stable-sorted rows, one per differing verdict.
     */
    public static compare(
        cases: readonly EngineAcceptanceCase[],
        agTree: AgTreeAcceptanceAdapter,
        engine: EngineAcceptanceAdapter,
    ): EngineAcceptanceDriftRow[] {
        const rows: EngineAcceptanceDriftRow[] = [];
        for (const testCase of cases) {
            const engineVerdict = engine.accept(testCase.input);
            for (const product of Object.values(EngineAcceptanceProduct)) {
                const decisions = agTree.evaluate(testCase, product);
                for (const validator of Object.values(AgTreeValidatorKind)) {
                    const agTreeDataDecision = decisions[validator];
                    if (agTreeDataDecision.status === engineVerdict.status) {
                        continue;
                    }
                    rows.push({
                        modifier: testCase.modifier,
                        pairedWith: testCase.pairedWith,
                        input: testCase.input,
                        kind: testCase.kind,
                        product,
                        validator,
                        kbStatement: agTreeDataDecision.kbStatement,
                        agTreeDataDecision,
                        engineVerdict,
                        direction: engineVerdict.status === AcceptanceStatus.Accepted
                            ? EngineAcceptanceDriftDirection.EngineOnly
                            : EngineAcceptanceDriftDirection.AgTreeOnly,
                    });
                }
            }
        }
        return EngineAcceptanceComparison.sortRows(rows);
    }

    /**
     * Sorts register rows by their stable identity fields.
     *
     * @param rows Rows to sort.
     *
     * @returns A sorted copy without input mutation.
     */
    public static sortRows(rows: readonly EngineAcceptanceDriftRow[]): EngineAcceptanceDriftRow[] {
        return [...rows].sort((left, right) => {
            for (const key of ['modifier', 'input', 'product', 'validator'] as const) {
                const comparison = EngineAcceptanceComparison.compareText(left[key], right[key]);
                if (comparison !== 0) {
                    return comparison;
                }
            }
            return 0;
        });
    }

    /**
     * Compares text by code units without locale-dependent ordering.
     *
     * @param left First value.
     * @param right Second value.
     *
     * @returns Standard sort comparison result.
     */
    private static compareText(left: string, right: string): number {
        if (left === right) {
            return 0;
        }
        return left < right ? -1 : 1;
    }
}
