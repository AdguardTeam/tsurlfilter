import { isDeepStrictEqual } from 'node:util';

import { AdapterAspect, type CanonicalAdapter, type ValidatorProduct } from '../adapter';
import { VALIDATOR_PRODUCT_PLATFORMS } from '../adapters/agtree-ast-validator';
import { AgTreeReleasedAdapter, type ReleasedCanonicalRecord, ReleasedVersion } from '../adapters/agtree-released';
import { AgTreeWorkspaceDetails } from '../adapters/agtree-workspace';
import { CANONICAL_FIELDS, type CanonicalRecord, CanonicalSentinel } from '../canon';
import { type AnalyzedDifference, DifferenceClusterer, type DifferenceObservation } from '../cluster';
import { compare, type ComparisonResult, ComparisonState } from '../compare';
import { ReferenceKind } from '../explainers';
import { DifferenceMinimizer } from '../minimize';
import { ReleasedAspects } from '../released-aspects';

import { CandidateAdapters } from './candidate-adapters';
import type { OfflineDocument } from './corpus';
import { CandidateAdapterName, OfflineReferenceName } from './options';

const RELEASED_VERSIONS: Record<OfflineReferenceName, ReleasedVersion> = {
    [OfflineReferenceName.V5]: ReleasedVersion.V5,
    [OfflineReferenceName.V4]: ReleasedVersion.V4,
};

/**
 * Lines compared with one released version.
 */
export interface ReleasedDocument extends Pick<OfflineDocument, 'file' | 'lines' | 'revision' | 'fixture'> {
    /**
     * Product whose modifier data the validator adapter uses.
     */
    readonly product: ValidatorProduct;
}

/**
 * Comparison of the workspace with one released AGTree version.
 */
export class ReleasedComparison {
    /**
     * Released package version.
     */
    public readonly packageVersion: string;

    /**
     * Released adapter.
     */
    private readonly released: AgTreeReleasedAdapter;

    /**
     * Workspace details for the released aspects.
     */
    private readonly workspace = new AgTreeWorkspaceDetails();

    /**
     * Candidate adapters by name.
     */
    private readonly adapters: ReadonlyMap<string, CanonicalAdapter>;

    /**
     * Name of the adapter that carries the released aspects.
     */
    private readonly aspectAdapter: string;

    /**
     * Creates a comparison.
     *
     * @param reference Released reference.
     * @param adapters Selected candidate adapters.
     */
    constructor(reference: OfflineReferenceName, adapters: readonly CandidateAdapterName[]) {
        this.released = new AgTreeReleasedAdapter(RELEASED_VERSIONS[reference]);
        this.packageVersion = this.released.packageVersion;
        this.adapters = CandidateAdapters.createAll(adapters);
        this.aspectAdapter = adapters.includes(CandidateAdapterName.Ast) ? CandidateAdapterName.Ast : adapters[0];
    }

    /**
     * Gets the package version of a released reference.
     *
     * @param reference Released reference.
     *
     * @returns Package version.
     */
    public static packageVersionOf(reference: OfflineReferenceName): string {
        return new AgTreeReleasedAdapter(RELEASED_VERSIONS[reference]).packageVersion;
    }

    /**
     * Compares every line of a document.
     *
     * @param document Compared lines.
     *
     * @returns One canonical observation per line and adapter, and one observation per differing released aspect.
     */
    public observe(document: ReleasedDocument): DifferenceObservation[] {
        const { lines, product } = document;
        const observations: DifferenceObservation[] = [];
        const releasedRecords = this.released.toCanonical(lines);
        const workspaceRecords = this.workspace.toDetails(lines);
        for (const [adapterName, adapter] of this.adapters) {
            const { leftRecords, rightRecords } = this.records({
                releasedRecords, adapter, adapterName, lines, product,
            });
            for (let index = 0; index < lines.length; index += 1) {
                const leftRecord = leftRecords[index];
                const rightRecord = rightRecords[index];
                const shared = {
                    input: lines[index],
                    reference: ReferenceKind.Released,
                    adapter: adapterName,
                    leftRecord,
                    rightRecord,
                    provenance: { file: document.file, line: index + 1, text: lines[index] },
                    corpusRevision: document.revision,
                    fixture: document.fixture,
                };
                observations.push({
                    ...shared,
                    leftOutput: leftRecord.released,
                    rightOutput: rightRecord,
                    comparison: compare(leftRecord, rightRecord),
                    aspect: AdapterAspect.Canonical,
                });
                if (adapterName !== this.aspectAdapter) {
                    continue;
                }
                for (const difference of ReleasedAspects.differences(leftRecord.released, workspaceRecords[index])) {
                    observations.push({
                        ...shared,
                        leftOutput: difference.left,
                        rightOutput: difference.right,
                        comparison: ReleasedComparison.notApplicable(),
                        aspect: difference.aspect,
                        aspectField: difference.field,
                        aspectComparison: { left: difference.left, right: difference.right, equal: false },
                        family: ReleasedComparison.family(leftRecord, rightRecord),
                    });
                }
            }
        }
        return observations;
    }

