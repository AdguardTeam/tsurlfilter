import { type BenchmarkDatasetManifest, benchmarkDatasetManifestSchema } from './dataset-builder';

/**
 * Frozen manifest serialization helpers.
 */
export class DatasetManifest {
    /**
     * Serializes a validated manifest deterministically with a final LF.
     *
     * @param manifest Complete manifest.
     *
     * @returns Stable pretty JSON.
     */
    public static stringify(manifest: BenchmarkDatasetManifest): string {
        const validated = benchmarkDatasetManifestSchema.parse(manifest);
        return `${JSON.stringify(validated, null, 2)}\n`;
    }
}
