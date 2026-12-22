import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import { RuntimeKind } from '../shared/runtime-kind';

import type { BaselineSource } from './baseline-builder';
import { BASELINE_LABEL_PATTERN } from './baseline-revision';

/**
 * Reserved identity used only by generated unavailable cells.
 */
export const BASELINE_UNAVAILABLE_IDENTITY = '__baseline_unavailable__';

/**
 * Condensed baseline result schema identifier.
 */
export const PERFORMANCE_BASELINE_SCHEMA = 'agtree-performance-baseline/1';

/**
 * Validated measurement input schema identifier.
 */
export const PERFORMANCE_BASELINE_INPUT_SCHEMA = 'agtree-performance-baseline-input/1';

/**
 * Measurement commands that can supply a normalized baseline input.
 */
export enum BaselineCommand {
    Ab = 'ab',
    Alloc = 'alloc',
    Cold = 'cold',
    Pipeline = 'pipeline',
    Downstream = 'downstream',
    Consumer = 'consumer',
}

/**
 * Measurement families represented in a condensed baseline.
 */
export enum BaselineCellCategory {
    Runtime = 'runtime',
    Allocation = 'allocation',
    Retained = 'retained',
    Cold = 'cold',
    Layer = 'layer',
    Downstream = 'downstream',
    Consumer = 'consumer',
}

/**
 * Measurement state for a condensed baseline cell.
 */
export enum BaselineCellStatus {
    Ok = 'ok',
    Partial = 'partial',
    Invalid = 'invalid',
    Unavailable = 'unavailable',
}

const BASELINE_WARNING_LIMIT = 16;

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

const safeTextSchema = z.string().min(1).max(240).superRefine((text, context) => {
    if (/\r|\n/.test(text) || /^\s*(?:[-*+]\s|\||!)/.test(text) || /\|\||##/.test(text)) {
        context.addIssue({ code: 'custom', message: 'Multiline and list-like text is not allowed' });
    }
    if (/corelibs/i.test(text)) {
        context.addIssue({ code: 'custom', message: 'CoreLibs text is not allowed in committed baselines' });
    }
});

const referenceKeySchema = z.string().regex(
    /^[A-Za-z][A-Za-z0-9._-]{0,63}$/,
    'Invalid reference identifier',
);
const referenceValueSchema = z.string().regex(
    /^[A-Za-z0-9][A-Za-z0-9._/@:+~-]{0,159}$/,
    'Invalid reference identifier, URL, or revision',
);

const referencesSchema = z.preprocess(
    (value) => (value !== null && typeof value === 'object' && !Array.isArray(value)
        ? new Map(Object.entries(value))
        : value),
    z.map(referenceKeySchema, referenceValueSchema).transform((entries) => Object.fromEntries(entries)),
);

const referenceArtifactHashesSchema = z.preprocess(
    (value) => (value !== null && typeof value === 'object' && !Array.isArray(value)
        ? new Map(Object.entries(value))
        : value),
    z.map(z.string().min(1), sha256Schema).transform((entries) => Object.fromEntries(entries)),
);

const summarySchema = z.object({
    min: z.number().nonnegative(),
    median: z.number().nonnegative(),
    max: z.number().nonnegative(),
    samples: z.number().int().positive(),
}).strict().superRefine((summary, context) => {
    if (summary.min > summary.median || summary.median > summary.max) {
        context.addIssue({ code: 'custom', message: 'Metric range must contain the median in order' });
    }
});

const ratioSummarySchema = summarySchema.superRefine((ratio, context) => {
    if (ratio.min <= 0) {
        context.addIssue({ code: 'custom', message: 'Ratio values must be positive' });
    }
});

