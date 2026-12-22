import { isDeepStrictEqual } from 'node:util';

import { AdapterAspect } from './adapter';
import {
    CanonicalField,
    type CanonicalModifier,
    type CanonicalRecord,
    CanonicalSentinel,
} from './canon';
import { ReferenceKind } from './explainers';

/**
 * Exposure tags used by generic value signatures.
 */
enum SignatureValueTag {
    NotApplicable = 'NA',
    NotExposed = 'NE',
    Value = 'value',
}

/**
 * Direction-aware cluster signatures.
 */
export class DifferenceSignature {
    /**
     * Creates one signature that covers every differing field.
     *
     * The first field gives the plain field signature. Each further field adds its name and its own signature.
     *
     * @param fields Differing canonical fields in comparison order.
     * @param left Reference record.
     * @param right Candidate record.
     * @param reference Reference implementation for confidentiality handling.
     *
     * @returns Deterministic direction-aware signature.
     */
    public static forFields(
        fields: readonly CanonicalField[],
        left: CanonicalRecord,
        right: CanonicalRecord,
        reference?: ReferenceKind,
    ): string {
        return fields.map((field, index) => {
            const signature = DifferenceSignature.forField(field, left, right, reference);
            return index === 0 ? signature : `${field}: ${signature}`;
        }).join('; ');
    }

    /**
     * Creates the signature for one differing field.
     *
     * @param field Differing canonical field.
     * @param left Reference record.
     * @param right Candidate record.
     * @param reference Reference implementation for confidentiality handling.
     *
     * @returns Deterministic direction-aware signature.
     */
    public static forField(
        field: CanonicalField,
        left: CanonicalRecord,
        right: CanonicalRecord,
        reference?: ReferenceKind,
    ): string {
        switch (field) {
            case CanonicalField.Cls:
            case CanonicalField.Subtype:
                return `${left[field]}->${right[field]}`;
            case CanonicalField.Accepted:
                if (reference === ReferenceKind.CoreLibs) {
                    return left.accepted
                        ? 'candidate-rejects: diagnostic'
                        : `reference-rejects(diagnostic${left.unsupported ? ',unsupported' : ''})`;
                }
                return left.accepted
                    ? `candidate-rejects: ${DifferenceSignature.error(right.error)}`
                    : `reference-rejects(err=${DifferenceSignature.referenceError(left.error)}${
                        left.unsupported ? ',unsupported' : ''
                    })`;
            case CanonicalField.NetModifiers: {
                const a = left[CanonicalField.NetModifiers];
                const b = right[CanonicalField.NetModifiers];
                if (Array.isArray(a) && Array.isArray(b)) {
                    return DifferenceSignature.modifiers(a, b);
                }
                return DifferenceSignature.value(field, a, b);
            }
            default:
                return DifferenceSignature.value(field, left[field], right[field]);
        }
    }

    /**
     * Creates a deterministic signature for one non-canonical released aspect.
     *
     * @param aspect Aspect name, such as `verdict` or `conversion`.
     * @param left Reference aspect value.
     * @param right Candidate aspect value.
     *
     * @returns Direction-aware aspect signature.
     */
    public static forAspect(aspect: AdapterAspect, left: unknown, right: unknown): string {
        switch (aspect) {
            case AdapterAspect.Verdict:
            case AdapterAspect.Type:
            case AdapterAspect.Syntax:
                return `${DifferenceSignature.label(left)}->${DifferenceSignature.label(right)}`;
            case AdapterAspect.Facts:
            case AdapterAspect.Text:
                return DifferenceSignature.diff(left, right);
            case AdapterAspect.Conversion:
                return DifferenceSignature.conversion(left, right);
            case AdapterAspect.Canonical:
                throw new Error('Canonical aspect requires a canonical field signature');
            default:
                throw new Error(`Unknown comparison aspect: ${String(aspect)}`);
        }
    }

