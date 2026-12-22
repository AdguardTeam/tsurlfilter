/**
 * Operations of the comparative sandbox child.
 */
export declare enum UboComparativeMode {
    Prepare = 'prepare',
    Timing = 'timing',
}

/**
 * NDJSON record kinds of the comparative sandbox child.
 */
export declare enum UboComparativeRecordKind {
    Input = 'input',
    Footer = 'footer',
    Timing = 'timing',
}

/**
 * Timing levels supported by the comparative sandbox child.
 */
export declare enum UboTimingLevel {
    ParserOnly = 'L0',
    Extraction = 'L1',
}

/**
 * Workloads supported by the comparative sandbox child.
 */
export declare enum UboTimingWorkload {
    ParserOnly = 'parser-only',
    Extraction = 'extraction',
}
