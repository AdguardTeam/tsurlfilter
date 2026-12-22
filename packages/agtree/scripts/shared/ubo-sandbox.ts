/* eslint-disable max-classes-per-file -- Runner and session share one sandbox boundary. */

/* eslint-disable no-await-in-loop -- Sequential checks keep each cached path stable while it is staged. */

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import {
    chmod,
    lstat,
    mkdir,
    mkdtemp,
    open,
    realpath,
    rm,
    writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CorpusAcquisition, type CorpusManifest } from './acquisition';
import { CorpusFileRole, type UboDifferentialLock } from './lock';
import { BoundedNdjsonReader } from './ndjson';
import {
    UboComparativeMode,
    UboComparativeRecordKind,
    UboTimingLevel,
    UboTimingWorkload,
} from './providers/ubo-comparative-protocol';
import {
    UboChildMode,
    type UboIncludeRecord,
    type UboLineRecord,
    type UboProbeName,
    UboProvider,
    UboRecordKind,
    UboSuite,
} from './providers/ubo-provider';
import { OperationStatus } from './status';

export { UboTimingLevel, UboTimingWorkload };

const ENTRY_DIRECTORY = fileURLToPath(new URL('./ubo-sandbox/', import.meta.url));
const CHILD_ENTRY = path.join(ENTRY_DIRECTORY, 'child.mjs');
const COMPARATIVE_ENTRY = path.join(ENTRY_DIRECTORY, 'comparative.mjs');
const PROBE_ENTRY = path.join(ENTRY_DIRECTORY, 'probe.mjs');
const CHUNK_CORE_ENTRY = fileURLToPath(new URL('../perf/chunk-minimum-core.mjs', import.meta.url));
const MINIMAL_ENVIRONMENT = Object.freeze({ PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' });
const NETWORK_PROFILE = '(version 1)(allow default)(deny network*)';

/**
 * Parser options used for differential execution.
 */
export interface UboParserOptions {
    /**
     * Whether uAssets are trusted sources.
     */
    trustedSource: true;

    /**
     * Maximum network token length used by uBO.
     */
    maxTokenLength: number;

    /**
     * Whether native CSS :has() is available.
     */
    nativeCssHas: boolean;

    /**
     * Whether response body filtering is available.
     */
    canFilterResponseBody: boolean;

    /**
     * Whether interactive parser nodes are retained.
     */
    interactive: boolean;
}

/**
 * Locked identity of one selected file.
 */
export interface UboSandboxFileIdentity {
    /**
     * Repository-relative file path.
     */
    file: string;

    /**
     * Locked byte count.
     */
    bytes: number;

    /**
     * Locked SHA-256 digest.
     */
    sha256: string;
}

/**
 * Header emitted by the sandbox child.
 */
export interface UboSandboxHeader {
    /**
     * NDJSON record discriminator.
     */
    kind: UboRecordKind.Header;

    /**
     * Reference side identifier.
     */
    side: 'ubo';

    /**
     * Selected corpus suite.
     */
    suite: UboSuite;

    /**
     * UBO preparser environment.
     */
    env: string[];

    /**
     * Differential parser options.
     */
    options: UboParserOptions;

    /**
     * Unexpanded include graph.
     */
    includes: UboIncludeRecord[];

    /**
     * Selected files and their locked identities.
     */
    files: UboSandboxFileIdentity[];
}

/**
 * One parsed uBO logical line.
 */
export interface UboSandboxLineRecord extends UboLineRecord {
    /**
     * Whether any active include chain reaches the file.
     */
    chainActive: boolean;

    /**
     * Whether uBO accepted the logical line.
     */
    accepted: boolean;

    /**
     * Whether the line has an exception marker.
     */
    exception: boolean;

    /**
     * Numeric uBO AST type, or null after a throw.
     */
    type: number | null;

    /**
     * Numeric uBO AST flavor, or null after a throw.
     */
    flavor: number | null;

    /**
     * Whether uBO classified a network rule.
     */
    network: boolean;

    /**
     * Whether uBO recognized a regular-expression network pattern.
     */
    regex: boolean;

    /**
     * Numeric parser error or thrown error name.
     */
    error: number | string | null;

    /**
     * Whether uBO marked the line unsupported.
     */
    unsupported: boolean;

    /**
     * Whether parsing threw an exception.
     */
    thrown: boolean;

    /**
     * Whether XPath validation is unavailable without a document.
     */
    xpathUnvalidated: boolean;

    /**
     * Raw canonical record emitted by the sandbox child, when available.
     */
    canonical?: unknown;

    /**
     * Corpus revision key used by registry counts.
     */
    corpusRevision?: string;

    /**
     * Whether the line comes from a committed fixture corpus.
     */
    fixture?: boolean;
}

/**
 * Counts for one selected file.
 */
export interface UboSandboxFileCount {
    /**
     * Repository-relative file path.
     */
    file: string;

    /**
     * Logical line count.
     */
    lines: number;

    /**
     * Emitted non-empty record count.
     */
    records: number;

    /**
     * Empty logical line count.
     */
    empty: number;

    /**
     * Inactive logical line count.
     */
    inactive: number;

    /**
     * XPath lines left unvalidated.
     */
    xpathUnvalidated: number;
}

/**
 * Footer emitted by the sandbox child.
 */
export interface UboSandboxFooter {
    /**
     * NDJSON record discriminator.
     */
    kind: UboRecordKind.Footer;

    /**
     * Selected file count.
     */
    files: number;

    /**
     * Logical line count.
     */
    lines: number;

    /**
     * Emitted non-empty record count.
     */
    records: number;

    /**
     * Empty logical line count.
     */
    empty: number;

    /**
     * Inactive logical line count.
     */
    inactive: number;

    /**
     * XPath lines left unvalidated.
     */
    xpathUnvalidated: number;

    /**
     * Counts for each selected file.
     */
    fileCounts: UboSandboxFileCount[];
}

/**
 * Operating-system command used to start the sandbox.
 */
export interface UboSandboxCommand {
    /**
     * Executable path or name.
     */
    executable: string;

    /**
     * Executable arguments, including the Node.js command.
     */
    args: string[];
}

/**
 * Sandboxed uBO execution input.
 */
export interface UboSandboxOptions {
    /**
     * Validated uBO parser and list lock.
     */
    lock: UboDifferentialLock;

    /**
     * Shared corpus cache root.
     */
    cacheRoot: string;

    /**
     * Small or full corpus suite.
     */
    suite: UboSuite;

    /**
     * Child timeout in milliseconds.
     */
    timeoutMs?: number;

    /**
     * V8 old-space heap limit in MiB.
     */
    heapSizeMb?: number;

    /**
     * Node.js executable path.
     */
    nodePath?: string;

    /**
     * Maximum output bytes allowed in one NDJSON line.
     */
    maxOutputLineBytes?: number;

    /**
     * Maximum output bytes allowed in the complete NDJSON stream.
     */
    maxOutputBytes?: number;
}

/**
 * Sandboxed uBO execution outcome.
 */
export interface UboSandboxResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral error or unavailable-cache message.
     */
    error?: string;

    /**
     * Parsed child header.
     */
    header?: UboSandboxHeader;

    /**
     * Parsed child footer.
     */
    footer?: UboSandboxFooter;

    /**
     * Parsed non-empty logical line records.
     */
    records: UboSandboxLineRecord[];
}

/**
 * Outcome of one persistent evaluation batch.
 */
export interface UboSandboxEvaluationResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral failure message.
     */
    error?: string;

    /**
     * One parsed record per evaluated line, in input order.
     */
    records: UboSandboxLineRecord[];
}

