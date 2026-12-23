import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { Command } from 'commander';

import { CliOptions } from '../../shared/cli-options';
import { OperationStatus } from '../../shared/status';

import { CurrentAgTreeAcceptanceAdapter } from './agtree';
import { EngineAcceptanceCommand } from './command';
import { type EngineAcceptanceDistInspection, EngineAcceptanceDistStatus } from './dist-status';
import { EngineAcceptanceVersionError } from './errors';
import { EngineAcceptanceGenerator } from './generator';
import { EngineAcceptanceInfraError } from './infra-error';
import { EngineAcceptanceReportFactory } from './report';
import type { EngineAcceptanceAdapter, EngineAcceptanceCase, EngineAcceptanceMetadata } from './types';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REPOSITORY_ROOT = path.resolve(PACKAGE_ROOT, '../..');
const REPORT_DIRECTORY = path.join(PACKAGE_ROOT, '.vitest', 'differential', 'engine-acceptance');
const execFileAsync = promisify(execFile);

/**
 * Exact versions returned by the released-engine adapter.
 */
export interface ReleasedEngineVersions {
    /**
     * Released TSUrlFilter version.
     */
    readonly engineVersion: string;

    /**
     * AGTree version resolved from the released engine.
     */
    readonly engineAgTreeVersion: string;
}

/**
 * Constructor and static methods exposed by the released-engine adapter.
 */
export interface ReleasedEngineAdapterConstructor {
    /**
     * Creates the released-engine acceptance adapter.
     */
    new (): EngineAcceptanceAdapter;

    /**
     * Verifies the exact released package versions.
     *
     * @returns Exact released versions.
     */
    exactVersions(): Promise<ReleasedEngineVersions>;

    /**
     * Reads modifier names from the released engine.
     *
     * @returns Released modifier names.
     */
    modifierNames(): string[];
}

/**
 * Dynamically loaded released-engine module.
 */
export interface ReleasedEngineModule {
    /**
     * Released-engine adapter export.
     */
    readonly ReleasedEngineAcceptanceAdapter: ReleasedEngineAdapterConstructor;
}

/**
 * Local command dependencies that tests can replace without changing shared files.
 */
export interface EngineAcceptanceCliDependencies {
    /**
     * Dynamically imports the released-engine adapter.
     */
    readonly loadReleasedEngine: () => Promise<ReleasedEngineModule>;

    /**
     * Generates the reviewed case set from released modifier names.
     */
    readonly generateCases: (engineNames: readonly string[]) => EngineAcceptanceCase[];

    /**
     * Runs Git and returns trimmed standard output.
     */
    readonly git: (args: readonly string[]) => Promise<string>;

    /**
     * Reads dist/index.js and compares source mtimes.
     */
    readonly inspectDist: () => Promise<EngineAcceptanceDistInspection>;

    /**
     * Writes both report files.
     */
    readonly writeReports: (
        jsonPath: string,
        markdownPath: string,
        json: string,
        markdown: string,
    ) => Promise<void>;
}

/**
 * Offline engine-acceptance drift-register command line interface.
 */
