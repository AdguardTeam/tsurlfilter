/**
 * Operations of the comparative sandbox child.
 *
 * @enum {string}
 */
export const UboComparativeMode = Object.freeze({
    Prepare: 'prepare',
    Timing: 'timing',
});

/**
 * NDJSON record kinds of the comparative sandbox child.
 *
 * @enum {string}
 */
export const UboComparativeRecordKind = Object.freeze({
    Input: 'input',
    Footer: 'footer',
    Timing: 'timing',
});

/**
 * Timing levels supported by the comparative sandbox child.
 *
 * @enum {string}
 */
export const UboTimingLevel = Object.freeze({
    ParserOnly: 'L0',
    Extraction: 'L1',
});

/**
 * Workloads supported by the comparative sandbox child.
 *
 * @enum {string}
 */
export const UboTimingWorkload = Object.freeze({
    ParserOnly: 'parser-only',
    Extraction: 'extraction',
});