const cellSchema = z.object({
    category: z.nativeEnum(BaselineCellCategory),
    family: safeTextSchema,
    list: safeTextSchema,
    workload: safeTextSchema,
    impl: safeTextSchema,
    baselineImpl: safeTextSchema.nullable(),
    ratio: ratioSummarySchema.nullable(),
    nsPerLine: summarySchema.nullable(),
    bytesPerLine: summarySchema.nullable(),
    retainedBytesPerLine: summarySchema.nullable(),
    linesTotal: z.number().int().nonnegative().nullable(),
    linesUsed: z.number().int().nonnegative().nullable(),
    status: z.nativeEnum(BaselineCellStatus),
    note: safeTextSchema,
}).strict().superRefine((cell, context) => {
    const hasMetric = cell.ratio !== null
        || cell.nsPerLine !== null
        || cell.bytesPerLine !== null
        || cell.retainedBytesPerLine !== null;
    if (cell.status === BaselineCellStatus.Unavailable && hasMetric) {
        context.addIssue({ code: 'custom', message: 'Unavailable cells cannot contain numeric measurements' });
    }
    if (cell.status === BaselineCellStatus.Unavailable && cell.baselineImpl !== null) {
        context.addIssue({ code: 'custom', message: 'Unavailable cells cannot contain baselineImpl' });
    }
    if (cell.status !== BaselineCellStatus.Unavailable && !hasMetric) {
        context.addIssue({ code: 'custom', message: 'Measured cells require at least one metric' });
    }
    if (cell.ratio !== null && cell.baselineImpl === null) {
        context.addIssue({ code: 'custom', message: 'A comparative ratio requires baselineImpl' });
    }
    if (cell.linesTotal !== null && cell.linesUsed !== null && cell.linesUsed > cell.linesTotal) {
        context.addIssue({ code: 'custom', message: 'linesUsed cannot exceed linesTotal' });
    }
});

const corpusSchema = z.object({
    name: z.string().min(1),
    sha256: sha256Schema,
    lines: z.number().int().nonnegative(),
}).strict();

const runtimeSchema = z.object({
    type: z.literal(RuntimeKind.Node),
    version: z.string().min(1),
    v8: z.string().optional(),
    browser: z.string().nullable(),
    playwrightRevision: z.string().nullable(),
}).strict();

const osSchema = z.object({
    platform: z.string().min(1),
    release: z.string().min(1),
    arch: z.string().min(1),
}).strict();

const cpuSchema = z.object({
    model: z.string().min(1),
    cores: z.number().int().positive(),
}).strict();

const loadSchema = z.object({
    before: z.array(z.number().nonnegative()).length(3),
    after: z.array(z.number().nonnegative()).length(3),
}).strict();

const methodSchema = z.object({
    procs: z.number().int().positive(),
    rounds: z.number().int().positive(),
    sampleMs: z.number().positive().nullable(),
    warmupMs: z.number().nonnegative(),
    statistic: z.string().min(1),
}).strict();

const categoryCommands: Record<BaselineCellCategory, BaselineCommand> = {
    [BaselineCellCategory.Runtime]: BaselineCommand.Ab,
    [BaselineCellCategory.Allocation]: BaselineCommand.Alloc,
    [BaselineCellCategory.Retained]: BaselineCommand.Alloc,
    [BaselineCellCategory.Cold]: BaselineCommand.Cold,
    [BaselineCellCategory.Layer]: BaselineCommand.Pipeline,
    [BaselineCellCategory.Downstream]: BaselineCommand.Downstream,
    [BaselineCellCategory.Consumer]: BaselineCommand.Consumer,
};

const commandCategories: Record<BaselineCommand, BaselineCellCategory[]> = {
    [BaselineCommand.Ab]: [BaselineCellCategory.Runtime],
    [BaselineCommand.Alloc]: [BaselineCellCategory.Allocation, BaselineCellCategory.Retained],
    [BaselineCommand.Cold]: [BaselineCellCategory.Cold],
    [BaselineCommand.Pipeline]: [BaselineCellCategory.Layer, BaselineCellCategory.Retained],
    [BaselineCommand.Downstream]: [BaselineCellCategory.Downstream, BaselineCellCategory.Retained],
    [BaselineCommand.Consumer]: [BaselineCellCategory.Consumer, BaselineCellCategory.Retained],
};

/**
 * Small normalized input schema implemented by later runtime adapters.
 */
export const baselineInputSchema = z.object({
    schema: z.literal(PERFORMANCE_BASELINE_INPUT_SCHEMA),
    command: z.nativeEnum(BaselineCommand),
    revision: referenceValueSchema,
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    distSha256: sha256Schema,
    artifactSha256: sha256Schema,
    referenceArtifactHashes: referenceArtifactHashesSchema,
    refs: referencesSchema,
    corpus: z.array(corpusSchema),
    runtime: runtimeSchema,
    os: osSchema,
    cpu: cpuSchema,
    memGb: z.number().positive(),
    load: loadSchema,
    method: methodSchema,
    recordedAt: z.string().datetime(),
    warnings: z.array(safeTextSchema).max(BASELINE_WARNING_LIMIT),
    cells: z.array(cellSchema).min(1),
}).strict().superRefine((input, context) => {
    const supported = commandCategories[input.command];
    if (input.cells.some((cell) => !supported.includes(cell.category))) {
        context.addIssue({ code: 'custom', message: `Cell category does not belong to ${input.command}` });
    }
    if (input.cells.some((cell) => cell.family === BASELINE_UNAVAILABLE_IDENTITY
        || cell.list === BASELINE_UNAVAILABLE_IDENTITY
        || cell.impl === BASELINE_UNAVAILABLE_IDENTITY)) {
        context.addIssue({ code: 'custom', message: 'Supplied cells cannot use the reserved unavailable identity' });
    }
    const identities = input.cells.map((cell) => JSON.stringify([
        cell.family,
        cell.list,
        cell.workload,
        cell.impl,
        cell.category,
        cell.baselineImpl,
    ]));
    if (new Set(identities).size !== identities.length) {
        context.addIssue({ code: 'custom', message: 'Duplicate baseline input cell' });
    }
    const corpusNames = input.corpus.map((corpus) => corpus.name);
    if (new Set(corpusNames).size !== corpusNames.length) {
        context.addIssue({ code: 'custom', message: 'Duplicate baseline input corpus name' });
    }
});