export class EngineAcceptanceCli {
    /**
     * Generates and writes the report.
     *
     * @param argv Command arguments. No arguments are supported.
     * @param overrides Test replacements for local infrastructure.
     *
     * @returns Zero for a valid report, one for failed checks, or two for unavailable infrastructure.
     */
    public static async main(
        argv: readonly string[],
        overrides: Partial<EngineAcceptanceCliDependencies> = {},
    ): Promise<number> {
        const dependencies: EngineAcceptanceCliDependencies = {
            loadReleasedEngine: () => import('./released-engine'),
            generateCases: EngineAcceptanceGenerator.generate,
            git: EngineAcceptanceCli.git,
            inspectDist: () => EngineAcceptanceDistStatus.inspect(
                path.join(PACKAGE_ROOT, 'src'),
                path.join(PACKAGE_ROOT, 'dist', 'index.js'),
            ),
            writeReports: EngineAcceptanceCli.writeReports,
            ...overrides,
        };
        try {
            CliOptions.parse(new Command(), argv);
            const releasedModule = await EngineAcceptanceCli.infra(
                'Load the released-engine adapter',
                dependencies.loadReleasedEngine,
            );
            const Adapter = releasedModule.ReleasedEngineAcceptanceAdapter;
            const versions = await EngineAcceptanceCli.exactVersions(Adapter);
            const engineNames = await EngineAcceptanceCli.infra(
                'Read released-engine modifier names',
                async () => Adapter.modifierNames(),
            );
            const cases = dependencies.generateCases(engineNames);
            const repeatedCases = dependencies.generateCases(engineNames);
            if (JSON.stringify(cases) !== JSON.stringify(repeatedCases)) {
                throw new Error('Engine-acceptance generation is not deterministic');
            }
            const metadata = await EngineAcceptanceCli.metadata(
                cases.map(({ input }) => input),
                versions,
                dependencies,
            );
            const engine = await EngineAcceptanceCli.infra(
                'Initialize the released-engine adapter',
                async () => new Adapter(),
            );
            const result = EngineAcceptanceCommand.run({
                cases,
                agTree: new CurrentAgTreeAcceptanceAdapter(),
                engine,
                metadata,
            });
            const json = EngineAcceptanceReportFactory.serialize(result.report);
            const markdown = EngineAcceptanceReportFactory.renderMarkdown(result.report);
            const jsonPath = path.join(REPORT_DIRECTORY, 'report.json');
            const markdownPath = path.join(REPORT_DIRECTORY, 'report.md');
            await EngineAcceptanceCli.infra(
                'Write engine-acceptance reports',
                () => dependencies.writeReports(jsonPath, markdownPath, json, markdown),
            );
            process.stdout.write(`${JSON.stringify({
                status: result.report.status,
                inputs: result.report.generation.inputCount,
                uniqueRuleTexts: result.report.generation.uniqueInputCount,
                comparisons: result.report.summary.comparisons,
                differences: result.report.summary.differences,
                agTreeDistStale: result.report.metadata.agTreeDistStale,
                reportJson: path.relative(PACKAGE_ROOT, jsonPath),
                reportMarkdown: path.relative(PACKAGE_ROOT, markdownPath),
            })}\n`);
            return result.exitCode;
        } catch (error) {
            const infrastructureUnavailable = error instanceof EngineAcceptanceInfraError;
            process.stdout.write(`${JSON.stringify({
                status: infrastructureUnavailable ? OperationStatus.InfraUnavailable : OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return infrastructureUnavailable ? 2 : 1;
        }
    }

    /**
     * Collects deterministic reproduction metadata.
     *
     * @param inputs Generated rule texts.
     * @param versions Verified released package versions.
     * @param dependencies Local command dependencies.
     *
     * @returns Report metadata without timestamps or load measurements.
     */
    private static async metadata(
        inputs: readonly string[],
        versions: ReleasedEngineVersions,
        dependencies: EngineAcceptanceCliDependencies,
    ): Promise<EngineAcceptanceMetadata> {
        const [revision, dirty, dist] = await Promise.all([
            EngineAcceptanceCli.infra('Read the AGTree revision', () => dependencies.git(['rev-parse', 'HEAD'])),
            EngineAcceptanceCli.infra(
                'Read the AGTree working-tree status',
                () => dependencies.git(['status', '--porcelain']),
            ),
            EngineAcceptanceCli.infra('Read AGTree dist freshness', dependencies.inspectDist),
        ]);
        return {
            command: 'pnpm test:differential:engine-acceptance',
            agTreeRevision: revision,
            agTreeDirty: dirty.length > 0,
            agTreeDistSha256: createHash('sha256').update(dist.contents).digest('hex'),
            agTreeDistStale: dist.stale,
            engineAlias: 'tsurlfilter-v7',
            engineVersion: versions.engineVersion,
            engineAgTreeVersion: versions.engineAgTreeVersion,
            runtime: `node-${process.version}`,
            os: `${os.type()} ${os.release()} ${os.arch()}`,
            cpu: `${os.cpus()[0]?.model ?? 'unknown'} ${os.arch()}`,
            inputSha256: createHash('sha256').update(JSON.stringify(inputs)).digest('hex'),
        };
    }

    /**
     * Preserves version failures and classifies other released-module errors as infrastructure failures.
     *
     * @param Adapter Released-engine adapter constructor.
     *
     * @returns Exact released versions.
     */
    private static async exactVersions(Adapter: ReleasedEngineAdapterConstructor): Promise<ReleasedEngineVersions> {
        try {
            return await Adapter.exactVersions();
        } catch (error) {
            if (error instanceof EngineAcceptanceVersionError) {
                throw error;
            }
            throw new EngineAcceptanceInfraError('Resolve released package versions', error);
        }
    }

    /**
     * Wraps a local infrastructure operation with its public error type.
     *
     * @param operation Operation being attempted.
     * @param action Local operation.
     *
     * @returns Operation result.
     */
    private static async infra<T>(operation: string, action: () => Promise<T> | T): Promise<T> {
        try {
            return await action();
        } catch (error) {
            if (error instanceof EngineAcceptanceInfraError || error instanceof EngineAcceptanceVersionError) {
                throw error;
            }
            throw new EngineAcceptanceInfraError(operation, error);
        }
    }

    /**
     * Runs Git without a shell.
     *
     * @param args Git arguments.
     *
     * @returns Trimmed standard output.
     */
    private static async git(args: readonly string[]): Promise<string> {
        const result = await execFileAsync('git', [...args], {
            cwd: REPOSITORY_ROOT,
            encoding: 'utf8',
        });
        return result.stdout.trim();
    }

    /**
     * Creates the report directory and writes both reports.
     *
     * @param jsonPath Machine-readable report path.
     * @param markdownPath Markdown report path.
     * @param json Serialized machine-readable report.
     * @param markdown Rendered Markdown report.
     */
    private static async writeReports(
        jsonPath: string,
        markdownPath: string,
        json: string,
        markdown: string,
    ): Promise<void> {
        await mkdir(REPORT_DIRECTORY, { recursive: true });
        await Promise.all([
            writeFile(jsonPath, json, 'utf8'),
            writeFile(markdownPath, markdown, 'utf8'),
        ]);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await EngineAcceptanceCli.main(process.argv.slice(2));
}