/**
 * Options for one persistent evaluation session.
 */
export interface UboSandboxSessionOptions {
    /**
     * Validated uBO parser and list lock.
     */
    lock: UboDifferentialLock;

    /**
     * Shared corpus cache root.
     */
    cacheRoot: string;

    /**
     * Per-request timeout in milliseconds.
     */
    timeoutMs?: number;

    /**
     * V8 old-space heap limit in MiB.
     */
    heapSizeMb?: number;

    /**
     * Node.js executable path.
     */
    nodePath?: string;

    /**
     * Maximum output bytes allowed in one NDJSON line.
     */
    maxOutputLineBytes?: number;

    /**
     * Maximum output bytes allowed in the complete NDJSON stream.
     */
    maxOutputBytes?: number;
}

/**
 * Outcome of the uBO preparser for one source text.
 */
export interface UboSandboxKeptRangesResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral failure message.
     */
    error?: string;

    /**
     * Start and end offsets of the active parts of the text, in pairs.
     */
    keptRanges?: number[];
}

/**
 * Persistent reference evaluator contract used by command orchestration.
 */
export interface UboSandboxEvaluator {
    /**
     * Finds the parts of a list that the uBO preparser keeps for the sandbox environment.
     *
     * @param source Complete list text without a leading BOM.
     *
     * @returns Active ranges for `UboProvider.logicalLines`.
     */
    keptRanges(source: string): Promise<UboSandboxKeptRangesResult>;

    /**
     * Evaluates lines in order.
     *
     * @param lines Logical line texts.
     *
     * @returns One parsed record per line.
     */
    evaluate(lines: readonly string[]): Promise<UboSandboxEvaluationResult>;

    /**
     * Releases the child process and private staging directory.
     */
    close(): Promise<void>;
}

/**
 * Outcome of opening a persistent evaluation session.
 */
export interface UboSandboxSessionOpenResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral failure message.
     */
    error?: string;

    /**
     * Open evaluator when the sandbox started successfully.
     */
    evaluator?: UboSandboxEvaluator;
}

/**
 * Sandboxed comparative execution input.
 */
export interface UboComparativeOptions extends Omit<UboSandboxOptions, 'suite'> {
    /**
     * Shared input text prepared outside measurement.
     */
    inputText: string;

    /**
     * Rotating rounds in timing mode.
     */
    rounds?: number;

    /**
     * Minimum warm-up passes shared with the TypeScript measurement core. Timing mode requires at least
     * `UboSandboxRunner.minimumWarmupPasses`, which is also the default.
     */
    warmupPasses?: number;

    /**
     * Minimum warm-up duration shared with the TypeScript measurement core.
     */
    warmupNs?: number;

    /**
     * Chunk target shared with the TypeScript measurement core.
     */
    chunkTargetNs?: number;
}

/**
 * One timing sample produced inside the uBO child.
 */
export interface UboTimingSample {
    /**
     * Comparison level.
     */
    level: UboTimingLevel;

    /**
     * Compared workload.
     */
    workload: UboTimingWorkload;

    /**
     * Active non-empty input lines.
     */
    linesTotal: number;

    /**
     * Common accepted lines.
     */
    linesUsed: number;

    /**
     * Composite chunk-minimum cost per line.
     */
    nsPerLine: number;

    /**
     * Observed warm-up pass count.
     */
    warmupPasses: number;
}

/**
 * Sandboxed preparation or timing outcome.
 */
export interface UboComparativeResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral error or unavailable-cache message.
     */
    error?: string;

    /**
     * Active non-empty input line count.
     */
    linesTotal: number;

    /**
     * Accepted lines emitted in preparation mode.
     */
    lines: string[];

    /**
     * Timing samples emitted in timing mode.
     */
    samples: UboTimingSample[];
}

/**
 * Restriction probe input.
 */
export interface UboSandboxProbeOptions {
    /**
     * Child timeout in milliseconds.
     */
    timeoutMs?: number;

    /**
     * V8 old-space heap limit in MiB.
     */
    heapSizeMb?: number;

    /**
     * Node.js executable path.
     */
    nodePath?: string;
}

/**
 * One refused operation recorded by the probe.
 */
export interface UboProbeRecord {
    /**
     * Public probe name.
     */
    name: UboProbeName;

    /**
     * Whether the operation was refused.
     */
    refused: boolean;

    /**
     * Node.js error code or error class.
     */
    code?: string;
}

/**
 * Restriction probe outcome.
 */
export interface UboSandboxProbeResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral failure message.
     */
    error?: string;

    /**
     * Individual restriction results.
     */
    probes: UboProbeRecord[];
}

/**
 * Sandboxed child entry, read access, and heap limit.
 */
interface SandboxChildOptions {
    /**
     * Child module path.
     */
    entry: string;

    /**
     * Child module arguments.
     */
    entryArguments: string[];

    /**
     * Allowed filesystem read paths.
     */
    readDirectories: string[];

    /**
     * Node.js executable path.
     */
    nodePath: string;

    /**
     * V8 old-space heap limit in MiB.
     */
    heapSizeMb: number;
}

/**
 * Limits and input of one complete sandboxed process run.
 */
interface SandboxProcessOptions extends SandboxChildOptions {
    /**
     * Optional trusted standard input.
     */
    input?: string;

    /**
     * Child timeout in milliseconds.
     */
    timeoutMs: number;

    /**
     * Maximum bytes in one output line.
     */
    maxOutputLineBytes: number;

    /**
     * Maximum bytes in the complete output stream.
     */
    maxOutputBytes: number;

    /**
     * Maximum bytes in the diagnostic stream.
     */
    maxDiagnosticBytes: number;
}

/**
 * Completed sandbox process streams.
 */
interface SandboxProcessResult {
    /**
     * Exit code, or null after a signal.
     */
    code: number | null;

    /**
     * Incrementally read NDJSON output lines.
     */
    lines: string[];

    /**
     * Standard error text.
     */
    stderr: string;

    /**
     * Start or timeout error message.
     */
    error?: string;

    /**
     * Whether required operating-system isolation is unavailable.
     */
    infrastructureUnavailable?: boolean;
}

/**
 * Offline uBO sandbox runner.
 */
export class UboSandboxRunner {
    /**
     * Default maximum bytes in one output line.
     */
    public static readonly maximumOutputLineBytes = 1_048_576;

    /**
     * Default maximum bytes in the complete output stream.
     */
    public static readonly maximumOutputBytes = 268_435_456;

    /**
     * Default maximum bytes in the diagnostic stream.
     */
    public static readonly maximumDiagnosticBytes = 8192;

    /**
     * Minimum warm-up passes of a valid comparative timing run.
     */
    public static readonly minimumWarmupPasses = 8;

