import type { InvariantId, Violation } from '../invariants/invariants';

/**
 * Serializable parser error data.
 */
export interface SafetyError {
    /**
     * Error class name.
     */
    name: string;

    /**
     * Error message.
     */
    message: string;

    /**
     * Syntax-error range, or `null` for other errors.
     */
    range: number[] | null;
}

/**
 * Error fields supplied by parser outcome captures.
 */
export interface SafetyErrorSource {
    /**
     * Error class name, or `null` for acceptance.
     */
    error: string | null;

    /**
     * Error message, or `null` for acceptance.
     */
    message: string | null;

    /**
     * Syntax-error range, or `null`.
     */
    range: number[] | null;
}

/**
 * Serializable violation data used in per-input reports.
 */
export interface SafetyViolation {
    /**
     * Stable invariant identifier.
     */
    invariant: InvariantId;

    /**
     * Parsed node type or rejection marker.
     */
    type: string;

    /**
     * Complete diagnostic detail.
     */
    detail: string;

    /**
     * Stable normalized signature.
     */
    signature: string;
}

/**
 * Complete result of all public oracles for one input.
 */
export interface SafetyCaseOutcome {
    /**
     * Stable input identifier.
     */
    id: string;

    /**
     * Main parser verdict.
     */
    accepted: boolean;

    /**
     * Main AST, or `null` for rejection.
     */
    ast: unknown;

    /**
     * Serializable main parser error, or `null` for acceptance.
     */
    error: SafetyError | null;

    /**
     * Generated main text, or `null` when generation did not finish.
     */
    generated: string | null;

    /**
     * Behavior facts, or `null` when unavailable.
     */
    facts: unknown;

    /**
     * All invariant violations found for the input.
     */
    violations: SafetyViolation[];

    /**
     * Additional parser and generator outcomes.
     */
    auxiliary: unknown;
}

/**
 * Receives one complete per-input outcome.
 *
 * @param outcome Complete oracle outcome.
 *
 * @returns Nothing.
 */
export type SafetyCaseObserver = (outcome: SafetyCaseOutcome) => void;

/**
 * Converts captured parser errors to serializable data.
 *
 * @param outcome Captured error fields.
 *
 * @returns Serializable error data, or `null` for acceptance.
 */
export function safetyError(outcome: SafetyErrorSource): SafetyError | null {
    if (outcome.error === null) {
        return null;
    }
    return {
        name: outcome.error,
        message: outcome.message ?? '',
        range: outcome.range,
    };
}

/**
 * Removes runtime-only fields from violation records.
 *
 * @param violations Found violations.
 *
 * @returns Serializable violation records.
 */
export function safetyViolations(violations: Violation[]): SafetyViolation[] {
    return violations.map((violation) => ({
        invariant: violation.invariant,
        type: violation.type,
        detail: violation.detail,
        signature: violation.signature,
    }));
}
