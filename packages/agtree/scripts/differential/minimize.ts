/* eslint-disable no-await-in-loop -- Batched evaluation waits for each round before choosing. */
/* eslint-disable @typescript-eslint/no-loop-func -- Closures read the current round state. */

import { TextOrder } from '../shared/text-order';

import { type AdapterAspect } from './adapter';

/**
 * Cluster identity required by the direction-aware minimizer predicate.
 */
export interface MinimizerDifference {
    /**
     * First differing field.
     */
    field: string;

    /**
     * Rule family.
     */
    family: string;

    /**
     * Direction-aware signature of every differing field.
     */
    signature: string;

    /**
     * Released aspect, when the difference is not canonical.
     */
    aspect?: AdapterAspect;
}

/**
 * Deterministic minimization result.
 */
export interface MinimizationResult {
    /**
     * One-minimal input that preserves the target discrepancy.
     */
    input: string;

    /**
     * Input after whole-token removal and before character ddmin.
     */
    tokenInput: string;

    /**
     * Number of distinct predicate evaluations.
     */
    tests: number;
}

/**
 * Candidate evaluation supplied by a differential adapter.
 */
export type MinimizerEvaluator = (input: string) => MinimizerDifference | null;

/**
 * Candidate predicate supplied to the minimizer.
 */
export type MinimizerPredicate = (input: string) => boolean;

/**
 * Source token boundaries.
 */
interface TokenSpan {
    /**
     * Inclusive non-whitespace token start.
     */
    start: number;

    /**
     * Exclusive non-whitespace token end.
     */
    end: number;
}

/**
 * Direction-aware token pre-pass and character-level ddmin.
 */
export class DifferenceMinimizer {
    /**
     * Creates a predicate that accepts only the original directed discrepancy.
     *
     * @param evaluate Candidate comparison.
     * @param target Original discrepancy identity.
     *
     * @returns Direction-aware predicate.
     */
    public static predicate(
        evaluate: MinimizerEvaluator,
        target: MinimizerDifference,
    ): MinimizerPredicate {
        return (input) => {
            const candidate = evaluate(input);
            return candidate !== null && DifferenceMinimizer.isSameDifference(candidate, target);
        };
    }

    /**
     * Compares the directed identity of two discrepancies.
     *
     * @param candidate Discrepancy of a candidate input.
     * @param target Original discrepancy identity.
     *
     * @returns Whether both have the same field, family, signature, and aspect.
     */
    public static isSameDifference(candidate: MinimizerDifference, target: MinimizerDifference): boolean {
        return candidate.field === target.field
            && candidate.family === target.family
            && candidate.signature === target.signature
            && (target.aspect === undefined || candidate.aspect === target.aspect);
    }

    /**
     * Minimizes one input with whole-token removal followed by character ddmin.
     *
     * @param input Original reproducing input.
     * @param predicate Direction-aware predicate.
     *
     * @returns Deterministic one-minimal input.
     */
    public static minimize(input: string, predicate: MinimizerPredicate): MinimizationResult {
        const steps = DifferenceMinimizer.steps(input);
        let step = steps.next();
        while (!step.done) {
            const results = step.value.map((candidate) => predicate(candidate));
            step = steps.next(results);
        }
        return step.value;
    }

    /**
     * Minimizes one input with batched asynchronous candidate evaluation.
     *
     * The returned input is identical to the synchronous entry point for the
     * same predicate; only candidate evaluation is grouped into batches.
     *
     * @param input Original reproducing input.
     * @param evaluateBatch Evaluates one candidate batch and returns one boolean per candidate.
     *
     * @returns Deterministic one-minimal input.
     */
    public static async minimizeBatched(
        input: string,
        evaluateBatch: (
            candidates: readonly string[],
        ) => readonly boolean[] | Promise<readonly boolean[]>,
    ): Promise<MinimizationResult> {
        const steps = DifferenceMinimizer.steps(input);
        let step = steps.next();
        while (!step.done) {
            const results = await evaluateBatch(step.value);
            if (!Array.isArray(results) || results.length !== step.value.length) {
                throw new Error('Minimizer batch returned an incomplete result');
            }
            step = steps.next([...results]);
        }
        return step.value;
    }

