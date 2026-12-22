import {
    arch,
    cpus,
    loadavg,
    platform,
    release,
    totalmem,
} from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { RuntimeKind } from '../shared/runtime-kind';

import {
    BaselineBuilder,
    type BaselineBuildOptions,
    type BaselineSource,
    type BuiltRevision,
} from './baseline-builder';
import { NodeBaselineGitAdapter } from './baseline-git';
import { BaselineInputLoader } from './baseline-input';
import { BaselineInputProducer } from './baseline-input-producer';
import { BaselineReleases } from './baseline-release';
import {
    BaselineCellStatus,
    type BaselineEnvironmentMetadata,
    type BaselineInput,
    type BaselineResult,
    BaselineResults,
} from './baseline-result';
import { BaselineRevisions } from './baseline-revision';
import { BaselineResultWriter, type BaselineResultWriterDependencies, type WrittenBaseline } from './baseline-writer';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Parsed baseline command arguments.
 */
export interface BaselineCommandOptions {
    /**
     * Explicit Git revision to build, or null for help.
     */
    revision: string | null;

    /**
     * Selected normalized measurement input paths.
     */
    inputs: string[];

    /**
     * Explicit label, or null to use Git describe.
     */
    label: string | null;

    /**
     * Whether an existing baseline may be replaced.
     */
    force: boolean;

    /**
     * Whether interrupted build resources should be removed.
     */
    cleanup: boolean;

    /**
     * Whether an existing verified build can be reused.
     */
    reuseBuild: boolean;

    /**
     * Whether help was requested.
     */
    help: boolean;
}

/**
 * Injectable baseline command operations.
 */
export interface BaselineCliDependencies {
    /**
     * Caller AGTree package root.
     */
    packageRoot?: string;

    /**
     * Isolated revision build operation.
     */
    build?: (options: BaselineBuildOptions) => Promise<BuiltRevision>;

    /**
     * Installed release resolution. It returns null for a Git revision.
     */
    resolveRelease?: (revision: string, packageRoot: string) => BaselineSource | null;

    /**
     * Interrupted build cleanup operation.
     */
    cleanup?: (options: BaselineBuildOptions) => Promise<void>;

    /**
     * Writer lock and staging cleanup operation.
     */
    cleanupWriter?: (packageRoot: string) => Promise<void>;

    /**
     * Normalized input lock and staging cleanup operation.
     */
    cleanupInputs?: (packageRoot: string) => Promise<void>;

    /**
     * Normalized input selection operation.
     */
    loadInputs?: (paths: string[]) => Promise<BaselineInput[]>;

    /**
     * Atomic baseline output operation.
     */
    write?: (
        packageRoot: string,
        result: BaselineResult,
        dependencies?: BaselineResultWriterDependencies,
    ) => Promise<WrittenBaseline>;

    /**
     * Git describe operation used for the default label.
     */
    describe?: (packageRoot: string) => string;

    /**
     * Runtime, machine, and load collector called before and after the build.
     */
    collectEnvironment?: () => BaselineEnvironmentMetadata;

    /**
     * Clock used for deterministic baseline metadata.
     */
    now?: () => Date;
}

/**
 * Completed baseline command output.
 */
export interface BaselineCliRunResult {
    /**
     * Validated condensed baseline.
     */
    result: BaselineResult;

    /**
     * Atomic output location.
     */
    output: WrittenBaseline;
}

/**
 * Explicit revision build and condensed baseline command.
 */
export class BaselineCli {
    /**
     * Parses a revision, label, inputs, and lifecycle policies without I/O.
     *
     * @param argv Arguments after perf:baseline.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): BaselineCommandOptions {
        const command = new Command()
            .argument('[revision]', 'Git revision or released version')
            .addOption(CliOptions.repeatable('--input <file>', 'Normalized measurement input'))
            .option('--label <label>', 'Baseline filename label')
            .option('--force', 'Replace an existing baseline', false)
            .option('--cleanup', 'Remove interrupted files', false)
            .option('--reuse-build', 'Reuse a verified build', true)
            .option('--no-reuse-build', 'Refuse to reuse a verified build')
            .option('--help', 'Print the help', false);
        CliOptions.parse(command, argv);
        const { input, label = null, ...flags } = command.opts<
        Pick<BaselineCommandOptions, 'force' | 'cleanup' | 'reuseBuild' | 'help'> & {
            input: string[];
            label?: string;
        }
        >();
        if (flags.help) {
            return {
                ...flags, revision: null, inputs: input, label,
            };
        }
        const [revision] = command.args;
        if (revision === undefined) {
            throw new Error('Exactly one explicit revision is required');
        }
        BaselineRevisions.validateRevision(revision);
        if (label !== null) {
            BaselineRevisions.validateLabel(label);
        }
        return {
            ...flags, revision, inputs: input, label,
        };
    }

    /**
     * Builds a revision and condenses only selected normalized input files.
     *
     * @param argv Arguments after perf:baseline.
     * @param dependencies Injectable build, input, machine, clock, and writer operations.
     *
     * @returns Condensed result and its atomic output location.
     */
    public static async run(
        argv: string[],
        dependencies: BaselineCliDependencies = {},
    ): Promise<BaselineCliRunResult> {
        const options = BaselineCli.parseArgs(argv);
        if (!options.revision || options.help || options.cleanup) {
            throw new Error('A revision build requires exactly one revision and no help or cleanup option');
        }
        const packageRoot = dependencies.packageRoot ?? PACKAGE_ROOT;
        const describe = dependencies.describe
            ?? ((root: string): string => new NodeBaselineGitAdapter().describe(root));
        const label = options.label ?? describe(packageRoot);
        BaselineRevisions.validateLabel(label);
        const build = dependencies.build ?? BaselineBuilder.build;
        const resolveRelease = dependencies.resolveRelease ?? BaselineReleases.resolve;
        const loadInputs = dependencies.loadInputs ?? BaselineInputLoader.load;
        const write = dependencies.write ?? BaselineResultWriter.write;
        const collectEnvironment = dependencies.collectEnvironment ?? BaselineCli.collectEnvironment;
        const before = collectEnvironment();
        const built = resolveRelease(options.revision, packageRoot) ?? await build({
            packageRoot,
            revision: options.revision,
            reuseBuild: options.reuseBuild,
        });
        const inputs = await loadInputs(options.inputs);
        const after = collectEnvironment();
        const environment: BaselineEnvironmentMetadata = {
            ...after,
            load: { before: before.load.before, after: after.load.after },
        };
        const result = BaselineResults.create({
            build: built,
            inputs,
            environment,
            label,
            recordedAt: (dependencies.now?.() ?? new Date()).toISOString(),
        });
        const output = await write(packageRoot, result, { force: options.force });
        return { result, output };
    }

