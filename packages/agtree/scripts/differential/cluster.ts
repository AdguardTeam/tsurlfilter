import { TextOrder } from '../shared/text-order';

import { AdapterAspect } from './adapter';
import {
    CANONICAL_FIELDS,
    type CanonicalField,
    type CanonicalRecord,
    canonicalRecordSchema,
} from './canon';
import { CanonicalComparator, type ComparisonResult, ComparisonState } from './compare';
import { Explainers, type Explanation, type ReferenceKind } from './explainers';
import { DifferenceSignature } from './signature';

/**
 * Preprocessor condition attached to one source line.
 */
export interface DifferenceCondition {
    /**
     * Condition expression.
     */
    expr: string;

    /**
     * Selected condition branch.
     */
    branch: string;
}

/**
 * Original source location and preprocessing context.
 */
export interface DifferenceProvenance {
    /**
     * Corpus list or fixture path.
     */
    file: string;

    /**
     * One-based source line number.
     */
    line: number;

    /**
     * Original logical line text.
     */
    text: string;

    /**
     * Preprocessor condition stack.
     */
    cond?: DifferenceCondition[];

    /**
     * Source hint, when present.
     */
    hint?: string;

    /**
     * Platform affinity, when present.
     */
    affinity?: string;

    /**
     * Resolved output path, when present.
     */
    out?: string;

    /**
     * Hint applied by preprocessing, when present.
     */
    appliedHint?: string;

    /**
     * Whether the line is active in the selected dialect environment.
     */
    active?: boolean;
}

/**
 * One non-canonical released-aspect value comparison.
 */
export interface DifferenceAspectComparison {
    /**
     * Reference aspect value.
     */
    left: unknown;

    /**
     * Candidate aspect value.
     */
    right: unknown;

    /**
     * Deep-equality result for both aspect values.
     */
    equal: boolean;
}

/**
 * One compared input line before discrepancy analysis.
 */
export interface DifferenceObservation {
    /**
     * Original input rule.
     */
    input: string;

    /**
     * Reference implementation.
     */
    reference: ReferenceKind;

    /**
     * Candidate adapter name.
     */
    adapter: string;

    /**
     * Reference canonical record.
     */
    leftRecord: CanonicalRecord;

    /**
     * Candidate canonical record.
     */
    rightRecord: CanonicalRecord;

    /**
     * Field comparison result.
     */
    comparison: ComparisonResult;

    /**
     * Original source location and preprocessing context.
     */
    provenance: DifferenceProvenance;

    /**
     * Corpus revision used by registry counts.
     */
    corpusRevision: string;

    /**
     * Whether the input comes from a committed fixture.
     */
    fixture?: boolean;

    /**
     * Dialect environment description.
     */
    dialect?: string;

    /**
     * Released comparison aspect, when applicable.
     */
    aspect?: AdapterAspect;

    /**
     * Aspect-specific field name for non-canonical observations.
     */
    aspectField?: string;

    /**
     * Non-canonical aspect comparison values.
     */
    aspectComparison?: DifferenceAspectComparison;

    /**
     * Raw reference adapter output.
     */
    leftOutput?: unknown;

    /**
     * Raw candidate adapter output.
     */
    rightOutput?: unknown;

    /**
     * Explicit family override for non-canonical released aspects.
     */
    family?: string;
}

/**
 * One analyzed discrepancy with its deterministic cluster identity.
 */
export interface AnalyzedDifference extends DifferenceObservation {
    /**
     * Every differing canonical field in comparison order.
     */
    differingFields: CanonicalField[];

    /**
     * First differing canonical field or released aspect field.
     */
    field: string;

    /**
     * Reference class and subtype family.
     */
    family: string;

    /**
     * Direction-aware signature of every differing field.
     */
    signature: string;

    /**
     * Complete cluster key.
     */
    key: string;

    /**
     * Explanation computed before clustering.
     */
    explanation: Explanation | null;

    /**
     * Minimized input, when already calculated.
     */
    minimizedInput?: string;

    /**
     * Minimization failure, when minimization was requested and failed.
     */
    minimizationError?: string;
}

/**
 * One deterministic discrepancy cluster.
 */
export interface DifferenceCluster {
    /**
     * Complete cluster key.
     */
    key: string;

    /**
     * First differing canonical field or released aspect field.
     */
    field: string;

    /**
     * Reference family and subtype label.
     */
    family: string;

    /**
     * Direction-aware signature.
     */
    signature: string;

    /**
     * Number of represented discrepancies.
     */
    count: number;

    /**
     * Number of active discrepancies.
     */
    active: number;

