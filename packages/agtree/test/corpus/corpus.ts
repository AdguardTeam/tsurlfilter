import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { MutationOperator, MutationOperators } from '../fuzz/mutators';
import { SeededRandom } from '../fuzz/random';

import { type CorpusOption, PRIMARY_CORPUS_OPTIONS } from './options';
import manifest from './sample-manifest.json';

/**
 * Fixture short names.
 */
export enum FixtureName {
    AgBase = 'ag-base',
    UboFilters = 'ubo-filters',
}

/**
 * Corpus input kinds.
 */
export enum CorpusCaseKind {
    Fixture = 'fixture',
    Mutation = 'mutation',
    Padding = 'padding',
}

/**
 * One deterministic corpus input.
 */
export interface CorpusCase {
    /**
     * Stable case identifier.
     */
    id: string;

    /**
     * Exact input text.
     */
    input: string;

    /**
     * Source fixture and physical line.
     */
    origin: string;

    /**
     * Corpus input kind.
     */
    kind: CorpusCaseKind;
}

/**
 * Loaded fixture data and expanded cases.
 */
interface CorpusData {
    /**
     * Fixture lines by short name.
     */
    lines: Record<FixtureName, string[]>;

    /**
     * All expanded cases.
     */
    cases: CorpusCase[];
}

/**
 * One base-corpus line used by the mutation fuzzer.
 */
export interface FuzzBaseCase {
    /**
     * Exact rule text.
     */
    text: string;

    /**
     * Parsed type recorded in the sample manifest.
     */
    type: string;

    /**
     * Source fixture and line.
     */
    origin: string;
}

/**
 * One committed-corpus edit.
 */
interface MutationEdit {
    /**
     * Stable edit name.
     */
    name: string;

    /**
     * Mutated input.
     */
    input: string;
}

const SAMPLE = manifest as unknown as {
    /**
     * Sample generation seed.
     */
    seed: number;

    /**
     * Physical ag-base lines and parsed types.
     */
    agBase: [number, string][];

    /**
     * Fixture index, physical line, and parsed type for mutation bases.
     */
    mutation: [number, number, string][];
};

const FIXTURE_NAMES = [FixtureName.AgBase, FixtureName.UboFilters] as const;
const INSERT_CHARACTERS = ['$', '#', ',', '(', ')', '"', '\\'];
const EXTRA_INSERT_CHARACTERS = [
    "'", '[', ']', '{', '}', '|', '~', '@', ' ', '/', '!', '^', '=', ':', '+', '*', ';', '%', '?', '<', '>',
    '\t', 'é', '\u{1F600}',
];
const PADDING = [
    { name: 'prefix-space', apply: (text: string): string => ` ${text}` },
    { name: 'suffix-tab', apply: (text: string): string => `${text}\t` },
    { name: 'prefix-bom', apply: (text: string): string => `\uFEFF${text}` },
    { name: 'nbsp-both', apply: (text: string): string => `\u00A0${text}\u00A0` },
    { name: 'suffix-cr', apply: (text: string): string => `${text}\r` },
    { name: 'ideographic-prefix', apply: (text: string): string => `\u3000${text}` },
];

/**
 * Loads committed fixtures and expands the deterministic corpus.
 */
export class CommittedCorpus {
    /**
     * Lazily loaded fixture data.
     */
    private static data: Promise<CorpusData> | null = null;

    /**
     * Returns all cases for an option set.
     *
     * @param option Corpus option set.
     *
     * @returns Deterministic cases.
     */
    public static async cases(option: CorpusOption): Promise<CorpusCase[]> {
        const data = await CommittedCorpus.load();
        if ((PRIMARY_CORPUS_OPTIONS as readonly CorpusOption[]).includes(option)) {
            return data.cases;
        }
        return data.cases.filter((corpusCase) => corpusCase.kind === CorpusCaseKind.Fixture);
    }

    /**
     * Returns the base corpus used by the mutation fuzzer.
     *
     * @returns Unique non-empty fixture lines with parsed-type strata.
     */
    public static async fuzzBase(): Promise<FuzzBaseCase[]> {
        const { lines } = await CommittedCorpus.load();
        return SAMPLE.mutation.map(([source, line, type]) => ({
            text: lines[FIXTURE_NAMES[source]][line],
            type,
            origin: `${FIXTURE_NAMES[source]}.txt:${line + 1}`,
        }));
    }

