import { AdapterAspect, type AdapterCapabilities, type CanonicalAdapter } from '../adapter';
import { type CanonicalRecord, CanonicalRecords } from '../canon';

/**
 * Placeholder for the later public cursor adapter.
 */
export class AgTreeCursorAdapter implements CanonicalAdapter {
    /**
     * Static capabilities for the disabled cursor surface.
     */
    public static readonly capabilities: AdapterCapabilities = {
        enabled: false,
        fields: [],
        aspects: [AdapterAspect.Canonical],
    };

    /**
     * Static capabilities for the disabled cursor surface.
     */
    public readonly capabilities = AgTreeCursorAdapter.capabilities;

    /**
     * Returns not-exposed records until the public cursor task enables this adapter.
     *
     * @param lines Input lines.
     *
     * @returns One not-exposed record per input line.
     */
    // The disabled adapter has no instance state.
    // eslint-disable-next-line class-methods-use-this
    public toCanonical(lines: readonly string[]): CanonicalRecord[] {
        return lines.map(() => CanonicalRecords.notExposed());
    }
}

/**
 * Disabled cursor adapter placeholder.
 */
export const agtreeCursorAdapter = new AgTreeCursorAdapter();
