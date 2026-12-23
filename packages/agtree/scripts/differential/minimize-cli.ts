import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { OperationStatus } from '../shared/status';

import { AdapterAspect } from './adapter';
import { AgTreeAstAdapter } from './adapters/agtree-ast';
import { AgTreeReleasedAdapter, ReleasedVersion } from './adapters/agtree-released';
import { AgTreeWorkspaceDetails } from './adapters/agtree-workspace';
import { CANONICAL_FIELDS, CanonicalSentinel } from './canon';
import { DifferentialCliError } from './cli-status';
import { type AnalyzedDifference, DifferenceClusterer } from './cluster';
import { compare, type ComparisonResult, ComparisonState } from './compare';
import { ReferenceKind } from './explainers';
import {
    KnownDifferenceLifecycle,
    KnownDifferenceRegistry,
    type KnownDifferenceRegistryData,
    RegistryIssueKind,
} from './known-differences';
import { DifferenceMinimizer, type MinimizerDifference } from './minimize';
import { ReferenceRedaction } from './redaction';
import { ReleasedAspects } from './released-aspects';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI_CORPUS_REVISION = 'cli@unpinned';

/**
 * Result of the registry lookup for one difference.
 */
enum RegistryMatchState {
    /**
     * No registry entry matches.
     */
    None = 'none',

    /**
     * Exactly one registry entry matches.
     */
    Registered = 'registered',

    /**
     * More than one registry entry matches, so the registry has to be corrected first.
     */
    Ambiguous = 'ambiguous',
}

/**
 * Reference evaluator used by the one-rule minimizer.
 *
 * It returns one difference, all differences of the input in comparison order, or null when nothing differs.
 */
export type MinimizeReferenceEvaluator = (
    reference: string,
    input: string,
) => MinimizerDifference | readonly MinimizerDifference[] | null;

/**
 * Validated command line of the minimizer.
 */
interface MinimizeArguments {
    /**
     * Reference identifier.
     */
    reference: string;