    /**
     * Starts a child with Node permissions, a minimal environment, and the operating-system network sandbox.
     *
     * Every child that can load parser code starts here, so all entry points share one sandbox boundary.
     *
     * @param options Child entry, read access, and heap limit.
     *
     * @returns Started child process.
     *
     * @throws Error when the platform has no supported sandbox.
     */
    public static spawnChild(options: SandboxChildOptions): ChildProcessWithoutNullStreams {
        const { executable, args } = UboSandboxRunner.createCommand(process.platform, options.nodePath, [
            '--permission',
            ...options.readDirectories.map((directory) => `--allow-fs-read=${directory}`),
            '--disallow-code-generation-from-strings',
            '--no-experimental-sqlite',
            `--max-old-space-size=${options.heapSizeMb}`,
            options.entry,
            ...options.entryArguments,
        ]);
        return spawn(executable, args, {
            env: MINIMAL_ENVIRONMENT,
            shell: false,
            stdio: ['pipe', 'pipe', 'pipe'],
        });
    }

    /**
     * Constructs the operating-system isolation command.
     *
     * @param platform Node.js platform.
     * @param nodePath Node.js executable path.
     * @param nodeArguments Node.js arguments.
     *
     * @returns Isolation command and arguments.
     */
    public static createCommand(
        platform: NodeJS.Platform,
        nodePath: string,
        nodeArguments: string[],
    ): UboSandboxCommand {
        if (platform === 'darwin') {
            return {
                executable: '/usr/bin/sandbox-exec',
                args: ['-p', NETWORK_PROFILE, nodePath, ...nodeArguments],
            };
        }
        if (platform === 'linux') {
            return {
                executable: 'unshare',
                args: ['--user', '--map-root-user', '--net', '--', nodePath, ...nodeArguments],
            };
        }
        throw new Error('The uBO sandbox supports macOS and Linux');
    }

    /**
     * Detects unavailable Linux user namespaces without selecting a weaker command.
     *
     * @param platform Node.js platform.
     * @param code Process exit code.
     * @param stderr Process standard error.
     * @param errorCode Optional process start error code.
     *
     * @returns True when Linux namespace infrastructure is unavailable.
     */
    public static isUserNamespaceUnavailable(
        platform: NodeJS.Platform,
        code: number | null,
        stderr: string,
        errorCode?: string,
    ): boolean {
        if (platform !== 'linux') {
            return false;
        }
        if (errorCode === 'ENOENT') {
            return true;
        }
        const mapping = String.raw`write failed \/proc\/self\/(?:uid_map|gid_map|setgroups)`;
        const diagnosticPrefix = new RegExp(
            String.raw`^unshare: (?:unshare failed|unshare\(0x[\da-f]+\)|${mapping}): `,
            'i',
        ).exec(stderr);
        const diagnosticError = diagnosticPrefix ? stderr.slice(diagnosticPrefix[0].length) : '';
        const namespaceError = /^(?:operation not permitted|permission denied)(?:\r?\n|$)/i;
        return code !== null && code !== 0 && namespaceError.test(diagnosticError);
    }