    /**
     * Explanation of the first example, when present.
     */
    explanation: Explanation | null;

    /**
     * First at most three discrepancies in source order.
     */
    examples: AnalyzedDifference[];
}

/**
 * Complete analysis and clustering output.
 */
export interface DifferenceClusterResult {
    /**
     * All discrepancies in input order.
     */
    differences: AnalyzedDifference[];

    /**
     * Clusters ordered by descending count and then key.
     */
    clusters: DifferenceCluster[];
}

/**
 * Explainer integration and deterministic discrepancy clustering.
 */
export class DifferenceClusterer {
    /**
     * Runs explainers before deriving the cluster key.
     *
     * The first differing field names the cluster, and the signature covers every differing field. A new
     * difference on an already registered line therefore gives another key and matches no registry entry.
     *
     * @param observation Compared input line.
     *
     * @returns Analyzed discrepancy, or null when no field differs.
     */
    public static analyze(observation: DifferenceObservation): AnalyzedDifference | null {
        canonicalRecordSchema.parse(observation.leftRecord);
        canonicalRecordSchema.parse(observation.rightRecord);
        CanonicalComparator.validateComparison(observation.comparison);
        if (observation.aspect !== undefined && observation.aspect !== AdapterAspect.Canonical) {
            if (!Object.values(AdapterAspect).includes(observation.aspect)) {
                throw new Error(`Unknown comparison aspect: ${String(observation.aspect)}`);
            }
            const aspect = observation.aspectComparison;
            if (!aspect) {
                throw new Error(`Aspect observation requires a comparison: ${observation.aspect}`);
            }
            if (aspect.equal) {
                return null;
            }
            const field = observation.aspectField ?? observation.aspect;
            const family = observation.family ?? DifferenceClusterer.family(observation.leftRecord);
            const signature = DifferenceSignature.forAspect(
                observation.aspect,
                aspect.left,
                aspect.right,
            );
            return {
                ...observation,
                differingFields: [],
                field,
                family,
                signature,
                key: `${field} :: ${family} :: ${signature}`,
                explanation: null,
            };
        }
        const differingFields = CANONICAL_FIELDS.filter((field) => (
            observation.comparison[field] === ComparisonState.Differ
        ));
        const field = differingFields[0];
        if (!field) {
            return null;
        }
        const left = observation.leftRecord[field];
        const right = observation.rightRecord[field];
        const explanation = Explainers.explain({
            field,
            left,
            right,
            input: observation.input,
            reference: observation.reference,
            leftRecord: observation.leftRecord,
            rightRecord: observation.rightRecord,
        });
        const family = observation.family ?? DifferenceClusterer.family(observation.leftRecord);
        const signature = DifferenceSignature.forFields(
            differingFields,
            observation.leftRecord,
            observation.rightRecord,
            observation.reference,
        );
        return {
            ...observation,
            differingFields,
            field,
            family,
            signature,
            key: `${field} :: ${family} :: ${signature}`,
            explanation,
        };
    }

    /**
     * Analyzes and groups discrepancies without changing the field comparison states.
     *
     * @param observations Compared input lines.
     *
     * @returns All discrepancies and deterministic clusters.
     */
    public static cluster(observations: readonly DifferenceObservation[]): DifferenceClusterResult {
        const differences = observations.map((observation) => DifferenceClusterer.analyze(observation))
            .filter((difference): difference is AnalyzedDifference => difference !== null);
        const clusters = new Map<string, DifferenceCluster>();
        for (const difference of differences) {
            let cluster = clusters.get(difference.key);
            if (!cluster) {
                cluster = {
                    key: difference.key,
                    field: difference.field,
                    family: difference.family,
                    signature: difference.signature,
                    count: 0,
                    active: 0,
                    explanation: difference.explanation,
                    examples: [],
                };
                clusters.set(difference.key, cluster);
            }
            cluster.count += 1;
            if (difference.provenance.active === true) {
                cluster.active += 1;
            }
            if (cluster.examples.length < 3) {
                cluster.examples.push(difference);
            }
        }
        return {
            differences,
            clusters: [...clusters.values()].sort((a, b) => b.count - a.count || TextOrder.compare(a.key, b.key)),
        };
    }

    /**
     * Builds the class/subtype family label. A subtype sentinel becomes a dash.
     *
     * @param record Reference canonical record.
     *
     * @returns Family label.
     */
    public static family(record: CanonicalRecord): string {
        const subtype = typeof record.subtype === 'string' && record.subtype.startsWith('\u0000')
            ? '-'
            : record.subtype;
        return `${record.cls}/${subtype}`;
    }
}
