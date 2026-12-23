import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import type { AnyRule, FilterList } from '../../src/nodes';
import { countLines } from '../helpers/line-count';
import {
    type AstParser,
    createAstParser,
    createListParser,
    parseAstWithParser,
    parseListWithParser,
} from '../helpers/parse';
import {
    InvariantChecker,
    InvariantId,
    type Violation,
    withoutLocations,
} from '../invariants/invariants';
import { ViolationCounts } from '../invariants/violation-counts';
import { type SafetyCaseObserver, safetyError, safetyViolations } from '../release/outcomes';

import { CommittedCorpus, type CorpusCase, CorpusCaseKind } from './corpus';
import {
    CORPUS_OPTIONS,
    corpusBodyParsing,
    corpusLocationPair,
    corpusLocations,
    CorpusOption,
} from './options';
import { RawListOracle } from './raw-list';
import { type ExpectedError, ExpectedErrors } from './rejection-expectations';

/**
 * Result of one corpus option-set run.
 */
export interface CorpusRunResult {
    /**
     * Exact invariant counts for this option set.
     */
    counts: ViolationCounts;

    /**
     * Exact rejection expectations observed in this run.
     */
    expectedErrors: ExpectedError[];

    /**
     * Rejection mismatches for this option set.
     */
    rejectionDifferences: string[];

    /**
     * Invariant counts that differ from the known violations.
     */
    countDifferences: string[];

    /**
     * Number of processed inputs.
     */
    cases: number;

    /**
     * Number of accepted inputs.
     */
    accepted: number;

    /**
     * Number of rejected inputs.
     */
    rejected: number;
}

/**
 * One captured parser verdict used by padding and list oracles.
 */
interface ParseVerdict<T = AnyRule> {
    /**
     * Parsed value, or `null` for a rejection.
     */
    ast: T | null;

    /**
     * Thrown value, or `null` for acceptance.
     */
    thrown: unknown;

    /**
     * Error name, or `null` for acceptance.
     */
    error: string | null;

    /**
     * Error message, or `null` for acceptance.
     */
    message: string | null;

    /**
     * Comparable syntax-error range, or `null`.
     */
    range: number[] | null;
}

/**
 * Parses with the selected corpus option set.
 *
 * @param parser Reusable rule parser.
 * @param input Rule text.
 * @param option Corpus option set.
 *
 * @returns Parsed rule.
 */
function parseWithOption(parser: AstParser, input: string, option: CorpusOption): AnyRule {
    return parseAstWithParser(parser, input, CORPUS_OPTIONS[option]);
}

/**
 * Captures acceptance or a comparable error.
 *
 * @param parse Parser call.
 *
 * @returns Comparable verdict.
 */
function capture<T>(parse: () => T): ParseVerdict<T> {
    try {
        return {
            ast: parse(), thrown: null, error: null, message: null, range: null,
        };
    } catch (error) {
        return {
            ast: null,
            thrown: error,
            error: error instanceof Error ? error.name : typeof error,
            message: error instanceof Error ? error.message : String(error),
            range: error instanceof AdblockSyntaxError ? [error.start, error.end] : null,
        };
    }
}

/**
 * Compares two padding verdicts without locations.
 *
 * @param expected Trimmed-input verdict.
 * @param actual Padded-input verdict.
 *
 * @returns Whether the verdicts match.
 */
function sameVerdict(expected: ParseVerdict, actual: ParseVerdict): boolean {
    if (expected.error || actual.error) {
        return expected.error === actual.error && JSON.stringify(expected.range) === JSON.stringify(actual.range);
    }
    return withoutLocations(expected.ast) === withoutLocations(actual.ast);
}

/**
 * Runs every committed-corpus oracle for one option set.
 *
 * @param option Corpus option set.
 * @param caseLimit Optional development-only case limit. A limited run reports
 * only new problems, because it cannot tell whether an expectation is stale.
 * @param observe Optional per-input outcome observer.
 *
 * @returns Counts, expected errors, and verdict totals.
 */