    /**
     * Verifies the pinned cache and executes uBO with no write or network access.
     *
     * @param options Lock, cache, suite, and process limits.
     *
     * @returns Parsed NDJSON records or a public failure state.
     */
    public static async run(options: UboSandboxOptions): Promise<UboSandboxResult> {
        const verified = await CorpusAcquisition.verifyUboStaticClosure({
            lock: options.lock,
            cacheRoot: options.cacheRoot,
        });
        if (verified.status !== OperationStatus.Passed) {
            return {
                status: verified.status,
                error: verified.error,
                records: [],
            };
        }
        let stagingDirectory: string | undefined;
        try {
            const cacheDirectory = await realpath(verified.cacheDirectory);
            stagingDirectory = await UboSandboxRunner.stageVerifiedFiles({
                cacheDirectory,
                manifest: verified.manifest,
                suite: options.suite,
            });
            stagingDirectory = await realpath(stagingDirectory);
            await UboSandboxRunner.writeManifest(stagingDirectory, verified.manifest);
            const result = await UboSandboxRunner.execute({
                entry: CHILD_ENTRY,
                entryArguments: [UboChildMode.Run, stagingDirectory, options.suite],
                readDirectories: [stagingDirectory, ENTRY_DIRECTORY],
                nodePath: options.nodePath ?? process.execPath,
                timeoutMs: options.timeoutMs ?? 120_000,
                heapSizeMb: options.heapSizeMb ?? 512,
                maxOutputLineBytes: options.maxOutputLineBytes ?? UboSandboxRunner.maximumOutputLineBytes,
                maxOutputBytes: options.maxOutputBytes ?? UboSandboxRunner.maximumOutputBytes,
                maxDiagnosticBytes: UboSandboxRunner.maximumDiagnosticBytes,
            });
            if (result.error || result.code !== 0) {
                return {
                    status: result.infrastructureUnavailable
                        ? OperationStatus.InfraUnavailable
                        : OperationStatus.Failed,
                    error: UboSandboxRunner.processError('uBO sandbox', result),
                    records: [],
                };
            }
            return UboSandboxRunner.parseRunOutput(result.lines);
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
                records: [],
            };
        } finally {
            if (stagingDirectory) {
                await rm(stagingDirectory, { recursive: true, force: true });
            }
        }
    }

    /**
     * Prepares commonly accepted lines with the pinned parser in its sandbox.
     *
     * @param options Lock, cache, and shared input text.
     *
     * @returns Accepted lines or an explicit unavailable state.
     */
    public static async prepareComparative(options: UboComparativeOptions): Promise<UboComparativeResult> {
        return UboSandboxRunner.runComparative(options, UboComparativeMode.Prepare);
    }

    /**
     * Times parser-only and extraction loops inside the uBO sandbox.
     *
     * @param options Lock, cache, shared input text, and rounds.
     *
     * @returns Timing samples or an explicit unavailable state.
     */
    public static async runComparativeTiming(options: UboComparativeOptions): Promise<UboComparativeResult> {
        return UboSandboxRunner.runComparative(options, UboComparativeMode.Timing);
    }

    /**
     * Proves the filesystem, process, worker, network, code-generation, and SQLite restrictions.
     *
     * A parent-owned loopback listener distinguishes a refused connection from an
     * offline host, so the network probe cannot pass without isolation.
     *
     * @param options Probe process limits.
     *
     * @returns Individual probe outcomes.
     */
    public static async probe(options: UboSandboxProbeOptions = {}): Promise<UboSandboxProbeResult> {
        const listener = createServer((socket) => {
            socket.end('HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n');
        });
        let port: number;
        try {
            port = await new Promise<number>((resolve, reject) => {
                listener.once('error', reject);
                listener.listen(0, '127.0.0.1', () => {
                    const address = listener.address();
                    if (!address || typeof address === 'string') {
                        reject(new Error('The sandbox probe listener has no loopback port'));
                        return;
                    }
                    resolve(address.port);
                });
            });
        } catch (error) {
            listener.close();
            return {
                status: OperationStatus.Failed,
                error: `Sandbox probe listener failed: ${error instanceof Error ? error.message : String(error)}`,
                probes: [],
            };
        }
        let result: SandboxProcessResult;
        try {
            result = await UboSandboxRunner.execute({
                entry: PROBE_ENTRY,
                entryArguments: [String(port)],
                readDirectories: [ENTRY_DIRECTORY],
                nodePath: options.nodePath ?? process.execPath,
                timeoutMs: options.timeoutMs ?? 15_000,
                heapSizeMb: options.heapSizeMb ?? 128,
                maxOutputLineBytes: UboSandboxRunner.maximumOutputLineBytes,
                maxOutputBytes: UboSandboxRunner.maximumOutputBytes,
                maxDiagnosticBytes: UboSandboxRunner.maximumDiagnosticBytes,
            });
        } finally {
            listener.close();
        }
        let parsed: { probes: UboProbeRecord[]; passed?: boolean };
        try {
            parsed = UboSandboxRunner.parseProbeOutput(result.lines);
        } catch {
            return {
                status: OperationStatus.Failed,
                error: 'Sandbox probe returned invalid NDJSON',
                probes: [],
            };
        }
        if (result.error || result.code !== 0) {
            return {
                status: result.infrastructureUnavailable
                    ? OperationStatus.InfraUnavailable
                    : OperationStatus.Failed,
                error: UboSandboxRunner.processError('Sandbox probe', result),
                probes: parsed.probes,
            };
        }
        if (parsed.passed !== true) {
            return {
                status: OperationStatus.Failed,
                error: 'One or more sandbox restrictions were not refused',
                probes: parsed.probes,
            };
        }
        return {
            status: OperationStatus.Passed,
            probes: parsed.probes,
        };
    }

    /**
     * Parses probe records and the child's own verdict footer.
     *
     * @param lines Child NDJSON output lines.
     *
     * @returns Probe records and the footer verdict when present.
     *
     * @throws If a line is not valid JSON.
     */
    private static parseProbeOutput(lines: string[]): {
        probes: UboProbeRecord[];
        passed?: boolean;
    } {
        const values = lines.map((line) => JSON.parse(line) as {
            kind?: string;
            name?: string;
            refused?: boolean;
            passed?: boolean;
        });
        const footer = values.find((value) => value.kind === UboRecordKind.Footer);
        const probes = values.filter((value): value is UboProbeRecord => (
            typeof value === 'object' && value !== null && 'name' in value && 'refused' in value
        ));
        return {
            probes,
            ...(typeof footer?.passed === 'boolean' ? { passed: footer.passed } : {}),
        };
    }

    /**
     * Runs one comparative operation with the existing verified sandbox boundary.
     *
     * @param options Lock, cache, and shared input text.
     * @param mode Preparation or timing operation.
     *
     * @returns Parsed accepted lines or timing samples.
     */
    private static async runComparative(
        options: UboComparativeOptions,
        mode: UboComparativeMode,
    ): Promise<UboComparativeResult> {
        const warmupPasses = options.warmupPasses ?? UboSandboxRunner.minimumWarmupPasses;
        if (mode === UboComparativeMode.Timing
            && (!Number.isInteger(warmupPasses) || warmupPasses < UboSandboxRunner.minimumWarmupPasses)) {
            return {
                status: OperationStatus.Failed,
                error: `Comparative timing requires at least ${UboSandboxRunner.minimumWarmupPasses} warm-up passes`,
                linesTotal: 0,
                lines: [],
                samples: [],
            };
        }
        const verified = await CorpusAcquisition.verifyUboStaticClosure({
            lock: options.lock,
            cacheRoot: options.cacheRoot,
        });
        if (verified.status !== OperationStatus.Passed) {
            return {
                status: verified.status,
                error: verified.error,
                linesTotal: 0,
                lines: [],
                samples: [],
            };
        }
        let stagingDirectory: string | undefined;
        try {
            const cacheDirectory = await realpath(verified.cacheDirectory);
            stagingDirectory = await UboSandboxRunner.stageVerifiedFiles({
                cacheDirectory,
                manifest: verified.manifest,
                suite: UboSuite.Small,
            });
            stagingDirectory = await realpath(stagingDirectory);
            await writeFile(path.join(stagingDirectory, 'comparative-input.txt'), options.inputText, {
                flag: 'wx',
                mode: 0o600,
            });
            const result = await UboSandboxRunner.execute({
                entry: COMPARATIVE_ENTRY,
                entryArguments: [
                    stagingDirectory,
                    mode,
                    String(options.rounds ?? 25),
                    String(warmupPasses),
                    String(options.warmupNs ?? 300_000_000),
                    String(options.chunkTargetNs ?? 400_000),
                ],
                input: JSON.stringify(verified.manifest),
                readDirectories: [stagingDirectory, ENTRY_DIRECTORY, CHUNK_CORE_ENTRY],
                nodePath: options.nodePath ?? process.execPath,
                timeoutMs: options.timeoutMs ?? 120_000,
                heapSizeMb: options.heapSizeMb ?? 512,
                maxOutputLineBytes: options.maxOutputLineBytes ?? UboSandboxRunner.maximumOutputLineBytes,
                maxOutputBytes: options.maxOutputBytes ?? UboSandboxRunner.maximumOutputBytes,
                maxDiagnosticBytes: UboSandboxRunner.maximumDiagnosticBytes,
            });
            if (result.error || result.code !== 0) {
                return {
                    status: result.infrastructureUnavailable
                        ? OperationStatus.InfraUnavailable
                        : OperationStatus.Failed,
                    error: UboSandboxRunner.processError('uBO comparative sandbox', result),
                    linesTotal: 0,
                    lines: [],
                    samples: [],
                };
            }
            return UboSandboxRunner.parseComparativeOutput(result.lines, mode);
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
                linesTotal: 0,
                lines: [],
                samples: [],
            };
        } finally {
            if (stagingDirectory) {
                await rm(stagingDirectory, { recursive: true, force: true });
            }
        }
    }

    /**
     * Validates one complete L0/L1 timing result from the sandbox child.
     *
     * @param lines Child NDJSON lines.
     *
     * @returns Parsed timing samples or an explicit failure.
     */
    public static parseComparativeTimingOutput(lines: string[]): UboComparativeResult {
        return UboSandboxRunner.parseComparativeOutput(lines, UboComparativeMode.Timing);
    }

    /**
     * Parses one comparative NDJSON stream and checks all counts.
     *
     * @param lines Child NDJSON lines.
     * @param mode Preparation or timing operation.
     *
     * @returns Parsed comparative result.
     */
    private static parseComparativeOutput(lines: string[], mode: UboComparativeMode): UboComparativeResult {
        try {
            const values = lines.map((line) => JSON.parse(line) as {
                kind?: string;
                text?: string;
                linesTotal?: number;
                linesUsed?: number;
            });
            if (mode === UboComparativeMode.Prepare) {
                const footer = values.find((value) => value.kind === UboComparativeRecordKind.Footer);
                const accepted = values.filter((value) => (
                    value.kind === UboComparativeRecordKind.Input && typeof value.text === 'string'
                ));
                if (!footer || footer.linesUsed !== accepted.length
                    || typeof footer.linesTotal !== 'number' || footer.linesTotal < accepted.length) {
                    throw new Error('uBO comparative preparation returned inconsistent counts');
                }
                return {
                    status: OperationStatus.Passed,
                    linesTotal: footer.linesTotal,
                    lines: accepted.map((value) => value.text as string),
                    samples: [],
                };
            }
            const samples = values.filter((value) => (
                value.kind === UboComparativeRecordKind.Timing
            )) as unknown as UboTimingSample[];
            const parserOnly = samples.filter((sample) => sample.level === UboTimingLevel.ParserOnly);
            const extraction = samples.filter((sample) => sample.level === UboTimingLevel.Extraction);
            const invalidShape = samples.length !== 2 || parserOnly.length !== 1 || extraction.length !== 1;
            const invalidSamples = samples.some((sample) => (
                !Object.values(UboTimingLevel).includes(sample.level)
                || !Object.values(UboTimingWorkload).includes(sample.workload)
                || (sample.level === UboTimingLevel.ParserOnly
                    ? sample.workload !== UboTimingWorkload.ParserOnly
                    : sample.workload !== UboTimingWorkload.Extraction)
                || !Number.isFinite(sample.nsPerLine) || sample.nsPerLine <= 0
                || !Number.isInteger(sample.linesTotal) || sample.linesTotal < 1
                || sample.linesUsed !== sample.linesTotal
                || sample.linesTotal !== samples[0].linesTotal
                || sample.warmupPasses < UboSandboxRunner.minimumWarmupPasses
            ));
            if (invalidShape || invalidSamples) {
                throw new Error('uBO comparative timing returned invalid or incomplete L0/L1 samples');
            }
            return {
                status: OperationStatus.Passed,
                linesTotal: samples[0].linesTotal,
                lines: [],
                samples,
            };
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
                linesTotal: 0,
                lines: [],
                samples: [],
            };
        }
    }

    /**
     * Copies verified regular files into a fresh private staging directory.
     *
     * @param options Staging options.
     * @param options.cacheDirectory Real cache directory.
     * @param options.manifest Trusted in-memory manifest.
     * @param options.suite Selected corpus suite.
     *
     * @returns Private staging directory.
     */
    public static async stageVerifiedFiles(options: {
        cacheDirectory: string;
        manifest: CorpusManifest;
        suite: UboSuite;
    }): Promise<string> {
        const stagingDirectory = await mkdtemp(path.join(tmpdir(), 'agtree-ubo-sandbox-'));
        try {
            await chmod(stagingDirectory, 0o700);
            const entry = options.manifest.repositories.uBO?.entry;
            const entryFile = options.manifest.files.find((file) => (
                file.repository === 'uBO' && file.path === entry && file.role === CorpusFileRole.UboModule
            ));
            if (!entry || !entryFile) {
                throw new Error('The trusted manifest has no locked uBO parser module entry');
            }
            const listPaths = options.manifest.files.filter((file) => (
                file.repository === 'uAssets' && file.role === CorpusFileRole.UboList
            )).map((file) => file.path);
            const selectedPaths = new Set(UboProvider.selectPaths(listPaths, options.suite));
            const files = options.manifest.files.filter((file) => (
                (file.repository === 'uBO' && file.role === CorpusFileRole.UboModule)
                || (file.repository === 'uAssets' && selectedPaths.has(file.path))
            ));
            for (const file of files) {
                await UboSandboxRunner.copyVerifiedFile({
                    cacheDirectory: options.cacheDirectory,
                    stagingDirectory,
                    file,
                });
            }
            return stagingDirectory;
        } catch (error) {
            await rm(stagingDirectory, { recursive: true, force: true });
            throw error;
        }
    }

    /**
     * Verifies and copies one locked file without following symlinks.
     *
     * @param options Copy options.
     * @param options.cacheDirectory Real cache directory.
     * @param options.stagingDirectory Fresh private staging directory.
     * @param options.file Trusted manifest file.
     */
    private static async copyVerifiedFile(options: {
        cacheDirectory: string;
        stagingDirectory: string;
        file: CorpusManifest['files'][number];
    }): Promise<void> {
        const relativeFile = `${options.file.repository}/${options.file.path}`;
        const source = UboSandboxRunner.confinedPath(
            path.join(options.cacheDirectory, 'repositories'),
            relativeFile,
        );
        const relativeSource = path.relative(options.cacheDirectory, source);
        const segments = relativeSource.split(path.sep);
        let current = options.cacheDirectory;
        for (let index = 0; index <= segments.length; index += 1) {
            const stats = await lstat(current);
            if (stats.isSymbolicLink() || (index === segments.length ? !stats.isFile() : !stats.isDirectory())) {
                throw new Error(`Symlink or non-regular file refused in cached inputs: ${options.file.path}`);
            }
            if (index < segments.length) {
                current = path.join(current, segments[index]);
            }
        }
        const handle = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW);
        let body: Buffer;
        try {
            body = await handle.readFile();
        } finally {
            await handle.close();
        }
        const sha256 = createHash('sha256').update(body).digest('hex');
        if (body.length !== options.file.bytes || sha256 !== options.file.sha256) {
            throw new Error(`Cached file failed integrity verification: ${options.file.path}`);
        }
        const destination = UboSandboxRunner.confinedPath(
            path.join(options.stagingDirectory, 'repositories'),
            relativeFile,
        );
        await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
        await writeFile(destination, body, { flag: 'wx', mode: 0o600 });
    }

    /**
     * Resolves a relative path and rejects traversal outside its base.
     *
     * @param base Base directory.
     * @param relativePath Repository and file path.
     *
     * @returns Confined absolute path.
     */
    private static confinedPath(base: string, relativePath: string): string {
        const resolvedBase = path.resolve(base);
        const destination = path.resolve(resolvedBase, ...relativePath.split('/'));
        const relative = path.relative(resolvedBase, destination);
        if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
            throw new Error('Path escapes the verified staging boundary');
        }
        return destination;
    }

    /**
     * Parses and checks the child NDJSON envelope and counts.
     *
     * @param lines Child NDJSON output lines.
     *
     * @returns Parsed run result.
     */
    private static parseRunOutput(lines: string[]): UboSandboxResult {
        try {
            const values = lines.map((line) => JSON.parse(line) as {
                kind?: string;
            });
            const header = values.find((value) => value.kind === UboRecordKind.Header) as UboSandboxHeader | undefined;
            const footer = values.find((value) => value.kind === UboRecordKind.Footer) as UboSandboxFooter | undefined;
            const records = values.filter((value) => value.kind === UboRecordKind.Line) as UboSandboxLineRecord[];
            if (!header || !footer || footer.records !== records.length
                || footer.lines !== records.length + footer.empty) {
                return {
                    status: OperationStatus.Failed,
                    error: 'uBO sandbox returned inconsistent NDJSON counts',
                    records: [],
                };
            }
            return {
                status: OperationStatus.Passed, header, footer, records,
            };
        } catch {
            return {
                status: OperationStatus.Failed,
                error: 'uBO sandbox returned invalid NDJSON',
                records: [],
            };
        }
    }

    /**
     * Writes the trusted manifest into the private staging directory.
     *
     * @param stagingDirectory Fresh private staging directory.
     * @param manifest Trusted in-memory manifest.
     */
    public static async writeManifest(
        stagingDirectory: string,
        manifest: CorpusManifest,
    ): Promise<void> {
        await writeFile(
            path.join(stagingDirectory, 'manifest.json'),
            `${JSON.stringify(manifest)}\n`,
            { flag: 'wx', mode: 0o600 },
        );
    }

    /**
     * Runs a child under Node permissions and the operating-system network sandbox.
     *
     * @param options Child entry, read paths, and limits.
     *
     * @returns Process exit and output.
     */
    private static execute(options: SandboxProcessOptions): Promise<SandboxProcessResult> {
        let child: ChildProcessWithoutNullStreams;
        try {
            child = UboSandboxRunner.spawnChild(options);
        } catch (error) {
            return Promise.resolve({
                code: null,
                lines: [],
                stderr: '',
                error: error instanceof Error ? error.message : String(error),
            });
        }
        return new Promise((resolve) => {
            const reader = new BoundedNdjsonReader(options.maxOutputLineBytes, options.maxOutputBytes);
            const lines: string[] = [];
            const stderrChunks: Buffer[] = [];
            let stderrBytes = 0;
            let settled = false;
            let stdinError: string | undefined;
            let timer: NodeJS.Timeout;
            /**
             * Converts the bounded diagnostic chunks to display text.
             *
             * @returns Diagnostic stream text.
             */
            const stderrText = (): string => Buffer.concat(stderrChunks).toString('utf8');
            const finish = (result: SandboxProcessResult): void => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(result);
                }
            };
            timer = setTimeout(() => {
                child.kill('SIGKILL');
                finish({
                    code: null, lines: [], stderr: stderrText(), error: 'Sandbox process timed out',
                });
            }, options.timeoutMs);
            child.stdout.on('data', (chunk: Buffer) => {
                try {
                    lines.push(...reader.push(chunk));
                } catch (error) {
                    child.kill('SIGKILL');
                    finish({
                        code: null,
                        lines: [],
                        stderr: stderrText(),
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            });
            child.stderr.on('data', (chunk: Buffer) => {
                stderrBytes += chunk.length;
                if (stderrBytes > options.maxDiagnosticBytes) {
                    child.kill('SIGKILL');
                    finish({
                        code: null,
                        lines: [],
                        stderr: '',
                        error: 'Sandbox diagnostic byte limit exceeded',
                    });
                    return;
                }
                stderrChunks.push(chunk);
            });
            child.on('error', (error) => {
                const errorCode = (error as NodeJS.ErrnoException).code;
                finish({
                    code: null,
                    lines: [],
                    stderr: stderrText(),
                    error: error.message,
                    infrastructureUnavailable: UboSandboxRunner.isUserNamespaceUnavailable(
                        process.platform,
                        null,
                        '',
                        errorCode,
                    ),
                });
            });
            child.on('close', (code) => {
                const stderr = stderrText();
                const infrastructureUnavailable = UboSandboxRunner.isUserNamespaceUnavailable(
                    process.platform,
                    code ?? (stdinError === undefined ? null : 1),
                    stderr,
                );
                try {
                    lines.push(...reader.finish());
                    finish({
                        code,
                        lines: stdinError === undefined ? lines : [],
                        stderr,
                        ...(stdinError === undefined ? {} : { error: stdinError }),
                        ...(infrastructureUnavailable ? { infrastructureUnavailable } : {}),
                    });
                } catch (error) {
                    finish({
                        code: null,
                        lines: [],
                        stderr,
                        error: stdinError ?? (error instanceof Error ? error.message : String(error)),
                        ...(infrastructureUnavailable ? { infrastructureUnavailable } : {}),
                    });
                }
            });
            child.stdin.on('error', (error) => {
                if (settled) {
                    return;
                }
                stdinError ??= `Sandbox stdin failed: ${error.message}`;
                child.kill('SIGKILL');
            });
            child.stdin.end(options.input);
        });
    }

    /**
     * Converts process failure details to bounded display text.
     *
     * @param label Process label.
     * @param result Process result.
     *
     * @returns Error message.
     */
    private static processError(label: string, result: SandboxProcessResult): string {
        if (result.infrastructureUnavailable) {
            return `${label} failed: Linux user namespaces are unavailable. Network isolation was not changed`;
        }
        if (result.error) {
            return `${label} failed: ${result.error}`;
        }
        const detail = result.stderr.trim().slice(0, 1000);
        return `${label} exited with code ${result.code ?? 'unknown'}${detail ? `: ${detail}` : ''}`;
    }
}