    /**
     * Input rule.
     */
    input: string;
}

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
     * Requested reference, or an empty string when argument parsing fails.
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
        let parsed: MinimizeArguments | undefined;
        try {
            parsed = MinimizeCli.parseArguments(argv);
            const { reference, input } = parsed;
            const registry = dependencies.registry ?? MinimizeCli.readRegistry(reference, dependencies.packageRoot);
            const evaluate = (candidate: string): readonly MinimizerDifference[] => (
                MinimizeCli.differences(dependencies.evaluate ?? MinimizeCli.evaluate, reference, candidate)
            );
            const differences = evaluate(input);
            if (differences.length === 0) {
                throw new Error('The input does not reproduce a difference');
            }
            const states = differences.map((difference) => (
                MinimizeCli.registryState(reference, difference, input, registry)
            ));
            const ambiguous = states.indexOf(RegistryMatchState.Ambiguous);
            if (ambiguous !== -1) {
                return MinimizeCli.output(write, {
                    status: OperationStatus.Failed,
                    reference,
                    input,
                    cluster: MinimizeCli.cluster(reference, differences[ambiguous]),
                    error: 'The difference matches more than one registry entry',
                });
            }
            const unexplained = states.indexOf(RegistryMatchState.None);
            if (unexplained === -1) {
                return MinimizeCli.output(write, {
                    status: OperationStatus.Skipped,
                    reference,
                    input,
                    unexplained: false,
                    cluster: MinimizeCli.cluster(reference, differences[0]),
                    error: 'The difference already has a registry entry',
                });
            }
            const target = differences[unexplained];
            const predicate = (candidate: string): boolean => evaluate(candidate).some((difference) => (
                DifferenceMinimizer.isSameDifference(difference, target)
                && MinimizeCli.registryState(reference, difference, candidate, registry) === RegistryMatchState.None
            ));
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
                reference: parsed?.reference ?? '',
                input: parsed?.input,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    /**
     * Checks the command line and gets the reference and the input rule.
     *
     * @param argv Reference and exactly one input rule. The rule can start with a dash.
     *
     * @returns Reference and input rule, without an option separator before them.
     *
     * @throws Error when the command line does not have one reference and one rule.
     */
    private static parseArguments(argv: readonly string[]): MinimizeArguments {
        const command = new Command()
            .argument('<reference>', 'Reference identifier')
            .argument('<rule>', 'Input rule')
            .passThroughOptions();
        try {
            CliOptions.parse(command, argv);
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new Error(`Use: diff:minimize <reference> "<rule>" with one reference and one rule (${detail})`);
        }
        const [reference, input] = command.args;
        if (!reference) {
            throw new Error('Use: diff:minimize <reference> "<rule>" with a non-empty reference');
        }
        return { reference, input };
    }

    /**
     * Runs the evaluator and gives its result as a list.
     *
     * An evaluator message from a sensitive reference can contain its paths or diagnostics. Only the differential
     * command error is documented to have a neutral message, so every other message is redacted.
     *
     * @param evaluator Reference comparison evaluator.
     * @param reference Reference identifier.
     * @param input Input rule.
     *
     * @returns All directed differences of the input.
     */
    private static differences(
        evaluator: MinimizeReferenceEvaluator,
        reference: string,
        input: string,
    ): readonly MinimizerDifference[] {
        let result: ReturnType<MinimizeReferenceEvaluator>;
        try {
            result = evaluator(reference, input);
        } catch (error) {
            if (ReferenceRedaction.isSensitive(reference) && !(error instanceof DifferentialCliError)) {
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    `The reference evaluator failed: ${ReferenceRedaction.marker}`,
                );
            }
            throw error;
        }
        if (result === null) {
            return [];
        }
        return 'field' in result ? [result] : result;
    }

    /**
     * Evaluates released AGTree references directly and leaves external adapters injectable.
     *
     * @param reference Reference identifier.
     * @param input Input rule.
     *
     * @returns The canonical difference, when present, and then every differing released aspect.
     */
    private static evaluate(reference: string, input: string): MinimizerDifference[] {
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
        const observation = {
            input,
            reference: ReferenceKind.Released,
            adapter: 'ast',
            leftRecord,
            rightRecord,
            provenance: { file: 'cli', line: 1, text: input },
            corpusRevision: CLI_CORPUS_REVISION,
        };
        const canonical = DifferenceClusterer.analyze({
            ...observation,
            comparison: compare(leftRecord, rightRecord),
            aspect: AdapterAspect.Canonical,
        });
        const notApplicable = Object.fromEntries(
            CANONICAL_FIELDS.map((field) => [field, ComparisonState.NotApplicable]),
        ) as ComparisonResult;
        // The accepted side gives the family, because a rejected rule has no class.
        const family = DifferenceClusterer.family(
            leftRecord.cls === CanonicalSentinel.NotExposed ? rightRecord : leftRecord,
        );
        const aspects = ReleasedAspects.differences(
            leftRecord.released,
            new AgTreeWorkspaceDetails().toDetails([input])[0],
        ).map((difference) => DifferenceClusterer.analyze({
            ...observation,
            comparison: notApplicable,
            aspect: difference.aspect,
            aspectField: difference.field,
            aspectComparison: { left: difference.left, right: difference.right, equal: false },
            family,
        }));
        return [canonical, ...aspects].filter((difference): difference is AnalyzedDifference => difference !== null);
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
        if (!existsSync(registryPath)) {
            throw new DifferentialCliError(
                OperationStatus.Failed,
                `There is no known-difference registry for ${reference}`,
            );
        }
        return KnownDifferenceRegistry.read(registryPath, packageRoot);
    }

    /**
     * Looks up a directed difference in the registry.
     *
     * @param reference Reference identifier.
     * @param difference Directed difference.
     * @param input Candidate input.
     * @param registry Known-difference registry.
     *
     * @returns Whether no entry, one entry, or more than one entry matches.
     *
     * @throws Error when the registry lookup gives no known result.
     */
    private static registryState(
        reference: string,
        difference: MinimizerDifference,
        input: string,
        registry: KnownDifferenceRegistryData,
    ): RegistryMatchState {
        const released = reference === ReferenceKind.Released
            || Object.values(ReleasedVersion).includes(reference as ReleasedVersion);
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
            aspect: released ? difference.aspect ?? AdapterAspect.Canonical : undefined,
        }]);
        if (lifecycle.explanations[observationId] !== undefined) {
            return RegistryMatchState.Registered;
        }
        const issue = lifecycle.issues.find((candidate) => candidate.observationId === observationId);
        switch (issue?.kind) {
            case RegistryIssueKind.Unexplained:
                return RegistryMatchState.None;
            case RegistryIssueKind.Drift:
                return RegistryMatchState.Ambiguous;
            default:
                throw new Error(`The registry lookup failed for ${difference.field}`);
        }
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
            signature: ReferenceRedaction.isSensitive(reference)
                ? ReferenceRedaction.marker
                : difference.signature,
            aspect: difference.aspect,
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
