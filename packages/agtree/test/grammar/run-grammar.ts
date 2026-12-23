import type { AnyRule } from '../../src/nodes';
import { fromAst } from '../cases/_facts';
import type { Facts } from '../cases/_schema';
import { fuzzOutcome } from '../fuzz/oracles';
import { SeededRandom } from '../fuzz/random';
import { generateRule, parseAst, parseSpecializedRule } from '../helpers/parse';
import {
    firstDifference,
    InvariantChecker,
    InvariantId,
    type Violation,
    withoutLocations,
} from '../invariants/invariants';
import { ViolationCounts } from '../invariants/violation-counts';
import { safetyError, safetyViolations } from '../release/outcomes';

import { GrammarComponents } from './components';
import { GrammarGenerator } from './models';
import { RegexValues } from './regex';
import {
    GrammarComponentKind,
    GrammarFamily,
    type GrammarModel,
    type GrammarRunOptions,
} from './types';

/**
 * First-seen grammar failure data.
 */
export interface GrammarSignature {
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
     * Grammar family.
     */
    family: GrammarFamily;
    /**
     * Model variant.
     */
    variant: string;
    /**
     * Run seed.
     */
    seed: number;
    /**
     * Case index.
     */
    caseIndex: number;
    /**
     * Rendered input.
     */
    input: string;
}

/**
 * Complete grammar run report.
 */
export interface GrammarRunResult {
    /**
     * Exact invariant counts.
     */
    counts: ViolationCounts;
    /**
     * First-seen signature records.
     */
    signatures: GrammarSignature[];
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
     * Covered variant names by family.
     */
    coverage: Record<string, string[]>;
    /**
     * Fast-check regex counterexample, when requested.
     */
    regexCounterexample: string | null;
}

/**
 * Compares behavior facts without depending on object key order.
 *
 * @param expected Expected facts.
 * @param actual Parsed facts.
 *
 * @returns First difference, or `null` for equal facts.
 */
function factsDifference(expected: Facts, actual: Facts): string | null {
    const expectedRecord = expected as Record<string, unknown>;
    const actualRecord = actual as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(expectedRecord), ...Object.keys(actualRecord)])].sort();
    for (const key of keys) {
        const difference = firstDifference(expectedRecord[key], actualRecord[key], `$.${key}`);
        if (difference) {
            return difference;
        }
    }
    return null;
}

/**
 * Runs deterministic generated grammar cases.
 *
 * @param settings Grammar run settings.
 *
 * @returns Exact counts, signatures, and coverage.
 */
export function runGrammar(settings: GrammarRunOptions = {}): GrammarRunResult {
    const seed = settings.seed ?? 1;
    const caseCount = settings.cases ?? 5000;
    const families = settings.families ?? (settings.family ? [settings.family] : Object.values(GrammarFamily));
    const counts = new ViolationCounts();
    const found = new Map<string, GrammarSignature>();
    const coverage = new Map<string, Set<string>>();
    let cases = 0;
    let accepted = 0;
    let rejected = 0;
    for (const family of families) {
        const variants = new Set<string>();
        coverage.set(family, variants);
        const indices = settings.caseIndex === undefined
            ? Array.from({ length: caseCount }, (_, index) => index)
            : [settings.caseIndex];
        for (const index of indices) {
            const model = GrammarGenerator.make(family, seed, index);
            variants.add(model.variant);
            // The class is initialized before this exported function is called.
            // eslint-disable-next-line @typescript-eslint/no-use-before-define
            const checks = GrammarRunnerChecks;
            const violations = family === GrammarFamily.CrossFamily
                ? checks.cross(model)
                : checks.rule(model);
            const acceptedCase = family === GrammarFamily.CrossFamily
                ? checks.lastAccepted
                : violations.every((violation) => violation.invariant !== InvariantId.Grammar
                    || !violation.detail.startsWith('expected acceptance'));
            if (acceptedCase) {
                accepted += 1;
            } else {
                rejected += 1;
            }
            counts.add(
                `grammar:${family}`,
                violations,
                `seed=${seed} case=${index} ${JSON.stringify(model.text)}`,
            );
            if (settings.observe) {
                const observed = family === GrammarFamily.CrossFamily
                    ? fuzzOutcome(() => {
                        const selection = parseAst(model.selection!, { hostRules: true });
                        return parseSpecializedRule(model.text, selection, { ...model.options, hostRules: true });
                    })
                    : fuzzOutcome(() => parseAst(model.text, model.options));
                let generated: string | null = null;
                let generationError: string | null = null;
                if (observed.ast) {
                    try {
                        generated = generateRule(observed.ast);
                    } catch (error) {
                        generationError = String(error);
                    }
                }
                settings.observe({
                    id: `${family}:seed=${seed}:case=${index}`,
                    accepted: observed.ast !== null,
                    ast: observed.ast,
                    error: safetyError(observed),
                    generated,
                    facts: observed.ast ? fromAst(observed.ast) : null,
                    violations: safetyViolations(violations),
                    auxiliary: {
                        variant: model.variant,
                        expectedFacts: model.facts,
                        generationError,
                    },
                });
            }
            for (const violation of violations) {
                let record = found.get(violation.signature);
                if (!record) {
                    record = {
                        signature: violation.signature,
                        invariant: violation.invariant,
                        type: violation.type,
                        detail: violation.detail,
                        count: 0,
                        family,
                        variant: model.variant,
                        seed,
                        caseIndex: index,
                        input: model.text,
                    };
                    found.set(violation.signature, record);
                }
                record.count += 1;
            }
            cases += 1;
        }
    }
    let regexCounterexample: string | null = null;
    if (settings.shrink && (!settings.family || settings.family === GrammarFamily.Lenient)) {
        regexCounterexample = RegexValues.shrink(SeededRandom.hash(seed, 0), (regex) => {
            const input = `||example.com^$removeparam=${regex}`;
            try {
                const ast = parseAst(input);
                const facts = fromAst(ast);
                return facts.modifiers?.length === 1
                    && facts.modifiers[0] === `removeparam=${regex}`
                    && generateRule(ast) === input;
            } catch {
                return false;
            }
        });
    }
    return {
        counts,
        signatures: [...found.values()].sort((left, right) => left.signature.localeCompare(right.signature)),
        cases,
        accepted,
        rejected,
        coverage: Object.fromEntries([...coverage].map(([family, variants]) => [family, [...variants].sort()])),
        regexCounterexample,
    };
}

