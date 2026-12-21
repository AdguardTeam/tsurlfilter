/**
 * Error raised when acquisition infrastructure is unavailable.
 */
export class TransportUnavailableError extends Error {
    /**
     * Creates an infrastructure error.
     *
     * @param message Optional failure detail for Git transports.
     */
    constructor(message = 'Network access is disabled by --offline') {
        super(message);
        this.name = 'TransportUnavailableError';
    }
}
