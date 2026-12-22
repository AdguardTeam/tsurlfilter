import type * as Agtree from '../../src/index';
import type { Tokenizer } from '../../src/tokenizer/tokenizer';

import { MEASUREMENT_PARSE_OPTIONS } from './parse-options';
import { PipelineLayer } from './pipeline';

const PARSE_LOCATION_OPTIONS = { ...MEASUREMENT_PARSE_OPTIONS, isLocIncluded: true };

type AgtreeModule = typeof Agtree;
type TokenizerConstructor = typeof Tokenizer;

/**
 * One list chunk prepared before timing.
 */
export interface PreparedListChunk {
    /**
     * First line index, inclusive.
     */
    from: number;

    /**
     * Last line index, exclusive.
     */
    to: number;

    /**
     * Joined list source for the line range.
     */
    text: string;
}

/**
 * One compiled pipeline loop.
 */
export interface PipelineLoop {
    /**
     * Runs a prepared line range and returns an observable checksum.
     */
    run: (from: number, to: number) => number;
}

/**
 * Creates separately compiled loops over built AGTree artifacts.
 */
export class PipelineLoopFactory {
    /**
     * Creates every requested layer and AST control loop.
     *
     * @param module Built public AGTree module.
     * @param tokenizer Built internal main tokenizer.
     * @param lines Accepted input strings.
     * @param chunks Prepared list chunks.
     * @param chunkSize Fixed lines per chunk.
     *
     * @returns Compiled loops keyed by layer.
     */
    public static create(
        module: AgtreeModule,
        tokenizer: TokenizerConstructor,
        lines: string[],
        chunks: PreparedListChunk[],
        chunkSize: number,
    ): Map<PipelineLayer, PipelineLoop> {
        const loops = new Map<PipelineLayer, PipelineLoop>();
        const lineLoop = (setup: string, body: string): PipelineLoop => PipelineLoopFactory.compileLineLoop(
            module,
            tokenizer,
            lines,
            chunks,
            chunkSize,
            setup,
            body,
        );
        loops.set(PipelineLayer.Tokenize, lineLoop(
            'const tokenizer = new Tokenizer(262144);',
            `tokenizer.setSource(line);
            sink += tokenizer.tokenCount + 1;
            while (!tokenizer.eof()) {
                tokenizer.tokenize();
                sink += tokenizer.tokenCount;
            }`,
        ));
        loops.set(PipelineLayer.Structural, lineLoop(
            'const parser = new m.RuleParserPipeline();',
            'sink += parser.parseStructural(line, options).kind + 1;',
        ));
        loops.set(PipelineLayer.Parse, lineLoop(
            'const parser = new m.RuleParserPipeline();',
            'sink += parser.parse(line, options).type.toString().length + 1;',
        ));
        loops.set(PipelineLayer.ParseLocations, lineLoop(
            'const parser = new m.RuleParserPipeline();',
            'sink += parser.parse(line, locationOptions).type.toString().length + 1;',
        ));
        const astBody = `const structural = parser.parseStructural(line, options);
            sink += parser.parseFromCurrentCtx(
                line,
                structural.kind,
                options,
                structural.isHostCandidate
            ).type.toString().length + 1;`;
        loops.set(PipelineLayer.AstControl, lineLoop('const parser = new m.RuleParserPipeline();', astBody));
        loops.set(PipelineLayer.AstPair, lineLoop(
            'const parser = new m.RuleParserPipeline();',
            `${astBody}
            sink += parser.parseFromCurrentCtx(
                line,
                structural.kind,
                options,
                structural.isHostCandidate
            ).type.toString().length + 1;`,
        ));
        loops.set(PipelineLayer.CompileProxy, lineLoop(
            'const parser = new m.RuleParserPipeline();',
            `const structural = parser.parseStructural(line, options);
            if (structural.kind === m.RuleKind.Network) {
                const reader = new m.NetworkRuleDataReader(structural.ctx, 0);
                sink += reader.getPattern().length + 1;
                sink += reader.exception ? 2 : 1;
                for (let index = 0; index < reader.modifierCount; index += 1) {
                    sink += reader.getModifierName(index).length;
                    sink += (reader.getModifierValue(index) ?? '').length;
                    sink += reader.isModifierNegated(index) ? 2 : 1;
                }
            } else if (structural.kind === m.RuleKind.Cosmetic) {
                const reader = new m.CosmeticRuleDataReader(structural.ctx, 0);
                sink += reader.getBody().length + reader.getDomains().length + 1;
                sink += reader.separatorKind + (reader.exception ? 2 : 1);
            } else {
                sink += structural.kind + 1;
            }`,
        ));
        loops.set(PipelineLayer.Scanner, PipelineLoopFactory.compileListLoop(
            module,
            tokenizer,
            lines,
            chunks,
            chunkSize,
            'const scanner = new m.FilterListScanner();',
            `let scanSink = 1;
            scanner.scan(
                text,
                (kind) => { scanSink += kind + 1; },
                () => { scanSink += 1; },
                () => { scanSink += 1; },
                options
            );
            sink += scanSink;`,
        ));
        loops.set(PipelineLayer.ListParse, PipelineLoopFactory.compileListLoop(
            module,
            tokenizer,
            lines,
            chunks,
            chunkSize,
            'const parser = new m.FilterListPipeline();',
            'sink += parser.parse(text, options).children.length + 1;',
        ));
        loops.set(PipelineLayer.Conversion, PipelineLoopFactory.compileListLoop(
            module,
            tokenizer,
            lines,
            chunks,
            chunkSize,
            '',
            `const result = m.RawFilterListConverter.convertToAdg(text);
            sink += result.converted.length + result.errors.length + 1;`,
        ));
        return loops;
    }

