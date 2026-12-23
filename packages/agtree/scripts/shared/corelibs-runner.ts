import {
    type ChildProcessWithoutNullStreams,
    spawn,
    spawnSync,
    type SpawnSyncReturns,
} from 'node:child_process';

import {
    type CoreLibsCanonicalRecord,
    coreLibsCanonicalRecordSchema,
    CoreLibsTimingLevel,
    type CoreLibsTimingSummary,
    coreLibsTimingSummarySchema,
} from './corelibs-schema';
import { BoundedNdjsonReader } from './ndjson';
import { OperationStatus } from './status';

export { CoreLibsTimingLevel, type CoreLibsTimingSummary };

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

    /**
     * Requested rotating rounds inside the adapter.
     */
    rounds?: number;
}

/**
 * Public failure category used to map adapter problems to command statuses.
 */
export enum CoreLibsRunFailure {
    /**
     * The configured adapter executable is missing or cannot be started.
     */
    AdapterUnavailable = 'adapter-unavailable',

    /**
     * The adapter returned records or lines that violate the public contract.
     */
    InvalidOutput = 'invalid-output',

    /**
     * The adapter started but failed while running.
     */
    Execution = 'execution',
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

    /**
     * Validated timing summaries, empty in differential mode.
     */
    timings: CoreLibsTimingSummary[];

    /**
     * Public failure category for failed runs.
     */
    failure?: CoreLibsRunFailure;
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

