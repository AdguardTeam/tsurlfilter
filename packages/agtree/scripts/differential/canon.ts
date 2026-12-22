import { z } from 'zod';

import { TextOrder } from '../shared/text-order';

/**
 * Canonical rule classes shared by differential adapters.
 */
export enum CanonicalClass {
    Comment = 'comment',
    Network = 'network',
    Cosmetic = 'cosmetic',
    Empty = 'empty',
    Ignored = 'ignored',
    Unknown = 'unknown',
}

/**
 * Canonical rule subtypes shared by differential adapters.
 */
export enum CanonicalSubtype {
    Comment = 'comment',
    Preparser = 'preparser',
    Hint = 'hint',
    Metadata = 'metadata',
    Network = 'network',
    Host = 'host',
    Elemhide = 'elemhide',
    Css = 'css',
    Scriptlet = 'scriptlet',
    Html = 'html',
    ResponseHeader = 'responseheader',
    Js = 'js',
}

/**
 * Values that describe exposure instead of rule data.
 */
export enum CanonicalSentinel {
    NotExposed = '\u0000not-exposed',
    NotApplicable = '\u0000not-applicable',
}

/**
 * Canonical field names in comparison order.
 */
export enum CanonicalField {
    Cls = 'cls',
    Subtype = 'subtype',
    Accepted = 'accepted',
    Exception = 'exception',
    NetPattern = 'net.pattern',
    NetIsRegex = 'net.isRegex',
    NetAnchors = 'net.anchors',
    NetModifiers = 'net.modifiers',
    NetTypes = 'net.types',
    NetDomainLists = 'net.domainLists',
    CosDomains = 'cos.domains',
    CosSeparator = 'cos.separator',
    CosBody = 'cos.body',
    CosStyle = 'cos.style',
    ScrName = 'scr.name',
    ScrArgsRaw = 'scr.argsRaw',
    ScrArgs = 'scr.args',
    ScrQuotes = 'scr.quotes',
    HtmlBody = 'html.body',
    RhHeader = 'rh.header',
    PreDirective = 'pre.directive',
    PreValue = 'pre.value',
}

/**
 * Ordered canonical fields.
 */
export const CANONICAL_FIELDS = Object.values(CanonicalField);

/**
 * Domain-valued modifier names recognized by the canonicalizer.
 */
export enum DomainModifierName {
    Domain = 'domain',
    From = 'from',
    To = 'to',
    DenyAllow = 'denyallow',
}

/**
 * CSS action names stored in canonical style components.
 */
export enum CanonicalStyleAction {
    Remove = 'remove',
    Style = 'style',
}

/**
 * One raw domain item and its negation flag.
 */
export type CanonicalDomain = [raw: string, negated: boolean];

/**
 * One raw modifier and its source spelling.
 */
export type CanonicalModifier = [name: string, negated: boolean, value: string | null];

/**
 * Domain items for one modifier, or a domain parser error.
 */
export type CanonicalDomainList = [name: string, items: CanonicalDomain[] | string];

/**
 * UBO anchor flags.
 */
export interface CanonicalAnchors {
    /**
     * Whether a left hostname anchor is present.
     */
    leftHostname: boolean;

    /**
     * Whether a left anchor is present.
     */
    left: boolean;

    /**
     * Whether a right anchor is present.
     */
    right: boolean;
}

/**
 * One CSS action and its raw components.
 */
export type CanonicalStyle = [selector: string, action: CanonicalStyleAction, value: string];

/**
 * Scriptlet parameters for one call or several calls.
 */
export type CanonicalParameters = (string | null)[] | (string | null)[][];

/**
 * Canonical representation of one input line.
 */
export interface CanonicalRecord {
    /**
     * Rule class.
     */
    cls: CanonicalClass | CanonicalSentinel;

    /**
     * Adapter-specific subtype mapped to the shared vocabulary.
     */
    subtype: CanonicalSubtype | CanonicalSentinel;

    /**
     * Whether the adapter accepts the line for its dialect.
     */
    accepted: boolean | CanonicalSentinel;

    /**
     * Whether the rule is an exception.
     */
    exception: boolean | CanonicalSentinel;

    /**
     * Raw network pattern.
     */
    [CanonicalField.NetPattern]: string | CanonicalSentinel;

    /**
     * Whether the network pattern is a regular expression.
     */
    [CanonicalField.NetIsRegex]: boolean | CanonicalSentinel;