    /**
     * Computes character-level LCS hunks and collapses them to shapes.
     *
     * @param left Reference value.
     * @param right Candidate value.
     *
     * @returns Sorted insertion and deletion shapes.
     */
    public static diff(left: unknown, right: unknown): string {
        const x = typeof left === 'string' ? left : DifferenceSignature.serialize(left);
        const y = typeof right === 'string' ? right : DifferenceSignature.serialize(right);
        let prefix = 0;
        while (prefix < x.length && prefix < y.length && x[prefix] === y[prefix]) {
            prefix += 1;
        }
        let suffix = 0;
        while (suffix < x.length - prefix
            && suffix < y.length - prefix
            && x[x.length - 1 - suffix] === y[y.length - 1 - suffix]) {
            suffix += 1;
        }
        const xs = x.slice(prefix, x.length - suffix);
        const ys = y.slice(prefix, y.length - suffix);
        if (xs.length * ys.length > 4e6 || xs.length === 0 || ys.length === 0) {
            return `-${DifferenceSignature.shape(xs)}+${DifferenceSignature.shape(ys)}`;
        }
        const n = xs.length;
        const m = ys.length;
        const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
        for (let p = n - 1; p >= 0; p -= 1) {
            for (let q = m - 1; q >= 0; q -= 1) {
                dp[p][q] = xs[p] === ys[q]
                    ? dp[p + 1][q + 1] + 1
                    : Math.max(dp[p + 1][q], dp[p][q + 1]);
            }
        }
        const hunks = new Set<string>();
        let p = 0;
        let q = 0;
        let deleted = '';
        let added = '';
        const flush = (): void => {
            if (deleted || added) {
                hunks.add(`-${DifferenceSignature.shape(deleted)}+${DifferenceSignature.shape(added)}`);
                deleted = '';
                added = '';
            }
        };
        while (p < n || q < m) {
            if (p < n && q < m && xs[p] === ys[q]) {
                flush();
                p += 1;
                q += 1;
            } else if (q < m && (p === n || dp[p][q + 1] >= dp[p + 1][q])) {
                added += ys[q];
                q += 1;
            } else {
                deleted += xs[p];
                p += 1;
            }
        }
        flush();
        return [...hunks].sort().join(' ').slice(0, 80);
    }

    /**
     * Creates a byte-exact conversion signature from status, forms, and counts.
     *
     * When only one side has forms there is nothing to align. The signature then names the conversion error
     * instead of the complete rule shape, so that one cause gives one cluster and two causes stay separate.
     *
     * @param left Reference conversion output.
     * @param right Candidate conversion output.
     *
     * @returns Conversion signature.
     */
    private static conversion(left: unknown, right: unknown): string {
        const a = left as { status?: unknown; forms?: unknown; formCount?: unknown; error?: unknown } | null;
        const b = right as { status?: unknown; forms?: unknown; formCount?: unknown; error?: unknown } | null;
        const parts = [
            `status ${DifferenceSignature.label(a?.status)}->${DifferenceSignature.label(b?.status)}`,
            `forms ${DifferenceSignature.label(a?.formCount)}->${DifferenceSignature.label(b?.formCount)}`,
        ];
        const leftForms = Array.isArray(a?.forms) ? a.forms : [];
        const rightForms = Array.isArray(b?.forms) ? b.forms : [];
        const error = a?.error ?? b?.error;
        if ((leftForms.length === 0 || rightForms.length === 0) && error !== undefined) {
            parts.push(`error=${DifferenceSignature.error(String(error))}`);
            return parts.join(' ');
        }
        if (!isDeepStrictEqual(leftForms, rightForms)) {
            parts.push(DifferenceSignature.diff(
                leftForms.join('\n'),
                rightForms.join('\n'),
            ));
        }
        return parts.join(' ').slice(0, 120);
    }

    /**
     * Converts one aspect value to a short printable label.
     *
     * @param value Aspect value.
     *
     * @returns Printable label.
     */
    private static label(value: unknown): string {
        if (value === null) {
            return 'null';
        }
        if (value === undefined) {
            return 'undefined';
        }
        if (typeof value === 'string') {
            return value;
        }
        return DifferenceSignature.serialize(value);
    }

