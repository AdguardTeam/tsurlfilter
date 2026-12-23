import type { UboSandboxLineRecord } from '../../shared/ubo-sandbox';
import {
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    canonicalRecordSchema,
} from '../canon';

/**
 * Complete canonical comparison for one uBO logical line.
 */
export class UboCanonicalComparison {
    /**
     * Builds symmetric reference and candidate records from exposed values.
     *
     * When the sandbox child emitted a canonical record, every available field
     * is compared. Older injected records without a canonical payload keep the
     * narrow behavior-only contract used by command tests.
     *
     * @param text Original logical line text.
     * @param sandbox Pinned or candidate uBO sandbox record.
     * @param canonical Current AGTree canonical record.
     *
     * @returns Masked reference and candidate records.
     */
    public static records(
        text: string,
        sandbox: UboSandboxLineRecord,
        canonical: CanonicalRecord,
    ): { reference: CanonicalRecord; candidate: CanonicalRecord } {
        const reference = UboCanonicalComparison.reference(sandbox);
        if (reference !== null) {
            return { reference, candidate: canonical };
        }
        return UboCanonicalComparison.legacyRecords(text, sandbox, canonical);
    }

    /**
     * Parses the canonical payload emitted by the sandbox child.
     *
     * @param sandbox Sandbox record.
     *
     * @returns Validated canonical record, or null when no payload is present.
     *
     * @throws Error when a present payload violates the canonical schema.
     */
    public static reference(sandbox: UboSandboxLineRecord): CanonicalRecord | null {
        if (sandbox.canonical === undefined) {
            return null;
        }
        return canonicalRecordSchema.parse(sandbox.canonical);
    }

    /**
     * Builds the narrow behavior-only record used before canonical payloads.
     *
     * @param text Original logical line text.
     * @param sandbox Sandbox record.
     * @param canonical Current AGTree canonical record.
     *
     * @returns Masked reference and candidate records.
     */
    private static legacyRecords(
        text: string,
        sandbox: UboSandboxLineRecord,
        canonical: CanonicalRecord,
    ): { reference: CanonicalRecord; candidate: CanonicalRecord } {
        const reference = CanonicalRecords.notExposed();
        const candidate = CanonicalRecords.notExposed();
        reference.accepted = sandbox.accepted;
        candidate.accepted = canonical.accepted;
        const comment = /^\s*[![]/.test(text);
        if (!comment) {
            reference.exception = sandbox.exception;
            candidate.exception = canonical.exception;
        }
        if (sandbox.network) {
            reference[CanonicalField.NetIsRegex] = sandbox.regex;
            candidate[CanonicalField.NetIsRegex] = canonical[CanonicalField.NetIsRegex];
        }
        return { reference, candidate };
    }
}