/**
 * One raw response line of the sandbox child.
 */
type UboSandboxResponse = Record<string, unknown>;

/**
 * Text of one request. A line is parsed as a rule, and a source text goes through the preparser.
 */
type UboSandboxRequest = { text: string } | { source: string };

/**
 * One in-flight evaluation request.
 */
interface UboSandboxPendingRequest {
    /**
     * Resolve the raw response.
     */
    resolve: (value: UboSandboxResponse) => void;

    /**
     * Reject the request after a transport failure.
     */
    reject: (error: Error) => void;

    /**
     * Per-request timeout timer.
     */
    timer: NodeJS.Timeout;
}

/**
 * One parsed evaluation response from the sandbox child.
 */
interface UboSandboxEvaluationResponse {
    /**
     * Whether uBO accepted the line.
     */
    accepted: boolean;

    /**
     * Whether the line is an exception.
     */
    exception: boolean;

    /**
     * Numeric uBO AST type, or null after a throw.
     */
    type: number | null;

    /**
     * Numeric uBO AST flavor, or null after a throw.
     */
    flavor: number | null;

    /**
     * Whether uBO classified a network rule.
     */
    network: boolean;

    /**
     * Whether uBO recognized a regular-expression pattern.
     */
    regex: boolean;

    /**
     * Numeric parser error or thrown error name.
     */
    error: number | string | null;

