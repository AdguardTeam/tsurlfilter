/* eslint-disable import/extensions -- The plain module is shared with the restricted Node child. */

import { chunkSizeFor } from './chunk-minimum-core.mjs';
import { PerformanceStatistics } from './statistics';

/**
 * Default rotating rounds for a development measurement.
 */
export const DEFAULT_ROUNDS = 25;

/**
 * Minimum warm-up passes for every implementation.
 */
export const MINIMUM_WARMUP_PASSES = 8;

/**
 * Minimum warm-up time in nanoseconds.
 */
export const MINIMUM_WARMUP_NS = 300_000_000;

/**
 * Target Node chunk duration in nanoseconds.
 */
export const NODE_CHUNK_TARGET_NS = 400_000;

/**
 * One implementation measured over a shared input array.
 */
export interface MeasuredImplementation {
    /**
     * Implementation label.
     */
    name: string;

    /**
     * Number of input lines.
     */
    size: number;

    /**
     * Prepares one line range before its measured run.
     */
    prepare?: (from: number, to: number) => void;

    /**
     * Runs a line range and returns an observable checksum.
     */
    run: (from: number, to: number) => number;
}

/**
 * Injectable warm-up limits and clock.
 */
export interface WarmupOptions {
    /**
     * Nanosecond clock.
     */
    now: () => bigint;

    /**
     * Minimum number of complete passes.
     */
    minPasses: number;

    /**
     * Minimum warm-up duration in nanoseconds.
     */
    minNs: number;

    /**
     * Prepares the next pass outside its run-only duration.
     */
    prepare?: () => void;
}

/**
 * Observed warm-up values.
 */
export interface WarmupResult {
    /**
     * Number of complete passes.
     */
    passes: number;

    /**
     * Total warm-up duration in nanoseconds.
     */
    elapsedNs: number;

    /**
     * Last complete pass duration in nanoseconds.
     */
    lastPassNs: number;

    /**
     * Observable checksum accumulated during warm-up.
     */
    sink: number;
}

/**
 * Measurement configuration.
 */
export interface MeasurementOptions {
    /**
     * Number of rotating rounds.
     */
    rounds: number;

    /**
     * Nanosecond clock.
     */
    now?: () => bigint;

    /**
     * Minimum warm-up passes.
     */
    warmupPasses?: number;

    /**
     * Minimum warm-up duration in nanoseconds.
     */
    warmupNs?: number;

    /**
     * Target chunk duration in nanoseconds.
     */
    chunkTargetNs?: number;

    /**
     * Fixed chunk size for inputs prepared before measurement.
     */
    chunkSize?: number;
}

/**
 * One implementation's chunk-minimum result.
 */
export interface ImplementationMeasurement {
    /**
     * Implementation label.
     */
    name: string;

    /**
     * Composite chunk-minimum cost per line.
     */
    nsPerLine: number;

    /**
     * Number of warm-up passes.
     */
    warmupPasses: number;

    /**
     * Lines per chunk calculated from the run-only warm-up duration.
     */
    chunkSize: number;

    /**
     * Composite chunk-minimum duration in nanoseconds.
     */
    compositeNs: number;

    /**
     * Observable checksum accumulated during all passes.
     */
    sink: number;
}

/**
 * Warm-up and rotating-round chunk measurement.
 */
export class ChunkMeasurement {
    /**
     * Warms one function until both lower bounds are reached.
     *
     * @param run Function to run.
     * @param options Injected clock and warm-up limits.
     *
     * @returns Observed warm-up values.
     */
    public static warmUp(run: () => number, options: WarmupOptions): WarmupResult {
        const started = options.now();
        let passes = 0;
        let elapsedNs = 0;
        let lastPassNs = 0;
        let sink = 0;
        while (passes < options.minPasses || elapsedNs < options.minNs) {
            options.prepare?.();
            const passStarted = options.now();
            sink += run();
            const passEnded = options.now();
            lastPassNs = Number(passEnded - passStarted);
            elapsedNs = Number(passEnded - started);
            passes += 1;
        }
        return {
            passes, elapsedNs, lastPassNs, sink,
        };
    }

    /**
     * Measures implementations in rotating rounds with per-chunk minima.
     *
     * @param implementations Implementations over identical input.
     * @param options Round, clock, warm-up, and chunk settings.
     *
     * @returns One composite result per implementation.
     */
    public static measure(
        implementations: readonly MeasuredImplementation[],
        options: MeasurementOptions,
    ): ImplementationMeasurement[] {
        if (implementations.length === 0 || !Number.isInteger(options.rounds) || options.rounds < 1) {
            throw new Error('Measurement requires implementations and at least one round');
        }
        const { size } = implementations[0];
        if (size < 1 || implementations.some((implementation) => implementation.size !== size)) {
            throw new Error('Every implementation must use the same non-empty input');
        }
        const now = options.now ?? ((): bigint => BigInt(Math.round(performance.now() * 1e6)));
        const chunkTargetNs = options.chunkTargetNs ?? NODE_CHUNK_TARGET_NS;
        if (options.chunkSize !== undefined
            && (!Number.isInteger(options.chunkSize) || options.chunkSize < 1)) {
            throw new Error('Fixed chunk size must be a positive integer');
        }
        const prepared = implementations.map((implementation) => {
            const warmup = ChunkMeasurement.warmUp(() => implementation.run(0, size), {
                now,
                minPasses: options.warmupPasses ?? MINIMUM_WARMUP_PASSES,
                minNs: options.warmupNs ?? MINIMUM_WARMUP_NS,
                prepare: () => implementation.prepare?.(0, size),
            });
            const chunkSize = Math.min(
                size,
                options.chunkSize ?? chunkSizeFor(warmup.lastPassNs, size, chunkTargetNs),
            );
            return {
                implementation,
                warmup,
                chunkSize,
                chunkCount: Math.ceil(size / chunkSize),
                samples: [] as number[][],
                sink: warmup.sink,
            };
        });
        for (let round = 0; round < options.rounds; round += 1) {
            for (let offset = 0; offset < prepared.length; offset += 1) {
                const item = prepared[(round + offset) % prepared.length];
                const durations: number[] = [];
                for (let chunk = 0; chunk < item.chunkCount; chunk += 1) {
                    const from = chunk * item.chunkSize;
                    const to = Math.min(size, from + item.chunkSize);
                    item.implementation.prepare?.(from, to);
                    const started = now();
                    let repeats = 0;
                    let elapsedNs = 0;
                    do {
                        item.sink += item.implementation.run(from, to);
                        repeats += 1;
                        elapsedNs = Number(now() - started);
                    } while (elapsedNs < chunkTargetNs);
                    durations.push(elapsedNs / repeats);
                }
                item.samples.push(durations);
            }
        }
        return prepared.map((item) => {
            const compositeNs = PerformanceStatistics.sumChunkMinima(item.samples);
            return {
                name: item.implementation.name,
                nsPerLine: compositeNs / size,
                warmupPasses: item.warmup.passes,
                chunkSize: item.chunkSize,
                compositeNs,
                sink: item.sink,
            };
        });
    }
}
