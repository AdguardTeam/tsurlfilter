import {
    CANONICAL_FIELDS,
    CanonicalField,
    type CanonicalRecord,
    canonicalRecordSchema,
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
     * Compares two canonical records without normalizing their values.
     *
     * @param left Reference record.
     * @param right Candidate record.
     *
     * @returns One comparison state per canonical field.
     */
    public static compare(left: CanonicalRecord, right: CanonicalRecord): ComparisonResult {
        const a = canonicalRecordSchema.parse(left);
        const b = canonicalRecordSchema.parse(right);
        const result = {} as ComparisonResult;
        const unclassifiedRejection = (a.cls === CanonicalSentinel.NotExposed && a.accepted === false)
            || (b.cls === CanonicalSentinel.NotExposed && b.accepted === false);

        if (unclassifiedRejection) {
            result.cls = CanonicalComparator.state(a.cls, b.cls);
            result.subtype = ComparisonState.NonComparable;
            result.accepted = CanonicalComparator.state(a.accepted, b.accepted);
            for (const field of CANONICAL_FIELDS.slice(3)) {
                result[field] = ComparisonState.InvalidForDialect;
            }
            return result;
        }

        result.cls = CanonicalComparator.state(a.cls, b.cls);
        if (result.cls === ComparisonState.Differ) {
            for (const field of CANONICAL_FIELDS.slice(1)) {
                result[field] = ComparisonState.NonComparable;
            }
            return result;
        }

        result.subtype = CanonicalComparator.state(a.subtype, b.subtype);
        result.accepted = CanonicalComparator.state(a.accepted, b.accepted);
        const subtypeDiffers = result.subtype === ComparisonState.Differ;
        const rejected = a.accepted === false || b.accepted === false;
        const unsupported = a.unsupported === true || b.unsupported === true;

        for (const field of CANONICAL_FIELDS.slice(3)) {
            if (subtypeDiffers) {
                result[field] = ComparisonState.NonComparable;
            } else if (a[field] === CanonicalSentinel.NotApplicable
                && b[field] === CanonicalSentinel.NotApplicable) {
                result[field] = ComparisonState.NotApplicable;
            } else if (rejected) {
                result[field] = ComparisonState.InvalidForDialect;
            } else if (unsupported) {
                result[field] = ComparisonState.Unsupported;
            } else {
                result[field] = CanonicalComparator.state(a[field], b[field], field);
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
