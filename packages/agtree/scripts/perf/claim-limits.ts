import { MINIMUM_CLAIM_PROCESSES, MINIMUM_CLAIM_ROUNDS } from './statistics';

/**
 * Minimum process count for a release claim.
 */
export const MINIMUM_RELEASE_PROCESSES = 9;

/**
 * Method options that limit performance claims.
 */
export interface ClaimLimitOptions {
    /**
     * Independent processes.
     */
    processes: number;

    /**
     * Rotating rounds per process.
     */
    rounds: number;

    /**
     * Optional smoke input limit.
     */
    maxLines?: number;

    /**
     * Whether release limits apply.
     */
    release?: boolean;
}

/**
 * Process defaults and warnings shared by the external benchmark commands.
 */
export class ClaimLimits {
    /**
     * Claim requirements shown in external reports.
     */
    public static readonly summary = `Claims require at least ${MINIMUM_CLAIM_PROCESSES} processes and ${
        MINIMUM_CLAIM_ROUNDS} rounds. Release rows require ${MINIMUM_RELEASE_PROCESSES} processes and ${
        MINIMUM_CLAIM_ROUNDS} rounds.`;

    /**
     * Selects the default process count.
     *
     * @param release Whether release limits apply.
     *
     * @returns Smallest process count that allows the claim.
     */
    public static defaultProcesses(release = false): number {
        return release ? MINIMUM_RELEASE_PROCESSES : MINIMUM_CLAIM_PROCESSES;
    }

    /**
     * Reports every method limit that prevents performance claims.
     *
     * @param options Parsed command options.
     *
     * @returns Human-readable report warnings.
     */
    public static warnings(options: ClaimLimitOptions): string[] {
        const {
            processes, rounds, maxLines, release,
        } = options;
        const warnings: string[] = [];
        if (processes < MINIMUM_CLAIM_PROCESSES) {
            warnings.push(`Claims require at least ${MINIMUM_CLAIM_PROCESSES} processes; got ${processes}`);
        }
        if (release && processes < MINIMUM_RELEASE_PROCESSES) {
            warnings.push(`Release claims require at least ${MINIMUM_RELEASE_PROCESSES} processes; got ${processes}`);
        }
        if (rounds < MINIMUM_CLAIM_ROUNDS) {
            warnings.push(`Claims require at least ${MINIMUM_CLAIM_ROUNDS} rounds; got ${rounds}`);
        }
        if (maxLines !== undefined) {
            warnings.push(`Input limited by --max-lines=${maxLines}; results are smoke data only`);
        }
        return warnings;
    }
}
