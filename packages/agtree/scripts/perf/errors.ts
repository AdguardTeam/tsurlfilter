/**
 * Error for an unavailable performance artifact, dataset, or capability.
 */
export class PerformanceUnavailableError extends Error {
    /**
     * Creates an unavailable-resource error.
     *
     * @param message Clear unavailable-resource description.
     */
    constructor(message: string) {
        super(message);
        this.name = 'PerformanceUnavailableError';
    }
}
