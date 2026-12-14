/**
 * Error raised when an offline transport is asked to use infrastructure.
 */
export class TransportUnavailableError extends Error {
    /**
     * Creates an offline transport error.
     */
    constructor() {
        super('Network access is disabled by --offline');
        this.name = 'TransportUnavailableError';
    }
}
