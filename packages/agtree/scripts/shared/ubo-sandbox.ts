import { spawn } from 'node:child_process';
import { realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CorpusAcquisition } from './acquisition';
import { type UboDifferentialLock } from './lock';
import { type UboIncludeRecord, type UboLineRecord, type UboSuite } from './providers/ubo-provider';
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
    kind: 'header';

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
     * Whether every parent include directive is active.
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
    kind: 'footer';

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
    name: string;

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
     * Standard output text.
     */
    stdout: string;

    /**
     * Standard error text.
     */
    stderr: string;

    /**
     * Start or timeout error message.
     */
    error?: string;
}

/**
 * Offline uBO sandbox runner.
 */
export class UboSandboxRunner {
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
        try {
            const cacheDirectory = await realpath(verified.cacheDirectory);
            await UboSandboxRunner.writeModuleShim(cacheDirectory);
            const result = await UboSandboxRunner.execute({
                entry: CHILD_ENTRY,
                entryArguments: [cacheDirectory, options.suite],
                readDirectories: [cacheDirectory, ENTRY_DIRECTORY],
                nodePath: options.nodePath ?? process.execPath,
                timeoutMs: options.timeoutMs ?? 120_000,
                heapSizeMb: options.heapSizeMb ?? 512,
            });
            if (result.error || result.code !== 0) {
                return {
                    status: OperationStatus.Failed,
                    error: UboSandboxRunner.processError('uBO sandbox', result),
                    records: [],
                };
            }
            return UboSandboxRunner.parseRunOutput(result.stdout);
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
                records: [],
            };
        }
    }

    /**
     * Proves the filesystem, process, worker, network, and code-generation restrictions.
     *
     * @param options Probe process limits.
     *
     * @returns Individual probe outcomes.
     */
    public static async probe(options: UboSandboxProbeOptions = {}): Promise<UboSandboxProbeResult> {
        const result = await UboSandboxRunner.execute({
            entry: PROBE_ENTRY,
            entryArguments: [],
            readDirectories: [ENTRY_DIRECTORY],
            nodePath: options.nodePath ?? process.execPath,
            timeoutMs: options.timeoutMs ?? 15_000,
            heapSizeMb: options.heapSizeMb ?? 128,
        });
        if (result.error || result.code !== 0) {
            return {
                status: OperationStatus.Failed,
                error: UboSandboxRunner.processError('Sandbox probe', result),
                probes: [],
            };
        }
        try {
            const values = result.stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line) as unknown);
            const probes = values.filter((value): value is UboProbeRecord => (
                typeof value === 'object' && value !== null && 'name' in value && 'refused' in value
            ));
            const required = ['network', 'write', 'child-process', 'worker', 'eval', 'environment'];
            const passed = required.every((name) => probes.some((entry) => entry.name === name && entry.refused));
            return {
                status: passed ? OperationStatus.Passed : OperationStatus.Failed,
                ...(passed ? {} : { error: 'One or more sandbox restrictions were not refused' }),
                probes,
            };
        } catch {
            return {
                status: OperationStatus.Failed,
                error: 'Sandbox probe returned invalid NDJSON',
                probes: [],
            };
        }
    }

    /**
     * Writes the only sandbox shim beside the cached uBO modules.
     *
     * @param cacheDirectory Verified lock cache directory.
     */
    private static async writeModuleShim(cacheDirectory: string): Promise<void> {
        const shim = path.join(cacheDirectory, 'repositories', 'uBO', 'package.json');
        await writeFile(shim, '{"type":"module"}\n', 'utf8');
    }

    /**
     * Parses and checks the child NDJSON envelope and counts.
     *
     * @param stdout Child standard output.
     *
     * @returns Parsed run result.
     */
    private static parseRunOutput(stdout: string): UboSandboxResult {
        try {
            const values = stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line) as {
                kind?: string;
            });
            const header = values.find((value) => value.kind === 'header') as UboSandboxHeader | undefined;
            const footer = values.find((value) => value.kind === 'footer') as UboSandboxFooter | undefined;
            const records = values.filter((value) => value.kind === 'line') as UboSandboxLineRecord[];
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
     * @param options.readDirectories Allowed filesystem read directories.
     * @param options.nodePath Node.js executable path.
     * @param options.timeoutMs Child timeout in milliseconds.
     * @param options.heapSizeMb V8 old-space heap limit in MiB.
     *
     * @returns Process exit and output.
     */
    private static execute(options: {
        entry: string;
        entryArguments: string[];
        readDirectories: string[];
        nodePath: string;
        timeoutMs: number;
        heapSizeMb: number;
    }): Promise<SandboxProcessResult> {
        const nodeArguments = [
            '--permission',
            ...options.readDirectories.map((directory) => `--allow-fs-read=${directory}`),
            '--disallow-code-generation-from-strings',
            `--max-old-space-size=${options.heapSizeMb}`,
            options.entry,
            ...options.entryArguments,
        ];
        let executable: string;
        let args: string[];
        if (process.platform === 'darwin') {
            executable = '/usr/bin/sandbox-exec';
            args = ['-p', NETWORK_PROFILE, options.nodePath, ...nodeArguments];
        } else if (process.platform === 'linux') {
            executable = 'unshare';
            args = ['--net', options.nodePath, ...nodeArguments];
        } else {
            return Promise.resolve({
                code: null,
                stdout: '',
                stderr: '',
                error: 'The uBO sandbox supports macOS and Linux',
            });
        }
        return new Promise((resolve) => {
            const child = spawn(executable, args, {
                env: MINIMAL_ENVIRONMENT,
                shell: false,
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            let stdout = '';
            let stderr = '';
            let settled = false;
            let timer: NodeJS.Timeout;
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
                    code: null, stdout, stderr, error: 'Sandbox process timed out',
                });
            }, options.timeoutMs);
            child.stdout.setEncoding('utf8');
            child.stderr.setEncoding('utf8');
            child.stdout.on('data', (chunk: string) => {
                stdout += chunk;
            });
            child.stderr.on('data', (chunk: string) => {
                stderr += chunk;
            });
            child.on('error', (error) => {
                finish({
                    code: null, stdout, stderr, error: error.message,
                });
            });
            child.on('close', (code) => {
                finish({ code, stdout, stderr });
            });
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
        if (result.error) {
            return `${label} failed: ${result.error}`;
        }
        const detail = result.stderr.trim().slice(0, 1000);
        return `${label} exited with code ${result.code ?? 'unknown'}${detail ? `: ${detail}` : ''}`;
    }
}
