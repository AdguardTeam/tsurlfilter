/**
 * Result states shared by differential and corpus tools.
 */
export enum OperationStatus {
    Passed = 'passed',
    Failed = 'failed',
    Skipped = 'skipped',
    InfraUnavailable = 'infra-unavailable',
}
