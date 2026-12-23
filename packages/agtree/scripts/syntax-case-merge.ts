/**
 * @file Compares and merges behavior cases with the same input.
 */

import type { Case, Facts } from '../test/cases/_schema';

import type { EdgeCase } from './syntax-matrix-types';

/**
 * Name of a dialect configuration with its own expectation.
 */
type DialectName = keyof NonNullable<Case['dialects']>;

/**
 * Serializes a value for a comparison that ignores the key order.
 *
 * @param value JSON value.
 *
 * @returns Canonical text.
 */
function canonical(value: unknown): string {
    return JSON.stringify(value, (_key, nested) => (nested && typeof nested === 'object' && !Array.isArray(nested)
        ? Object.fromEntries(Object.entries(nested).sort(([left], [right]) => (left < right ? -1 : 1)))
        : nested));
}

/**
 * Lists the expectations of an edge case that another case does not have.
 *
 * @param edge Edge case.
 * @param existing Case with the same input.
 *
 * @returns Names of the absent expectations.
 *
 * @throws If both cases state a different expectation for the same thing.
 */
export function absentExpectations(edge: EdgeCase, existing: Case): string[] {
    const absent: string[] = [];
    const compare = (name: string, wanted: unknown, present: unknown): void => {
        if (wanted === undefined) {
            return;
        }
        if (present === undefined) {
            absent.push(name);
        } else if (canonical(wanted) !== canonical(present)) {
            throw new Error(
                `${edge.id} and ${existing.id} expect a different ${name} for ${JSON.stringify(edge.input)}: `
                    + `${canonical(wanted)} and ${canonical(present)}`,
            );
        }
    };
    if (Boolean(edge.error) !== Boolean(existing.error)) {
        throw new Error(
            `${edge.id} and ${existing.id} disagree whether ${JSON.stringify(edge.input)} is valid`,
        );
    }
    for (const [fact, value] of Object.entries(edge.facts ?? {})) {
        compare(`facts.${fact}`, value, existing.facts?.[fact as keyof Facts]);
    }
    for (const [path, value] of Object.entries(edge.loc ?? {})) {
        compare(`loc.${path}`, value, existing.loc?.[path]);
    }
    for (const expectation of edge.validation ?? []) {
        const { kind, name, platform } = expectation;
        const others = (existing.validation ?? []).filter(
            (other) => other.kind === kind && other.name === name && other.platform === platform,
        );
        const contrary = others.find((other) => other.verdict !== expectation.verdict);
        compare(
            `validation.${kind}.${platform}`,
            expectation.verdict,
            contrary?.verdict ?? expectation.verdict,
        );
        // The same verdict with a message is an additional expectation.
        if (!others.some((other) => canonical(other) === canonical(expectation))) {
            absent.push(`validation ${canonical(expectation)}`);
        }
    }
    compare('error', edge.error, existing.error);
    compare('options', edge.options, existing.options);
    compare('conversion', edge.conversion, existing.conversion);
    for (const [dialect, expectation] of Object.entries(edge.dialects ?? {})) {
        compare(`dialects.${dialect}`, expectation, existing.dialects?.[dialect as DialectName]);
    }
    if (!edge.error) {
        // A case without a mode expects an exact round trip.
        compare('roundTrip', edge.roundTrip ?? 'exact', existing.roundTrip ?? 'exact');
        compare('roundTripOutput', edge.roundTripOutput, existing.roundTripOutput);
    }
    return absent;
}

/**
 * Checks that a hand-written case already states everything an edge case expects.
 *
 * @param edge Edge case.
 * @param seed Hand-written case with the same input.
 *
 * @throws If an expectation of the edge case would be lost.
 */
export function assertCoveredBySeed(edge: EdgeCase, seed: Case): void {
    const absent = absentExpectations(edge, seed);
    if (absent.length > 0) {
        throw new Error(`${edge.id}: add ${absent.join(', ')} to ${seed.id}, which has the same input`);
    }
}

/**
 * Adds the expectations of an edge case to the generated case with the same input.
 *
 * @param generated Generated case. It is modified in place.
 * @param edge Edge case.
 *
 * @throws If the cases contradict each other.
 */
export function mergeEdgeCase(generated: Case, edge: EdgeCase): void {
    const absent = absentExpectations(edge, generated);
    if (absent.includes('options')) {
        throw new Error(`${edge.id} needs parser options that ${generated.id} does not use`);
    }
    const validation = [
        ...(generated.validation ?? []),
        ...(edge.validation ?? []).filter((expectation) => absent.includes(`validation ${canonical(expectation)}`)),
    ];
    Object.assign(
        generated,
        { spec: [...new Set([...generated.spec, ...edge.spec])] },
        generated.facts ? { facts: { ...generated.facts, ...edge.facts } } : {},
        edge.loc ? { loc: { ...generated.loc, ...edge.loc } } : {},
        validation.length > 0 ? { validation } : {},
        edge.conversion ? { conversion: edge.conversion } : {},
        edge.dialects ? { dialects: { ...generated.dialects, ...edge.dialects } } : {},
    );
    for (const key of ['known', 'factsKnown', 'listKnown', 'roundTripKnown'] as const) {
        if (edge[key] && !generated[key]) {
            Object.assign(generated, { [key]: edge[key] });
        }
    }
}