    /**
     * Whether uBO marked the line unsupported.
     */
    unsupported: boolean;

    /**
     * Whether parsing threw an exception.
     */
    thrown: boolean;

    /**
     * Raw canonical record.
     */
    canonical: unknown;
}

/**
 * Readiness of a persistent session child.
 */
enum UboSessionReadyState {
    Pending = 'pending',
    Ready = 'ready',
    Failed = 'failed',
}

/**
 * Persistent sandboxed uBO evaluator for canonical comparison and minimization.
 *
 * The child stays alive between requests so minimization and fixture corpora do
 * not pay parser startup for every candidate line.
 */
export class UboSandboxSession implements UboSandboxEvaluator {
    /**
     * Number of requests written before waiting for responses.
     */
    private static readonly batchSize = 256;

    /**
     * Child process.
     */
    private readonly child: ChildProcessWithoutNullStreams;

    /**
     * Private staging directory removed on close.
     */
    private stagingDirectory: string;

    /**
     * In-flight requests keyed by identifier.
     */
    private readonly pending = new Map<number, UboSandboxPendingRequest>();

    /**
     * Bounded NDJSON output reader.
     */
    private readonly reader: BoundedNdjsonReader;

    /**
     * Per-request timeout in milliseconds.
     */
    private readonly requestTimeoutMs: number;

