import { readFile, writeFile } from 'node:fs/promises';

import { RuleParserPipeline } from '../src/ast-builder/rule-parser';
import { SeededRandom } from '../test/fuzz/random';

const SEED = 20261211;
const SAMPLE_SIZE = 5000;
const FIXTURES = ['ag-base', 'ubo-filters'] as const;

/**
 * One classified unique fixture line.
 */
interface ClassifiedLine {
    /**
     * Fixture short name.
     */
    source: typeof FIXTURES[number];

    /**
     * Zero-based physical line index.
     */
    line: number;

    /**
     * Parsed type or `THROW`.
     */
    type: string;

    /**
     * Exact rule text.
     */
    text: string;
}

/**
 * Selects a deterministic sample by parsed node type.
 *
 * @param lines Unique classified lines.
 * @param seed Sample seed.
 *
 * @returns Selected lines.
 */
function stratifiedSample(lines: ClassifiedLine[], seed: number): ClassifiedLine[] {
    const random = new SeededRandom(seed);
    const groups = new Map<string, ClassifiedLine[]>();
    for (const line of lines) {
        const group = groups.get(line.type) ?? [];
        group.push(line);
        groups.set(line.type, group);
    }
    const share = Math.floor(SAMPLE_SIZE / groups.size);
    const selected: ClassifiedLine[] = [];
    const rest: ClassifiedLine[] = [];
    for (const group of groups.values()) {
        const shuffled = random.shuffle(group);
        selected.push(...shuffled.slice(0, share));
        rest.push(...shuffled.slice(share));
    }
    const shuffledRest = random.shuffle(rest);
    selected.push(...shuffledRest.slice(0, SAMPLE_SIZE - selected.length));
    return selected.slice(0, SAMPLE_SIZE);
}

const parser = new RuleParserPipeline();
const classified: ClassifiedLine[] = [];
for (const source of FIXTURES) {
    // Each fixture is classified once in a stable source order.
    // eslint-disable-next-line no-await-in-loop
    const text = await readFile(new URL(`../test/fixtures/${source}.txt`, import.meta.url), 'utf8');
    const seen = new Set<string>();
    const lines = text.split(/\r?\n/);
    for (let line = 0; line < lines.length; line += 1) {
        const value = lines[line];
        if (!value.trim() || seen.has(value)) {
            continue;
        }
        seen.add(value);
        let type = 'THROW';
        try {
            type = parser.parse(value).type;
        } catch {
            // The type stratum records the rejection.
        }
        classified.push({
            source,
            line,
            type,
            text: value,
        });
    }
}

const agBase = stratifiedSample(classified.filter((line) => line.source === 'ag-base'), SEED);
const mutation = stratifiedSample(classified, SEED ^ 0x9E3779B9);
const manifest = {
    format: 'agtree-corpus-sample/1',
    seed: SEED,
    size: SAMPLE_SIZE,
    agBase: agBase.map((line) => [line.line, line.type]),
    mutation: mutation.map((line) => [FIXTURES.indexOf(line.source), line.line, line.type]),
};
await writeFile(
    new URL('../test/corpus/sample-manifest.json', import.meta.url),
    `${JSON.stringify(manifest, null, 2)}\n`,
);
console.log(
    `Wrote ${agBase.length} ag-base rows and ${mutation.length} mutation rows from ${classified.length} lines.`,
);
