/**
 * Error caused by unavailable local command infrastructure.
 */
export class EngineAcceptanceInfraError extends Error {
    /**
     * Wraps an infrastructure failure with its operation.
     *
     * @param operation Operation that could not complete.
     * @param cause Original error.
     */
    constructor(operation: string, cause: unknown) {
        super(`${operation}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
        this.name = 'EngineAcceptanceInfraError';
    }
}
