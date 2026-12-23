/**
 * Error caused by a released-package version mismatch.
 */
export class EngineAcceptanceVersionError extends Error {
    /**
     * Creates a version mismatch error.
     *
     * @param message Version mismatch detail.
     */
    constructor(message: string) {
        super(message);
        this.name = 'EngineAcceptanceVersionError';
    }
}