/**
 * One normalized measurement input file.
 */
export type BaselineInput = z.infer<typeof baselineInputSchema>;

/**
 * One condensed baseline cell.
 */
export type BaselineCell = z.infer<typeof cellSchema>;

/**
 * Runtime and machine metadata used when no measurement input is supplied.
 */
export interface BaselineEnvironmentMetadata {
    /**
     * Node runtime identity.
     */
    runtime: BaselineInput['runtime'];

    /**
     * Operating system identity.
     */
    os: BaselineInput['os'];

    /**
     * Processor model and logical core count.
     */
    cpu: BaselineInput['cpu'];

    /**
     * Total memory in gibibytes.
     */
    memGb: number;

    /**
     * Load averages around the operation.
     */
    load: BaselineInput['load'];
}

/**
 * Inputs for deterministic condensed baseline creation.
 */
export interface BaselineResultOptions {
    /**
     * Verified isolated revision build or installed release.
     */
    build: BaselineSource;

    /**
     * Normalized measurement inputs.
     */
    inputs: BaselineInput[];

    /**
     * Current runtime and machine metadata.
     */
    environment: BaselineEnvironmentMetadata;

    /**
     * Validated baseline filename label.
     */
    label: string;

    /**
     * Baseline creation time in ISO format.
     */
    recordedAt: string;
}

const unavailableMethodSchema = z.object({
    procs: z.number().int().positive().nullable(),
    rounds: z.number().int().positive().nullable(),
    sampleMs: z.number().positive().nullable(),
    warmupMs: z.number().nonnegative().nullable(),
    statistic: z.string().min(1).nullable(),
}).strict();

/**
 * Condensed baseline result schema.
 */
export const baselineResultSchema = z.object({
    schema: z.literal(PERFORMANCE_BASELINE_SCHEMA),
    label: z.string().regex(BASELINE_LABEL_PATTERN),
    revision: referenceValueSchema,
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    meta: z.object({
        agtreeRev: z.string().min(1),
        distSha256: sha256Schema,
        artifactHashes: z.record(z.string().min(1), sha256Schema),
        refs: referencesSchema,
        corpus: z.array(corpusSchema),
        runtime: runtimeSchema,
        os: osSchema,
        cpu: cpuSchema,
        memGb: z.number().positive(),
        load: loadSchema,
        method: unavailableMethodSchema,
        methods: z.record(z.nativeEnum(BaselineCommand), methodSchema),
        sources: z.array(z.object({
            command: z.nativeEnum(BaselineCommand),
            revision: referenceValueSchema,
            recordedAt: z.string().datetime(),
        }).strict()),
        recordedAt: z.string().datetime(),
        warnings: z.array(safeTextSchema).max(BASELINE_WARNING_LIMIT),
    }).strict(),
    cells: z.array(cellSchema).min(1),
}).strict();

/**
 * Complete condensed baseline result.
 */
export type BaselineResult = z.infer<typeof baselineResultSchema>;

/**
 * Creates and serializes condensed baselines from validated input files.
 */
