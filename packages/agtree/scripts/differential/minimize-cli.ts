import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../shared/status';

import { AdapterAspect } from './adapter';
import { AgTreeAstAdapter } from './adapters/agtree-ast';
import { AgTreeReleasedAdapter, ReleasedVersion } from './adapters/agtree-released';
import { DifferentialCliError } from './cli-status';
import { DifferenceClusterer } from './cluster';
import { compare } from './compare';
import { ReferenceKind } from './explainers';
import {
    KnownDifferenceLifecycle,
    KnownDifferenceRegistry,
    type KnownDifferenceRegistryData,
} from './known-differences';
import { DifferenceMinimizer, type MinimizerDifference } from './minimize';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI_CORPUS_REVISION = 'cli@unpinned';

/**
 * Reference evaluator used by the one-rule minimizer.
 */
export type MinimizeReferenceEvaluator = (reference: string, input: string) => MinimizerDifference | null;

/**
 * Injectable minimizer dependencies for offline tests and later adapters.
 */
export interface MinimizeCliDependencies {
    /**
     * Reference comparison evaluator.
     */
    evaluate?: MinimizeReferenceEvaluator;

    /**
     * Known-difference registry, read from the reference path by default.
     */
    registry?: KnownDifferenceRegistryData;

    /**
     * Package root used for registry and reference validation.
     */
    packageRoot?: string;

    /**
     * Output writer.
     */
    write?: (text: string) => unknown;
}

/**
 * JSON result printed by diff:minimize.
 */
export interface MinimizeCliResult {
    /**
     * Public operation status.
     */
    status: OperationStatus;

    /**
     * Requested reference.
     */
    reference: string;

    /**
     * Original input, when argument parsing succeeds.
     */
    input?: string;

    /**
     * Minimized unexplained input on success.
     */
    minimizedInput?: string;

    /**
     * Whether the target difference has no registry entry.
     */
    unexplained?: boolean;

    /**
     * Directed target cluster identity.
     */
    cluster?: MinimizerDifference;

    /**
     * Neutral failure or skip detail.
     */
    error?: string;
}

/**
 * Explicit one-rule differential minimizer command.
 */
