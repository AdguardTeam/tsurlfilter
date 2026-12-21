import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';

import { type CoreLibsCanonicalRecord, coreLibsCanonicalRecordSchema } from './corelibs-schema';
import { BoundedNdjsonReader } from './ndjson';
import { OperationStatus } from './status';

/**
 * Adapter operation mode.
 */
export enum CoreLibsRunMode {
    Differential = 'differential',
    Timing = 'timing',
}

/**
 * Timing parameters passed to the adapter.
 */
export interface CoreLibsTimingOptions {
    /**
     * Minimum duration of each timed sample in milliseconds.
     */
    sampleMs: number;
}

/**
 * Optional adapter run input.
 */
export interface CoreLibsRunOptions {
    /**
     * Rules to send, one per stdin line.
     */
    rules: readonly string[];

    /**
     * Environment containing the optional adapter executable path.
     */
    environment: NodeJS.ProcessEnv;

    /**
     * Differential or timing operation.
     */
    mode?: CoreLibsRunMode;

    /**
     * Timing parameters used only in timing mode.
     */
    timing?: CoreLibsTimingOptions;

    /**
     * Child process timeout in milliseconds.
     */
    timeoutMs?: number;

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
 * Public adapter run outcome.
 */
export interface CoreLibsRunResult {
    /**
     * Public operation state.
     */
    status: OperationStatus;

    /**
     * Neutral status message without adapter output.
     */
    message: string;

    /**
     * Canonical records in input rule order.
     */
    records: CoreLibsCanonicalRecord[];
}

/**
 * Completed child process streams.
 */
interface AdapterProcessResult {
    /**
     * Exit code, or null when the process was stopped by a signal.
     */
    code: number | null;

    /**
     * Incrementally read NDJSON output lines.
     */
    lines: string[];

    /**
     * Start, timeout, or stream error message.
     */
    error?: string;
}

/**
 * Public interface for the optional CoreLibs reference adapter.
 */
export class CoreLibsRunner {
    /**
     * Minimum timed sample duration required by the public contract.
     */
    public static readonly minimumTimingSampleMs = 200;

    /**
     * Default maximum bytes in one output line.
     */
    public static readonly maximumOutputLineBytes = 1_048_576;

    /**
     * Default maximum bytes in the complete output stream.
     */
    public static readonly maximumOutputBytes = 67_108_864;

    /**
     * Exact message used when the optional adapter is absent.
     */
    public static readonly unavailableMessage = 'CoreLibs reference unavailable';

    /**
     * Environment variable containing the executable path.
     */
    public static readonly adapterVariable = 'AGTREE_CORELIBS_ADAPTER';

    /**
     * Runs the configured adapter without a shell.
     *
     * Timing mode moves setup outside the adapter's timed loop. The adapter performs no I/O
     * inside that loop and emits samples of at least 200 ms. This runner only transports data.
     *
     * @param options Rules, environment, and operation mode.
     *
     * @returns Skipped, passed, or failed outcome.
     */
    public static async run(options: CoreLibsRunOptions): Promise<CoreLibsRunResult> {
        const executable = options.environment[CoreLibsRunner.adapterVariable];
        if (!executable) {
            return {
                status: OperationStatus.Skipped,
                message: CoreLibsRunner.unavailableMessage,
                records: [],
            };
        }
        if (options.rules.some((rule) => /[\r\n]/.test(rule))) {
            return CoreLibsRunner.failed('Each adapter input must contain one rule without a line break');
        }
        const mode = options.mode ?? CoreLibsRunMode.Differential;
        const sampleMs = options.timing?.sampleMs ?? CoreLibsRunner.minimumTimingSampleMs;
        if (mode === CoreLibsRunMode.Timing
            && (!Number.isFinite(sampleMs) || sampleMs < CoreLibsRunner.minimumTimingSampleMs)) {
            return CoreLibsRunner.failed('Timing samples must be finite and at least 200 ms');
        }
        const args = mode === CoreLibsRunMode.Timing
            ? ['--timing', '--sample-ms', String(sampleMs)]
            : [];
        const child = await CoreLibsRunner.execute({
            executable,
            args,
            environment: options.environment,
            input: options.rules.length > 0 ? `${options.rules.join('\n')}\n` : '',
            timeoutMs: options.timeoutMs ?? 60_000,
            maxOutputLineBytes: options.maxOutputLineBytes ?? CoreLibsRunner.maximumOutputLineBytes,
            maxOutputBytes: options.maxOutputBytes ?? CoreLibsRunner.maximumOutputBytes,
        });
        if (child.error) {
            return CoreLibsRunner.failed(child.error);
        }
        if (child.code !== 0) {
            return CoreLibsRunner.failed(`Adapter exited with code ${child.code ?? 'unknown'}`);
        }
        const { lines } = child;
        if (lines.length !== options.rules.length) {
            return CoreLibsRunner.failed(
                `Adapter line count mismatch: expected ${options.rules.length}, received ${lines.length}`,
            );
        }
        const records: CoreLibsCanonicalRecord[] = [];
        for (const line of lines) {
            try {
                records.push(coreLibsCanonicalRecordSchema.parse(JSON.parse(line)));
            } catch {
                return CoreLibsRunner.failed('Adapter returned an invalid JSON canonical record');
            }
        }
        return { status: OperationStatus.Passed, message: 'Adapter completed', records };
    }