    /**
     * Public failure category for a start, timeout, or stream error.
     */
    failure?: CoreLibsRunFailure;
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
     * Reads the configured adapter executable.
     *
     * @param environment Process environment.
     *
     * @returns Executable path, or undefined when the variable is absent or empty.
     */
    public static adapterExecutable(environment: NodeJS.ProcessEnv): string | undefined {
        const executable = environment[CoreLibsRunner.adapterVariable];
        return executable === undefined || executable === '' ? undefined : executable;
    }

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
        const executable = CoreLibsRunner.adapterExecutable(options.environment);
        if (executable === undefined) {
            return CoreLibsRunner.unavailable();
        }
        const validation = CoreLibsRunner.validationError(options);
        if (validation) {
            return CoreLibsRunner.failed(validation);
        }
        const mode = options.mode ?? CoreLibsRunMode.Differential;
        const sampleMs = options.timing?.sampleMs ?? CoreLibsRunner.minimumTimingSampleMs;
        const args = mode === CoreLibsRunMode.Timing
            ? ['--timing', '--sample-ms', String(sampleMs)]
            : [];
        if (mode === CoreLibsRunMode.Timing && options.timing?.rounds !== undefined) {
            args.push('--rounds', String(options.timing.rounds));
        }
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
            return CoreLibsRunner.failed(child.error, child.failure);
        }
        if (child.code !== 0) {
            return CoreLibsRunner.failed(`Adapter exited with code ${child.code ?? 'unknown'}`);
        }
        const parsed = CoreLibsRunner.parseRecords(child.lines, options.rules.length);
        if (!parsed.ok) {
            return CoreLibsRunner.failed(parsed.message, parsed.failure);
        }
        if (mode !== CoreLibsRunMode.Timing
            && parsed.records.some((record) => record.timings !== undefined)) {
            return CoreLibsRunner.failed(
                'Adapter timing summaries are only valid in timing mode',
                CoreLibsRunFailure.InvalidOutput,
            );
        }
        let timings: CoreLibsTimingSummary[] = [];
        if (mode === CoreLibsRunMode.Timing) {
            try {
                timings = CoreLibsRunner.parseTimings(parsed.records, options.rules.length);
            } catch (error) {
                return CoreLibsRunner.failed(
                    error instanceof Error ? error.message : String(error),
                    CoreLibsRunFailure.InvalidOutput,
                );
            }
        }
        return {
            status: OperationStatus.Passed,
            message: 'Adapter completed',
            records: parsed.records,
            timings,
        };
    }

    /**
     * Runs the configured adapter synchronously for one differential probe.
     *
     * This entry point exists for direction-aware minimization, whose predicate
     * must be synchronous. It uses the same input validation, byte bounds, and
     * public record schema as the asynchronous runner. Timing mode is not
     * supported.
     *
     * @param options Rules, environment, and differential operation.
     *
     * @returns Skipped, passed, or failed outcome.
     */
    public static runSync(options: CoreLibsRunOptions): CoreLibsRunResult {
        const executable = CoreLibsRunner.adapterExecutable(options.environment);
        if (executable === undefined) {
            return CoreLibsRunner.unavailable();
        }
        if ((options.mode ?? CoreLibsRunMode.Differential) !== CoreLibsRunMode.Differential) {
            return CoreLibsRunner.failed('Synchronous CoreLibs runs support differential mode only');
        }
        const validation = CoreLibsRunner.validationError(options);
        if (validation) {
            return CoreLibsRunner.failed(validation);
        }
        const maxOutputLineBytes = options.maxOutputLineBytes ?? CoreLibsRunner.maximumOutputLineBytes;
        const maxOutputBytes = options.maxOutputBytes ?? CoreLibsRunner.maximumOutputBytes;
        let child: SpawnSyncReturns<Buffer>;
        try {
            child = spawnSync(executable, [], {
                env: options.environment,
                input: options.rules.length > 0 ? `${options.rules.join('\n')}\n` : '',
                shell: false,
                timeout: options.timeoutMs ?? 60_000,
                maxBuffer: maxOutputBytes + maxOutputLineBytes + 1,
                stdio: ['pipe', 'pipe', 'ignore'],
            });
        } catch {
            return CoreLibsRunner.failed('Adapter could not be started', CoreLibsRunFailure.AdapterUnavailable);
        }
        if (child.error) {
            const { code } = child.error as NodeJS.ErrnoException;
            if (code === 'ENOENT' || code === 'EACCES') {
                return CoreLibsRunner.failed('Adapter could not be started', CoreLibsRunFailure.AdapterUnavailable);
            }
            if (code === 'ETIMEDOUT') {
                return CoreLibsRunner.failed('Adapter timed out');
            }
            if (code === 'ENOBUFS') {
                return CoreLibsRunner.failed('Process output total byte limit exceeded');
            }
            return CoreLibsRunner.failed('Adapter could not be executed');
        }
        if (child.signal !== null) {
            return CoreLibsRunner.failed('Adapter was stopped by a signal');
        }
        if (child.status !== 0) {
            return CoreLibsRunner.failed(`Adapter exited with code ${child.status ?? 'unknown'}`);
        }
        const reader = new BoundedNdjsonReader(maxOutputLineBytes, maxOutputBytes);
        let lines: string[];
        try {
            const output = child.stdout ?? Buffer.alloc(0);
            lines = [...reader.push(output), ...reader.finish()];
        } catch (error) {
            return CoreLibsRunner.failed(error instanceof Error ? error.message : String(error));
        }
        const parsed = CoreLibsRunner.parseRecords(lines, options.rules.length);
        if (!parsed.ok) {
            return CoreLibsRunner.failed(parsed.message, parsed.failure);
        }
        if (parsed.records.some((record) => record.timings !== undefined)) {
            return CoreLibsRunner.failed(
                'Adapter timing summaries are only valid in timing mode',
                CoreLibsRunFailure.InvalidOutput,
            );
        }
        return {
            status: OperationStatus.Passed,
            message: 'Adapter completed',
            records: parsed.records,
            timings: [],
        };
    }

    /**
     * Parses identical neutral timing summaries from every canonical record.
     *
     * @param records Validated canonical records.
     * @param inputLines Input rule count.
     *
     * @returns Neutral timing summaries.
     */
    private static parseTimings(
        records: readonly CoreLibsCanonicalRecord[],
        inputLines: number,
    ): CoreLibsTimingSummary[] {
        if (records.length === 0 || records.every((record) => record.timings === undefined)) {
            return [];
        }
        const serialized = records.map((record) => JSON.stringify(record.timings));
        if (serialized.some((value) => value !== serialized[0])) {
            throw new Error('Adapter timing summaries must be consistent across canonical records');
        }
        const summaries = coreLibsTimingSummarySchema.array().parse(records[0].timings);
        const identities = new Set<string>();
        for (const summary of summaries) {
            const identity = `${summary.level}/${summary.workload}`;
            if (identities.has(identity) || summary.linesUsed > inputLines) {
                throw new Error('Adapter timing summaries have duplicate levels or invalid line counts');
            }
            identities.add(identity);
        }
        return summaries;
    }

    /**
     * Validates inputs shared by synchronous and asynchronous runs.
     *
     * @param options Rules, environment, and operation mode.
     *
     * @returns Neutral validation message, or undefined for valid inputs.
     */
    private static validationError(options: CoreLibsRunOptions): string | undefined {
        if (options.rules.some((rule) => /[\r\n]/.test(rule))) {
            return 'Each adapter input must contain one rule without a line break';
        }
        const mode = options.mode ?? CoreLibsRunMode.Differential;
        const sampleMs = options.timing?.sampleMs ?? CoreLibsRunner.minimumTimingSampleMs;
        if (mode === CoreLibsRunMode.Timing
            && (!Number.isFinite(sampleMs) || sampleMs < CoreLibsRunner.minimumTimingSampleMs)) {
            return 'Timing samples must be finite and at least 200 ms';
        }
        if (mode === CoreLibsRunMode.Timing && options.timing?.rounds !== undefined
            && (!Number.isInteger(options.timing.rounds) || options.timing.rounds < 1)) {
            return 'Timing rounds must be a positive integer';
        }
        return undefined;
    }

    /**
     * Parses and validates one canonical record per input rule.
     *
     * @param lines Adapter output lines.
     * @param inputLines Number of adapter input rules.
     *
     * @returns Validated records or a neutral failure description.
     */
    private static parseRecords(
        lines: readonly string[],
        inputLines: number,
    ):
        | { ok: true; records: CoreLibsCanonicalRecord[] }
        | { ok: false; message: string; failure: CoreLibsRunFailure } {
        if (lines.length !== inputLines) {
            return {
                ok: false,
                message: `Adapter line count mismatch: expected ${inputLines}, received ${lines.length}`,
                failure: CoreLibsRunFailure.InvalidOutput,
            };
        }
        const records: CoreLibsCanonicalRecord[] = [];
        for (const line of lines) {
            try {
                records.push(coreLibsCanonicalRecordSchema.parse(JSON.parse(line)));
            } catch {
                return {
                    ok: false,
                    message: 'Adapter returned an invalid JSON canonical record',
                    failure: CoreLibsRunFailure.InvalidOutput,
                };
            }
        }
        return { ok: true, records };
    }

    /**
     * Creates the skipped outcome for an absent adapter.
     *
     * @returns Skipped outcome.
     */
    private static unavailable(): CoreLibsRunResult {
        return {
            status: OperationStatus.Skipped,
            message: CoreLibsRunner.unavailableMessage,
            records: [],
            timings: [],
        };
    }

    /**
     * Creates a failed result without exposing adapter output.
     *
     * @param message Neutral error message.
     * @param failure Public failure category.
     *
     * @returns Failed outcome.
     */
    private static failed(
        message: string,
        failure: CoreLibsRunFailure = CoreLibsRunFailure.Execution,
    ): CoreLibsRunResult {
        return {
            status: OperationStatus.Failed,
            message,
            records: [],
            timings: [],
            failure,
        };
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
            const reader = new BoundedNdjsonReader(options.maxOutputLineBytes, options.maxOutputBytes);
            const lines: string[] = [];
            let settled = false;
            let timer: NodeJS.Timeout | undefined;
            const finish = (result: AdapterProcessResult): void => {
                if (!settled) {
                    settled = true;
                    if (timer !== undefined) {
                        clearTimeout(timer);
                    }
                    resolve(result);
                }
            };
            let child: ChildProcessWithoutNullStreams;
            try {
                child = spawn(options.executable, options.args, {
                    env: options.environment,
                    shell: false,
                    stdio: ['pipe', 'pipe', 'pipe'],
                });
            } catch {
                finish({
                    code: null,
                    lines: [],
                    error: 'Adapter could not be started',
                    failure: CoreLibsRunFailure.AdapterUnavailable,
                });
                return;
            }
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
                finish({
                    code: null,
                    lines: [],
                    error: 'Adapter could not be started',
                    failure: CoreLibsRunFailure.AdapterUnavailable,
                });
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
