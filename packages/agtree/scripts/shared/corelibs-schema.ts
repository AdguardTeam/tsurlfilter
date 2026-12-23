import { z } from 'zod';

import {
    CanonicalClass,
    CanonicalField,
    CanonicalSentinel,
    CanonicalStyleAction,
    CanonicalSubtype,
} from '../differential/canon';

const sentinelSchema = z.nativeEnum(CanonicalSentinel);
const domainSchema = z.tuple([z.string(), z.boolean()]);
const parameterListSchema = z.array(z.string().nullable());
const parametersSchema = z.union([parameterListSchema, z.array(parameterListSchema)]);

/**
 * Timing levels supported by the neutral adapter schema.
 */
export enum CoreLibsTimingLevel {
    ParserOnly = 'L0',
    Extraction = 'L1',
    Validation = 'L1v',
    EndToEnd = 'L2',
}

/**
 * Neutral timing summary repeated by every canonical adapter record.
 */
export interface CoreLibsTimingSummary {
    /**
     * Comparison level.
     */
    level: CoreLibsTimingLevel;

    /**
     * Compared workload.
     */
    workload: string;

    /**
     * Duration of each timed sample in milliseconds.
     */
    sampleMs: number;

    /**
     * Composite cost per line in nanoseconds.
     */
    nsPerLine: number;

    /**
     * Lines accepted by this timing workload.
     */
    linesUsed: number;
}

/**
 * Strict schema for one neutral timing summary.
 */
export const coreLibsTimingSummarySchema: z.ZodType<CoreLibsTimingSummary> = z.object({
    level: z.nativeEnum(CoreLibsTimingLevel),
    workload: z.string().min(1),
    sampleMs: z.number().finite().min(200),
    nsPerLine: z.number().positive().finite(),
    linesUsed: z.number().int().positive(),
}).strict();

/**
 * Public canonical record envelope required from each adapter output line.
 *
 * The envelope declares every canonical comparison field. The four
 * classification fields are required. `cls` and `accepted` need a real value, so
 * every line is compared at least by its class and its verdict. `subtype` and
 * `exception` can be a sentinel: not-applicable, for example for a comment or a
 * blank line, or not-exposed, which is not compared. The adapter can omit any
 * other field, and parsing sets it to the not-exposed sentinel. Nested objects
 * and timing summaries are strict. Unknown keys and unknown values fail the run.
 * The AST candidate does not expose `net.anchors` or `net.types`, so those
 * reference fields are out-of-contract for that candidate and remain not-exposed
 * in comparison.
 */
export const coreLibsCanonicalRecordSchema = z.object({
    /**
     * Rule class.
     */
    cls: z.nativeEnum(CanonicalClass),

    /**
     * Adapter-specific subtype mapped to the shared vocabulary. A blank line has none.
     */
    subtype: z.union([z.nativeEnum(CanonicalSubtype), sentinelSchema]),

    /**
     * Whether the adapter accepts the line for its dialect.
     */
    accepted: z.boolean(),

    /**
     * Whether the rule is an exception. It does not apply to comments and blank lines.
     */
    exception: z.union([z.boolean(), sentinelSchema]),

    /**
     * Raw network pattern.
     */
    [CanonicalField.NetPattern]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Whether the network pattern is a regular expression.
     */
    [CanonicalField.NetIsRegex]: z.union([z.boolean(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Network anchor flags. Unknown nested keys fail the contract.
     */
    [CanonicalField.NetAnchors]: z.union([
        z.object({
            /**
             * Whether a left hostname anchor is present.
             */
            leftHostname: z.boolean(),

            /**
             * Whether a left anchor is present.
             */
            left: z.boolean(),

            /**
             * Whether a right anchor is present.
             */
            right: z.boolean(),
        }).strict(),
        sentinelSchema,
    ]).default(CanonicalSentinel.NotExposed),

    /**
     * Ordered raw modifiers.
     */
    [CanonicalField.NetModifiers]: z.union([
        z.array(z.tuple([z.string(), z.boolean(), z.string().nullable()])),
        sentinelSchema,
    ]).default(CanonicalSentinel.NotExposed),

    /**
     * Semantic network content types.
     */
    [CanonicalField.NetTypes]: z.union([z.array(z.string()), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Ordered domain lists grouped by raw modifier name.
     */
    [CanonicalField.NetDomainLists]: z.union([
        z.array(z.tuple([z.string(), z.union([z.array(domainSchema), z.string()])])),
        sentinelSchema,
    ]).default(CanonicalSentinel.NotExposed),

    /**
     * Ordered cosmetic domains.
     */
    [CanonicalField.CosDomains]: z.union([z.array(domainSchema), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Cosmetic separator as written.
     */
    [CanonicalField.CosSeparator]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Raw cosmetic body.
     */
    [CanonicalField.CosBody]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * CSS action components.
     */
    [CanonicalField.CosStyle]: z.union([
        z.tuple([z.string(), z.nativeEnum(CanonicalStyleAction), z.string()]),
        sentinelSchema,
    ]).default(CanonicalSentinel.NotExposed),

    /**
     * Scriptlet name.
     */
    [CanonicalField.ScrName]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Raw scriptlet arguments, including their quotes and escapes.
     */
    [CanonicalField.ScrArgsRaw]: z.union([parametersSchema, sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Parsed scriptlet arguments.
     */
    [CanonicalField.ScrArgs]: z.union([parametersSchema, sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Quote characters for scriptlet arguments.
     */
    [CanonicalField.ScrQuotes]: z.union([parametersSchema, sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Raw HTML filtering body.
     */
    [CanonicalField.HtmlBody]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Response header name.
     */
    [CanonicalField.RhHeader]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Preprocessor directive name.
     */
    [CanonicalField.PreDirective]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Raw bytes after the directive delimiter, including outer whitespace.
     */
    [CanonicalField.PreValue]: z.union([z.string(), sentinelSchema]).default(CanonicalSentinel.NotExposed),

    /**
     * Whether the adapter marks the rule as unsupported.
     */
    unsupported: z.boolean().optional(),

    /**
     * Adapter diagnostic that is never copied into a public report.
     */
    error: z.string().optional(),

    /**
     * Whether this record describes a timing-mode run.
     */
    timing: z.boolean().optional(),

    /**
     * Timing sample duration echoed by the adapter.
     */
    sampleMs: z.union([z.string(), z.number().finite()]).optional(),

    /**
     * Strict timing summaries, valid only in timing mode.
     */
    timings: z.array(coreLibsTimingSummarySchema).optional(),
}).strict();

/**
 * Canonical record returned by the optional adapter.
 */
export type CoreLibsCanonicalRecord = z.infer<typeof coreLibsCanonicalRecordSchema>;