    /**
     * Creates a failed result without exposing adapter output.
     *
     * @param message Neutral error message.
     *
     * @returns Failed outcome.
     */
    private static failed(message: string): CoreLibsRunResult {
        return { status: OperationStatus.Failed, message, records: [] };
    }

    /**
     * Executes the adapter and bounds its lifetime.
     *
     * @param options Process options.
     * @param options.executable Executable path.
     * @param options.args Executable arguments.
     * @param options.environment Child environment.
     * @param options.input Standard input text.
     * @param options.timeoutMs Timeout in milliseconds.
     * @param options.maxOutputLineBytes Maximum bytes in one output line.
     * @param options.maxOutputBytes Maximum bytes in the complete output stream.
     *
     * @returns Exit code and standard output.
     */
    private static execute(options: {
        executable: string;
        args: string[];
        environment: NodeJS.ProcessEnv;
        input: string;
        timeoutMs: number;
        maxOutputLineBytes: number;
        maxOutputBytes: number;
    }): Promise<AdapterProcessResult> {
        return new Promise((resolve) => {
            let child: ChildProcessWithoutNullStreams;
            try {
                child = spawn(options.executable, options.args, {
                    env: options.environment,
                    shell: false,
                    stdio: ['pipe', 'pipe', 'pipe'],
                });
            } catch (error) {
                resolve({
                    code: null,
                    lines: [],
                    error: error instanceof Error ? error.message : String(error),
                });
                return;
            }
            const reader = new BoundedNdjsonReader(options.maxOutputLineBytes, options.maxOutputBytes);
            const lines: string[] = [];
            let settled = false;
            let timer: NodeJS.Timeout;
            const finish = (result: AdapterProcessResult): void => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(result);
                }
            };
            timer = setTimeout(() => {
                child.kill('SIGKILL');
                finish({ code: null, lines: [], error: 'Adapter timed out' });
            }, options.timeoutMs);
            child.stdout.on('data', (chunk: Buffer) => {
                try {
                    lines.push(...reader.push(chunk));
                } catch (error) {
                    child.kill('SIGKILL');
                    finish({
                        code: null,
                        lines: [],
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            });
            child.stderr.resume();
            child.on('error', () => {
                finish({ code: null, lines: [], error: 'Adapter could not be started' });
            });
            child.on('close', (code) => {
                try {
                    lines.push(...reader.finish());
                    finish({ code, lines });
                } catch (error) {
                    finish({
                        code: null,
                        lines: [],
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            });
            child.stdin.on('error', () => {
                child.kill('SIGKILL');
                finish({ code: null, lines: [], error: 'Adapter stdin failed' });
            });
            child.stdin.end(options.input);
        });
    }
}