    /**
     * Runs the deterministic token pre-pass and character ddmin as a generator.
     *
     * Each yield supplies candidates whose predicate values are unknown; the
     * driver must resume with one boolean per candidate. Cached evaluations are
     * never yielded twice. Synchronous and batched asynchronous minimizers share
     * this state machine, so their outputs always match.
     *
     * @param input Original reproducing input.
     *
     * @returns Generator returning the minimization result.
     *
     * @yields Candidate batches whose boolean predicate values are required.
     */
    public static* steps(input: string): Generator<string[], MinimizationResult, boolean[]> {
        const cache = new Map<string, boolean>();
        let tests = 0;

        /**
         * Yields every uncached candidate once and installs its results.
         *
         * @param candidates Candidate inputs.
         *
         * @returns Predicate reader over the updated cache.
         *
         * @yields Candidate batches whose boolean predicate values are required.
         */
        function* ensure(
            candidates: readonly string[],
        ): Generator<string[], (candidate: string) => boolean, boolean[]> {
            const missing: string[] = [];
            const queued = new Set<string>();
            for (const candidate of candidates) {
                if (!cache.has(candidate) && !queued.has(candidate)) {
                    queued.add(candidate);
                    missing.push(candidate);
                }
            }
            if (missing.length > 0) {
                const values = yield missing;
                if (!Array.isArray(values) || values.length !== missing.length) {
                    throw new Error('Minimizer batch result count mismatch');
                }
                for (let index = 0; index < missing.length; index += 1) {
                    cache.set(missing[index], values[index] === true);
                    tests += 1;
                }
            }
            return (candidate: string): boolean => cache.get(candidate) === true;
        }

        let interesting = yield* ensure([input]);
        if (!interesting(input)) {
            throw new Error('The input does not reproduce the target difference');
        }
        let tokenInput = input;
        let tokenReduced = true;
        while (tokenReduced) {
            tokenReduced = false;
            const candidates = DifferenceMinimizer.tokenCandidates(tokenInput)
                .filter((candidate) => candidate.length < tokenInput.length);
            if (candidates.length === 0) {
                break;
            }
            interesting = yield* ensure(candidates);
            const accepted = candidates.find((candidate) => (
                candidate.length < tokenInput.length && interesting(candidate)
            ));
            if (accepted !== undefined) {
                tokenInput = accepted;
                tokenReduced = true;
            }
        }
        let characters = [...tokenInput];
        let partition = 2;
        while (characters.length >= 2) {
            const size = Math.ceil(characters.length / partition);
            const chunks: string[][] = [];
            for (let index = 0; index < characters.length; index += size) {
                chunks.push(characters.slice(index, index + size));
            }
            const chunkCandidates = chunks.map((chunk) => chunk.join(''));
            const complementCandidates = chunks.map((_, index) => (
                chunks.filter((__, chunkIndex) => chunkIndex !== index).flat().join('')
            ));
            interesting = yield* ensure([...chunkCandidates, ...complementCandidates]);
            const chunk = chunkCandidates.find((candidate) => interesting(candidate));
            if (chunk !== undefined) {
                characters = [...chunk];
                partition = 2;
                continue;
            }
            const complement = complementCandidates.find((candidate) => interesting(candidate));
            if (complement !== undefined) {
                characters = [...complement];
                partition = Math.max(partition - 1, 2);
                continue;
            }
            if (partition >= characters.length) {
                break;
            }
            partition = Math.min(characters.length, partition * 2);
        }
        let minimized = characters.join('');
        let index = 0;
        while (index < minimized.length) {
            const candidates: string[] = [];
            for (let position = index; position < minimized.length; position += 1) {
                candidates.push(`${minimized.slice(0, position)}${minimized.slice(position + 1)}`);
            }
            interesting = yield* ensure(candidates);
            const accepted = candidates.find((candidate) => interesting(candidate));
            if (accepted === undefined) {
                break;
            }
            minimized = accepted;
            index = 0;
        }
        if (!interesting(minimized)) {
            throw new Error('The minimized input does not reproduce the target difference');
        }
        if (minimized.length > input.length) {
            throw new Error('The minimized input is longer than the original input');
        }
        return { input: minimized, tokenInput, tests };
    }

