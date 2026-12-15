import { PerformanceCommandStatus } from './status';

/**
 * Error for a revision whose build is not available.
 */
export class PerformanceUnavailableError extends Error {
    /**
     * Public command status.
     */
    public readonly status = PerformanceCommandStatus.Unavailable;

    /**
     * Creates an unavailable-revision error.
     *
     * @param message Clear unavailable-revision description.
     */
    constructor(message: string) {
        super(message);
        this.name = 'PerformanceUnavailableError';
    }
}
