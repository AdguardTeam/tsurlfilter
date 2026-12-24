/**
 * @file Parser capacity configuration.
 */

/**
 * Capacity configuration for pipeline parser constructors.
 *
 * All fields are optional. Each pipeline parser defines its own defaults
 * for fields it uses.
 */
export interface ParserCapacity {
    /**
     * Initial number of tokens that the buffers hold for one rule.
     *
     * The default depends on the parser: `RuleParserPipeline` uses 1024 and
     * `FilterListScanner` uses 2048.
     *
     * @default 1024 for rule parsing, 2048 for filter lists
     */
    tokenCapacity?: number;

    /**
     * Initial number of modifier records that the buffers hold for one rule.
     *
     * Cosmetic selectors use their own fixed region. Comment rules are bounded
     * by their hint and agent limits instead of this value.
     *
     * @default 64
     */
    itemCapacity?: number;

    /**
     * Initial number of items in the secondary data region (domains).
     *
     * @default 128
     */
    secondaryCapacity?: number;

    /**
     * Whether buffers may grow dynamically on overflow (up to hard caps).
     *
     * When `false`, the capacities above are maximums: overflow sets `status = 1` and the pipeline parser throws.
     * When `true` (default), buffers grow automatically up to the hard caps.
     *
     * @default true
     */
    grow?: boolean;
}
