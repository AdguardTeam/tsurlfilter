/* eslint-disable no-await-in-loop -- Sequential checks keep each cached path stable while it is staged. */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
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
    type UboIncludeRecord,
    type UboLineRecord,
    type UboProbeName,
    UboProvider,
    UboRecordKind,
    type UboSuite,
} from './providers/ubo-provider';
import { OperationStatus } from './status';

const ENTRY_DIRECTORY = fileURLToPath(new URL('./ubo-sandbox/', import.meta.url));
const CHILD_ENTRY = path.join(ENTRY_DIRECTORY, 'child.mjs');
const PROBE_ENTRY = path.join(ENTRY_DIRECTORY, 'probe.mjs');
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
        const diagnosticPrefix = /^unshare: (?:unshare failed|unshare\(0x[\da-f]+\)): /i.exec(stderr);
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
            const result = await UboSandboxRunner.execute({
                entry: CHILD_ENTRY,
                entryArguments: [stagingDirectory, options.suite],
                input: JSON.stringify(verified.manifest),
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
     * Copies verified regular files into a fresh private staging directory.
     *
     * @param options Staging options.
     * @param options.cacheDirectory Real cache directory.
     * @param options.manifest Trusted in-memory manifest.
     * @param options.suite Selected corpus suite.
     *
     * @returns Private staging directory.
     */
    private static async stageVerifiedFiles(options: {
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
     * Runs a child under Node permissions and the operating-system network sandbox.
     *
     * @param options Child entry, read paths, and limits.
     * @param options.entry Child module path.
     * @param options.entryArguments Child module arguments.
     * @param options.input Optional trusted standard input.
     * @param options.readDirectories Allowed filesystem read directories.
     * @param options.nodePath Node.js executable path.
     * @param options.timeoutMs Child timeout in milliseconds.
     * @param options.heapSizeMb V8 old-space heap limit in MiB.
     * @param options.maxOutputLineBytes Maximum bytes in one output line.
     * @param options.maxOutputBytes Maximum bytes in the complete output stream.
     * @param options.maxDiagnosticBytes Maximum bytes in the diagnostic stream.
     *
     * @returns Process exit and output.
     */
    private static execute(options: {
        entry: string;
        entryArguments: string[];
        input?: string;
        readDirectories: string[];
        nodePath: string;
        timeoutMs: number;
        heapSizeMb: number;
        maxOutputLineBytes: number;
        maxOutputBytes: number;
        maxDiagnosticBytes: number;
    }): Promise<SandboxProcessResult> {
        const nodeArguments = [
            '--permission',
            ...options.readDirectories.map((directory) => `--allow-fs-read=${directory}`),
            '--disallow-code-generation-from-strings',
            '--no-experimental-sqlite',
            `--max-old-space-size=${options.heapSizeMb}`,
            options.entry,
            ...options.entryArguments,
        ];
        let command: UboSandboxCommand;
        try {
            command = UboSandboxRunner.createCommand(process.platform, options.nodePath, nodeArguments);
        } catch (error) {
            return Promise.resolve({
                code: null,
                lines: [],
                stderr: '',
                error: error instanceof Error ? error.message : String(error),
            });
        }
        const { executable, args } = command;
        return new Promise((resolve) => {
            const child = spawn(executable, args, {
                env: MINIMAL_ENVIRONMENT,
                shell: false,
                stdio: ['pipe', 'pipe', 'pipe'],
            });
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