    /**
     * Network anchor flags.
     */
    [CanonicalField.NetAnchors]: CanonicalAnchors | CanonicalSentinel;

    /**
     * Ordered raw modifiers.
     */
    [CanonicalField.NetModifiers]: CanonicalModifier[] | CanonicalSentinel;

    /**
     * Semantic network content types.
     */
    [CanonicalField.NetTypes]: string[] | CanonicalSentinel;

    /**
     * Ordered domain lists grouped by raw modifier name.
     */
    [CanonicalField.NetDomainLists]: CanonicalDomainList[] | CanonicalSentinel;

    /**
     * Ordered cosmetic domains.
     */
    [CanonicalField.CosDomains]: CanonicalDomain[] | CanonicalSentinel;

    /**
     * Cosmetic separator as written.
     */
    [CanonicalField.CosSeparator]: string | CanonicalSentinel;

    /**
     * Raw cosmetic body.
     */
    [CanonicalField.CosBody]: string | CanonicalSentinel;

    /**
     * CSS action components.
     */
    [CanonicalField.CosStyle]: CanonicalStyle | CanonicalSentinel;

    /**
     * Scriptlet name.
     */
    [CanonicalField.ScrName]: string | CanonicalSentinel;

    /**
     * Raw scriptlet arguments, including their quotes and escapes.
     */
    [CanonicalField.ScrArgsRaw]: CanonicalParameters | CanonicalSentinel;

    /**
     * Parsed scriptlet arguments.
     */
    [CanonicalField.ScrArgs]: CanonicalParameters | CanonicalSentinel;

    /**
     * Quote characters for scriptlet arguments.
     */
    [CanonicalField.ScrQuotes]: CanonicalParameters | CanonicalSentinel;

    /**
     * Raw HTML filtering body.
     */
    [CanonicalField.HtmlBody]: string | CanonicalSentinel;

    /**
     * Response header name.
     */
    [CanonicalField.RhHeader]: string | CanonicalSentinel;

    /**
     * Preprocessor directive name.
     */
    [CanonicalField.PreDirective]: string | CanonicalSentinel;

    /**
     * Raw bytes after the directive delimiter, including outer whitespace.
     */
    [CanonicalField.PreValue]: string | CanonicalSentinel;

    /**
     * Whether the adapter marks the rule as unsupported.
     */
    unsupported?: boolean;

    /**
     * Parser or validator diagnostic.
     */
    error?: string;
}

const sentinelSchema = z.nativeEnum(CanonicalSentinel);
const domainSchema = z.tuple([z.string(), z.boolean()]);
const parameterListSchema = z.array(z.string().nullable());
const parametersSchema = z.union([parameterListSchema, z.array(parameterListSchema)]);

/**
 * Zod schema for canonical adapter output.
 */
export const canonicalRecordSchema: z.ZodType<CanonicalRecord> = z.object({
    cls: z.union([z.nativeEnum(CanonicalClass), sentinelSchema]),
    subtype: z.union([z.nativeEnum(CanonicalSubtype), sentinelSchema]),
    accepted: z.union([z.boolean(), sentinelSchema]),
    exception: z.union([z.boolean(), sentinelSchema]),
    [CanonicalField.NetPattern]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.NetIsRegex]: z.union([z.boolean(), sentinelSchema]),
    [CanonicalField.NetAnchors]: z.union([
        z.object({
            leftHostname: z.boolean(),
            left: z.boolean(),
            right: z.boolean(),
        }),
        sentinelSchema,
    ]),
    [CanonicalField.NetModifiers]: z.union([
        z.array(z.tuple([z.string(), z.boolean(), z.string().nullable()])),
        sentinelSchema,
    ]),
    [CanonicalField.NetTypes]: z.union([z.array(z.string()), sentinelSchema]),
    [CanonicalField.NetDomainLists]: z.union([
        z.array(z.tuple([z.string(), z.union([z.array(domainSchema), z.string()])])),
        sentinelSchema,
    ]),
    [CanonicalField.CosDomains]: z.union([z.array(domainSchema), sentinelSchema]),
    [CanonicalField.CosSeparator]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.CosBody]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.CosStyle]: z.union([
        z.tuple([z.string(), z.nativeEnum(CanonicalStyleAction), z.string()]),
        sentinelSchema,
    ]),
    [CanonicalField.ScrName]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.ScrArgsRaw]: z.union([parametersSchema, sentinelSchema]),
    [CanonicalField.ScrArgs]: z.union([parametersSchema, sentinelSchema]),
    [CanonicalField.ScrQuotes]: z.union([parametersSchema, sentinelSchema]),
    [CanonicalField.HtmlBody]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.RhHeader]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.PreDirective]: z.union([z.string(), sentinelSchema]),
    [CanonicalField.PreValue]: z.union([z.string(), sentinelSchema]),
    unsupported: z.boolean().optional(),
    error: z.string().optional(),
});