export async function runCorpus(
    option: CorpusOption,
    caseLimit = Number.POSITIVE_INFINITY,
    observe?: SafetyCaseObserver,
): Promise<CorpusRunResult> {
    const allCases = await CommittedCorpus.cases(option);
    const cases = allCases.slice(0, caseLimit);
    const isPartial = cases.length < allCases.length;
    const counts = new ViolationCounts();
    const expectedErrors = new ExpectedErrors();
    const parser = createAstParser();
    const pairParser = createAstParser();
    const listParser = createListParser();
    const locationPair = corpusLocationPair(option);
    let accepted = 0;
    let rejected = 0;

    for (const corpusCase of cases) {
        const { input } = corpusCase;
        const verdict = capture(() => parseWithOption(parser, input, option));
        expectedErrors.record(corpusCase, option, verdict.ast === null);
        let violations: Violation[] = [];
        let generated: string | null = null;
        const auxiliary: Record<string, unknown> = {
            list: null,
            padding: null,
            locations: null,
            raw: null,
        };
        if (verdict.ast) {
            accepted += 1;
            const result = InvariantChecker.checkRule(verdict.ast, {
                source: input,
                locations: corpusLocations(option),
                bodyParsing: corpusBodyParsing(option),
                reparse: (generatedText) => parseWithOption(parser, generatedText, option),
            });
            violations = result.violations;
            generated = result.generated;
        } else {
            rejected += 1;
            violations = InvariantChecker.checkError(verdict.thrown, input);
        }

        const lineCount = countLines(input);
        if (lineCount <= 1) {
            const list: ParseVerdict<FilterList> = capture(
                () => parseListWithParser(listParser, input, CORPUS_OPTIONS[option], true),
            );
            auxiliary.list = { ast: list.ast, error: safetyError(list) };
            if (list.error || list.ast?.type !== 'FilterList') {
                violations.push(InvariantChecker.violation(
                    InvariantId.List,
                    verdict.ast?.type ?? 'THROW',
                    `list parse failed: ${list.error ?? list.ast?.type}`,
                ));
            } else {
                const { children } = list.ast;
                if (children.length !== lineCount) {
                    violations.push(InvariantChecker.violation(
                        InvariantId.List,
                        verdict.ast?.type ?? 'THROW',
                        `list of ${lineCount} lines has ${children.length} children`,
                    ));
                } else if (lineCount === 1) {
                    const child = children[0];
                    const mismatch = verdict.ast
                        ? withoutLocations(child) !== withoutLocations(verdict.ast)
                        : child.type !== 'InvalidRule';
                    if (mismatch) {
                        violations.push(InvariantChecker.violation(
                            InvariantId.List,
                            verdict.ast?.type ?? 'THROW',
                            `rule ${verdict.ast?.type ?? verdict.error} vs list ${child.type}`,
                        ));
                    }
                }
            }
        }

        if (corpusCase.kind === CorpusCaseKind.Padding) {
            const trimmed = capture(() => parseWithOption(pairParser, input.trim(), option));
            auxiliary.padding = { ast: trimmed.ast, error: safetyError(trimmed) };
            if (!sameVerdict(trimmed, verdict)) {
                violations.push(InvariantChecker.violation(
                    InvariantId.Padding,
                    trimmed.ast?.type ?? 'THROW',
                    `trimmed padding changed the verdict for ${corpusCase.id}`,
                ));
            }
        }

        if (locationPair) {
            const paired = capture(() => parseWithOption(pairParser, input, locationPair));
            auxiliary.locations = { ast: paired.ast, error: safetyError(paired) };
            if (verdict.ast && paired.ast) {
                violations.push(...InvariantChecker.checkLocationNeutrality(verdict.ast, paired.ast));
            } else if (verdict.ast !== null !== (paired.ast !== null)) {
                violations.push(InvariantChecker.violation(
                    InvariantId.LocationNeutral,
                    verdict.ast?.type ?? paired.ast?.type ?? 'THROW',
                    `location option changed rejection verdict: ${verdict.error} vs ${paired.error}`,
                ));
            }
        }
        if (option === CorpusOption.Raws) {
            const raw = RawListOracle.evaluate(input);
            violations.push(...raw.violations);
            auxiliary.raw = {
                list: raw.list,
                generated: raw.generated,
                error: raw.error,
            };
        }
        counts.add(`corpus:${corpusCase.kind}:${option}`, violations, JSON.stringify(input));
        observe?.({
            id: `${option}:${corpusCase.id}`,
            accepted: verdict.ast !== null,
            ast: verdict.ast,
            error: safetyError(verdict),
            generated,
            facts: null,
            violations: safetyViolations(violations),
            auxiliary,
        });
    }
    return {
        counts,
        expectedErrors: expectedErrors.records(),
        rejectionDifferences: expectedErrors.differences(option, isPartial),
        countDifferences: counts.differences(`:${option}/`, isPartial),
        cases: cases.length,
        accepted,
        rejected,
    };
}

/**
 * Returns the input used for a targeted corpus reproduction.
 *
 * @param id Stable corpus case identifier.
 * @param option Corpus option set.
 *
 * @returns Matching corpus case.
 */
export async function corpusCaseById(id: string, option: CorpusOption): Promise<CorpusCase | undefined> {
    const cases = await CommittedCorpus.cases(option);
    return cases.find((corpusCase) => corpusCase.id === id);
}
