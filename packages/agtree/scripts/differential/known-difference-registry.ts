import { readFileSync } from 'node:fs';

import { z } from 'zod';

import { AdapterAspect } from './adapter';
import { DifferenceClass, ReferenceKind } from './explainers';
import { KnownDifferenceRegistryAssertions } from './known-difference-assertions';
import { type KnownDifferenceRegistryData, RegistryBaseline } from './known-difference-types';

/**
 * Narrow match schema with a small universal-pattern guard.
 *
 * Sample checks do not replace human review of every accepted pattern.
 */
const matchSchema = z.object({
    field: z.string().min(1),
    family: z.string().min(1),
    signature: z.string().min(1),
    input: z.string().min(1).optional(),
    inputPattern: z.string().min(1).optional(),
    aspect: z.nativeEnum(AdapterAspect).optional(),
}).strict().superRefine((match, context) => {
    if (match.inputPattern === undefined) {
        return;
    }
    try {
        const pattern = new RegExp(match.inputPattern, 'u');
        const samples = [
            '||example.com^$script',
            'example.com##.advert',
            '! unrelated comment',
            '/^https?:\\/\\//',
        ];
        if (pattern.test('') || samples.every((sample) => pattern.test(sample))) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['inputPattern'],
                message: 'inputPattern is too broad or universal',
            });
        }
    } catch {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['inputPattern'],
            message: 'inputPattern must be a valid Unicode regular expression',
        });
    }
});

const entrySchema = z.object({
    id: z.string().regex(/^[A-Z][A-Z0-9]*-D\d{3,}$/),
    match: z.union([matchSchema, z.array(matchSchema).min(1)]),
    class: z.nativeEnum(DifferenceClass),
    explanation: z.string().min(1),
    references: z.array(z.string().min(1)).min(1),
    justification: z.string().min(1),
    regressionTest: z.string().min(1),
    count: z.record(z.string().min(1), z.number().int().positive()).refine(
        (counts) => Object.keys(counts).length > 0,
        'At least one corpus revision count is required',
    ),
    owner: z.string().min(1),
    review: z.object({ before: z.string().min(1) }).strict(),
    example: z.object({
        input: z.string(),
        old: z.unknown(),
        new: z.unknown(),
    }).strict().optional(),
    changelog: z.string().min(1).optional(),
}).strict().superRefine((entry, context) => {
    if (entry.example && (!Object.prototype.hasOwnProperty.call(entry.example, 'old')
        || !Object.prototype.hasOwnProperty.call(entry.example, 'new'))) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['example'],
            message: 'Previous-AGTree examples require old and new values',
        });
    }
    if (entry.class === DifferenceClass.ListDefect) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['class'],
            message: 'Filter-list defects belong in the separate report section, not the registry',
        });
    }
});

const registrySchema = z.object({
    reference: z.nativeEnum(ReferenceKind),
    baseline: z.nativeEnum(RegistryBaseline).optional(),
    lock: z.string().min(1),
    entries: z.array(entrySchema),
}).strict().superRefine((registry, context) => {
    const identifiers = new Set<string>();
    for (let index = 0; index < registry.entries.length; index += 1) {
        const entry = registry.entries[index] as KnownDifferenceRegistryData['entries'][number];
        if (identifiers.has(entry.id)) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['entries', index, 'id'],
                message: `Duplicate registry identifier: ${entry.id}`,
            });
        }
        identifiers.add(entry.id);
        const matches = KnownDifferenceRegistryAssertions.matchesOf(entry);
        if (new Set(matches.map((match) => JSON.stringify(match))).size !== matches.length) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['entries', index, 'match'],
                message: `Duplicate match in registry entry: ${entry.id}`,
            });
        }
        if (registry.reference === ReferenceKind.Released) {
            for (const property of ['aspect', 'example', 'changelog'] as const) {
                const present = property === 'aspect'
                    ? matches.every((match) => match.aspect !== undefined)
                    : entry[property] !== undefined;
                if (!present) {
                    context.addIssue({
                        code: z.ZodIssueCode.custom,
                        path: ['entries', index],
                        message: `Previous-AGTree entries require ${property}`,
                    });
                }
            }
        } else if (matches.some((match) => match.aspect !== undefined)
            || entry.example !== undefined
            || entry.changelog !== undefined) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['entries', index],
                message: 'Released aspect, example, and changelog properties require a released registry',
            });
        }
        if (registry.reference === ReferenceKind.CoreLibs) {
            KnownDifferenceRegistryAssertions.validateNeutralEntry(
                entry,
                index,
                context,
            );
        }
    }
    if (registry.reference === ReferenceKind.Released && registry.baseline === undefined) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['baseline'],
            message: 'A released registry requires a baseline',
        });
    }
    if (registry.reference !== ReferenceKind.Released && registry.baseline !== undefined) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['baseline'],
            message: 'Only a released registry can have a baseline',
        });
    }
});

/**
 * Parses and validates known-difference registry files.
 */
export class KnownDifferenceRegistry {
    /**
     * Parses a registry and enforces narrow match and reference-specific rules.
     *
     * @param input Untrusted registry data.
     *
     * @returns Validated registry data.
     */
    public static parse(input: unknown): KnownDifferenceRegistryData {
        return registrySchema.parse(input) as KnownDifferenceRegistryData;
    }

    /**
     * Reads a registry and validates its file references.
     *
     * @param filePath Registry file path.
     * @param packageRoot AGTree package root.
     *
     * @returns Validated registry data.
     */
    public static read(filePath: string, packageRoot: string): KnownDifferenceRegistryData {
        const registry = KnownDifferenceRegistry.parse(JSON.parse(readFileSync(filePath, 'utf8')));
        KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot);
        return registry;
    }
}