/**
 * Creates canonical records with consistent sentinel defaults.
 */
export class CanonicalRecords {
    /**
     * Creates a record whose fields do not apply yet.
     *
     * @returns A blank canonical record.
     */
    public static blank(): CanonicalRecord {
        return {
            cls: CanonicalSentinel.NotApplicable,
            subtype: CanonicalSentinel.NotApplicable,
            accepted: CanonicalSentinel.NotApplicable,
            exception: CanonicalSentinel.NotApplicable,
            [CanonicalField.NetPattern]: CanonicalSentinel.NotApplicable,
            [CanonicalField.NetIsRegex]: CanonicalSentinel.NotApplicable,
            [CanonicalField.NetAnchors]: CanonicalSentinel.NotApplicable,
            [CanonicalField.NetModifiers]: CanonicalSentinel.NotApplicable,
            [CanonicalField.NetTypes]: CanonicalSentinel.NotApplicable,
            [CanonicalField.NetDomainLists]: CanonicalSentinel.NotApplicable,
            [CanonicalField.CosDomains]: CanonicalSentinel.NotApplicable,
            [CanonicalField.CosSeparator]: CanonicalSentinel.NotApplicable,
            [CanonicalField.CosBody]: CanonicalSentinel.NotApplicable,
            [CanonicalField.CosStyle]: CanonicalSentinel.NotApplicable,
            [CanonicalField.ScrName]: CanonicalSentinel.NotApplicable,
            [CanonicalField.ScrArgsRaw]: CanonicalSentinel.NotApplicable,
            [CanonicalField.ScrArgs]: CanonicalSentinel.NotApplicable,
            [CanonicalField.ScrQuotes]: CanonicalSentinel.NotApplicable,
            [CanonicalField.HtmlBody]: CanonicalSentinel.NotApplicable,
            [CanonicalField.RhHeader]: CanonicalSentinel.NotApplicable,
            [CanonicalField.PreDirective]: CanonicalSentinel.NotApplicable,
            [CanonicalField.PreValue]: CanonicalSentinel.NotApplicable,
        };
    }

    /**
     * Creates a record for an adapter that exposes no values.
     *
     * @returns A not-exposed canonical record.
     */
    public static notExposed(): CanonicalRecord {
        const record = CanonicalRecords.blank();
        for (const field of CANONICAL_FIELDS) {
            Object.assign(record, { [field]: CanonicalSentinel.NotExposed });
        }
        return record;
    }

    /**
     * Copies a record with sorted domain lists without repeated items.
     *
     * Some references do not define the order of a domain list. When both sides go through this method, their lists
     * are compared as sets of `[domain, negated]` pairs, so `example.com` and `~example.com` stay different.
     *
     * @param record Canonical record.
     *
     * @returns Record whose `cos.domains` and `net.domainLists` values are in a stable order.
     */
    public static withDomainSets(record: CanonicalRecord): CanonicalRecord {
        const domains = record[CanonicalField.CosDomains];
        const lists = record[CanonicalField.NetDomainLists];
        return {
            ...record,
            [CanonicalField.CosDomains]: Array.isArray(domains) ? CanonicalRecords.domainSet(domains) : domains,
            [CanonicalField.NetDomainLists]: Array.isArray(lists)
                ? lists.map(([name, items]): CanonicalDomainList => (
                    [name, Array.isArray(items) ? CanonicalRecords.domainSet(items) : items]
                ))
                : lists,
        };
    }

    /**
     * Sorts domains and removes repeated ones.
     *
     * @param domains Domain list.
     *
     * @returns Unique domains ordered by name and then by negation.
     */
    private static domainSet(domains: readonly CanonicalDomain[]): CanonicalDomain[] {
        const unique = new Map(domains.map((domain) => [JSON.stringify(domain), domain]));
        return [...unique.values()].sort((left, right) => (
            TextOrder.compare(left[0], right[0]) || Number(left[1]) - Number(right[1])
        ));
    }
}
