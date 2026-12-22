import { readFile, writeFile } from 'node:fs/promises';

import { ALL_CORPUS_OPTIONS } from '../test/corpus/options';
import type { ExpectedError } from '../test/corpus/rejection-expectations';
import { runCorpus } from '../test/corpus/run-corpus';
import type { KnownViolation } from '../test/invariants/violation-counts';
import { KnownIssue } from '../test/known-issues';

/**
 * Parsed command-line settings.
 */
interface CorpusArguments {
    /**
     * Whether the full-corpus mode was requested. It is unavailable until the comparison tools provide the corpora.
     */
    full: boolean;

    /**
     * Whether to replace committed baseline data.
     */
    writeBaselines: boolean;

    /**
     * Optional development case limit.
     */
    limit: number;
}

/**
 * Parses supported corpus command-line arguments.
 *
 * @param arguments_ Command-line arguments without the Node and script paths.
 *
 * @returns Parsed settings.
 */
function parseArguments(arguments_: string[]): CorpusArguments {
    let full = false;
    let writeBaselines = false;
    let limit = Number.POSITIVE_INFINITY;
    let limitSupplied = false;
    for (let index = 0; index < arguments_.length; index += 1) {
        const argument = arguments_[index];
        if (argument === '--') {
            continue;
        }
        if (argument === '--full') {
            full = true;
        } else if (argument === '--write-baselines') {
            writeBaselines = true;
        } else if (argument === '--limit') {
            limit = Number(arguments_[index + 1]);
            limitSupplied = true;
            index += 1;
        } else {
            throw new Error(`Unknown argument ${argument}`);
        }
    }
    if (limitSupplied && (!Number.isSafeInteger(limit) || limit <= 0)) {
        throw new Error('--limit needs a positive safe integer');
    }
    if (writeBaselines && limitSupplied) {
        throw new Error('--write-baselines requires the complete committed corpus');
    }
    return { full, writeBaselines, limit };
}

/**
 * Combines rejection records from all option sets.
 *
 * @param records Records from each option-set run.
 *
 * @returns Merged expected-error records.
 */
function mergeExpectedErrors(records: ExpectedError[][]): ExpectedError[] {
    const merged = new Map<string, ExpectedError>();
    for (const group of records) {
        for (const record of group) {
            const current = merged.get(record.id) ?? { ...record, options: [] };
            current.options = [...new Set([...current.options, ...record.options])].sort();
            merged.set(record.id, current);
        }
    }
    return [...merged.values()].sort((left, right) => left.id.localeCompare(right.id));
}

const args = parseArguments(process.argv.slice(2));
if (args.full) {
    console.log(JSON.stringify({
        status: 'infra-unavailable',
        owner: KnownIssue.ComparisonTools,
        cache: '$XDG_CACHE_HOME/agtree-differential/<lock-sha>/',
        fallback: 'node_modules/.cache/agtree-differential/',
        detail: 'Pinned corpus acquisition is not integrated. No network request was made.',
    }, null, 2));
} else {
    const results = [];
    for (const option of ALL_CORPUS_OPTIONS) {
        const started = performance.now();
        // Option sets run sequentially so their exact reports can be merged.
        // eslint-disable-next-line no-await-in-loop
        const result = await runCorpus(option, args.limit);
        const differences = [
            ...result.rejectionDifferences,
            ...result.counts.differences(`:${option}/`),
        ];
        console.log(JSON.stringify({
            option,
            cases: result.cases,
            accepted: result.accepted,
            rejected: result.rejected,
            invariantFamilies: result.counts.records().length,
            differences: args.writeBaselines ? [] : differences,
            milliseconds: Math.round(performance.now() - started),
        }));
        if (differences.length && !args.writeBaselines) {
            process.exitCode = 1;
        }
        results.push(result);
    }
    if (args.writeBaselines) {
        const knownPath = new URL('../test/invariants/known-violations.json', import.meta.url);
        const known = JSON.parse(await readFile(knownPath, 'utf8')) as KnownViolation[];
        const corpusRows = results.flatMap((result) => result.counts.records());
        const updated = [
            ...known.filter((entry) => !entry.family.startsWith('corpus:')),
            ...corpusRows,
        ].sort((left, right) => left.invariant.localeCompare(right.invariant)
            || left.family.localeCompare(right.family));
        await writeFile(knownPath, `${JSON.stringify(updated, null, 2)}\n`);
        const errors = mergeExpectedErrors(results.map((result) => result.expectedErrors));
        await writeFile(
            new URL('../test/corpus/expected-errors.json', import.meta.url),
            `${JSON.stringify(errors, null, 2)}\n`,
        );
        console.log(`Wrote ${corpusRows.length} invariant rows and ${errors.length} expected-error rows.`);
    }
}
