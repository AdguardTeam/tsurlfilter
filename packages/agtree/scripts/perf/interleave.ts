import { type Bench, type BenchRegistration, type BenchRunOptions } from 'vitest';

import { ChunkMeasurement, DEFAULT_ROUNDS, NODE_CHUNK_TARGET_NS } from './measurement';

/**
 * One ranged Vitest benchmark variant.
 */
export interface InterleaveVariant {
    /**
     * Number of input items.
     */
    size: number;

    /**
     * Runs an item range and returns an observable checksum.
     */
    run: (from: number, to: number) => number;
}

/**
 * Interleave settings.
 */
export interface InterleaveOptions {
    /**
     * Number of rotating rounds.
     */
    rounds?: number;

    /**
     * Millisecond clock.
     */
    now?: () => number;

    /**
     * Target chunk duration in milliseconds.
     */
    chunkTargetMs?: number;
}

/**
 * Rotating-round Vitest comparisons on the stock provider.
 */
export class InterleavedBenchmark {
    /**
     * Warms variants, measures chunk minima, and replays them to tinybench.
     *
     * @param bench Vitest benchmark factory.
     * @param variants Ranged variants keyed by display name.
     * @param options Round, clock, and chunk settings.
     *
     * @returns Stock Vitest comparison result.
     */
    public static async compare(
        bench: Bench,
        variants: Record<string, InterleaveVariant>,
        options: InterleaveOptions = {},
    ): Promise<unknown> {
        const now = options.now ?? ((): number => performance.now());
        const rounds = options.rounds ?? DEFAULT_ROUNDS;
        const measurements = ChunkMeasurement.measure(Object.entries(variants).map(([name, variant]) => ({
            name,
            size: variant.size,
            run: variant.run,
        })), {
            rounds,
            now: () => BigInt(Math.round(now() * 1e6)),
            chunkTargetNs: options.chunkTargetMs === undefined
                ? NODE_CHUNK_TARGET_NS
                : options.chunkTargetMs * 1e6,
        });
        const zeroSink = measurements.find((measurement) => measurement.sink === 0);
        if (zeroSink) {
            throw new Error(`Interleaved benchmark variant ${zeroSink.name} produced no observable results`);
        }
        const nonPositive = measurements.find(
            (measurement) => !Number.isFinite(measurement.compositeNs) || measurement.compositeNs <= 0,
        );
        if (nonPositive) {
            throw new Error(
                `Interleaved benchmark variant ${nonPositive.name} produced a non-positive composite duration`,
            );
        }
        const registrations = measurements.map((measurement) => bench(
            measurement.name,
            { async: false },
            () => ({ overriddenDuration: measurement.compositeNs / 1e6 }),
        ));
        const compare = bench.compare as unknown as (
            ...args: [...BenchRegistration<string>[], BenchRunOptions]
        ) => Promise<unknown>;
        return compare(...registrations, { warmup: false, time: 0, iterations: rounds });
    }
}