    /**
     * Returns deterministic candidates that remove whole modifiers or scriptlet arguments.
     *
     * @param input Candidate rule.
     *
     * @returns Shorter token-removal candidates.
     */
    public static tokenCandidates(input: string): string[] {
        const candidates = new Set<string>();
        const dollar = DifferenceMinimizer.findTopLevel(input, '$');
        if (dollar !== -1) {
            const modifiers = DifferenceMinimizer.splitTokens(input, dollar + 1, input.length);
            if (modifiers.length > 0) {
                candidates.add(input.slice(0, dollar));
                DifferenceMinimizer.addIntervalCandidates(input, modifiers, candidates, dollar);
            }
        }
        const scriptletStart = input.indexOf('scriptlet(');
        if (scriptletStart !== -1 && input.endsWith(')')) {
            const argumentsStart = scriptletStart + 'scriptlet('.length;
            const args = DifferenceMinimizer.splitTokens(input, argumentsStart, input.length - 1);
            DifferenceMinimizer.addIntervalCandidates(input, args, candidates);
        }
        return [...candidates]
            .filter((candidate) => candidate.length < input.length)
            .sort((a, b) => a.length - b.length || TextOrder.compare(a, b));
    }

    /**
     * Adds candidates for every contiguous token interval.
     *
     * @param input Original input.
     * @param tokens Token spans.
     * @param candidates Destination set.
     * @param prefixStart Optional modifier dollar to remove with the first interval.
     */
    private static addIntervalCandidates(
        input: string,
        tokens: TokenSpan[],
        candidates: Set<string>,
        prefixStart?: number,
    ): void {
        for (let first = 0; first < tokens.length; first += 1) {
            for (let last = first; last < tokens.length; last += 1) {
                let start = first === 0 ? tokens[first].start : tokens[first - 1].end;
                if (first === 0 && last + 1 === tokens.length && prefixStart !== undefined) {
                    start = prefixStart;
                }
                const end = first === 0 && last + 1 < tokens.length
                    ? tokens[last + 1].start
                    : tokens[last].end;
                candidates.add(`${input.slice(0, start)}${input.slice(end)}`);
            }
        }
    }

    /**
     * Splits a region on unescaped top-level commas.
     *
     * @param input Original input.
     * @param start Region start.
     * @param end Region end.
     *
     * @returns Trimmed token spans.
     */
    private static splitTokens(input: string, start: number, end: number): TokenSpan[] {
        const boundaries: TokenSpan[] = [];
        let tokenStart = start;
        let quote = '';
        let escaped = false;
        let depth = 0;
        for (let index = start; index <= end; index += 1) {
            const character = input[index];
            if (index === end) {
                const span = DifferenceMinimizer.trimSpan(input, tokenStart, index);
                if (span) {
                    boundaries.push(span);
                }
                break;
            }
            if (escaped) {
                escaped = false;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                continue;
            }
            if (quote) {
                if (character === quote) {
                    quote = '';
                }
                continue;
            }
            if (character === '\'' || character === '"' || character === '`') {
                quote = character;
                continue;
            }
            if (character === '(' || character === '[' || character === '{') {
                depth += 1;
            } else if (character === ')' || character === ']' || character === '}') {
                depth = Math.max(0, depth - 1);
            } else if (character === ',' && depth === 0) {
                const span = DifferenceMinimizer.trimSpan(input, tokenStart, index);
                if (span) {
                    boundaries.push(span);
                }
                tokenStart = index + 1;
            }
        }
        return boundaries;
    }

    /**
     * Finds an unescaped top-level character outside quotes.
     *
     * @param input Original input.
     * @param target Target character.
     *
     * @returns Character offset or minus one.
     */
    private static findTopLevel(input: string, target: string): number {
        let quote = '';
        let escaped = false;
        let depth = 0;
        for (let index = 0; index < input.length; index += 1) {
            const character = input[index];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                continue;
            }
            if (quote) {
                if (character === quote) {
                    quote = '';
                }
                continue;
            }
            if (character === '\'' || character === '"' || character === '`') {
                quote = character;
                continue;
            }
            if (character === target && depth === 0) {
                return index;
            }
            if (character === '(' || character === '[' || character === '{') {
                depth += 1;
            } else if (character === ')' || character === ']' || character === '}') {
                depth = Math.max(0, depth - 1);
            }
        }
        return -1;
    }

    /**
     * Trims whitespace from a source span.
     *
     * @param input Original input.
     * @param start Span start.
     * @param end Span end.
     *
     * @returns Trimmed span or null for an empty token.
     */
    private static trimSpan(input: string, start: number, end: number): TokenSpan | null {
        let trimmedStart = start;
        let trimmedEnd = end;
        while (trimmedStart < trimmedEnd && /\s/.test(input[trimmedStart])) {
            trimmedStart += 1;
        }
        while (trimmedEnd > trimmedStart && /\s/.test(input[trimmedEnd - 1])) {
            trimmedEnd -= 1;
        }
        return trimmedStart === trimmedEnd ? null : { start: trimmedStart, end: trimmedEnd };
    }
}
