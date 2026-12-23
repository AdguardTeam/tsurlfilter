import { PerformanceUnavailableError } from './errors';
import { PerformanceCommandStatus } from './status';

/**
 * Failure reporting shared by the performance commands.
 */
export class PerformanceCommandFailure {
    /**
     * Reports a command error on standard error.
     *
     * @param error Caught command error.
     *
     * @returns Exit code 2 for an unavailable artifact, dataset, or capability,
     * or 1 for any other failure.
     */
    public static report(error: unknown): number {
        const unavailable = error instanceof PerformanceUnavailableError;
        process.stderr.write(`${JSON.stringify({
            status: unavailable ? PerformanceCommandStatus.Unavailable : PerformanceCommandStatus.Failed,
            error: error instanceof Error ? error.message : String(error),
        })}\n`);
        return unavailable ? 2 : 1;
    }
}
