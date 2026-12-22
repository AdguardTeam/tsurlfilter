import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { LogicalExpressionGenerator } from '../../../src/generator/misc/logical-expression-generator';
import { RuleGenerator } from '../../../src/generator/rule-generator';
import { type AnyExpressionNode, NodeType, OperatorValue } from '../../../src/nodes';
import { createAstParser, parseLogicalComponent } from '../../helpers/parse';

/**
 * Creates a located variable node.
 *
 * @param name Variable name.
 * @param start Start offset.
 *
 * @returns Expected node.
 */
const variable = (name: string, start: number): AnyExpressionNode => ({
    type: NodeType.Variable,
    name,
    start,
    end: start + name.length,
});

/**
 * Creates a located negation. It ends where its operand ends.
 *
 * @param start Offset of the operator.
 * @param left Operand.
 *
 * @returns Expected node.
 */
const not = (start: number, left: AnyExpressionNode): AnyExpressionNode => ({
    type: NodeType.Operator,
    operator: OperatorValue.Not,
    left,
    start,
    end: left.end,
});

/**
 * Creates a located binary operator. It spans both operands.
 *
 * @param operator Binary operator.
 * @param left Left operand.
 * @param right Right operand.
 *
 * @returns Expected node.
 */
const binary = (
    operator: OperatorValue,
    left: AnyExpressionNode,
    right: AnyExpressionNode,
): AnyExpressionNode => ({
    type: NodeType.Operator,
    operator,
    left,
    right,
    start: left.start,
    end: right.end,
});

const and = binary.bind(null, OperatorValue.And);
const or = binary.bind(null, OperatorValue.Or);

/**
 * Creates a located parenthesis node. Its range excludes the parentheses.
 *
 * @param expression Inner expression.
 *
 * @returns Expected node.
 */
const group = (expression: AnyExpressionNode): AnyExpressionNode => ({
    type: NodeType.Parenthesis,
    expression,
    start: expression.start,
    end: expression.end,
});

/**
 * Removes the locations from an expected tree.
 *
 * @param node Located tree.
 *
 * @returns Copy without locations.
 */
const withoutLocations = (node: AnyExpressionNode): unknown => JSON.parse(
    JSON.stringify(node, (key, value) => (key === 'start' || key === 'end' ? undefined : value)),
);

const COMPLEX_EXPRESSION = '(adguard && !adguard_ext_safari)'
    + ' && (adguard_ext_android || (adguard_ext_chromium && (!adguard_ext_firefox)))';

