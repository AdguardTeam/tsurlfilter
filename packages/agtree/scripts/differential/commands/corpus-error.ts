/**
 * Missing committed corpus fixture or other local corpus infrastructure.
 */
export class OfflineCorpusError extends Error {
    /**
     * Creates a local corpus infrastructure error.
     *
     * @param message Neutral error message.
     */
    constructor(message: string) {
        super(message);
        this.name = 'OfflineCorpusError';
    }
}
