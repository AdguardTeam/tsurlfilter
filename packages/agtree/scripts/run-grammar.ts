import { readFile, writeFile } from 'node:fs/promises';

import { runGrammar } from '../test/grammar/run-grammar';
import { GrammarFamily, type GrammarRunOptions } from '../test/grammar/types';
import type { KnownViolation } from '../test/invariants/violation-counts';

/**
 * Grammar command-line settings.
 */
interface GrammarArguments extends GrammarRunOptions {
    /**
     * Whether to use long-run case counts.
     */
    long: boolean;
    /**
     * Whether to replace ordinary-run baselines.
     */
    writeBaselines: boolean;
}

/**
 * Parses grammar command-line arguments.
 *
 * @param arguments_ Arguments without the Node and script paths.
 *
 * @returns Parsed settings.
 */
function parseArguments(arguments_: string[]): GrammarArguments {
    const settings: GrammarArguments = { long: false, writeBaselines: false };
    for (let index = 0; index < arguments_.length; index += 1) {
        const argument = arguments_[index];
        if (argument === '--') {
            continue;
        } else if (argument === '--long') {
            settings.long = true;
        } else if (argument === '--write-baselines') {
            settings.writeBaselines = true;
        } else if (argument === '--seed') {
            settings.seed = Number(arguments_[index + 1]);
            index += 1;
        } else if (argument === '--case') {
            settings.caseIndex = Number(arguments_[index + 1]);
            index += 1;
        } else if (argument === '--cases') {
            settings.cases = Number(arguments_[index + 1]);
            index += 1;
        } else if (argument === '--family') {
            settings.family = arguments_[index + 1] as GrammarFamily;
            index += 1;
        } else if (argument === '--shrink') {
            settings.shrink = true;
        } else {
            throw new Error(`Unknown argument ${argument}`);
        }
    }
    for (const [name, value] of Object.entries({ seed: settings.seed ?? 1, case: settings.caseIndex ?? 0 })) {
        if (!Number.isSafeInteger(value) || value < 0) {
            throw new Error(`--${name} needs a non-negative integer`);
        }
    }
    if (settings.cases !== undefined && (!Number.isSafeInteger(settings.cases) || settings.cases <= 0)) {
        throw new Error('--cases needs a positive integer');
    }
    if (settings.family && !Object.values(GrammarFamily).includes(settings.family)) {
        throw new Error(`Unknown family ${settings.family}`);
    }
    if (settings.long) {
        settings.cases = settings.cases ?? 200_000;
        settings.shrink = true;
    }
    if (settings.writeBaselines && (settings.long || settings.seed !== undefined
        || settings.caseIndex !== undefined || settings.cases !== undefined || settings.family !== undefined)) {
        throw new Error('--write-baselines supports only the ordinary fixed run');
    }
    return settings;
}

const args = parseArguments(process.argv.slice(2));
const result = runGrammar(args);
const defaultRun = !args.long && args.seed === undefined && args.caseIndex === undefined
    && args.cases === undefined && args.family === undefined;
const signaturesPath = new URL('../test/grammar/known-signatures.json', import.meta.url);
const knownSignatures = JSON.parse(await readFile(signaturesPath, 'utf8')) as string[];
const actualSignatures = result.signatures.map((record) => record.signature);
const differences = defaultRun ? result.counts.differences('grammar:') : [];
const signatureDifferences = defaultRun && JSON.stringify(actualSignatures) !== JSON.stringify(knownSignatures)
    ? ['Fixed-seed signature list differs']
    : [];
if (args.writeBaselines) {
    const knownPath = new URL('../test/invariants/known-violations.json', import.meta.url);
    const known = JSON.parse(await readFile(knownPath, 'utf8')) as KnownViolation[];
    const updated = [
        ...known.filter((entry) => !entry.family.startsWith('grammar:')),
        ...result.counts.records(),
    ].sort((left, right) => left.invariant.localeCompare(right.invariant)
        || left.family.localeCompare(right.family));
    await writeFile(knownPath, `${JSON.stringify(updated, null, 2)}\n`);
    await writeFile(signaturesPath, `${JSON.stringify(actualSignatures, null, 2)}\n`);
}
if ((differences.length || signatureDifferences.length) && !args.writeBaselines) {
    process.exitCode = 1;
}
console.log(JSON.stringify({
    seed: args.seed ?? 1,
    case: args.caseIndex,
    family: args.family,
    cases: result.cases,
    accepted: result.accepted,
    rejected: result.rejected,
    signatures: result.signatures.length,
    newSignatures: args.long ? actualSignatures.filter((signature) => !knownSignatures.includes(signature)) : undefined,
    invariantDifferences: args.writeBaselines ? [] : differences,
    signatureDifferences: args.writeBaselines ? [] : signatureDifferences,
    regexCounterexample: result.regexCounterexample,
    coverage: Object.fromEntries(
        Object.entries(result.coverage).map(([family, variants]) => [family, variants.length]),
    ),
    records: args.caseIndex !== undefined || args.long ? result.signatures : undefined,
}, null, 2));
