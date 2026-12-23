import {
    CANONICAL_FIELDS,
    CanonicalField,
    type CanonicalRecord,
    CanonicalSentinel,
} from './canon';

/**
 * State of one compared canonical field.
 */
export enum ComparisonState {
    Match = 'match',
    Differ = 'differ',
    NotExposed = 'not-exposed',
    NotApplicable = 'not-applicable',
    Unsupported = 'unsupported',
    InvalidForDialect = 'invalid-for-dialect',
    NonComparable = 'non-comparable',
}

/**
 * Comparison states keyed by canonical field.
 */
export type ComparisonResult = Record<CanonicalField, ComparisonState>;

/**
 * Field comparison and precedence rules.
 */
export class CanonicalComparator {
    /**
     * Validates that a comparison contains one known state for every canonical field.
     *
     * @param comparison Comparison result to validate.
     *
     * @throws Error when the comparison is truncated or contains an unknown state.
     */
    public static validateComparison(comparison: ComparisonResult): void {
        if (!comparison || typeof comparison !== 'object' || Array.isArray(comparison)) {
            throw new Error('Invalid comparison: expected every canonical field');
        }
        const states = new Set<string>(Object.values(ComparisonState));
        for (const field of CANONICAL_FIELDS) {
            if (!Object.hasOwn(comparison, field)) {
                throw new Error(`Invalid comparison: missing canonical field ${field}`);
            }
            if (!states.has(comparison[field])) {
                throw new Error(`Unknown comparison state for canonical field ${field}: ${comparison[field]}`);
            }
        }
    }

    /**
     * Compares two canonical records without normalizing their values.
     *
     * @param left Reference record.
     * @param right Candidate record.
     *
     * @returns One comparison state per canonical field.
     */
    public static compare(left: CanonicalRecord, right: CanonicalRecord): ComparisonResult {
        const result = {} as ComparisonResult;
        const unclassifiedRejection = (left.cls === CanonicalSentinel.NotExposed && left.accepted === false)
            || (right.cls === CanonicalSentinel.NotExposed && right.accepted === false);

        if (unclassifiedRejection) {
            result.cls = CanonicalComparator.state(left.cls, right.cls);
            result.subtype = ComparisonState.NonComparable;
            result.accepted = CanonicalComparator.state(left.accepted, right.accepted);
            for (const field of CANONICAL_FIELDS.slice(3)) {
                result[field] = ComparisonState.InvalidForDialect;
            }
            return result;
        }

        result.cls = CanonicalComparator.state(left.cls, right.cls);
        if (result.cls === ComparisonState.Differ) {
            for (const field of CANONICAL_FIELDS.slice(1)) {
                result[field] = ComparisonState.NonComparable;
            }
            return result;
        }

        result.subtype = CanonicalComparator.state(left.subtype, right.subtype);
        result.accepted = CanonicalComparator.state(left.accepted, right.accepted);
        const subtypeDiffers = result.subtype === ComparisonState.Differ;
        const rejected = left.accepted === false || right.accepted === false;
        const unsupported = left.unsupported === true || right.unsupported === true;

        for (const field of CANONICAL_FIELDS.slice(3)) {
            if (subtypeDiffers) {
                result[field] = ComparisonState.NonComparable;
            } else if (left[field] === CanonicalSentinel.NotApplicable
                && right[field] === CanonicalSentinel.NotApplicable) {
                result[field] = ComparisonState.NotApplicable;
            } else if (rejected) {
                result[field] = ComparisonState.InvalidForDialect;
            } else if (unsupported) {
                result[field] = ComparisonState.Unsupported;
            } else {
                result[field] = CanonicalComparator.state(left[field], right[field], field);
            }
        }
        return result;
    }

    /**
     * Gets the state of one value pair.
     *
     * @param left Reference value.
     * @param right Candidate value.
     * @param field Compared field.
     *
     * @returns Comparison state.
     */
    private static state(left: unknown, right: unknown, field?: CanonicalField): ComparisonState {
        if (left === CanonicalSentinel.NotExposed || right === CanonicalSentinel.NotExposed) {
            return ComparisonState.NotExposed;
        }
        if (left === CanonicalSentinel.NotApplicable && right === CanonicalSentinel.NotApplicable) {
            return ComparisonState.NotApplicable;
        }
        return CanonicalComparator.equal(left, right, field)
            ? ComparisonState.Match
            : ComparisonState.Differ;
    }

    /**
     * Compares JSON-like values and applies the sole built-in null-slot equivalence.
     *
     * @param left Reference value.
     * @param right Candidate value.
     * @param field Compared field.
     *
     * @returns Whether the values are equal.
     */
    private static equal(left: unknown, right: unknown, field?: CanonicalField): boolean {
        if (field === CanonicalField.ScrArgs
            && ((left === null && right === '') || (left === '' && right === null))) {
            return true;
        }
        if (Array.isArray(left) && Array.isArray(right)) {
            return left.length === right.length
                && left.every((value, index) => CanonicalComparator.equal(value, right[index], field));
        }
        if (left && right && typeof left === 'object' && typeof right === 'object') {
            const a = left as Record<string, unknown>;
            const b = right as Record<string, unknown>;
            const aKeys = Object.keys(a).sort();
            const bKeys = Object.keys(b).sort();
            return CanonicalComparator.equal(aKeys, bKeys)
                && aKeys.every((key) => CanonicalComparator.equal(a[key], b[key]));
        }
        return left === right;
    }
}

/**
 * Compares two canonical records.
 *
 * @param left Reference record.
 * @param right Candidate record.
 *
 * @returns One comparison state per canonical field.
 */
export const compare = (left: CanonicalRecord, right: CanonicalRecord): ComparisonResult => (
    CanonicalComparator.compare(left, right)
);
