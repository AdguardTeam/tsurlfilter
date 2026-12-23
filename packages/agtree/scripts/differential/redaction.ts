import { DifferentialCliError } from './cli-status';
import { ReferenceKind } from './explainers';

/**
 * Removes private CoreLibs values from public reports and messages.
 */
export class ReferenceRedaction {
    /**
     * Text written instead of a private value.
     */
    public static readonly marker = '[redacted]';

    /**
     * Tells whether the values of a reference are private.
     *
     * @param reference Reference name.
     *
     * @returns True for CoreLibs.
     */
    public static isSensitive(reference: string): boolean {
        return reference === ReferenceKind.CoreLibs;
    }

    /**
     * Gets the public identity of a cluster.
     *
     * @param reference Reference name.
     * @param cluster Cluster identity.
     * @param cluster.key Complete cluster key.
     * @param cluster.field First differing field.
     * @param cluster.family Rule family.
     * @param cluster.signature Direction-aware signature.
     *
     * @returns Public signature and cluster key.
     */
    public static identity(
        reference: string,
        cluster: { key: string; field: string; family: string; signature: string },
    ): { signature: string; key: string } {
        const { marker } = ReferenceRedaction;
        return ReferenceRedaction.isSensitive(reference)
            ? { signature: marker, key: `${cluster.field} :: ${cluster.family} :: ${marker}` }
            : { signature: cluster.signature, key: cluster.key };
    }

    /**
     * Gets the public message of an error.
     *
     * A message from a sensitive reference can contain its paths or diagnostics. Only the differential command
     * error is documented to have a neutral message, so every other message is redacted.
     *
     * @param reference Reference name.
     * @param error Thrown value.
     *
     * @returns Error message, or the redaction marker.
     */
    public static errorMessage(reference: string, error: unknown): string {
        if (ReferenceRedaction.isSensitive(reference) && !(error instanceof DifferentialCliError)) {
            return ReferenceRedaction.marker;
        }
        return error instanceof Error ? error.message : String(error);
    }
}
