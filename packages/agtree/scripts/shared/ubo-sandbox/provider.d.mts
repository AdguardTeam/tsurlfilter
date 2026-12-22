import type { LineRecord } from '../lines';

/**
 * uBO corpus suite selection.
 */
export declare enum UboSuite {
    Small = 'small',
    Full = 'full',
}

/**
 * Operations of the sandbox child.
 */
export declare enum UboChildMode {
    Run = 'run',
    Evaluate = 'evaluate',
}

/**
 * NDJSON record kinds shared by the sandbox entries and the parent parser.
 */
export declare enum UboRecordKind {
    Ready = 'ready',
    Header = 'header',
    Line = 'line',
    Footer = 'footer',
}

/**
 * Restriction probe names shared by the child probe and the parent verdict.
 */
export declare enum UboProbeName {
    Network = 'network',
    Sqlite = 'sqlite',
    Write = 'write',
    ChildProcess = 'child-process',
    Worker = 'worker',
    Eval = 'eval',
    OutsideRead = 'outside-read',
    Environment = 'environment',
}

/**
 * One source file used by the uBO provider.
 */
export interface UboSourceFile {
    /** Stable repository-relative file identifier. */
    file: string;

    /** Source text. */
    text: string;
}

/**
 * Input for uBO logical line splitting.
 */
export interface UboLogicalLinesInput extends UboSourceFile {
    /** Optional kept character ranges returned by uBO's preparser. */
    keptRanges?: readonly number[];
}

/**
 * One uBO logical line and its physical source provenance.
 */
export interface UboLineRecord extends LineRecord {
    /** Last physical line in a continued logical line. */
    lineEnd: number;

    /** uBO preparser activity, or null when no preparser was used. */
    active: boolean | null;
}

/**
 * Source file and its logical lines.
 */
export interface UboSplitFile extends UboSourceFile {
    /** Logical lines with uBO preparser activity. */
    records: readonly UboLineRecord[];
}

/**
 * One unresolved uBO include edge.
 */
export interface UboIncludeRecord {
    /** File containing the include directive. */
    file: string;

    /** Physical directive line. */
    line: number;

    /** Include target as written. */
    target: string;

    /** Repository-relative target, or null for an external target. */
    resolvedFile: string | null;
}

/**
 * Shared uBO corpus transformations.
 */
export declare class UboProvider {
    /** File paths in the deterministic small suite. */
    static readonly smallPaths: readonly string[];

    /** Removes a leading Unicode BOM. */
    static stripBom(text: string): string;

    /** Splits physical lines into uBO logical lines with activity and provenance. */
    static logicalLines(input: UboLogicalLinesInput): UboLineRecord[];

    /** Records include edges without reading or expanding targets. */
    static includeGraph(files: readonly UboSplitFile[]): UboIncludeRecord[];

    /** Tells whether a file is active: nothing includes it, or an active directive of an active file does. */
    static includeActivity(files: readonly UboSplitFile[]): (file: string) => boolean;

    /** Selects direct uAssets filter lists for a suite. */
    static selectPaths(paths: readonly string[], suite: UboSuite): string[];
}
