import { OperationStatus } from '../shared/status';

/**
 * Differential command error with a public operation status.
 */
export class DifferentialCliError extends Error {
    /**
     * Public operation status.
     */
    public readonly status: OperationStatus;

    /**
     * Creates a differential command error.
     *
     * @param status Public operation status.
     * @param message Neutral error message.
     */
    constructor(status: OperationStatus, message: string) {
        super(message);
        this.name = 'DifferentialCliError';
        this.status = status;
    }

    /**
     * Converts a public operation status to a process exit code.
     *
     * @param status Public operation status.
     *
     * @returns Zero for passed, one for failed, two for unavailable infrastructure, or three for skipped.
     */
    public static exitCode(status: OperationStatus): number {
        switch (status) {
            case OperationStatus.Passed:
                return 0;
            case OperationStatus.Failed:
                return 1;
            case OperationStatus.InfraUnavailable:
                return 2;
            case OperationStatus.Skipped:
                return 3;
            default:
                return 1;
        }
    }
}