describe('logical expression parsing', () => {
    describe('expression tree', () => {
        test.each<[string, AnyExpressionNode]>([
            // Variables
            ['a', variable('a', 0)],
            ['adguard', variable('adguard', 0)],
            ['adguard_ext_safari', variable('adguard_ext_safari', 0)],
            ['adguard-ext-safari', variable('adguard-ext-safari', 0)],
            // Negation
            ['!a', not(0, variable('a', 1))],
            ['!!a', not(0, not(1, variable('a', 2)))],
            ['!adguard', not(0, variable('adguard', 1))],
            ['! adguard', not(0, variable('adguard', 2))],
            ['!(!a)', not(0, group(not(2, variable('a', 3))))],
            // Binary operators
            ['adguard && adguard_ext_safari', and(variable('adguard', 0), variable('adguard_ext_safari', 11))],
            ['adguard || adguard_ext_safari', or(variable('adguard', 0), variable('adguard_ext_safari', 11))],
            ['a||b', or(variable('a', 0), variable('b', 3))],
            ['a || b', or(variable('a', 0), variable('b', 5))],
            ['_a && b', and(variable('_a', 0), variable('b', 6))],
            // Parentheses
            ['(a)', group(variable('a', 1))],
            ['(adguard)', group(variable('adguard', 1))],
            ['(a||b)', group(or(variable('a', 1), variable('b', 4)))],
            ['(adguard_ext_android_cb || adguard_ext_safari)', group(or(
                variable('adguard_ext_android_cb', 1),
                variable('adguard_ext_safari', 27),
            ))],
            ['((a) && (!(b)))', group(and(
                group(variable('a', 2)),
                group(not(9, group(variable('b', 11)))),
            ))],
            // Precedence: NOT binds tighter than AND, and AND tighter than OR
            ['a || b && c', or(variable('a', 0), and(variable('b', 5), variable('c', 10)))],
            ['a && b || c', or(and(variable('a', 0), variable('b', 5)), variable('c', 10))],
            ['!a && b', and(not(0, variable('a', 1)), variable('b', 6))],
            // Combinations
            ['(adguard_ext_android_cb || adguard_ext_safari) && !adguard_ext_chromium', and(
                group(or(variable('adguard_ext_android_cb', 1), variable('adguard_ext_safari', 27))),
                not(50, variable('adguard_ext_chromium', 51)),
            )],
            [COMPLEX_EXPRESSION, and(
                group(and(variable('adguard', 1), not(12, variable('adguard_ext_safari', 13)))),
                group(or(
                    variable('adguard_ext_android', 37),
                    group(and(
                        variable('adguard_ext_chromium', 61),
                        group(not(86, variable('adguard_ext_firefox', 87))),
                    )),
                )),
            )],
        ])('parses %s', (input, expected) => {
            expect(parseLogicalComponent(input, true)).toEqual(expected);
            expect(parseLogicalComponent(input, false)).toEqual(withoutLocations(expected));
        });
    });

    describe('syntax errors', () => {
        const MISSING_PARENTHESIS = 'Missing closing parenthesis in logical expression';
        const UNEXPECTED_TOKEN = 'Unexpected token in logical expression';
        const UNEXPECTED_END = 'Unexpected end of logical expression';

        test.each<[string, string, number, number]>([
            // Unbalanced parentheses
            ['(adguard', MISSING_PARENTHESIS, 8, 9],
            ['(a', MISSING_PARENTHESIS, 2, 3],
            ['((a)', MISSING_PARENTHESIS, 4, 5],
            ['(a||b&&c', MISSING_PARENTHESIS, 8, 9],
            ['a)', UNEXPECTED_TOKEN, 1, 2],
            ['(a))', UNEXPECTED_TOKEN, 3, 4],
            // Operators without a left operand
            ['||', UNEXPECTED_TOKEN, 0, 1],
            ['&&', UNEXPECTED_TOKEN, 0, 1],
            ['||&&', UNEXPECTED_TOKEN, 0, 1],
            ['|| &&', UNEXPECTED_TOKEN, 0, 1],
            ['&&||', UNEXPECTED_TOKEN, 0, 1],
            ['&& ||', UNEXPECTED_TOKEN, 0, 1],
            // Operators without a right operand
            ['a||', UNEXPECTED_END, 3, 3],
            ['a&&', UNEXPECTED_END, 3, 3],
            ['a ||', UNEXPECTED_END, 4, 4],
            ['a &&', UNEXPECTED_END, 4, 4],
            ['a||b&&', UNEXPECTED_END, 6, 6],
            ['a|||b', UNEXPECTED_TOKEN, 3, 4],
            ['a&&&b', UNEXPECTED_TOKEN, 3, 4],
            ['a||&&b', UNEXPECTED_TOKEN, 3, 4],
            // Characters that are not valid in a variable name
            ['adguard : other', UNEXPECTED_TOKEN, 8, 9],
            ['1a && b', UNEXPECTED_TOKEN, 0, 1],
            ['á', UNEXPECTED_TOKEN, 0, 1],
            ['aaa || bb$b', UNEXPECTED_TOKEN, 9, 10],
        ])('rejects %s', (input, message, start, end) => {
            expect(() => parseLogicalComponent(input)).toThrow(AdblockSyntaxError);
            expect(() => parseLogicalComponent(input)).toThrow(expect.objectContaining({ message, start, end }));
        });

        test('has no tree for an empty expression', () => {
            expect(() => parseLogicalComponent('')).toThrow('Empty logical expression');
        });

        test('rejects an expression with more nodes than the limit', () => {
            // 17 variables and 16 operators make 33 nodes; the limit is 32.
            const input = Array.from({ length: 17 }, (_, index) => String.fromCharCode(97 + index)).join(' || ');

            expect(() => parseLogicalComponent(input)).toThrow(AdblockSyntaxError);
            expect(() => parseLogicalComponent(input)).toThrow(/maximum number of nodes/);
        });
    });

    describe('nesting depth in !#if', () => {
        const parser = createAstParser();

        test.each<[string, string]>([
            ['parentheses', `${'('.repeat(5_000)}a${')'.repeat(5_000)}`],
            ['negations', `${'!'.repeat(5_000)}a`],
        ])('reports too many nested %s as a syntax error, not a stack overflow', (_, expression) => {
            expect(() => parser.parse(`!#if ${expression}`)).toThrow(AdblockSyntaxError);
            expect(() => parser.parse(`!#if ${expression}`)).toThrow('nested deeper than');
        });

        test('accepts a reasonable depth', () => {
            const expression = `${'('.repeat(8)}(adguard && !windows)${')'.repeat(8)}`;

            expect(() => parser.parse(`!#if ${expression}`)).not.toThrow();
        });
    });
});

describe('logical expression generation', () => {
    test.each([
        'a',
        '!a',
        '!!a',
        '!(!a)',
        'a || b',
        'a || !b',
        'a || !(b)',
        'a || (!b)',
        'a && b',
        '(a)',
        '(a || b)',
        '((a) || b)',
        '((((a))) || b)',
        '((a) || ((b)))',
        '((a) || (!(b)))',
        '(a && b)',
        '((a) && b)',
        '((((a))) && b)',
        '((a) && ((b)))',
        '((a) && (!(b)))',
        '((a) || (!(b))) && c',
        '((!!a) || (!(b))) && ((!!(!!c)))',
        COMPLEX_EXPRESSION,
        '(((adguard)) && !adguard_ext_safari)'
        + ' && ((adguard_ext_android) || (adguard_ext_chromium && (!adguard_ext_firefox)))',
    ])('keeps %s unchanged', (input) => {
        expect(LogicalExpressionGenerator.generate(parseLogicalComponent(input))).toBe(input);
    });

    test.each<[string, string]>([
        ['a||b', 'a || b'],
        ['!a||b', '!a || b'],
        ['!(a)||b', '!(a) || b'],
        ['(!a)||b', '(!a) || b'],
        ['a&&b', 'a && b'],
        ['(a||b)', '(a || b)'],
        ['(a&&b)', '(a && b)'],
    ])('normalizes the operator spacing of %s to %s', (input, expected) => {
        expect(LogicalExpressionGenerator.generate(parseLogicalComponent(input))).toBe(expected);
    });

    test('removes the space between the marker and the name of a directive', () => {
        expect(RuleGenerator.generate(createAstParser().parse('!# if (adguard)'))).toBe('!#if (adguard)');
    });
});
