import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';
import { test } from 'vitest';

import * as BENCH_SUPPORT from './bench-support';

// Copy the shared setup into module-local bindings first: every read of another
// module's export goes through a module-runner getter, and reading the rules or
// options through one inside the timed loops adds overhead that Vitest flags as
// unreliable measurement.
const {
    AGTREE,
    CURRENT_PARSE_OPTIONS,
    RULES,
    V4_PARSE_OPTIONS,
    V5_PARSE_OPTIONS,
} = BENCH_SUPPORT;

const { RuleParserPipeline } = AGTREE;
const { RuleParser: V4RuleParser } = AGTreeV4;
const { RuleParser: V5RuleParser } = AGTreeV5;

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

test('AGTree parse: current vs v4 and v5', async ({ bench }) => {
    const parser = new RuleParserPipeline();
    await bench.compare(
        bench('current parse', () => {
            for (const rule of RULES) {
                resultSink += parser.parse(rule, CURRENT_PARSE_OPTIONS) ? 1 : 0;
            }
        }),
        bench('v4 parse', () => {
            for (const rule of RULES) {
                resultSink += V4RuleParser.parse(rule, V4_PARSE_OPTIONS) ? 1 : 0;
            }
        }),
        bench('v5 parse', () => {
            for (const rule of RULES) {
                resultSink += V5RuleParser.parse(rule, V5_PARSE_OPTIONS) ? 1 : 0;
            }
        }),
    );

    if (resultSink === 0) {
        throw new Error('benchmark produced no observable results');
    }
});
