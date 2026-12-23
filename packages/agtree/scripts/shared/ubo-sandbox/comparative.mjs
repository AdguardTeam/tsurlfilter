import { readFileSync } from 'node:fs';

import { chunkSizeFor, sumChunkMinima } from '../../perf/chunk-minimum-core.mjs';

import {
    UboComparativeMode,
    UboComparativeRecordKind,
    UboTimingLevel,
    UboTimingWorkload,
} from './protocol.mjs';
import { UboProvider } from './provider.mjs';
import { UBO_ENVIRONMENT, UboStaging } from './staging.mjs';

const mode = /** @type {import('./protocol.d.mts').UboComparativeMode} */ (process.argv[3]);
const rounds = Number(process.argv[4] ?? '25');
const warmupPasses = Number(process.argv[5] ?? '8');
const warmupNs = Number(process.argv[6] ?? '300000000');
const chunkTargetNs = Number(process.argv[7] ?? '400000');

if (!Object.values(UboComparativeMode).includes(mode) || !Number.isInteger(rounds) || rounds < 1
    || !Number.isInteger(warmupPasses) || warmupPasses < 1
    || !Number.isFinite(warmupNs) || warmupNs < 1
    || !Number.isFinite(chunkTargetNs) || chunkTargetNs < 1) {
    throw new Error(
        'Use: comparative.mjs <staging-directory> <prepare|timing> '
        + '[rounds] [warmupPasses] [warmupNs] [chunkTargetNs]',
    );
}

const staging = new UboStaging(process.argv[2]);
/** @type {import('./staging.mjs').StagedManifest} */
const manifest = JSON.parse(readFileSync(0, 'utf8'));
const parserModule = await staging.importParser(manifest);
const text = readFileSync(staging.path('comparative-input.txt'), 'utf8');
const keptRanges = parserModule.utils.preparser.splitter(text, [...UBO_ENVIRONMENT]);
const logical = UboProvider.logicalLines({ file: 'comparative-input.txt', text, keptRanges });
const lines = logical
    .filter((record) => record.active !== false && record.text.trim() !== '')
    .map((record) => record.text);
if (lines.length === 0) {
    throw new Error('The comparative input has no active non-empty lines');
}

const parser = new parserModule.AstFilterParser({
    trustedSource: true,
    maxTokenLength: 7,
    nativeCssHas: true,
    canFilterResponseBody: true,
    interactive: false,
});

if (mode === UboComparativeMode.Prepare) {
    let linesUsed = 0;
    for (const line of lines) {
        try {
            parser.parse(line);
            const accepted = !parser.hasError()
                && !parser.isUnsupported()
                && parser.getType() !== parserModule.AST_TYPE_UNKNOWN;
            if (accepted) {
                linesUsed += 1;
                process.stdout.write(`${JSON.stringify({ kind: UboComparativeRecordKind.Input, text: line })}\n`);
            }
        } catch {
            // Rejected lines are excluded before any measured process starts.
        }
    }
    process.stdout.write(`${JSON.stringify({
        kind: UboComparativeRecordKind.Footer,
        linesTotal: lines.length,
        linesUsed,
    })}\n`);
    parser.finish();
} else {
    let observedSink = 0;
    const extractionTypes = new Set([
        parserModule.NODE_TYPE_NET_PATTERN_RAW,
        parserModule.NODE_TYPE_NET_OPTION_RAW,
        parserModule.NODE_TYPE_NET_OPTION_VALUE,
        parserModule.NODE_TYPE_OPTION_VALUE_DOMAIN,
        parserModule.NODE_TYPE_EXT_PATTERN_COSMETIC,
        parserModule.NODE_TYPE_EXT_PATTERN_SCRIPTLET_ARG,
    ]);

    /**
     * Runs one prepared range and returns an observable checksum.
     *
     * @param {string} level Comparison level.
     * @param {number} from Inclusive line index.
     * @param {number} to Exclusive line index.
     *
     * @returns {number} Observable checksum.
     */
    const run = (level, from, to) => {
        let sink = 0;
        for (let index = from; index < to; index += 1) {
            parser.parse(lines[index]);
            sink += parser.getType() + 1;
            if (level === UboTimingLevel.Extraction) {
                if (parser.isNetworkFilter()) {
                    sink += parser.getNetPattern().length;
                } else if (parser.isScriptletFilter()) {
                    sink += parser.getScriptletArgs().join('').length;
                }
                const walker = parser.getWalker();
                try {
                    let node = walker.next();
                    while (node !== 0) {
                        if (extractionTypes.has(parser.getNodeType(node))) {
                            sink += parser.getNodeString(node).length;
                        }
                        node = walker.next();
                    }
                } finally {
                    walker.dispose();
                }
            }
        }
        observedSink += sink;
        return sink;
    };

    /**
     * Warms one level to the shared lower bounds.
     *
     * @param {string} level Comparison level.
     *
     * @returns {{lastPass: bigint, passes: number}} Last pass duration and pass count.
     */
    const warmUp = (level) => {
        const started = process.hrtime.bigint();
        let passes = 0;
        let elapsed = 0n;
        let lastPass = 0n;
        while (passes < warmupPasses || elapsed < BigInt(warmupNs)) {
            const passStarted = process.hrtime.bigint();
            run(level, 0, lines.length);
            lastPass = process.hrtime.bigint() - passStarted;
            elapsed = process.hrtime.bigint() - started;
            passes += 1;
        }
        return { lastPass, passes };
    };

    const prepared = [UboTimingLevel.ParserOnly, UboTimingLevel.Extraction].map((level) => {
        const warmup = warmUp(level);
        const chunkSize = chunkSizeFor(Number(warmup.lastPass), lines.length, chunkTargetNs);
        return {
            level,
            chunkSize,
            chunkCount: Math.ceil(lines.length / chunkSize),
            samples: /** @type {number[][]} */ ([]),
            warmupPasses: warmup.passes,
        };
    });
    for (let round = 0; round < rounds; round += 1) {
        for (let offset = 0; offset < prepared.length; offset += 1) {
            const item = prepared[(round + offset) % prepared.length];
            const durations = [];
            for (let chunk = 0; chunk < item.chunkCount; chunk += 1) {
                const from = chunk * item.chunkSize;
                const to = Math.min(lines.length, from + item.chunkSize);
                const started = process.hrtime.bigint();
                run(item.level, from, to);
                durations.push(Number(process.hrtime.bigint() - started));
            }
            item.samples.push(durations);
        }
    }
    if (observedSink === 0) {
        throw new Error('The uBO comparative loop has no observable result');
    }
    for (const item of prepared) {
        const compositeNs = sumChunkMinima(item.samples);
        process.stdout.write(`${JSON.stringify({
            kind: UboComparativeRecordKind.Timing,
            level: item.level,
            workload: item.level === UboTimingLevel.ParserOnly
                ? UboTimingWorkload.ParserOnly
                : UboTimingWorkload.Extraction,
            linesTotal: lines.length,
            linesUsed: lines.length,
            nsPerLine: compositeNs / lines.length,
            warmupPasses: item.warmupPasses,
        })}\n`);
    }
    parser.finish();
}