    /**
     * Next request identifier.
     */
    private nextId = 0;

    /**
     * Bounded diagnostic text.
     */
    private stderr = '';

    /**
     * Session failure shared with later calls.
     */
    private failure?: { status: OperationStatus; error: string };

    /**
     * Whether the child has exited.
     */
    private exited = false;

    /**
     * Child readiness state for the manifest and parser handshake.
     */
    private readyState = UboSessionReadyState.Pending;

    /**
     * Failure returned to callers waiting for readiness.
     */
    private readyError?: { status: OperationStatus; error: string };

    /**
     * Waiters notified when readiness settles.
     */
    private readonly readyWaiters: Array<(result: { status: OperationStatus; error?: string }) => void> = [];

    /**
     * Creates a started session.
     *
     * @param child Child process.
     * @param stagingDirectory Private staging directory.
     * @param reader Bounded output reader.
     * @param requestTimeoutMs Per-request timeout.
     */
    private constructor(
        child: ChildProcessWithoutNullStreams,
        stagingDirectory: string,
        reader: BoundedNdjsonReader,
        requestTimeoutMs: number,
    ) {
        this.child = child;
        this.stagingDirectory = stagingDirectory;
        this.reader = reader;
        this.requestTimeoutMs = requestTimeoutMs;
        child.stdout?.on('data', (chunk: Buffer) => this.acceptOutput(chunk));
        child.stderr?.on('data', (chunk: Buffer) => {
            if (this.stderr.length < UboSandboxRunner.maximumDiagnosticBytes) {
                this.stderr += chunk.toString('utf8');
                this.stderr = this.stderr.slice(0, UboSandboxRunner.maximumDiagnosticBytes);
            }
        });
        child.stdin.on('error', (error) => {
            this.terminate(
                this.failure?.status ?? OperationStatus.Failed,
                `uBO sandbox stdin failed: ${error.message}`,
            );
        });
        child.on('error', (error) => {
            const errorCode = (error as NodeJS.ErrnoException).code;
            const status = errorCode === 'ENOENT'
                || UboSandboxRunner.isUserNamespaceUnavailable(process.platform, null, '', errorCode)
                ? OperationStatus.InfraUnavailable
                : OperationStatus.Failed;
            this.failAll(status, error.message);
        });
        child.on('close', (code) => {
            this.exited = true;
            const status = UboSandboxRunner.isUserNamespaceUnavailable(process.platform, code, this.stderr)
                ? OperationStatus.InfraUnavailable
                : OperationStatus.Failed;
            const detail = this.stderr.trim().slice(0, 1000);
            this.failAll(
                status,
                `uBO sandbox session exited with code ${code ?? 'unknown'}${detail ? `: ${detail}` : ''}`,
            );
        });
    }