export class BaselineResults {
    /**
     * Creates a baseline without executing measurement commands or assigning verdicts.
     *
     * @param options Verified build, normalized inputs, and deterministic metadata.
     *
     * @returns Validated condensed baseline.
     */
    public static create(options: BaselineResultOptions): BaselineResult {
        const inputs = options.inputs.map((input) => baselineInputSchema.parse(input));
        BaselineResults.assertUniqueCommands(inputs);
        for (const input of inputs) {
            if (input.commit !== options.build.commit
                || input.distSha256 !== options.build.distSha256
                || input.artifactSha256 !== options.build.artifactSha256) {
                throw new Error(`Input ${input.command} does not match the built revision artifact hashes`);
            }
        }
        const chronological = [...inputs].sort((left, right) => (
            left.recordedAt.localeCompare(right.recordedAt) || left.command.localeCompare(right.command)
        ));
        const environment = chronological[0] ?? options.environment;
        for (const input of chronological) {
            if (!isDeepStrictEqual(input.runtime, environment.runtime)
                || !isDeepStrictEqual(input.os, environment.os)
                || !isDeepStrictEqual(input.cpu, environment.cpu)
                || input.memGb !== environment.memGb) {
                throw new Error('Baseline inputs have conflicting runtime or machine metadata');
            }
        }
        BaselineResults.assertLoad(options.environment.load, options.environment.cpu.cores);
        for (const input of chronological) {
            BaselineResults.assertLoad(input.load, input.cpu.cores);
        }
        const cells = inputs.flatMap((input) => input.cells);
        for (const category of Object.values(BaselineCellCategory)) {
            if (!cells.some((cell) => cell.category === category)) {
                cells.push(BaselineResults.unavailableCell(category, inputs.some(
                    (input) => input.command === categoryCommands[category],
                )));
            }
        }
        const primary = inputs.find((input) => input.command === BaselineCommand.Ab);
        const method = primary?.method ?? {
            procs: null,
            rounds: null,
            sampleMs: null,
            warmupMs: null,
            statistic: null,
        };
        const methods = Object.fromEntries([...inputs]
            .sort((left, right) => left.command.localeCompare(right.command))
            .map((input) => [input.command, input.method]));
        const artifactHashes: Record<string, string> = {
            dist: options.build.distSha256,
            moduleGraph: options.build.artifactSha256,
        };
        const refs = new Map<string, string>([['current', options.build.commit]]);
        for (const input of [...inputs].sort((left, right) => left.command.localeCompare(right.command))) {
            for (const [name, sha256] of Object.entries(input.referenceArtifactHashes).sort()) {
                artifactHashes[`${input.command}:${name}`] = sha256;
            }
            for (const [name, revision] of Object.entries(input.refs).sort()) {
                const resolved = name === 'current' && revision === input.revision ? input.commit : revision;
                const previous = refs.get(name);
                if (previous !== undefined && previous !== resolved) {
                    throw new Error(`Conflicting baseline reference revision: ${name}`);
                }
                refs.set(name, resolved);
            }
        }
        const load = chronological.length > 0
            ? { before: chronological[0].load.before, after: chronological.at(-1)!.load.after }
            : environment.load;
        const warnings = BaselineResults.mergeWarnings(inputs, load, environment.cpu.cores);
        const result: BaselineResult = {
            schema: PERFORMANCE_BASELINE_SCHEMA,
            label: options.label,
            revision: options.build.revision,
            commit: options.build.commit,
            meta: {
                agtreeRev: options.build.commit,
                distSha256: options.build.distSha256,
                artifactHashes: BaselineResults.sortedRecord(artifactHashes),
                refs: BaselineResults.sortedRecord(Object.fromEntries(refs)),
                corpus: BaselineResults.mergeCorpus(inputs),
                runtime: environment.runtime,
                os: environment.os,
                cpu: environment.cpu,
                memGb: environment.memGb,
                load,
                method,
                methods,
                sources: [...inputs]
                    .sort((left, right) => left.command.localeCompare(right.command))
                    .map((input) => ({
                        command: input.command,
                        revision: input.revision,
                        recordedAt: input.recordedAt,
                    })),
                recordedAt: options.recordedAt,
                warnings,
            },
            cells: cells.sort((left, right) => (
                BaselineResults.cellIdentity(left).localeCompare(BaselineResults.cellIdentity(right))
            )),
        };
        return baselineResultSchema.parse(result);
    }

    /**
     * Serializes sorted pretty JSON with exactly one condensed cell per line.
     *
     * @param result Condensed baseline result.
     *
     * @returns Deterministic JSON text with a trailing newline.
     */
    public static serialize(result: BaselineResult): string {
        const parsed = baselineResultSchema.parse(result);
        const { cells, ...header } = parsed;
        const headerText = JSON.stringify(header, null, 2).slice(0, -1).trimEnd();
        const cellLines = cells.map((cell) => `    ${JSON.stringify(cell)}`).join(',\n');
        return `${headerText},\n  "cells": [\n${cellLines}\n  ]\n}\n`;
    }