    /**
     * Creates signatures for ordered modifier names, negation, values, and counts.
     *
     * @param left Reference modifiers.
     * @param right Candidate modifiers.
     *
     * @returns Modifier signature.
     */
    private static modifiers(left: CanonicalModifier[], right: CanonicalModifier[]): string {
        for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
            if (left[index][0] !== right[index][0]) {
                return `name ${left[index][0]}->${right[index][0]}`;
            }
            if (left[index][1] !== right[index][1]) {
                return `negation ${DifferenceSignature.modifierLabel(left[index])}`
                    + `->${DifferenceSignature.modifierLabel(right[index])}`;
            }
            if (left[index][2] !== right[index][2]) {
                return `value ${left[index][0]} ${DifferenceSignature.diff(left[index][2], right[index][2])}`;
            }
        }
        return `count ${left.length > right.length ? 'reference-more' : 'candidate-more'}`;
    }

    /**
     * Formats a modifier name with its negation marker.
     *
     * @param modifier Canonical modifier.
     *
     * @returns Modifier name, after a tilde when negated.
     */
    private static modifierLabel(modifier: CanonicalModifier): string {
        const [name, negated] = modifier;
        return `${negated ? '~' : ''}${name}`;
    }

    /**
     * Creates a generic value signature while retaining sentinel direction.
     *
     * @param field Canonical field.
     * @param left Reference value.
     * @param right Candidate value.
     *
     * @returns Generic field signature.
     */
    private static value(field: CanonicalField, left: unknown, right: unknown): string {
        const leftTag = DifferenceSignature.tag(left);
        const rightTag = DifferenceSignature.tag(right);
        if (leftTag !== SignatureValueTag.Value || rightTag !== SignatureValueTag.Value) {
            const style = Array.isArray(left) ? left : right;
            const detail = field === CanonicalField.CosStyle && Array.isArray(style)
                ? ` action=${style[1]}`
                : '';
            return `reference:${leftTag} candidate:${rightTag}${detail}`;
        }
        if (typeof left !== 'string' && !Array.isArray(left)) {
            return `${DifferenceSignature.serialize(left)}->${DifferenceSignature.serialize(right)}`;
        }
        if (Array.isArray(left) && Array.isArray(right)) {
            if (left.length !== right.length) {
                return `length ${left.length}->${right.length}`;
            }
            const hunks = new Set<string>();
            left.forEach((value, index) => {
                if (!isDeepStrictEqual(value, right[index])) {
                    hunks.add(DifferenceSignature.diff(value, right[index]));
                }
            });
            return [...hunks].sort().join(' ').slice(0, 80);
        }
        return DifferenceSignature.diff(left, right);
    }

    /**
     * Collapses alphanumeric runs and whitespace to a short shape.
     *
     * @param value Hunk text.
     *
     * @returns Shape text.
     */
    private static shape(value: string): string {
        return value.replace(/[A-Za-z0-9_]+/g, 'a').replace(/\s+/g, ' ').slice(0, 24);
    }

    /**
     * Normalizes diagnostics without retaining quoted input or exact numbers.
     *
     * @param error Parser diagnostic.
     *
     * @returns Error signature.
     */
    private static error(error: string | undefined): string {
        return String(error ?? '')
            .replace(/: (['"`]).*\1$/s, ": '…'")
            .replace(/'[^']*'|"[^"]*"|`[^`]*`/g, "'…'")
            .replace(/\d+/g, 'N')
            .slice(0, 90);
    }

    /**
     * Normalizes a reference diagnostic and keeps numeric reference error codes.
     *
     * @param error Reference diagnostic or numeric code.
     *
     * @returns Error signature.
     */
    private static referenceError(error: string | undefined): string {
        const text = String(error ?? 0);
        return /^\d+$/.test(text) ? text : DifferenceSignature.error(text);
    }

    /**
     * Gets the exposure tag for one canonical value.
     *
     * @param value Canonical value.
     *
     * @returns Exposure tag.
     */
    private static tag(value: unknown): SignatureValueTag {
        if (value === CanonicalSentinel.NotApplicable) {
            return SignatureValueTag.NotApplicable;
        }
        if (value === CanonicalSentinel.NotExposed) {
            return SignatureValueTag.NotExposed;
        }
        return SignatureValueTag.Value;
    }

    /**
     * Serializes a non-string value for shape comparison.
     *
     * @param value Canonical value.
     *
     * @returns JSON text or a string fallback.
     */
    private static serialize(value: unknown): string {
        return JSON.stringify(value) ?? String(value);
    }
}
