import type * as PreviousReleaseModule from 'agtree-v4';

import type { AnyRule } from '../../src/nodes';
import { fromAst } from '../cases/_facts';
import { CORPUS_OPTIONS, CorpusOption } from '../corpus/options';
import { generateRule, parseAst, parseAstWithParser } from '../helpers/parse';
import { InvariantId, type Violation } from '../invariants/invariants';
import { ViolationCounts } from '../invariants/violation-counts';
import { type SafetyCaseObserver, safetyError, safetyViolations } from '../release/outcomes';

import { FuzzCaseGenerator } from './cases';
import { createFuzzState, evaluateFuzz, PADDING_VARIANTS } from './oracles';
import { GreedyShrinker } from './shrink';

/**
 * Fuzz run settings.
 */
export interface FuzzRunOptions {
    /**
     * Run seed.
     */
    seed?: number;

    /**
     * Fixed case count, or infinity for a time-bounded long run.
     */
    cases?: number;

    /**
     * Optional single case index to replay.
     */
    caseIndex?: number;

    /**
     * Optional time budget for a long run.
     */
    milliseconds?: number;

    /**
     * Whether to shrink every first-seen signature.
     */
    shrink?: boolean;

    /**
     * Whether to report AGTree 4.2.1 differences without failing.
     */
    previousRelease?: boolean;

    /**
     * Optional observer for complete per-input release outcomes.
     */
    observe?: SafetyCaseObserver;
}

/**
 * First-seen data for one deterministic signature.
 */
export interface FuzzSignature {
    /**
     * Stable signature.
     */
    signature: string;

    /**
     * Invariant identifier.
     */
    invariant: InvariantId;

    /**
     * Parsed node type.
     */
    type: string;

    /**
     * Diagnostic detail.
     */
    detail: string;

    /**
     * Number of cases with this signature.
     */
    count: number;

    /**
     * Run seed.
     */
    seed: number;

    /**
     * First case index.
     */
    caseIndex: number;

    /**
     * Active option set.
     */
    option: CorpusOption;

    /**
     * Mutation operators.
     */
    operators: string[];

    /**
     * Base line.
     */
    base: string;

    /**
     * Base provenance.
     */
    origin: string;

    /**
     * First failing input.
     */
    input: string;

    /**
     * Previous input for the fresh-parser oracle.
     */
    previousInput?: string;

    /**
     * Greedy shrunk input.
     */
    shrunk?: string | null;

    /**
     * Greedy shrunk previous input.
     */
    shrunkPrevious?: string;

    /**
     * Number of shrink oracle calls.
     */
    shrinkEvaluations?: number;

    /**
     * Reproduction note.
     */
    note?: string;
}

/**
 * Previous-release difference reported by long runs.
 */
export interface PreviousReleaseDifference {
    /**
     * Difference kind.
     */
    kind: string;

    /**
     * Case index.
     */
    caseIndex: number;

    /**
     * Input text.
     */
    input: string;

    /**
     * Current and previous verdicts.
     */
    detail: string;
}

/**
 * Complete fuzz run report.
 */
export interface FuzzRunResult {
    /**
     * Exact invariant counts.
     */
    counts: ViolationCounts;

    /**
     * First-seen signature records.
     */
    signatures: FuzzSignature[];

    /**
     * Number of processed cases.
     */
    cases: number;

    /**
     * Accepted cases.
     */
    accepted: number;

    /**
     * Rejected cases.
     */
    rejected: number;

    /**
     * Report-only previous-release differences.
     */
    previousDifferences: PreviousReleaseDifference[];
}

/**
 * Returns a normalized violation signature.
 *
 * @param violation Violation to format.
 *
 * @returns Stable signature.
 */
function signatureOf(violation: Violation): string {
    return violation.signature;
}

/**
 * Compares the current and 4.2.1 verdicts for report-only triage.
 *
 * @param input Input text.
 * @param option Current option set.
 * @param accepted Current acceptance verdict.
 * @param ast Current AST.
 * @param caseIndex Case index.
 * @param previousApi Previous release module, loaded only for long runs.
 *
 * @returns Zero or more differences.
 */