/**
 * Internal grammar checks shared by ordinary and long runs.
 */
class GrammarRunnerChecks {
    /**
     * Verdict of the latest forced cross-family parse.
     */
    public static lastAccepted = false;

    /**
     * Checks one generated rule against its model.
     *
     * @param model Rendered model.
     *
     * @returns All violations.
     */
    public static rule(model: GrammarModel): Violation[] {
        const outcome = fuzzOutcome(() => parseAst(model.text, model.options));
        if (!outcome.ast) {
            return [
                ...InvariantChecker.checkError(outcome.thrown, model.text),
                InvariantChecker.violation(
                    InvariantId.Grammar,
                    'THROW',
                    `expected acceptance: ${outcome.error}`,
                ),
            ];
        }
        const { ast } = outcome;
        const violations: Violation[] = [];
        const difference = factsDifference(model.facts, fromAst(ast));
        if (difference) {
            violations.push(InvariantChecker.violation(InvariantId.Grammar, ast.type, difference));
        }
        violations.push(...InvariantChecker.checkRule(ast, {
            source: model.text,
            locations: false,
            bodyParsing: Boolean(model.options?.bodies),
            reparse: (text) => parseAst(text, model.options),
        }).violations);
        const specialized = fuzzOutcome(() => parseSpecializedRule(model.text, ast, model.options));
        if (specialized.error) {
            violations.push(...InvariantChecker.checkError(specialized.thrown, model.text));
        }
        if (specialized.error || withoutLocations(ast) !== withoutLocations(specialized.ast)) {
            violations.push(InvariantChecker.violation(
                InvariantId.Specialized,
                ast.type,
                `general ${ast.type} vs specialized ${specialized.error ?? specialized.ast?.type}`,
            ));
        }
        const needsBodies = model.components.some((component) => (
            component.kind === GrammarComponentKind.Selector || component.kind === GrammarComponentKind.Declarations
        ));
        let componentAst: AnyRule = ast;
        if (needsBodies) {
            const bodyOutcome = fuzzOutcome(() => parseAst(model.text, {
                ...model.options,
                bodies: { selectors: true, declarations: true, html: true },
            }));
            if (bodyOutcome.ast) {
                componentAst = bodyOutcome.ast;
            } else {
                violations.push(...InvariantChecker.checkError(bodyOutcome.thrown, model.text));
                violations.push(InvariantChecker.violation(
                    InvariantId.Component,
                    ast.type,
                    `body parser: ${bodyOutcome.error}`,
                ));
            }
        }
        violations.push(...GrammarComponents.check(model, ast, componentAst));
        return violations;
    }

    /**
     * Forces the selected per-kind parser on another family's text.
     *
     * @param model Cross-family model.
     *
     * @returns Error and invariant violations.
     */
    public static cross(model: GrammarModel): Violation[] {
        const selection = parseAst(model.selection!, { hostRules: true });
        const options = { ...model.options, hostRules: true };
        const outcome = fuzzOutcome(() => parseSpecializedRule(model.text, selection, options));
        GrammarRunnerChecks.lastAccepted = outcome.ast !== null;
        if (!outcome.ast) {
            return InvariantChecker.checkError(outcome.thrown, model.text);
        }
        return InvariantChecker.checkRule(outcome.ast, {
            source: model.text,
            locations: false,
            bodyParsing: Boolean(model.options?.bodies),
            reparse: (text) => parseSpecializedRule(text, selection, options),
        }).violations;
    }
}
