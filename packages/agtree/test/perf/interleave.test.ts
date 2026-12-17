import {
    type Bench,
    describe,
    expect,
    it,
} from 'vitest';

import { InterleavedBenchmark } from '../../scripts/perf/interleave';

describe('Vitest interleave helper', () => {
    it('rotates rounds and replays composite chunk minima to tinybench', async () => {
        const order: string[] = [];
        let clock = 0;
        const now = (): number => {
            const value = clock;
            clock += 1;
            return value;
        };
        const registrations: Array<{
            name: string;
            options: unknown;
            fn: () => { overriddenDuration: number };
        }> = [];
        let compareOptions: unknown;
        let replayed: number[][] = [];
        const benchFunction = (name: string, options: unknown, fn: () => { overriddenDuration: number }) => {
            const registration = { name, options, fn };
            registrations.push(registration);
            return registration;
        };
        const bench = Object.assign(benchFunction, {
            compare: async (...args: unknown[]) => {
                compareOptions = args.at(-1);
                replayed = registrations.map((registration) => [
                    registration.fn().overriddenDuration,
                    registration.fn().overriddenDuration,
                ]);
                return {};
            },
        }) as unknown as Bench;

        await InterleavedBenchmark.compare(bench, {
            a: {
                size: 16,
                run: (from, to) => {
                    order.push(`a:${from}:${to}`);
                    return 1;
                },
            },
            b: {
                size: 16,
                run: (from, to) => {
                    order.push(`b:${from}:${to}`);
                    return 1;
                },
            },
        }, { rounds: 2, now });

        expect(order.filter((entry) => !entry.endsWith(':0:16'))).toEqual([
            'a:0:8',
            'a:8:16',
            'b:0:8',
            'b:8:16',
            'b:0:8',
            'b:8:16',
            'a:0:8',
            'a:8:16',
        ]);
        expect(registrations.map((registration) => registration.options)).toEqual([
            { async: false },
            { async: false },
        ]);
        expect(compareOptions).toEqual({ warmup: false, time: 0, iterations: 2 });
        expect(replayed).toEqual([[2, 2], [2, 2]]);
    });

    it('repeats a tiny chunk until it reaches the target with a coarse clock', async () => {
        let actualNs = 0;
        const now = (): number => {
            const quantizedNs = Math.floor(actualNs / 100_000) * 100_000;
            return quantizedNs / 1e6;
        };
        const registrations: Array<{
            fn: () => { overriddenDuration: number };
        }> = [];
        const benchFunction = (_name: string, _options: unknown, fn: () => { overriddenDuration: number }) => {
            const registration = { fn };
            registrations.push(registration);
            return registration;
        };
        const bench = Object.assign(benchFunction, {
            compare: async () => ({}),
        }) as unknown as Bench;

        await InterleavedBenchmark.compare(bench, {
            tiny: {
                size: 8,
                run: () => {
                    actualNs += 10_000;
                    return 1;
                },
            },
        }, { rounds: 1, now });

        const duration = registrations[0].fn().overriddenDuration;
        expect(duration).toBeGreaterThan(0);
    });

    it('rejects a zero-sink variant even when another variant is live', async () => {
        let clock = 0;
        const now = (): number => {
            const value = clock;
            clock += 1;
            return value;
        };
        const bench = (() => undefined) as unknown as Bench;

        await expect(InterleavedBenchmark.compare(bench, {
            noop: { size: 1, run: () => 0 },
            live: { size: 1, run: () => 1 },
        }, { rounds: 1, now })).rejects.toThrow(/noop.*observable|observable.*noop/i);
    });
});