export function previousRelease(
    input: string,
    option: CorpusOption,
    accepted: boolean,
    ast: AnyRule | null,
    caseIndex: number,
    previousApi: typeof PreviousReleaseModule | null,
): PreviousReleaseDifference[] {
    if (!previousApi || input.endsWith('\r')
        || (option !== CorpusOption.Default && option !== CorpusOption.Locations)) {
        return [];
    }
    let previous: AnyRule | null = null;
    let previousError = false;
    try {
        previous = previousApi.RuleParser.parse(input, {
            ...previousApi.defaultParserOptions,
            isLocIncluded: false,
            includeRaws: false,
        }) as unknown as AnyRule;
    } catch {
        previousError = true;
    }
    const differences: PreviousReleaseDifference[] = [];
    if (previousError === accepted) {
        differences.push({
            kind: 'V4-VERDICT',
            caseIndex,
            input,
            detail: `current ${accepted ? 'accepts' : 'rejects'}, previous ${previousError ? 'rejects' : 'accepts'}`,
        });
    } else if (ast && previous && ast.type !== previous.type) {
        differences.push({
            kind: 'V4-TYPE', caseIndex, input, detail: `${previous.type} -> ${ast.type}`,
        });
    } else if (ast && previous) {
        let currentText: string | null = null;
        try {
            currentText = generateRule(ast);
        } catch (error) {
            differences.push({
                kind: 'V4-GENERATION', caseIndex, input, detail: `current generation: ${String(error)}`,
            });
        }
        if (currentText !== null) {
            let previousText: string | null = null;
            try {
                previousText = previousApi.RuleGenerator.generate(
                    previous as unknown as Parameters<typeof previousApi.RuleGenerator.generate>[0],
                );
            } catch (error) {
                differences.push({
                    kind: 'V4-GENERATION', caseIndex, input, detail: `previous generation: ${String(error)}`,
                });
            }
            if (previousText !== null && currentText !== previousText) {
                differences.push({
                    kind: 'V4-TEXT', caseIndex, input, detail: 'generated text differs',
                });
            }
        }
    }
    return differences;
}

/**
 * Runs independent mutation cases and all oracles.
 *
 * @param settings Fuzz run settings.
 *
 * @returns Deterministic counts and signatures.
 */
