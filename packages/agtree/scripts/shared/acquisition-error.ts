import { type OperationStatus } from './status';

/**
 * Expected acquisition failure with a public status.
 */
export class AcquisitionError extends Error {
    /**
     * Creates an acquisition error.
     *
     * @param message Error detail.
     * @param status Public result status.
     */
    constructor(message: string, public readonly status: OperationStatus) {
        super(message);
        this.name = 'AcquisitionError';
    }
}
