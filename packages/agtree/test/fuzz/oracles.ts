import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import { type AnyRule, NodeType, RuleCategory } from '../../src/nodes';
import {
    CORPUS_OPTIONS,
    corpusBodyParsing,
    corpusLocationPair,
    corpusLocations,
    type CorpusOption,
} from '../corpus/options';
import { countLines } from '../helpers/line-count';
import {
    type AstParser,
    createAstParser,
    createListParser,
    type ListParser,
    parseAstWithParser,
    parseListWithParser,
    parseSpecializedRule,
    parseStructuralSpecializedRule,
} from '../helpers/parse';
import {
    InvariantChecker,
    InvariantId,
    type Violation,
    withoutLocations,
} from '../invariants/invariants';

import { ComponentOracles } from './components';

/**
 * Reused parser state for one fuzz run.
 */
export interface FuzzState {
    /**
     * Long-lived rule parser.
     */
    shared: AstParser;

    /**
     * Long-lived list parser.
     */
    list: ListParser;

    /**
     * Whether every call must use a fresh parser for deterministic shrinking.
     */
    pure: boolean;

}

/**
 * Comparable parse outcome.
 */
export interface FuzzOutcome {
    /**
     * Accepted rule, or `null`.
     */
    ast: AnyRule | null;

    /**
     * Thrown value, or `null`.
     */
    thrown: unknown;

    /**
     * Error name, or `null`.
     */
    error: string | null;

    /**
     * Error message, or `null`.
     */
    message: string | null;

    /**
     * Syntax-error range, or `null`.
     */
    range: number[] | null;
}

/**
 * Outcomes from independent mutation oracles.
 */
export interface FuzzOracleOutcomes {
    /**
     * Fresh-parser outcome.
     */
    fresh: FuzzOutcome;

    /**
     * Small-capacity outcomes in fixed capacity order.
     */
    capacities: FuzzOutcome[];

    /**
     * One-line list outcome, or `null` when the input is not one line.
     */
    list: FuzzOutcome | null;

    /**
     * Trimmed-input outcome used by padding checks.
     */
    reference: FuzzOutcome;

    /**
     * Padded outcomes by stable padding name.
     */
    padding: Record<string, FuzzOutcome>;

    /**
     * Paired-location outcome, or `null` when not applicable.
     */
    locations: FuzzOutcome | null;

    /**
     * Specialized-builder outcome, or `null` when not comparable.
     */
    specialized: FuzzOutcome | null;
}

/**
 * Result of all fuzz oracles for one input.
 */
export interface FuzzEvaluation {
    /**
     * Main parser outcome, including any thrown value.
     */
    outcome: FuzzOutcome;

    /**
     * Generated text from the main AST, or `null`.
     */
    generated: string | null;

    /**
     * Independent parser outcomes, or `null` after a harness exception.
     */
    checks: FuzzOracleOutcomes | null;

    /**
     * Violations found by all oracles.
     */
    violations: Violation[];

    /**
     * Whether the main parser accepted the input.
     */
    accepted: boolean;

    /**
     * Main parser AST, or `null` for a rejection.
     */
    ast: AnyRule | null;
}

const SMALL_CAPACITIES = [
    { tokenCapacity: 1, itemCapacity: 1, secondaryCapacity: 1 },
    { tokenCapacity: 8, itemCapacity: 0, secondaryCapacity: 0 },
    { tokenCapacity: 16, itemCapacity: 2, secondaryCapacity: 1 },
];

/**
 * Padding variants removed by `String.prototype.trim`.
 */
export const PADDING_VARIANTS: Readonly<Record<string, (text: string) => string>> = {
    'prefix-space': (text) => ` ${text}`,
    'suffix-space': (text) => `${text} `,
    'suffix-tab': (text) => `${text}\t`,
    'prefix-bom': (text) => `\uFEFF${text}`,
    'suffix-cr': (text) => `${text}\r`,
    'nbsp-both': (text) => `\u00A0${text}\u00A0`,
    'ideographic-both': (text) => `\u3000${text}\u3000`,
    'form-feed-both': (text) => `\f${text}\f`,
    'vertical-tab-both': (text) => `\v${text}\v`,
};

