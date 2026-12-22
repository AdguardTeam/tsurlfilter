/**
 * Supported statistic identifier.
 */
export enum PerformanceStatistic {
    ChunkMinimum = 'chunk-minimum',
    GcFreeHeapDelta = 'gc-free-heap-delta',
    ColdFreshProcess = 'cold-fresh-process',
}

/**
 * Input preparation identifier.
 */
export enum InputPreparation {
    OutsideTiming = 'outside-timing',
}

/**
 * Child process scheduling identifier.
 */
export enum ProcessModel {
    Sequential = 'sequential',
}

/**
 * Base and head implementation roles.
 */
export enum ImplementationRole {
    Base = 'base',
    Head = 'head',
}

/**
 * Workloads supported by the minimal performance core.
 */
export enum PerformanceWorkload {
    Parse = 'parse',
    FamilyMatrix = 'family-matrix',
    Comparative = 'comparative',
    Downstream = 'downstream',
    Allocation = 'allocation',
    Cold = 'cold',
    Pipeline = 'pipeline',
}

/**
 * Measurement state for one result cell.
 */
export enum PerformanceCellStatus {
    Ok = 'ok',
    Partial = 'partial',
    Invalid = 'invalid',
    Unavailable = 'unavailable',
    Unsupported = 'unsupported',
    NotComparable = 'not-comparable',
}
