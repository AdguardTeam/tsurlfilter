/**
 * Complete-matrix guard used before writing shared family reports.
 */
export class FamilyBenchmarkCompletion {
    /**
     * Completes the afterAll path only after verifying the full matrix.
     *
     * @param actual Number of recorded family rows.
     * @param expected Number of required family rows.
     * @param writeReports Report and summary writer.
     */
    public static async finish(actual: number, expected: number, writeReports: () => Promise<void>): Promise<void> {
        FamilyBenchmarkCompletion.assertComplete(actual, expected);
        await writeReports();
    }

    /**
     * Rejects partial execution instead of silently writing an incomplete report.
     *
     * @param actual Number of recorded family rows.
     * @param expected Number of required family rows.
     */
    public static assertComplete(actual: number, expected: number): void {
        if (actual !== expected) {
            throw new Error(`Incomplete family matrix: received ${actual} rows, expected ${expected}`);
        }
    }
}