export async function runFuzz(settings: FuzzRunOptions = {}): Promise<FuzzRunResult> {
    const seed = settings.seed ?? 1;
    const defaultCases = settings.milliseconds === undefined ? 20_000 : Number.POSITIVE_INFINITY;
    const caseLimit = settings.caseIndex === undefined ? settings.cases ?? defaultCases : settings.caseIndex + 1;
    const previousApi = settings.previousRelease ? await import('agtree-v4') : null;
    const generator = await FuzzCaseGenerator.create((text) => parseAst(text));
    const state = createFuzzState();
    const counts = new ViolationCounts();
    const found = new Map<string, FuzzSignature>();
    const previousDifferences: PreviousReleaseDifference[] = [];
    const paddingNames = Object.keys(PADDING_VARIANTS);
    let accepted = 0;
    let rejected = 0;
    let previousInput = '';
    let index = 0;
    const started = performance.now();
    for (index = 0; index < caseLimit; index += 1) {
        if (settings.milliseconds !== undefined && performance.now() - started >= settings.milliseconds) {
            break;
        }
        const fuzzCase = generator.make(seed, index);
        const selectedPadding = [fuzzCase.random.pick(paddingNames), fuzzCase.random.pick(paddingNames)];
        let violations: Violation[];
        let main: ReturnType<typeof evaluateFuzz>;
        try {
            main = evaluateFuzz(fuzzCase.text, fuzzCase.option, state, selectedPadding);
            violations = main.violations;
        } catch (error) {
            violations = [{
                invariant: InvariantId.Component,
                type: 'HARNESS',
                detail: `${String(error)}`,
                signature: `${InvariantId.Component} | HARNESS | ${String(error)}`,
            }];
            main = {
                outcome: {
                    ast: null,
                    thrown: error,
                    error: error instanceof Error ? error.name : typeof error,
                    message: error instanceof Error ? error.message : String(error),
                    range: null,
                },
                generated: null,
                checks: null,
                violations,
                accepted: false,
                ast: null,
            };
        }
        const reportCase = settings.caseIndex === undefined || settings.caseIndex === index;
        if (reportCase && main.accepted) {
            accepted += 1;
        } else if (reportCase) {
            rejected += 1;
        }
        if (reportCase) {
            counts.add(
                `fuzz:random:${fuzzCase.option}`,
                violations,
                `seed=${seed} case=${index} ${JSON.stringify(fuzzCase.text)}`,
            );
            settings.observe?.({
                id: `seed=${seed} case=${index}`,
                accepted: main.accepted,
                ast: main.ast,
                error: safetyError(main.outcome),
                generated: main.generated,
                facts: main.ast ? fromAst(main.ast) : null,
                violations: safetyViolations(violations),
                auxiliary: {
                    option: fuzzCase.option,
                    checks: main.checks,
                },
            });
        }
        for (const violation of reportCase ? violations : []) {
            const signature = signatureOf(violation);
            let record = found.get(signature);
            if (!record) {
                record = {
                    signature,
                    invariant: violation.invariant,
                    type: violation.type,
                    detail: violation.detail,
                    count: 0,
                    seed,
                    caseIndex: index,
                    option: fuzzCase.option,
                    operators: fuzzCase.operators,
                    base: fuzzCase.base,
                    origin: fuzzCase.origin,
                    input: fuzzCase.text,
                };
                if (violation.invariant === InvariantId.Fresh) {
                    record.previousInput = previousInput;
                }
                found.set(signature, record);
            }
            record.count += 1;
        }
        if (settings.previousRelease && reportCase) {
            previousDifferences.push(
                ...previousRelease(fuzzCase.text, fuzzCase.option, main.accepted, main.ast, index, previousApi),
            );
        }
        previousInput = fuzzCase.text;
    }
    const signatures = [...found.values()].sort((left, right) => left.signature.localeCompare(right.signature));
    if (settings.shrink) {
        for (const record of signatures) {
            const target = record.signature;
            const fails = (candidate: string): boolean => evaluateFuzz(
                candidate,
                record.option,
                createFuzzState(true),
                paddingNames,
            ).violations.some((violation) => signatureOf(violation) === target);
            if (record.invariant === InvariantId.Fresh && record.previousInput !== undefined) {
                const pairFails = (previous: string, candidate: string): boolean => {
                    const pairState = createFuzzState();
                    try {
                        parseAstWithParser(pairState.shared, previous, CORPUS_OPTIONS[record.option]);
                    } catch {
                        // The preceding rejection is part of the parser history.
                    }
                    return evaluateFuzz(candidate, record.option, pairState, paddingNames)
                        .violations.some((violation) => signatureOf(violation) === target);
                };
                if (!pairFails(record.previousInput, record.input)) {
                    record.shrunk = null;
                    record.note = 'The pair does not reproduce in isolation';
                    continue;
                }
                const inputShrink = GreedyShrinker.shrink(
                    record.input,
                    (candidate) => pairFails(record.previousInput!, candidate),
                    500,
                );
                const previousShrink = GreedyShrinker.shrink(
                    record.previousInput,
                    (candidate) => pairFails(candidate, inputShrink.text),
                    500,
                );
                record.shrunk = inputShrink.text;
                record.shrunkPrevious = previousShrink.text;
                record.shrinkEvaluations = inputShrink.evaluations + previousShrink.evaluations;
                continue;
            }
            if (!fails(record.input)) {
                record.shrunk = null;
                record.note = 'The input does not reproduce with fresh parsers';
                continue;
            }
            const shrunk = GreedyShrinker.shrink(record.input, fails, 1000);
            record.shrunk = shrunk.text;
            record.shrinkEvaluations = shrunk.evaluations;
        }
    }
    return {
        counts,
        signatures,
        cases: settings.caseIndex === undefined ? index : Math.min(1, index),
        accepted,
        rejected,
        previousDifferences,
    };
}
