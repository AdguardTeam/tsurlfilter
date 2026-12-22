import type { ConsumerApi } from './consumer-api';
import type { ConsumerInput } from './consumer-input';
import type { ConsumerProgram } from './consumer-scenarios';
import { MEASUREMENT_PARSE_OPTIONS } from './parse-options';

/**
 * Counters of one complete pass.
 */
export interface ConsumerPassFacts {
    /**
     * Target reads, such as value reads or conversion calls.
     */
    reads: number;

    /**
     * Rules or values that the API reported as invalid.
     */
    errors: number;

    /**
     * Converted lines or rules in a conversion row.
     */
    converted: number;
}

/**
 * One compiled consumer row.
 */
export interface ConsumerLoop {
    /**
     * Runs a line range with reused instances and returns an observable checksum.
     */
    run: (from: number, to: number) => number;

    /**
     * Runs one complete pass and returns its counters.
     */
    inspect: () => ConsumerPassFacts;

    /**
     * Runs one complete pass with new instances and keeps them and their results.
     */
    retain: () => number;

    /**
     * Drops everything kept by the retaining pass.
     */
    drop: () => void;

    /**
     * Drops prior results and verifies an empty retention starting state.
     */
    prepareRetention: () => boolean;
}

/**
 * Compiles consumer rows over loaded public entries.
 */
export class ConsumerLoopFactory {
    /**
     * Compiles one row with its own function, so rows do not share loop feedback.
     *
     * @param program Row source.
     * @param api Loaded public namespaces.
     * @param input Prepared input.
     *
     * @returns Compiled row.
     */
    public static create(program: ConsumerProgram, api: ConsumerApi, input: ConsumerInput): ConsumerLoop {
        const counts = input.items.map((_, index) => Math.min(input.unit, input.size - index * input.unit));
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        return new Function('api', 'items', 'counts', 'unit', 'list', 'options', `
            let reads = 0;
            let errors = 0;
            let converted = 0;
            let inspecting = false;
            let keeping = false;
            let kept = [];
            let held = null;
            const keep = (value) => { kept.push(value); };
            ${program.prelude ?? ''}
            const make = () => {
                ${program.setup ?? ''}
                return (item, index) => {
                    let sink = 0;
                    ${program.step}
                    return sink;
                };
            };
            const step = make();
            const pass = (current, from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    sink += current(items[index], index);
                }
                return sink;
            };
            return {
                run: (from, to) => pass(step, from / unit, Math.ceil(to / unit)),
                inspect() {
                    reads = 0;
                    errors = 0;
                    converted = 0;
                    inspecting = true;
                    try {
                        pass(step, 0, items.length);
                    } finally {
                        inspecting = false;
                    }
                    return { reads, errors, converted };
                },
                retain() {
                    held = make();
                    keeping = true;
                    try {
                        return pass(held, 0, items.length);
                    } finally {
                        keeping = false;
                    }
                },
                drop() { held = null; kept = []; },
                prepareRetention() {
                    held = null;
                    kept = [];
                    return held === null && kept.length === 0;
                },
            };`)(api, input.items, counts, input.unit, input.list, MEASUREMENT_PARSE_OPTIONS) as ConsumerLoop;
    }
}