    /**
     * Removes resources left by an interrupted build.
     *
     * @param argv Arguments after perf:baseline.
     * @param dependencies Injectable cleanup operation.
     */
    public static async cleanup(argv: string[], dependencies: BaselineCliDependencies = {}): Promise<void> {
        const options = BaselineCli.parseArgs(argv);
        if (!options.revision || options.help) {
            throw new Error('Cleanup requires exactly one revision');
        }
        const packageRoot = dependencies.packageRoot ?? PACKAGE_ROOT;
        const cleanup = dependencies.cleanup ?? BaselineBuilder.cleanup;
        const cleanupWriter = dependencies.cleanupWriter ?? BaselineResultWriter.cleanup;
        const cleanupInputs = dependencies.cleanupInputs ?? BaselineInputProducer.cleanup;
        await Promise.all([
            cleanup({ packageRoot, revision: options.revision }),
            cleanupWriter(packageRoot),
            cleanupInputs(packageRoot),
        ]);
    }

    /**
     * Runs the command and reports machine-readable status.
     *
     * @param argv Arguments after perf:baseline.
     * @param dependencies Injectable command operations.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[], dependencies: BaselineCliDependencies = {}): Promise<number> {
        try {
            const options = BaselineCli.parseArgs(argv);
            if (options.help) {
                process.stdout.write(BaselineCli.helpText());
                return 0;
            }
            if (options.cleanup) {
                await BaselineCli.cleanup(argv, dependencies);
                process.stderr.write(`${JSON.stringify({
                    status: PerformanceCommandStatus.Ok,
                    cleanup: options.revision,
                })}\n`);
                return 0;
            }
            const { result, output } = await BaselineCli.run(argv, dependencies);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Ok,
                path: output.path,
                measuredCells: result.cells.filter((cell) => cell.status !== BaselineCellStatus.Unavailable).length,
            })}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }

    /**
     * Returns command help without starting any operation.
     *
     * @returns Usage text.
     */
    public static helpText(): string {
        return [
            'Usage: pnpm perf:baseline <rev> [options]',
            '',
            'Build or reuse <rev> and write test/benchmarks/baselines/<label>.json.',
            'Use v4 or 5.0.1 as <rev> to record an installed release without a build.',
            'The default label is git describe --always --tags --match agtree-v*.',
            '',
            'Options:',
            '  --label <label>     Set the label, which is also the file name.',
            '  --input <file>      Select a normalized result. Repeat as needed.',
            '  --input=<file>      Select a normalized result with inline syntax.',
            '  --reuse-build      Reuse an existing verified build (default).',
            '  --no-reuse-build   Refuse to reuse an existing verified build.',
            '  --force            Replace an existing baseline file.',
            '  --cleanup          Remove interrupted build, input, and writer files.',
            '  --help             Print this help.',
            '',
        ].join('\n');
    }

    /**
     * Collects current Node and machine metadata without reading the caller Git worktree.
     *
     * @returns Current runtime, machine, and load metadata.
     */
    private static collectEnvironment(): BaselineEnvironmentMetadata {
        const processors = cpus();
        const load = loadavg();
        return {
            runtime: {
                type: RuntimeKind.Node,
                version: process.version,
                v8: process.versions.v8,
                browser: null,
                playwrightRevision: null,
            },
            os: { platform: platform(), release: release(), arch: arch() },
            cpu: { model: processors[0]?.model ?? 'unknown', cores: processors.length || 1 },
            memGb: totalmem() / 1024 ** 3,
            load: { before: load, after: load },
        };
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await BaselineCli.main(process.argv.slice(2));
}