    /**
     * Compiles a per-line loop with its own function and parser instances.
     *
     * @param module Built public AGTree module.
     * @param tokenizer Built internal tokenizer.
     * @param lines Accepted input strings.
     * @param chunks Prepared list chunks.
     * @param chunkSize Fixed lines per chunk.
     * @param setup Loop-local parser setup.
     * @param body Per-line workload body.
     *
     * @returns Compiled line loop.
     */
    private static compileLineLoop(
        module: AgtreeModule,
        tokenizer: TokenizerConstructor,
        lines: string[],
        chunks: PreparedListChunk[],
        chunkSize: number,
        setup: string,
        body: string,
    ): PipelineLoop {
        // Separate Function objects prevent loop feedback sharing between layers.
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        return new Function(
            'm',
            'Tokenizer',
            'lines',
            'chunks',
            'chunkSize',
            'options',
            'locationOptions',
            `${setup}
            return {
                run(from, to) {
                    let sink = 0;
                    for (let index = from; index < to; index += 1) {
                        const line = lines[index];
                        ${body}
                    }
                    return sink;
                },
            };`,
        )(
            module,
            tokenizer,
            lines,
            chunks,
            chunkSize,
            MEASUREMENT_PARSE_OPTIONS,
            PARSE_LOCATION_OPTIONS,
        ) as PipelineLoop;
    }

    /**
     * Compiles a list loop over source strings prepared before timing.
     *
     * @param module Built public AGTree module.
     * @param tokenizer Built internal tokenizer.
     * @param lines Accepted input strings.
     * @param chunks Prepared list chunks.
     * @param chunkSize Fixed lines per chunk.
     * @param setup Loop-local parser setup.
     * @param body Whole-chunk workload body.
     *
     * @returns Compiled list loop.
     */
    private static compileListLoop(
        module: AgtreeModule,
        tokenizer: TokenizerConstructor,
        lines: string[],
        chunks: PreparedListChunk[],
        chunkSize: number,
        setup: string,
        body: string,
    ): PipelineLoop {
        // List slices are read by chunk index and never constructed in the timed loop.
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        return new Function(
            'm',
            'Tokenizer',
            'lines',
            'chunks',
            'chunkSize',
            'options',
            `${setup}
            return {
                run(from, to) {
                    let sink = 0;
                    const firstChunk = from / chunkSize;
                    const endChunk = Math.ceil(to / chunkSize);
                    for (let chunkIndex = firstChunk; chunkIndex < endChunk; chunkIndex += 1) {
                        const text = chunks[chunkIndex].text;
                        ${body}
                    }
                    return sink;
                },
            };`,
        )(module, tokenizer, lines, chunks, chunkSize, MEASUREMENT_PARSE_OPTIONS) as PipelineLoop;
    }
}