export class MinimizeCli {
    /**
     * Minimizes one unexplained rule without writing the registry.
     *
     * @param argv Reference and exactly one input rule.
     * @param dependencies Injectable evaluator, registry, and output.
     *
     * @returns Process exit code.
     */
    public static main(argv: readonly string[], dependencies: MinimizeCliDependencies = {}): number {
        const write = dependencies.write ?? ((text: string) => process.stdout.write(text));
        const reference = argv[0] ?? '';
        try {
            if (argv.length !== 2 || !reference) {
                throw new Error('Use: diff:minimize <reference> "<rule>" with one reference and one rule');
            }
            const input = argv[1];
            const registry = dependencies.registry ?? MinimizeCli.readRegistry(reference, dependencies.packageRoot);
            const evaluate = dependencies.evaluate ?? MinimizeCli.evaluate;
            const target = evaluate(reference, input);
            if (!target) {
                throw new Error('The input does not reproduce a canonical difference');
            }
            if (!MinimizeCli.unexplained(reference, target, input, registry)) {
                return MinimizeCli.output(write, {
                    status: OperationStatus.Skipped,
                    reference,
                    input,
                    unexplained: false,
                    cluster: MinimizeCli.cluster(reference, target),
                    error: 'The difference already has a registry entry',
                });
            }
            const predicate = (candidate: string): boolean => {
                let difference: MinimizerDifference | null = null;
                const sameDifference = DifferenceMinimizer.predicate((candidateInput) => {
                    difference = evaluate(reference, candidateInput);
                    return difference;
                }, target);
                return sameDifference(candidate)
                    && difference !== null
                    && MinimizeCli.unexplained(reference, difference, candidate, registry);
            };
            const minimized = DifferenceMinimizer.minimize(input, predicate);
            return MinimizeCli.output(write, {
                status: OperationStatus.Passed,
                reference,
                input,
                minimizedInput: minimized.input,
                unexplained: true,
                cluster: MinimizeCli.cluster(reference, target),
            });
        } catch (error) {
            const status = error instanceof DifferentialCliError ? error.status : OperationStatus.Failed;
            return MinimizeCli.output(write, {
                status,
                reference,
                input: argv[1],
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    /**
     * Evaluates released AGTree references directly and leaves external adapters injectable.
     *
     * @param reference Reference identifier.
     * @param input Input rule.
     *
     * @returns Directed difference or null.
     */
    private static evaluate(reference: string, input: string): MinimizerDifference | null {
        if (!Object.values(ReleasedVersion).includes(reference as ReleasedVersion)) {
            const status = reference === ReferenceKind.Ubo || reference === ReferenceKind.CoreLibs
                ? OperationStatus.InfraUnavailable
                : OperationStatus.Failed;
            throw new DifferentialCliError(
                status,
                `Reference evaluator is unavailable for ${reference}; provide an integrated reference adapter`,
            );
        }
        const leftRecord = new AgTreeReleasedAdapter(reference as ReleasedVersion).toCanonical([input])[0];
        const rightRecord = new AgTreeAstAdapter().toCanonical([input])[0];
        const analyzed = DifferenceClusterer.analyze({
            input,
            reference: ReferenceKind.Released,
            adapter: 'ast',
            leftRecord,
            rightRecord,
            comparison: compare(leftRecord, rightRecord),
            provenance: { file: 'cli', line: 1, text: input },
            corpusRevision: CLI_CORPUS_REVISION,
            aspect: AdapterAspect.Canonical,
        });
        return analyzed;
    }

    /**
     * Reads the reference registry and validates its existing test and changelog pointers.
     *
     * @param reference Reference identifier.
     * @param packageRoot AGTree package root override.
     *
     * @returns Validated registry.
     */
    private static readRegistry(reference: string, packageRoot = PACKAGE_ROOT): KnownDifferenceRegistryData {
        if (!Object.values(ReleasedVersion).includes(reference as ReleasedVersion)
            && reference !== ReferenceKind.Ubo
            && reference !== ReferenceKind.CoreLibs) {
            throw new Error(`Unknown differential reference: ${reference}`);
        }
        const registryPath = path.join(
            packageRoot,
            'test',
            'differential',
            'known-differences',
            `${reference}.json`,
        );
        return KnownDifferenceRegistry.read(registryPath, packageRoot);
    }

    /**
     * Tests whether a directed difference has no matching registry entry.
     *
     * @param reference Reference identifier.
     * @param difference Directed difference.
     * @param input Candidate input.
     * @param registry Known-difference registry.
     *
     * @returns Whether the difference is unexplained.
     */
    private static unexplained(
        reference: string,
        difference: MinimizerDifference,
        input: string,
        registry: KnownDifferenceRegistryData,
    ): boolean {
        const key = `${difference.field} :: ${difference.family} :: ${difference.signature}`;
        const observationId = 'cli-target';
        const lifecycle = KnownDifferenceLifecycle.evaluate(registry, [{
            observationId,
            key,
            field: difference.field,
            family: difference.family,
            signature: difference.signature,
            input,
            corpusRevision: CLI_CORPUS_REVISION,
            count: 1,
            aspect: reference === ReferenceKind.Released || Object.values(ReleasedVersion).includes(
                reference as ReleasedVersion,
            ) ? AdapterAspect.Canonical : undefined,
        }]);
        return lifecycle.explanations[observationId] === undefined;
    }

    /**
     * Selects only the directed cluster identity for public output.
     *
     * @param reference Reference identifier.
     * @param difference Directed difference.
     *
     * @returns Cluster identity without adapter output.
     */
    private static cluster(reference: string, difference: MinimizerDifference): MinimizerDifference {
        return {
            field: difference.field,
            family: difference.family,
            signature: reference === ReferenceKind.CoreLibs ? '[redacted]' : difference.signature,
        };
    }

    /**
     * Prints one result and returns its public exit code.
     *
     * @param write Output writer.
     * @param result Command result.
     *
     * @returns Process exit code.
     */
    private static output(write: (text: string) => unknown, result: MinimizeCliResult): number {
        write(`${JSON.stringify(result)}\n`);
        return DifferentialCliError.exitCode(result.status);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = MinimizeCli.main(process.argv.slice(2));
}
