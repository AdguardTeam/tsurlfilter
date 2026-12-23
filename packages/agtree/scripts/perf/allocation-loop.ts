import type * as Agtree from '../../src/index';

type AgtreeModule = typeof Agtree;

/**
 * One prepared cursor or AST allocation loop.
 */
export interface AllocationLoop {
    /**
     * Runs one pass and keeps only the last result alive.
     */
    run: () => number;

    /**
     * Runs one AST pass and keeps every result alive.
     */
    retain?: () => number;

    /**
     * Drops allocation-only and retained results.
     */
    drop: () => void;

    /**
     * Drops all prior results and verifies an empty retention starting state.
     */
    prepareRetention: () => boolean;

    /**
     * Counts live allocation-only and retained results.
     */
    liveResultCount: () => number;
}

/**
 * Creates separately compiled allocation and retention loops.
 */
export class AllocationLoopFactory {
    /**
     * Compiles one cursor or AST loop over prepared strings.
     *
     * @param parser Reused built parser.
     * @param lines Accepted input strings.
     * @param ast Whether to build AST nodes.
     * @param options Built parser options.
     *
     * @returns Allocation, retention, and lifecycle functions.
     */
    public static create(
        parser: InstanceType<AgtreeModule['RuleParserPipeline']>,
        lines: string[],
        ast: boolean,
        options: Agtree.ParseOptions,
    ): AllocationLoop {
        // Separate Function objects keep cursor and AST loop feedback independent.
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        return new Function('parser', 'lines', 'options', 'ast', `const holder = { value: null, kept: null };
            const parse = (line) => ast ? parser.parse(line, options) : parser.parseStructural(line, options);
            return {
                run() {
                    let sink = 0;
                    for (let index = 0; index < lines.length; index += 1) {
                        const result = parse(lines[index]);
                        holder.value = result;
                        sink += ast ? 1 : result.kind + 1;
                    }
                    return sink;
                },
                retain: ast ? () => {
                    const kept = [];
                    let sink = 0;
                    for (let index = 0; index < lines.length; index += 1) {
                        const result = parse(lines[index]);
                        kept.push(result);
                        sink += 1;
                    }
                    holder.kept = kept;
                    return sink;
                } : undefined,
                drop() { holder.value = null; holder.kept = null; },
                prepareRetention() {
                    holder.value = null;
                    holder.kept = null;
                    return holder.value === null && holder.kept === null;
                },
                liveResultCount() {
                    return (holder.value === null ? 0 : 1) + (holder.kept === null ? 0 : holder.kept.length);
                },
            };`)(parser, lines, options, ast) as AllocationLoop;
    }
}