    /**
     * Builds a stable identity for sorting and duplicate detection.
     *
     * @param cell Condensed baseline cell.
     *
     * @returns Stable cell identity.
     */
    public static cellIdentity(cell: BaselineCell): string {
        return JSON.stringify([
            cell.family,
            cell.list,
            cell.workload,
            cell.impl,
            cell.category,
            cell.baselineImpl,
        ]);
    }

    /**
     * Rejects two inputs from the same measurement command.
     *
     * @param inputs Normalized measurement inputs.
     */
    private static assertUniqueCommands(inputs: BaselineInput[]): void {
        const commands = new Set<BaselineCommand>();
        for (const input of inputs) {
            if (commands.has(input.command)) {
                throw new Error(`Duplicate baseline input command: ${input.command}`);
            }
            commands.add(input.command);
        }
    }

    /**
     * Rejects machine loads that cannot produce a controlled baseline.
     *
     * @param load Load averages around the operation.
     * @param cores Logical processor count.
     */
    private static assertLoad(load: BaselineInput['load'], cores: number): void {
        if (load.before[0] > cores * 2 || load.after[0] > cores * 2) {
            throw new Error('Baseline refused because load average exceeds twice the logical core count');
        }
    }

    /**
     * Merges bounded warnings and retains generated build and load warnings.
     *
     * @param inputs Normalized measurement inputs.
     * @param load Load recorded for the condensed baseline.
     * @param cores Logical processor count.
     *
     * @returns At most 16 sorted warnings, including an omission summary when needed.
     */
    private static mergeWarnings(
        inputs: BaselineInput[],
        load: BaselineInput['load'],
        cores: number,
    ): string[] {
        const generated = new Set(['Dist hashes may vary because Rollup embeds the build date']);
        if (load.before[0] >= cores || load.after[0] >= cores) {
            generated.add('Load average met or exceeded the logical core count');
        }
        const warnings = new Set(inputs.flatMap((input) => input.warnings));
        for (const warning of generated) {
            warnings.add(warning);
        }
        const sorted = [...warnings].sort();
        if (sorted.length <= BASELINE_WARNING_LIMIT) {
            return sorted;
        }
        const retained = new Set(generated);
        for (const warning of sorted) {
            if (retained.size >= BASELINE_WARNING_LIMIT - 1) {
                break;
            }
            retained.add(warning);
        }
        const omitted = sorted.length - retained.size;
        retained.add(`Omitted ${omitted} additional warnings beyond the 16-warning limit`);
        return [...retained].sort();
    }

    /**
     * Merges corpus metadata by name and refuses conflicting identities.
     *
     * @param inputs Normalized measurement inputs.
     *
     * @returns Sorted unique corpus metadata.
     */
    private static mergeCorpus(inputs: BaselineInput[]): BaselineInput['corpus'] {
        const corpus = new Map<string, BaselineInput['corpus'][number]>();
        for (const input of inputs) {
            for (const entry of input.corpus) {
                const previous = corpus.get(entry.name);
                if (previous && !isDeepStrictEqual(previous, entry)) {
                    throw new Error(`Conflicting baseline corpus metadata: ${entry.name}`);
                }
                corpus.set(entry.name, entry);
            }
        }
        return [...corpus.values()].sort((left, right) => left.name.localeCompare(right.name));
    }

    /**
     * Sorts record keys without changing their values.
     *
     * @param record Record to sort.
     *
     * @returns Record with deterministic key order.
     */
    private static sortedRecord(record: Record<string, string>): Record<string, string> {
        return Object.fromEntries(Object.entries(record).sort(([left], [right]) => left.localeCompare(right)));
    }

    /**
     * Creates an explicit unavailable cell with no numeric claim.
     *
     * @param category Missing measurement category.
     * @param commandSupplied Whether the category command supplied other cells.
     *
     * @returns Unavailable condensed cell.
     */
    private static unavailableCell(category: BaselineCellCategory, commandSupplied: boolean): BaselineCell {
        const command = categoryCommands[category];
        return {
            category,
            family: BASELINE_UNAVAILABLE_IDENTITY,
            list: BASELINE_UNAVAILABLE_IDENTITY,
            workload: category,
            impl: BASELINE_UNAVAILABLE_IDENTITY,
            baselineImpl: null,
            ratio: null,
            nsPerLine: null,
            bytesPerLine: null,
            retainedBytesPerLine: null,
            linesTotal: null,
            linesUsed: null,
            status: BaselineCellStatus.Unavailable,
            note: commandSupplied
                ? `No ${category} cell was present in the supplied ${command} result`
                : `No ${command} result was supplied for ${category} cells`,
        };
    }
}
