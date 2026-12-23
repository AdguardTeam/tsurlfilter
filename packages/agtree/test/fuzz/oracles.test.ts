import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CommentAstBuilder } from '../../src/ast-builder/comment/comment';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { CorpusOption } from '../corpus/options';
import { parseAst, parseStructuralSpecializedRule } from '../helpers/parse';
import { InvariantChecker, InvariantId } from '../invariants/invariants';

import { createFuzzState, evaluateFuzz, fuzzOutcome } from './oracles';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('fuzz oracle harness', () => {
    it('ignores error-range shifts caused by trimmed padding', () => {
        const result = evaluateFuzz(
            ' !#if 1',
            CorpusOption.Default,
            createFuzzState(true),
            ['prefix-space'],
        );
        expect(result.violations.filter((violation) => violation.invariant === InvariantId.Padding)).toEqual([]);
    });

    it('checks absolute domain locations against the complete rule', () => {
        for (const input of [
            '||averylongexampledomainname.com^$domain=x|~y',
            'example.com,~example.org##.ad',
        ]) {
            const result = evaluateFuzz(input, CorpusOption.Locations, createFuzzState(true), []);
            expect(result.violations.filter((violation) => violation.invariant === InvariantId.Locations)).toEqual([]);
        }
    });

    it('compares cosmetic nonbody text exactly', () => {
        const input = 'example.com, example.org#$#.ad { color: red }';
        const result = evaluateFuzz(input, CorpusOption.Bodies, createFuzzState(true), []);
        expect(result.violations.filter((violation) => violation.invariant === InvariantId.RoundTrip)).toHaveLength(1);
    });

    it('normalizes important spelling only inside the parsed body', () => {
        const input = 'example.com,example.org#$#.ad { color: red !IMPORTANT }';
        const result = evaluateFuzz(input, CorpusOption.Bodies, createFuzzState(true), []);
        expect(result.violations.filter((violation) => violation.invariant === InvariantId.RoundTrip)).toEqual([]);
    });

    it('dispatches structural data directly to the independent AST builder', () => {
        const input = '[Adblock Plus;2.0]';
        const general = fuzzOutcome(() => parseAst(input));
        const dispatcher = vi.spyOn(RuleParserPipeline.prototype, 'parseFromCurrentCtx');
        const builder = vi.spyOn(CommentAstBuilder, 'parse');
        const specialized = fuzzOutcome(() => parseStructuralSpecializedRule(input));

        expect(general.error).toBe('AdblockSyntaxError');
        expect(specialized.error).toBe(general.error);
        expect(specialized.message).toBe(general.message);
        expect(specialized.range).toEqual(general.range);
        expect(builder).toHaveBeenCalledOnce();
        expect(dispatcher).not.toHaveBeenCalled();
    });

    it('checks structural rejection errors without reaching an AST builder', () => {
        const dispatcher = vi.spyOn(RuleParserPipeline.prototype, 'parseFromCurrentCtx');
        const builder = vi.spyOn(CommentAstBuilder, 'parse');
        const input = '!#if 1';
        const result = evaluateFuzz(input, CorpusOption.Default, createFuzzState(true), []);

        expect(result.violations.filter((violation) => (
            violation.invariant === InvariantId.Specialized
            || violation.invariant === InvariantId.ErrorClass
            || violation.invariant === InvariantId.ErrorRange
        ))).toEqual([]);
        expect(InvariantChecker.checkError(result.outcome.thrown, input)).toEqual([]);
        expect(builder).not.toHaveBeenCalled();
        expect(dispatcher).not.toHaveBeenCalled();
    });

    it('compares independent AST-builder rejection with general rejection', () => {
        const input = '[Adblock Plus;2.0]';
        const result = evaluateFuzz(input, CorpusOption.Default, createFuzzState(true), []);
        expect(result.violations.filter((violation) => (
            violation.invariant === InvariantId.Specialized
            || violation.invariant === InvariantId.ErrorClass
            || violation.invariant === InvariantId.ErrorRange
        ))).toEqual([]);
    });
});
