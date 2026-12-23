import type { UboSandboxLineRecord } from '../../shared/ubo-sandbox';
import { AdapterAspect } from '../adapter';
import {
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    canonicalRecordSchema,
} from '../canon';
import type { DifferenceObservation } from '../cluster';
import { compare } from '../compare';
import { ReferenceKind } from '../explainers';

import { CandidateAdapters } from './candidate-adapters';
import type { CandidateAdapterName } from './options';

/**
 * Complete canonical comparison for one uBO logical line.
 */
export class UboCanonicalComparison {
    /**
     * Builds one observation per record and adapter.
     *
     * @param input Observation inputs.
     * @param input.side Compared side.
     * @param input.records Active records.
     * @param input.adapters Selected adapters.
     * @param input.dialect Actual dialect label.
     *
     * @returns Difference observations.
     */
    public static observations(input: {
        side: string;
        records: readonly UboSandboxLineRecord[];
        adapters: readonly CandidateAdapterName[];
        dialect: string;
    }): DifferenceObservation[] {
        const observations: DifferenceObservation[] = [];
        for (const adapterName of input.adapters) {
            const adapter = CandidateAdapters.create(adapterName);
            const canonical = adapter.toCanonical(input.records.map((record) => record.text));
            for (let index = 0; index < input.records.length; index += 1) {
                const record = input.records[index];
                const masked = UboCanonicalComparison.records(record.text, record, canonical[index]);
                observations.push({
                    input: record.text,
                    reference: ReferenceKind.Ubo,
                    adapter: adapterName,
                    leftRecord: masked.reference,
                    rightRecord: masked.candidate,
                    leftOutput: masked.reference,
                    rightOutput: canonical[index],
                    comparison: compare(masked.reference, masked.candidate),
                    provenance: {
                        file: record.file,
                        line: record.line,
                        text: record.text,
                        cond: record.cond,
                        hint: record.hint ?? undefined,
                        affinity: record.affinity ?? undefined,
                        active: record.active ?? undefined,
                    },
                    corpusRevision: record.corpusRevision
                        ?? `${input.side}:unknown`,
                    fixture: record.fixture === true,
                    dialect: input.dialect,
                    aspect: AdapterAspect.Canonical,
                });
            }
        }
        return observations;
    }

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
