/**
 * Invalid command line. The message is one line without the `error:` prefix of Commander.
 */
export class CliUsageError extends Error {
    /**
     * Creates an invalid command line error.
     *
     * @param message Error message.
     */
    constructor(message: string) {
        super(message);
        this.name = 'CliUsageError';
    }
}