    /**
     * Reduces the input of a difference to a shorter one that shows the same difference.
     *
     * @param difference Analyzed difference.
     * @param product Product whose modifier data the validator adapter uses.
     *
     * @returns Minimized input.
     *
     * @throws Error when the adapter is not selected, or the result is not valid.
     */
    public minimize(difference: AnalyzedDifference, product: ValidatorProduct): string {
        if (!this.adapters.has(difference.adapter)) {
            throw new Error(`The candidate adapter is unavailable for minimization: ${difference.adapter}`);
        }
        const target = {
            field: difference.field,
            family: difference.family,
            signature: difference.signature,
            aspect: difference.aspect,
        };
        const result = DifferenceMinimizer.minimize(difference.input, DifferenceMinimizer.predicate(
            (candidate) => this.evaluate(candidate, difference, product),
            target,
        ));
        if (result.input.length > difference.input.length) {
            throw new Error('The minimized input is longer than the original input');
        }
        return result.input;
    }

    /**
     * Analyzes one minimization candidate for the field of the original difference.
     *
     * @param candidate Candidate input.
     * @param difference Original difference.
     * @param product Product whose modifier data the validator adapter uses.
     *
     * @returns Analyzed difference, or null when the field does not differ.
     */
    private evaluate(
        candidate: string,
        difference: AnalyzedDifference,
        product: ValidatorProduct,
    ): AnalyzedDifference | null {
        const { leftRecords, rightRecords } = this.records({
            releasedRecords: this.released.toCanonical([candidate]),
            adapter: this.adapters.get(difference.adapter)!,
            adapterName: difference.adapter,
            lines: [candidate],
            product,
        });
        const [leftRecord] = leftRecords;
        const [rightRecord] = rightRecords;
        const shared = {
            input: candidate,
            reference: ReferenceKind.Released,
            adapter: difference.adapter,
            leftRecord,
            rightRecord,
            provenance: { file: 'minimize', line: 1, text: candidate },
            corpusRevision: difference.corpusRevision,
        };
        const aspect = difference.aspect !== undefined && difference.aspect !== AdapterAspect.Canonical
            ? ReleasedAspects.all.find((entry) => entry.field === difference.field)
            : undefined;
        if (!aspect) {
            return DifferenceClusterer.analyze({
                ...shared,
                comparison: compare(leftRecord, rightRecord),
                aspect: AdapterAspect.Canonical,
            });
        }
        const left = aspect.value(leftRecord.released);
        const right = aspect.value(this.workspace.toDetails([candidate])[0]);
        return DifferenceClusterer.analyze({
            ...shared,
            comparison: ReleasedComparison.notApplicable(),
            aspect: aspect.aspect,
            aspectField: aspect.field,
            aspectComparison: { left, right, equal: (aspect.equal ?? isDeepStrictEqual)(left, right) },
            family: ReleasedComparison.family(leftRecord, rightRecord),
        });
    }

    /**
     * Gets comparable records for one candidate adapter.
     *
     * The validator candidate judges modifiers for the product of the source list, so the released
     * validator judges the same modifiers for the same product.
     *
     * @param input Comparison inputs.
     * @param input.releasedRecords Released parser records for the lines.
     * @param input.adapter Candidate adapter.
     * @param input.adapterName Candidate adapter name.
     * @param input.lines Input lines.
     * @param input.product Product of the source list.
     *
     * @returns Reference and candidate records.
     */
    private records(input: {
        releasedRecords: ReleasedCanonicalRecord[];
        adapter: CanonicalAdapter;
        adapterName: string;
        lines: readonly string[];
        product: ValidatorProduct;
    }): { leftRecords: ReleasedCanonicalRecord[]; rightRecords: CanonicalRecord[] } {
        const {
            releasedRecords, adapter, adapterName, lines, product,
        } = input;
        if (adapterName !== CandidateAdapterName.Validator) {
            return { leftRecords: releasedRecords, rightRecords: adapter.toCanonical(lines) };
        }
        return {
            leftRecords: this.released.validate(lines, releasedRecords, product),
            rightRecords: adapter.toCanonical(lines, { platforms: [VALIDATOR_PRODUCT_PLATFORMS[product]] }),
        };
    }

    /**
     * Gets the rule family from the side that classified the line.
     *
     * @param left Reference record.
     * @param right Candidate record.
     *
     * @returns Family label.
     */
    private static family(left: CanonicalRecord, right: CanonicalRecord): string {
        return DifferenceClusterer.family(left.cls === CanonicalSentinel.NotExposed ? right : left);
    }

    /**
     * Creates a comparison whose canonical fields do not apply to an aspect observation.
     *
     * @returns Every canonical field marked not-applicable.
     */
    private static notApplicable(): ComparisonResult {
        return Object.fromEntries(CANONICAL_FIELDS.map((field) => [
            field,
            ComparisonState.NotApplicable,
        ])) as ComparisonResult;
    }
}
