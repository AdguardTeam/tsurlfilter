import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { SelectorListCapacityError } from '../../../src/errors/selector-list-capacity-error';
import {
    CHILD_FIELD_0,
    CHILD_FIELD_7,
    ChildKind,
    COMBINATOR_CHILD,
    COMBINATOR_DESCENDANT,
    COMBINATOR_NEXT_SIBLING,
    COMBINATOR_SUBSEQUENT_SIBLING,
    DEFAULT_MAX_CHILDREN,
    DEFAULT_MAX_COMPLEX,
    NO_VALUE,
    SelectorListParser,
} from '../../../src/structural/css/selector-list';
import {
    isSelectorListCapacityError,
    SELECTOR_LIST_MAX_COMPLEX_MESSAGE,
} from '../../../src/structural/css/selector-list/selector-list';
import { createTokenizedContext } from '../../helpers/tokenized-context';

/**
 * Parses a selector list and returns its data buffer.
 *
 * @param source Selector list source.
 * @param maxComplex Complex selector capacity.
 * @param maxChildren Child record capacity.
 *
 * @returns Data buffer.
 */
const parse = (
    source: string,
    maxComplex = DEFAULT_MAX_COMPLEX,
    maxChildren = DEFAULT_MAX_CHILDREN,
): Int32Array => {
    const ctx = createTokenizedContext(source);
    SelectorListParser.parse(ctx, 0, ctx.tokenCount, 0, maxComplex, maxChildren);
    return ctx.data;
};

/**
 * Reads the eight value fields of a child record.
 *
 * @param data Data buffer.
 * @param index Global child index.
 *
 * @returns Field values.
 */
const readFields = (data: Int32Array, index: number): number[] => {
    const base = SelectorListParser.childBase(0, DEFAULT_MAX_COMPLEX, index);
    return Array.from(data.slice(base + CHILD_FIELD_0, base + CHILD_FIELD_7 + 1));
};

/**
 * Pads used fields with the marker of an absent value.
 *
 * @param used Leading field values.
 *
 * @returns All eight field values.
 */
const padFields = (...used: number[]): number[] => [...used, ...new Array(8 - used.length).fill(NO_VALUE)];

describe('selector list records', () => {
    test.each<[string, ChildKind, number[]]>([
        ['div', ChildKind.TypeSelector, padFields(0, 3)],
        ['#my-id', ChildKind.IdSelector, padFields(1, 6)],
        ['#id', ChildKind.IdSelector, padFields(1, 3)],
        ['.class', ChildKind.ClassSelector, padFields(1, 6)],
        [':hover', ChildKind.PseudoClassSelector, padFields(1, 6)],
        [':nth-child(2n+1)', ChildKind.PseudoClassSelector, padFields(1, 10, 11, 15)],
        // An empty argument has equal bounds and is not marked as absent.
        [':contains()', ChildKind.PseudoClassSelector, padFields(1, 9, 10, 10)],
        ['[attr]', ChildKind.AttributeSelector, padFields(1, 5)],
        ['[attr~="val"]', ChildKind.AttributeSelector, padFields(1, 5, 5, 7, 8, 11)],
        ['[attr="value" i]', ChildKind.AttributeSelector, padFields(1, 5, 5, 6, 7, 12, 14, 15)],
    ])('store the value offsets of %s and mark the absent ones', (source, kind, fields) => {
        const data = parse(source);

        expect(SelectorListParser.childKind(data, 0, DEFAULT_MAX_COMPLEX, 0)).toBe(kind);
        expect(readFields(data, 0)).toEqual(fields);
    });

    test('store a code for every combinator', () => {
        const data = parse('.a > .b + .c ~ .d .e');

        expect(SelectorListParser.childCountInComplex(data, 0, 0)).toBe(9);
        expect([1, 3, 5, 7].map((index) => [
            SelectorListParser.childKind(data, 0, DEFAULT_MAX_COMPLEX, index),
            readFields(data, index)[0],
        ])).toEqual([
            [ChildKind.SelectorCombinator, COMBINATOR_CHILD],
            [ChildKind.SelectorCombinator, COMBINATOR_NEXT_SIBLING],
            [ChildKind.SelectorCombinator, COMBINATOR_SUBSEQUENT_SIBLING],
            [ChildKind.SelectorCombinator, COMBINATOR_DESCENDANT],
        ]);
    });

    test('index children continuously across complex selectors', () => {
        const data = parse('div span, .foo, :hover');
        const indexes = [0, 1, 2];

        expect(SelectorListParser.complexCount(data, 0)).toBe(3);
        expect(indexes.map((index) => SelectorListParser.childCountInComplex(data, 0, index))).toEqual([3, 1, 1]);
        expect(indexes.map((index) => SelectorListParser.childStartIndex(data, 0, index))).toEqual([0, 3, 4]);
    });

    test('store the source range of every complex selector', () => {
        const data = parse('div, span');

        expect([0, 1].map((index) => [
            SelectorListParser.complexSourceStart(data, 0, index),
            SelectorListParser.complexSourceEnd(data, 0, index),
        ])).toEqual([[0, 3], [5, 9]]);
    });
});

describe('selector list capacity', () => {
    test('has defaults for direct parser calls', () => {
        const ctx = createTokenizedContext('div, span');
        SelectorListParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(SelectorListParser.complexCount(ctx.data, 0)).toBe(2);
        expect(SelectorListParser.childKind(ctx.data, 0, DEFAULT_MAX_COMPLEX, 1)).toBe(ChildKind.TypeSelector);
    });

    test('accepts as many complex selectors as the capacity', () => {
        expect(() => parse('div', 1)).not.toThrow();
    });

    test('reports one complex selector over the capacity with a typed syntax error', () => {
        expect(() => parse('div, span', 1)).toThrow(SelectorListCapacityError);
        expect(() => parse('div, span', 1)).toThrow(AdblockSyntaxError);
        expect(() => parse('div, span', 1)).toThrow(SELECTOR_LIST_MAX_COMPLEX_MESSAGE);
    });

    test('does not write the complex selector that exceeds the capacity', () => {
        const source = 'div, span';
        const ctx = createTokenizedContext(source);
        expect(() => SelectorListParser.parse(ctx, 0, ctx.tokenCount, 0, 1)).toThrow(SelectorListCapacityError);

        // The first child record follows the only complex selector record, so
        // a second complex selector record would overwrite it.
        expect(SelectorListParser.childKind(ctx.data, 0, 1, 0)).toBe(ChildKind.TypeSelector);
        const base = SelectorListParser.childBase(0, 1, 0);
        expect(Array.from(ctx.data.slice(base + CHILD_FIELD_0, base + CHILD_FIELD_0 + 2))).toEqual([0, 3]);
    });

    test('reports a child record over the capacity with the typed error', () => {
        expect(() => parse('div span', DEFAULT_MAX_COMPLEX, 1)).toThrow(SelectorListCapacityError);
    });

    test('is classified by the error type, not by the message', () => {
        expect(isSelectorListCapacityError(
            new AdblockSyntaxError(SELECTOR_LIST_MAX_COMPLEX_MESSAGE, 0, 1),
        )).toBe(false);
        expect(isSelectorListCapacityError(
            new SelectorListCapacityError(SELECTOR_LIST_MAX_COMPLEX_MESSAGE, 0, 1),
        )).toBe(true);
    });
});