    /**
     * Verifies the pinned cache and starts one persistent evaluation child.
     *
     * @param options Lock, cache, and process limits.
     *
     * @returns Open session or an explicit unavailable state.
     */
    public static async open(options: UboSandboxSessionOptions): Promise<UboSandboxSessionOpenResult> {
        const verified = await CorpusAcquisition.verifyUboStaticClosure({
            lock: options.lock,
            cacheRoot: options.cacheRoot,
        });
        if (verified.status !== OperationStatus.Passed) {
            return {
                status: verified.status,
                error: verified.error,
            };
        }
        const nodePath = options.nodePath ?? process.execPath;
        if (!existsSync(nodePath)) {
            return {
                status: OperationStatus.InfraUnavailable,
                error: 'The configured Node.js executable is unavailable',
            };
        }
        let stagingDirectory: string | undefined;
        try {
            const cacheDirectory = await realpath(verified.cacheDirectory);
            stagingDirectory = await UboSandboxRunner.stageVerifiedFiles({
                cacheDirectory,
                manifest: verified.manifest,
                suite: UboSuite.Small,
            });
            stagingDirectory = await realpath(stagingDirectory);
            await UboSandboxRunner.writeManifest(stagingDirectory, verified.manifest);
            const child = UboSandboxRunner.spawnChild({
                entry: CHILD_ENTRY,
                entryArguments: [UboChildMode.Evaluate, stagingDirectory],
                readDirectories: [stagingDirectory, ENTRY_DIRECTORY],
                nodePath,
                heapSizeMb: options.heapSizeMb ?? 512,
            });
            const reader = new BoundedNdjsonReader(
                options.maxOutputLineBytes ?? UboSandboxRunner.maximumOutputLineBytes,
                options.maxOutputBytes ?? UboSandboxRunner.maximumOutputBytes,
            );
            const session = new UboSandboxSession(
                child,
                stagingDirectory,
                reader,
                options.timeoutMs ?? 30_000,
            );
            const ready = await session.waitReady(options.timeoutMs ?? 30_000);
            if (ready.status !== OperationStatus.Passed) {
                await session.close();
                return {
                    status: ready.status,
                    error: ready.error ?? 'The uBO evaluation sandbox did not become ready',
                };
            }
            return {
                status: OperationStatus.Passed,
                evaluator: session,
            };
        } catch (error) {
            if (stagingDirectory) {
                await rm(stagingDirectory, { recursive: true, force: true });
            }
            return {
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    /**
     * Waits for the child to confirm that the manifest and parser are ready.
     *
     * @param timeoutMs Readiness timeout in milliseconds.
     *
     * @returns Passed when ready, otherwise the mapped failure state.
     */
    private waitReady(timeoutMs: number): Promise<{ status: OperationStatus; error?: string }> {
        if (this.readyState === UboSessionReadyState.Ready) {
            return Promise.resolve({ status: OperationStatus.Passed });
        }
        if (this.readyState === UboSessionReadyState.Failed) {
            return Promise.resolve(this.readyError ?? {
                status: OperationStatus.Failed,
                error: 'The uBO evaluation sandbox failed before readiness',
            });
        }
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.terminate(
                    OperationStatus.Failed,
                    'The uBO evaluation sandbox did not become ready in time',
                );
            }, timeoutMs);
            timer.unref();
            this.readyWaiters.push((result) => {
                clearTimeout(timer);
                resolve(result);
            });
        });
    }

    /**
     * Marks the child ready after its manifest and parser handshake.
     */
    private markReady(): void {
        if (this.readyState !== UboSessionReadyState.Pending) {
            return;
        }
        this.readyState = UboSessionReadyState.Ready;
        for (const waiter of this.readyWaiters.splice(0)) {
            waiter({ status: OperationStatus.Passed });
        }
    }

    /**
     * Evaluates lines in order through one persistent sandbox.
     *
     * @param lines Logical line texts.
     *
     * @returns One parsed record per line.
     */
    public async evaluate(lines: readonly string[]): Promise<UboSandboxEvaluationResult> {
        const unavailable = this.unavailable();
        if (unavailable) {
            return { ...unavailable, records: [] };
        }
        try {
            const records: UboSandboxLineRecord[] = [];
            for (let start = 0; start < lines.length; start += UboSandboxSession.batchSize) {
                const batch = lines.slice(start, start + UboSandboxSession.batchSize);
                const responses = (await this.request(batch.map((text) => ({ text }))))
                    .map((response) => this.evaluationResponse(response));
                for (let index = 0; index < batch.length; index += 1) {
                    const response = responses[index];
                    const text = batch[index];
                    records.push({
                        file: '<evaluate>',
                        line: start + index + 1,
                        lineEnd: start + index + 1,
                        text,
                        cond: [],
                        hint: null,
                        affinity: null,
                        active: true,
                        chainActive: true,
                        accepted: response.accepted,
                        exception: response.exception,
                        type: response.type,
                        flavor: response.flavor,
                        network: response.network,
                        regex: response.regex,
                        error: response.error,
                        unsupported: response.unsupported,
                        thrown: response.thrown,
                        xpathUnvalidated: text.includes(':xpath('),
                        canonical: response.canonical,
                    });
                }
            }
            return { status: OperationStatus.Passed, records };
        } catch (error) {
            return { ...this.requestFailure(error), records: [] };
        }
    }

    /**
     * Finds the parts of a list that the uBO preparser keeps for the sandbox environment.
     *
     * @param source Complete list text without a leading BOM.
     *
     * @returns Active ranges, or the session failure.
     */
    public async keptRanges(source: string): Promise<UboSandboxKeptRangesResult> {
        const unavailable = this.unavailable();
        if (unavailable) {
            return unavailable;
        }
        try {
            const [{ keptRanges }] = await this.request([{ source }]);
            if (!Array.isArray(keptRanges)
                || keptRanges.length % 2 !== 0
                || !keptRanges.every((offset) => Number.isInteger(offset))) {
                throw this.invalidResponse();
            }
            return { status: OperationStatus.Passed, keptRanges };
        } catch (error) {
            return this.requestFailure(error);
        }
    }

    /**
     * Checks whether the session can accept a request.
     *
     * @returns Failure of a stopped session, or undefined for a usable session.
     */
    private unavailable(): { status: OperationStatus; error: string } | undefined {
        if (this.failure) {
            return this.failure;
        }
        return this.exited || !this.child.stdin
            ? { status: OperationStatus.Failed, error: 'The uBO sandbox session is closed' }
            : undefined;
    }

    /**
     * Gets the public failure of a rejected request.
     *
     * @param error Request error.
     *
     * @returns Session failure when present, otherwise the request error.
     */
    private requestFailure(error: unknown): { status: OperationStatus; error: string } {
        return this.currentFailure() ?? {
            status: OperationStatus.Failed,
            error: error instanceof Error ? error.message : String(error),
        };
    }

    /**
     * Stops the session after a response that does not match its request.
     *
     * @returns Error for the current request.
     */
    private invalidResponse(): Error {
        const message = 'The uBO sandbox returned an invalid evaluation response';
        this.terminate(OperationStatus.Failed, message);
        return new Error(message);
    }

    /**
     * Returns the current session failure without narrowing after a callback.
     *
     * @returns Failure state, when present.
     */
    private currentFailure(): { status: OperationStatus; error: string } | undefined {
        return this.failure;
    }

    /**
     * Ends the child and removes its private staging directory.
     */
    public async close(): Promise<void> {
        this.terminate(OperationStatus.Failed, 'The uBO sandbox session was closed');
        await rm(this.stagingDirectory, { recursive: true, force: true });
    }

    /**
     * Sends one batch and waits for its responses.
     *
     * @param requests Batch requests.
     *
     * @returns Raw responses in input order.
     */
    private async request(requests: readonly UboSandboxRequest[]): Promise<UboSandboxResponse[]> {
        const { stdin } = this.child;
        if (!stdin || stdin.destroyed || stdin.writableEnded) {
            throw new Error('The uBO sandbox stdin is closed');
        }
        const responses = requests.map((request) => {
            const id = this.nextId;
            this.nextId += 1;
            return new Promise<UboSandboxResponse>((resolve, reject) => {
                const timer = setTimeout(() => {
                    this.terminate(OperationStatus.Failed, 'The uBO sandbox evaluation timed out');
                }, this.requestTimeoutMs);
                timer.unref();
                this.pending.set(id, { resolve, reject, timer });
                try {
                    stdin.write(`${JSON.stringify({ id, ...request })}\n`);
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    this.terminate(OperationStatus.Failed, `uBO sandbox stdin failed: ${message}`);
                }
            });
        });
        return Promise.all(responses);
    }

    /**
     * Parses child output and resolves matching requests.
     *
     * @param chunk Output bytes.
     */
    private acceptOutput(chunk: Buffer): void {
        try {
            for (const line of this.reader.push(chunk)) {
                this.acceptLine(line);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.terminate(OperationStatus.Failed, message);
        }
    }

    /**
     * Dispatches one complete NDJSON line.
     *
     * @param line JSON line.
     */
    private acceptLine(line: string): void {
        if (line.trim() === '') {
            return;
        }
        const value = JSON.parse(line) as UboSandboxResponse;
        if (value.kind === UboRecordKind.Ready) {
            this.markReady();
            return;
        }
        if (typeof value.id !== 'number' || !this.pending.has(value.id)) {
            throw new Error('The uBO sandbox returned an invalid evaluation response');
        }
        const request = this.pending.get(value.id)!;
        this.pending.delete(value.id);
        clearTimeout(request.timer);
        request.resolve(value);
    }

    /**
     * Reads the parsed values of one rule response.
     *
     * @param value Raw response.
     *
     * @returns Validated response values.
     *
     * @throws Error when the response has no canonical record.
     */
    private evaluationResponse(value: UboSandboxResponse): UboSandboxEvaluationResponse {
        if (typeof value.canonical !== 'object') {
            throw this.invalidResponse();
        }
        return {
            accepted: value.accepted === true,
            exception: value.exception === true,
            type: typeof value.type === 'number' ? value.type : null,
            flavor: typeof value.flavor === 'number' ? value.flavor : null,
            network: value.network === true,
            regex: value.regex === true,
            error: typeof value.error === 'number' || typeof value.error === 'string' ? value.error : null,
            unsupported: value.unsupported === true,
            thrown: value.thrown === true,
            canonical: value.canonical,
        };
    }

    /**
     * Fails the session and stops its child, because a failed session never uses the child again.
     *
     * @param status Public status.
     * @param error Failure message.
     */
    private terminate(status: OperationStatus, error: string): void {
        this.failAll(status, error);
        if (!this.exited) {
            this.child.kill('SIGKILL');
        }
    }

    /**
     * Rejects every pending request.
     *
     * @param status Public status.
     * @param error Failure message.
     */
    private failAll(status: OperationStatus, error: string): void {
        if (!this.failure) {
            this.failure = { status, error };
        }
        if (this.readyState === UboSessionReadyState.Pending) {
            this.readyState = UboSessionReadyState.Failed;
            this.readyError = { status, error };
            for (const waiter of this.readyWaiters.splice(0)) {
                waiter(this.readyError);
            }
        }
        for (const [id, request] of this.pending) {
            clearTimeout(request.timer);
            this.pending.delete(id);
            request.reject(new Error(error));
        }
    }
}
