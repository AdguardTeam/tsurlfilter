import type { FilterList } from '../../src/nodes';
import { generateList, parseList } from '../helpers/parse';
import { InvariantChecker, InvariantId, type Violation } from '../invariants/invariants';

/**
 * Complete raw-list oracle outcome.
 */
export interface RawListResult {
    /**
     * Raw-source, walker, clone, and parser violations.
     */
    violations: Violation[];

    /**
     * Parsed list, or `null` when parsing threw.
     */
    list: FilterList | null;

    /**
     * Generated list text, or `null` when generation did not finish.
     */
    generated: string | null;

    /**
     * Parser or generator error text, or `null` when both finished.
     */
    error: string | null;
}

/**
 * Raw-source preservation and raw-list generation checks.
 */
export class RawListOracle {
    /**
     * Checks the Stage A raw-list contract for one source.
     *
     * @param source Complete filter-list source.
     *
     * @returns Raw-source, walker, clone, and parser violations.
     */
    public static check(source: string): Violation[] {
        return RawListOracle.evaluate(source).violations;
    }

    /**
     * Evaluates the Stage A raw-list contract and retains every outcome.
     *
     * @param source Complete filter-list source.
     *
     * @returns Violations and raw parser and generator results.
     */
    public static evaluate(source: string): RawListResult {
        let list: FilterList;
        try {
            list = parseList(source, { raws: true, locations: true });
        } catch (error) {
            return {
                violations: [
                    ...InvariantChecker.checkError(error, source),
                    InvariantChecker.violation(InvariantId.RawSource, 'FilterList', `parse throws ${String(error)}`),
                ],
                list: null,
                generated: null,
                error: String(error),
            };
        }
        const violations = [
            ...InvariantChecker.checkWalk(list),
            ...InvariantChecker.checkClone(list),
        ];
        const missing = list.children.filter((rule) => !Object.hasOwn(rule, 'raws')).length;
        if (missing > 0) {
            violations.push(InvariantChecker.violation(
                InvariantId.RawMissing,
                list.type,
                `${missing} nodes missing raw source`,
            ));
        }
        let generated: string | null = null;
        let errorText: string | null = null;
        try {
            generated = generateList(list);
            if (generated !== source) {
                violations.push(InvariantChecker.violation(
                    InvariantId.RawGeneration,
                    list.type,
                    `${JSON.stringify(source)} -> ${JSON.stringify(generated)}`,
                ));
            }
        } catch (error) {
            errorText = String(error);
            violations.push(InvariantChecker.violation(
                InvariantId.RawGeneration,
                list.type,
                `generation throws ${errorText}`,
            ));
        }
        return {
            violations,
            list,
            generated,
            error: errorText,
        };
    }
}