    /**
     * Hashes an expected-error input for fixture-drift detection.
     *
     * @param input Exact input text.
     *
     * @returns SHA-256 digest.
     */
    public static hash(input: string): string {
        return createHash('sha256').update(input).digest('hex');
    }

    /**
     * Returns the shared data promise.
     *
     * @returns Loaded fixture data.
     */
    private static async load(): Promise<CorpusData> {
        if (!CommittedCorpus.data) {
            CommittedCorpus.data = CommittedCorpus.read();
        }
        return CommittedCorpus.data;
    }

    /**
     * Reads fixtures and creates all deterministic derived cases.
     *
     * @returns Loaded fixture data.
     */
    private static async read(): Promise<CorpusData> {
        const texts = await Promise.all(FIXTURE_NAMES.map(async (name) => (
            readFile(new URL(`../fixtures/${name}.txt`, import.meta.url), 'utf8')
        )));
        const lines = {
            [FixtureName.AgBase]: texts[0].split(/\r?\n/),
            [FixtureName.UboFilters]: texts[1].split(/\r?\n/),
        };
        const cases: CorpusCase[] = [];
        for (const [line, type] of SAMPLE.agBase) {
            cases.push({
                id: `fixture:ag-base:${line}`,
                input: lines[FixtureName.AgBase][line],
                origin: `ag-base.txt:${line + 1}:${type}`,
                kind: CorpusCaseKind.Fixture,
            });
        }
        for (let line = 0; line < lines[FixtureName.UboFilters].length; line += 1) {
            cases.push({
                id: `fixture:ubo-filters:${line}`,
                input: lines[FixtureName.UboFilters][line],
                origin: `ubo-filters.txt:${line + 1}`,
                kind: CorpusCaseKind.Fixture,
            });
        }
        const random = new SeededRandom(SAMPLE.seed ^ 0x9E3779B9);
        const seen = new Set<string>();
        SAMPLE.mutation.forEach(([source, line, type], index) => {
            const input = lines[FIXTURE_NAMES[source]][line];
            const origin = `${FIXTURE_NAMES[source]}.txt:${line + 1}:${type}`;
            for (const edit of CommittedCorpus.edits(input, random)) {
                if (edit.input !== input && !seen.has(edit.input)) {
                    seen.add(edit.input);
                    cases.push({
                        id: `mutation:${index}:${edit.name}`,
                        input: edit.input,
                        origin: `${origin}:${edit.name}`,
                        kind: CorpusCaseKind.Mutation,
                    });
                }
            }
            const padding = PADDING[index % PADDING.length];
            const padded = padding.apply(input);
            cases.push({
                id: `padding:${index}:${padding.name}`,
                input: padded,
                origin: `${origin}:${padding.name}`,
                kind: CorpusCaseKind.Padding,
            });
        });
        return { lines, cases };
    }

    /**
     * Creates the thirteen planned edits for one base line.
     *
     * @param input Base line.
     * @param random Shared deterministic generator.
     *
     * @returns Planned edits.
     */
    private static edits(input: string, random: SeededRandom): MutationEdit[] {
        const edits: MutationEdit[] = [];
        if (input.length) {
            edits.push({
                name: 'delete-char',
                input: MutationOperators.apply(MutationOperator.CharacterDelete, random, input, ''),
            });
        }
        for (const character of INSERT_CHARACTERS) {
            const index = random.integer(input.length + 1);
            edits.push({
                name: `insert-${character}`,
                input: input.slice(0, index) + character + input.slice(index),
            });
        }
        const extra = random.pick(EXTRA_INSERT_CHARACTERS);
        const extraIndex = random.integer(input.length + 1);
        edits.push({
            name: 'insert-extra',
            input: input.slice(0, extraIndex) + extra + input.slice(extraIndex),
        });
        edits.push({
            name: 'truncate-tail',
            input: MutationOperators.apply(MutationOperator.TruncateTail, random, input, ''),
        });
        edits.push({
            name: 'truncate-head',
            input: MutationOperators.apply(MutationOperator.TruncateHead, random, input, ''),
        });
        edits.push({
            name: 'duplicate-segment',
            input: MutationOperators.apply(MutationOperator.SegmentDuplicate, random, input, ''),
        });
        edits.push({
            name: 'swap-adjacent',
            input: MutationOperators.apply(MutationOperator.CharacterSwap, random, input, ''),
        });
        return edits;
    }
}
