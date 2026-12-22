import { readFile, writeFile } from 'node:fs/promises';

import { type FuzzRunOptions, runFuzz } from '../test/fuzz/run-fuzz';
import { runZeroWidthChecks } from '../test/fuzz/zero-width';
import { runGrammar } from '../test/grammar/run-grammar';
import type { KnownViolation } from '../test/invariants/violation-counts';

/**
 * Fuzz command-line settings.
 */
interface FuzzArguments extends FuzzRunOptions {
    /**
     * Whether to run the long report-only mode.
     */
    long: boolean;

    /**
     * Whether to replace fixed-seed baselines.
     */
    writeBaselines: boolean;
}

/**
 * Parses fuzz command-line arguments.
 *
 * @param arguments_ Arguments without the Node and script paths.
 *
 * @returns Parsed settings.
 */
function parseArguments(arguments_: string[]): FuzzArguments {
    const settings: FuzzArguments = { long: false, writeBaselines: false };
    for (let index = 0; index < arguments_.length; index += 1) {
        const argument = arguments_[index];
        if (argument === '--') {
            continue;
        }
        if (argument === '--long') {
            settings.long = true;
        } else if (argument === '--shrink') {
            settings.shrink = true;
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
        } else if (argument === '--minutes') {
            settings.milliseconds = Number(arguments_[index + 1]) * 60_000;
            index += 1;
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
    if (settings.milliseconds !== undefined
        && (!Number.isFinite(settings.milliseconds) || settings.milliseconds <= 0)) {
        throw new Error('--minutes needs a positive number');
    }
    if (settings.long) {
        settings.previousRelease = true;
        settings.shrink = settings.shrink ?? true;
        if (settings.cases === undefined && settings.caseIndex === undefined) {
            settings.milliseconds = settings.milliseconds ?? 300_000;
        }
    }
    if (settings.writeBaselines && (settings.long || settings.seed !== undefined
        || settings.caseIndex !== undefined || settings.cases !== undefined || settings.milliseconds !== undefined)) {
        throw new Error('--write-baselines supports only the ordinary fixed run');
    }
    return settings;
}

const args = parseArguments(process.argv.slice(2));
const result = await runFuzz(args);
const defaultRun = !args.long && args.seed === undefined && args.caseIndex === undefined && args.cases === undefined;
const signaturesPath = new URL('../test/fuzz/known-signatures.json', import.meta.url);
const knownSignatures = JSON.parse(await readFile(signaturesPath, 'utf8')) as string[];
const actualSignatures = result.signatures.map((record) => record.signature);
const differences = defaultRun ? result.counts.differences('fuzz:random:') : [];
const zeroWidthDifferences = defaultRun ? runZeroWidthChecks().differences('fuzz:zero-width:') : [];
const signatureDifferences = defaultRun && JSON.stringify(actualSignatures) !== JSON.stringify(knownSignatures)
    ? ['Fixed-seed signature list differs']
    : [];
if (args.writeBaselines) {
    const knownPath = new URL('../test/invariants/known-violations.json', import.meta.url);
    const known = JSON.parse(await readFile(knownPath, 'utf8')) as KnownViolation[];
    const updated = [
        ...known.filter((entry) => !entry.family.startsWith('fuzz:random:')
            && !entry.family.startsWith('fuzz:zero-width:')),
        ...result.counts.records(),
        ...runZeroWidthChecks().records(),
    ].sort((left, right) => left.invariant.localeCompare(right.invariant)
        || left.family.localeCompare(right.family));
    await writeFile(knownPath, `${JSON.stringify(updated, null, 2)}\n`);
    await writeFile(signaturesPath, `${JSON.stringify(actualSignatures, null, 2)}\n`);
}
if ((differences.length || zeroWidthDifferences.length || signatureDifferences.length) && !args.writeBaselines) {
    process.exitCode = 1;
}
const newSignatures = actualSignatures.filter((signature) => !knownSignatures.includes(signature));
const grammar = args.long && args.caseIndex === undefined ? runGrammar({
    seed: args.seed ?? 1,
    cases: args.cases ?? 200_000,
    shrink: true,
}) : null;
const grammarKnownPath = new URL('../test/grammar/known-signatures.json', import.meta.url);
const grammarKnown = grammar ? JSON.parse(await readFile(grammarKnownPath, 'utf8')) as string[] : [];
const grammarReport = grammar ? {
    cases: grammar.cases,
    accepted: grammar.accepted,
    rejected: grammar.rejected,
    signatures: grammar.signatures.length,
    newSignatures: grammar.signatures.map((record) => record.signature)
        .filter((signature) => !grammarKnown.includes(signature)),
    regexCounterexample: grammar.regexCounterexample,
} : undefined;
console.log(JSON.stringify({
    seed: args.seed ?? 1,
    case: args.caseIndex,
    cases: result.cases,
    accepted: result.accepted,
    rejected: result.rejected,
    signatures: result.signatures.length,
    newSignatures: args.long ? newSignatures : undefined,
    invariantDifferences: args.writeBaselines ? [] : differences,
    zeroWidthDifferences: args.writeBaselines ? [] : zeroWidthDifferences,
    signatureDifferences: args.writeBaselines ? [] : signatureDifferences,
    previousReleaseDifferences: result.previousDifferences.length,
    records: args.caseIndex !== undefined || args.long ? result.signatures : undefined,
    previousReleaseReport: args.long ? result.previousDifferences : undefined,
    grammar: grammarReport,
}, null, 2));
