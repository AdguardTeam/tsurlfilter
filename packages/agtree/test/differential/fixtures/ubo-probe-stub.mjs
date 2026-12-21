/**
 * Sandbox runner stub controlled by the process test environment.
 */
export class UboSandboxRunner {
    /**
     * Returns the selected public probe status.
     *
     * @returns {Promise<object>} Synthetic probe result.
     */
    static async probe() {
        return { status: process.env.AGTREE_TEST_PROBE_STATUS, probes: [] };
    }
}
