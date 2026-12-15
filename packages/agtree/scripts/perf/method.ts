/**
 * Supported statistic identifier.
 */
export enum PerformanceStatistic {
    ChunkMinimum = 'chunk-minimum',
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
}
