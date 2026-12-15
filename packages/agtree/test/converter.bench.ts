import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';
import { test } from 'vitest';

// Import the current implementation from the built package through its
// `exports` map. Vite would otherwise serve `src/` module-by-module while the
// references run as published bundles. Build the package before running this
// benchmark (see `packages/benchmarks/DEVELOPMENT.md`). The dynamic import
// reports a missing build clearly.
const AGTREE = await import('@adguard/agtree').catch((error: unknown) => {
    throw new Error(
        'Failed to resolve the built `@adguard/agtree` bundle. '
        + 'Build it first (inject a temporary version, then `pnpm build`) — '
        + 'see packages/benchmarks/DEVELOPMENT.md.',
        { cause: error },
    );
});

const { RuleConverter, RuleParserPipeline } = AGTREE;

const RULES = [
    '! Title: Example',
    '||example.org^$third-party',
    '@@||example.net^$document',
    'example.com##.banner',
    'example.com#?#div:has(> .ad)',
    'example.com#%#//scriptlet(\'set-constant\', \'a\', \'true\')',
    'example.com#$#.ad { display: none; }',
    '||example.org^$removeparam=utm_source',
];

// Parse every leg with the same behavior before timing conversion. The current
// pipeline does not generate the optional raw source fields exposed by the
// released parsers.
const CURRENT_PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

// Released parsers replace their defaults instead of merging them. Spread the
// defaults before applying the shared options, and disable their raw source
// fields and locations to match the current pipeline's work.
const V4_PARSE_OPTIONS = {
    ...AGTreeV4.defaultParserOptions,
    ...CURRENT_PARSE_OPTIONS,
    includeRaws: false,
};
const V5_PARSE_OPTIONS = {
    ...AGTreeV5.defaultParserOptions,
    ...CURRENT_PARSE_OPTIONS,
    includeRaws: false,
};

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

test('AGTree convert: current vs v4 and v5', async ({ bench }) => {
    const parser = new RuleParserPipeline();
    const currentNodes = RULES.map((rule) => parser.parse(rule, CURRENT_PARSE_OPTIONS));
    const v4Nodes = RULES.map((rule) => AGTreeV4.RuleParser.parse(rule, V4_PARSE_OPTIONS));
    const v5Nodes = RULES.map((rule) => AGTreeV5.RuleParser.parse(rule, V5_PARSE_OPTIONS));

    await bench.compare(
        bench('current convert', () => {
            for (const node of currentNodes) {
                resultSink += RuleConverter.convertToAdg(node).result.length;
            }
        }),
        bench('v4 convert', () => {
            for (const node of v4Nodes) {
                resultSink += AGTreeV4.RuleConverter.convertToAdg(node).result.length;
            }
        }),
        bench('v5 convert', () => {
            for (const node of v5Nodes) {
                resultSink += AGTreeV5.RuleConverter.convertToAdg(node).result.length;
            }
        }),
    );

    if (resultSink === 0) {
        throw new Error('benchmark produced no observable results');
    }
});
