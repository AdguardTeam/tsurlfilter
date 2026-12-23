import { isDeepStrictEqual } from 'node:util';

import { AdapterAspect } from './adapter';
import {
    type CanonicalDomain,
    type CanonicalDomainList,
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
 * Items at one position of two aligned lists. An item that only one list has leaves the other side undefined.
 */
type AlignedPair<T> = [left: T | undefined, right: T | undefined];

/**
 * Largest table that the longest common subsequence algorithms fill.
 */
const MAX_LCS_CELLS = 4e6;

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
            case CanonicalField.NetTypes: {
                const a = left[CanonicalField.NetTypes];
                const b = right[CanonicalField.NetTypes];
                if (Array.isArray(a) && Array.isArray(b)) {
                    return DifferenceSignature.modifiers(
                        a.map((name) => [name, false, null]),
                        b.map((name) => [name, false, null]),
                    );
                }
                return DifferenceSignature.value(field, a, b);
            }
            case CanonicalField.CosDomains:
                return DifferenceSignature.value(
                    field,
                    DifferenceSignature.domainLabels(left[CanonicalField.CosDomains]),
                    DifferenceSignature.domainLabels(right[CanonicalField.CosDomains]),
                );
            case CanonicalField.NetDomainLists:
                return DifferenceSignature.value(
                    field,
                    DifferenceSignature.domainListLabels(left[CanonicalField.NetDomainLists]),
                    DifferenceSignature.domainListLabels(right[CanonicalField.NetDomainLists]),
                );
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
        if (xs.length * ys.length > MAX_LCS_CELLS || xs.length === 0 || ys.length === 0) {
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
     * Creates a signature that covers every differing modifier.
     *
     * The lists are aligned by modifier name, so an additional modifier does not shift the comparison of the
     * modifiers after it.
     *
     * @param left Reference modifiers.
     * @param right Candidate modifiers.
     *
     * @returns Differences in modifier order.
     */
    private static modifiers(left: readonly CanonicalModifier[], right: readonly CanonicalModifier[]): string {
        return DifferenceSignature.align(left, right, ([name]) => name)
            .flatMap(([a, b]) => DifferenceSignature.modifierPair(a, b))
            .join(', ');
    }

    /**
     * Describes every difference of one aligned modifier pair.
     *
     * @param left Reference modifier, when present.
     * @param right Candidate modifier, when present.
     *
     * @returns Name, negation, and value differences.
     */
    private static modifierPair(left?: CanonicalModifier, right?: CanonicalModifier): string[] {
        if (!left || !right) {
            const only = left ?? right;
            if (!only) {
                return [];
            }
            const value = only[2] === null ? '' : `=${DifferenceSignature.shape(only[2])}`;
            return [`${left ? 'reference' : 'candidate'}-only ${DifferenceSignature.modifierLabel(only)}${value}`];
        }
        const parts: string[] = [];
        if (left[0] !== right[0] || left[1] !== right[1]) {
            parts.push(`${left[0] === right[0] ? 'negation' : 'name'} ${DifferenceSignature.modifierLabel(left)}`
                + `->${DifferenceSignature.modifierLabel(right)}`);
        }
        if (left[2] !== right[2]) {
            parts.push(`value ${left[0]} ${DifferenceSignature.diff(left[2], right[2])}`);
        }
        return parts;
    }

    /**
     * Aligns two lists on their longest common subsequence of keys.
     *
     * Items between two common keys are paired in order. Very long lists are paired by position only.
     *
     * @param left Reference items.
     * @param right Candidate items.
     * @param key Gets the alignment key of an item.
     *
     * @returns Aligned pairs in list order.
     */
    private static align<T>(left: readonly T[], right: readonly T[], key: (item: T) => string): AlignedPair<T>[] {
        const leftKeys = left.map(key);
        const rightKeys = right.map(key);
        const pairs: AlignedPair<T>[] = [];
        let p = 0;
        let q = 0;
        const pairUntil = (leftEnd: number, rightEnd: number): void => {
            while (p < leftEnd || q < rightEnd) {
                pairs.push([p < leftEnd ? left[p] : undefined, q < rightEnd ? right[q] : undefined]);
                p = Math.min(p + 1, leftEnd);
                q = Math.min(q + 1, rightEnd);
            }
        };
        if (left.length * right.length > MAX_LCS_CELLS) {
            pairUntil(left.length, right.length);
            return pairs;
        }
        const lengths = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));
        for (let i = left.length - 1; i >= 0; i -= 1) {
            for (let j = right.length - 1; j >= 0; j -= 1) {
                lengths[i][j] = leftKeys[i] === rightKeys[j]
                    ? lengths[i + 1][j + 1] + 1
                    : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
            }
        }
        let i = 0;
        let j = 0;
        while (i < left.length && j < right.length) {
            if (leftKeys[i] === rightKeys[j]) {
                pairUntil(i, j);
                i += 1;
                j += 1;
                pairUntil(i, j);
            } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
                i += 1;
            } else {
                j += 1;
            }
        }
        pairUntil(left.length, right.length);
        return pairs;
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
     * Formats domains with their negation marker, which the shape of a plain boolean would lose.
     *
     * @param domains Canonical domains or a sentinel.
     *
     * @returns Domain labels, or the unchanged sentinel.
     */
    private static domainLabels(domains: CanonicalDomain[] | CanonicalSentinel): string[] | CanonicalSentinel {
        return Array.isArray(domains)
            ? domains.map(([raw, negated]) => `${negated ? '~' : ''}${raw}`)
            : domains;
    }

    /**
     * Formats domain lists with the negation marker of each domain.
     *
     * @param lists Canonical domain lists or a sentinel.
     *
     * @returns One label for each list, or the unchanged sentinel.
     */
    private static domainListLabels(lists: CanonicalDomainList[] | CanonicalSentinel): string[] | CanonicalSentinel {
        return Array.isArray(lists)
            ? lists.map(([name, items]) => (
                typeof items === 'string'
                    ? `${name}: ${items}`
                    : `${name}=${items.map(([raw, negated]) => `${negated ? '~' : ''}${raw}`).join('|')}`
            ))
            : lists;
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
            const sameLength = left.length === right.length;
            const pairs: AlignedPair<unknown>[] = sameLength
                ? left.map((value, index) => [value, right[index]])
                : DifferenceSignature.align<unknown>(left, right, DifferenceSignature.serialize);
            const hunks = new Set(pairs
                .filter(([a, b]) => !isDeepStrictEqual(a, b))
                .map(([a, b]) => DifferenceSignature.diff(a === undefined ? '' : a, b === undefined ? '' : b)));
            return [
                ...(sameLength ? [] : [`length ${left.length}->${right.length}`]),
                ...[...hunks].sort(),
            ].join(' ');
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
