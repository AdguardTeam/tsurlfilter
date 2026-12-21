import { z } from 'zod';

/**
 * Public canonical record envelope required from each adapter output line.
 * Additional canonical fields retain their JSON values.
 */
export const coreLibsCanonicalRecordSchema = z.object({
    cls: z.string(),
    subtype: z.string(),
    accepted: z.boolean(),
    exception: z.union([z.boolean(), z.string()]),
}).passthrough();

/**
 * Canonical record returned by the optional adapter.
 */
export type CoreLibsCanonicalRecord = z.infer<typeof coreLibsCanonicalRecordSchema>;