/**
 * Creates fresh reusable state for a fuzz run.
 *
 * @param pure Whether all parser calls must be fresh.
 *
 * @returns Fuzz parser state.
 */
export function createFuzzState(pure = false): FuzzState {
    return {
        shared: createAstParser(),
        list: createListParser(),
        pure,
    };
}

/**
 * Parses one fuzz input with the selected option set.
 *
 * @param parser Rule parser.
 * @param input Input text.
 * @param option Option set.
 *
 * @returns Parsed rule.
 */
function parse(parser: AstParser, input: string, option: CorpusOption): AnyRule {
    return parseAstWithParser(parser, input, CORPUS_OPTIONS[option]);
}

/**
 * Captures one parser verdict.
 *
 * @param call Parser call.
 *
 * @returns Comparable outcome.
 */
export function fuzzOutcome(call: () => AnyRule): FuzzOutcome {
    try {
        return {
            ast: call(), thrown: null, error: null, message: null, range: null,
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
 * Compares outcomes without source locations.
 *
 * @param left First outcome.
 * @param right Second outcome.
 * @param compareErrorRange Whether error offsets must also match.
 *
 * @returns Whether acceptance and values match.
 */
function sameOutcome(left: FuzzOutcome, right: FuzzOutcome, compareErrorRange = true): boolean {
    if (left.error || right.error) {
        return left.error === right.error && left.message === right.message
            && (!compareErrorRange || JSON.stringify(left.range) === JSON.stringify(right.range));
    }
    return withoutLocations(left.ast) === withoutLocations(right.ast);
}

/**
 * Runs all mutation-fuzzer oracles for one text.
 *
 * @param input Mutant text.
 * @param option Active option set.
 * @param state Reused or fresh parser state.
 * @param paddingNames Padding variants to check.
 *
 * @returns Violations and the main verdict.
 */
export function evaluateFuzz(
    input: string,
    option: CorpusOption,
    state: FuzzState,
    paddingNames: string[],
): FuzzEvaluation {
    const shared = state.pure ? createAstParser() : state.shared;
    const base = fuzzOutcome(() => parse(shared, input, option));
    const fresh = fuzzOutcome(() => parse(createAstParser(), input, option));
    const capacities: FuzzOutcome[] = [];
    const padding: Record<string, FuzzOutcome> = {};
    let generated: string | null = null;
    let list: FuzzOutcome | null = null;
    let locations: FuzzOutcome | null = null;
    let specialized: FuzzOutcome | null = null;
    const violations: Violation[] = [];
    if (base.ast) {
        const invariants = InvariantChecker.checkRule(base.ast, {
            source: input,
            locations: corpusLocations(option),
            bodyParsing: corpusBodyParsing(option),
            reparse: (generatedText) => parse(shared, generatedText, option),
        });
        violations.push(...invariants.violations);
        generated = invariants.generated;
    } else {
        violations.push(...InvariantChecker.checkError(base.thrown, input));
    }
    if (!sameOutcome(base, fresh)) {
        violations.push(InvariantChecker.violation(
            InvariantId.Fresh,
            base.ast?.type ?? fresh.ast?.type ?? 'THROW',
            `reused ${base.error ?? base.ast?.type} vs fresh ${fresh.error ?? fresh.ast?.type}`,
        ));
    }
    for (const capacity of SMALL_CAPACITIES) {
        const small = fuzzOutcome(() => parse(createAstParser(capacity), input, option));
        capacities.push(small);
        if (!sameOutcome(fresh, small)) {
            violations.push(InvariantChecker.violation(
                InvariantId.Capacity,
                fresh.ast?.type ?? small.ast?.type ?? 'THROW',
                `${capacity.tokenCapacity}/${capacity.itemCapacity}/${capacity.secondaryCapacity}: `
                + `${fresh.error ?? fresh.ast?.type} vs ${small.error ?? small.ast?.type}`,
            ));
        }
    }
    if (/[\n\r]/.test(input.trim())) {
        // The text is several lines, so a list cannot be compared with one rule.
        if (!(base.thrown instanceof AdblockSyntaxError) || !base.thrown.message.includes('line break')) {
            violations.push(InvariantChecker.violation(
                InvariantId.List,
                base.ast?.type ?? 'THROW',
                'a rule with a line break is accepted',
            ));
        }
    } else if (countLines(input) === 1) {
        const listParser = state.pure ? createListParser() : state.list;
        list = fuzzOutcome(() => {
            const result = parseListWithParser(listParser, input, CORPUS_OPTIONS[option], true);
            if (result.children.length !== 1) {
                throw new Error(`one-line list has ${result.children.length} children`);
            }
            return result.children[0];
        });
        const mismatch = base.ast
            ? !list.ast || withoutLocations(base.ast) !== withoutLocations(list.ast)
            : list.ast?.type !== NodeType.InvalidRule;
        if (mismatch) {
            violations.push(InvariantChecker.violation(
                InvariantId.List,
                base.ast?.type ?? 'THROW',
                `rule ${base.error ?? base.ast?.type} vs list ${list.error ?? list.ast?.type}`,
            ));
        }
    }
    const trimmed = input.trim();
    const reference = fuzzOutcome(() => parse(createAstParser(), trimmed, option));
    const variants: [string, string][] = [];
    if (input !== trimmed) {
        variants.push(['as-written', input]);
    }
    for (const name of paddingNames) {
        const apply = PADDING_VARIANTS[name];
        if (apply) {
            variants.push([name, apply(trimmed)]);
        }
    }
    for (const [name, padded] of variants) {
        const outcome = fuzzOutcome(() => parse(createAstParser(), padded, option));
        padding[name] = outcome;
        if (!sameOutcome(reference, outcome, false)) {
            violations.push(InvariantChecker.violation(
                InvariantId.Padding,
                reference.ast?.type ?? outcome.ast?.type ?? 'THROW',
                `${name}: ${reference.error ?? reference.ast?.type} vs ${outcome.error ?? outcome.ast?.type}`,
            ));
        }
    }
    const pair = corpusLocationPair(option);
    if (pair) {
        const located = fuzzOutcome(() => parse(createAstParser(), input, pair));
        locations = located;
        if (base.ast && located.ast) {
            violations.push(...InvariantChecker.checkLocationNeutrality(base.ast, located.ast));
        } else if ((base.ast === null) !== (located.ast === null)) {
            violations.push(InvariantChecker.violation(
                InvariantId.LocationNeutral,
                base.ast?.type ?? located.ast?.type ?? 'THROW',
                `locations changed verdict: ${base.error} vs ${located.error}`,
            ));
        }
    }
    const comparableRule = base.ast && base.ast.category !== RuleCategory.Empty
        && base.ast.category !== RuleCategory.Raw && base.ast.category !== RuleCategory.Invalid;
    if (base.ast === null || comparableRule) {
        specialized = fuzzOutcome(() => (
            base.ast
                ? parseSpecializedRule(input, base.ast, CORPUS_OPTIONS[option])
                : parseStructuralSpecializedRule(input, CORPUS_OPTIONS[option])
        ));
        if (specialized.error) {
            violations.push(...InvariantChecker.checkError(specialized.thrown, input));
        }
        if (!sameOutcome(base, specialized)) {
            violations.push(InvariantChecker.violation(
                InvariantId.Specialized,
                base.ast?.type ?? specialized.ast?.type ?? 'THROW',
                `general ${base.error ?? base.ast?.type} vs specialized ${specialized.error ?? specialized.ast?.type}`,
            ));
        }
    }
    if (base.ast && comparableRule) {
        try {
            violations.push(...ComponentOracles.check(input, base.ast, corpusLocations(option)));
        } catch (error) {
            violations.push(InvariantChecker.violation(
                InvariantId.Component,
                base.ast.type,
                `harness: ${String(error)}`,
            ));
        }
    }
    return {
        outcome: base,
        generated,
        checks: {
            fresh,
            capacities,
            list,
            reference,
            padding,
            locations,
            specialized,
        },
        violations,
        accepted: base.ast !== null,
        ast: base.ast,
    };
}
