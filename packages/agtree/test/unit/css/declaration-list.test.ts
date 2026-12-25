import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { type CssDeclaration, NodeType } from '../../../src/nodes';
import { getRange } from '../../helpers/node-utils';
import { parseDeclarationFragment } from '../../helpers/parse';

/**
 * Expected declaration as property, value, and the `!important` flag.
 */
type ExpectedDeclaration = [property: string, value: string, important?: boolean];

/**
 * Checks the declarations of a list and the source range of every node.
 *
 * @param input Declaration list source.
 * @param expected Expected declarations.
 */
const expectDeclarations = (input: string, expected: ExpectedDeclaration[]): void => {
    expect(parseDeclarationFragment(input)).toEqual({
        type: NodeType.CssDeclarationList,
        children: expected.map(([property, value, important = false]) => ({
            type: NodeType.CssDeclaration,
            property: { type: NodeType.Value, value: property },
            value: { type: NodeType.Value, value },
            important,
        })),
        trailingSemicolon: expected.length > 0 && /;[;\s]*$/.test(input),
    });

    const located = parseDeclarationFragment(input, true);
    expect([located.start, located.end]).toEqual([0, input.length]);
    expect(located.children.map(({ property, value }) => [
        input.slice(property.start, property.end),
        input.slice(value.start, value.end),
    ])).toEqual(expected.map(([property, value]) => [property, value]));
};

describe('declaration list parsing', () => {
    describe('declarations', () => {
        test.each<[string, ExpectedDeclaration[]]>([
            ['display: none', [['display', 'none']]],
            ['display: none; padding: 10px', [['display', 'none'], ['padding', '10px']]],
            ['display: none; padding: 10px; margin: 0', [['display', 'none'], ['padding', '10px'], ['margin', '0']]],
            ['display:none', [['display', 'none']]],
            ['color: red; background: blue; font-size: 12px; margin: 0; padding: 5px', [
                ['color', 'red'],
                ['background', 'blue'],
                ['font-size', '12px'],
                ['margin', '0'],
                ['padding', '5px'],
            ]],
            ['--my-var: red', [['--my-var', 'red']]],
            ['--spacing: 10px; --color: blue', [['--spacing', '10px'], ['--color', 'blue']]],
            ['-webkit-transform: rotate(45deg)', [['-webkit-transform', 'rotate(45deg)']]],
        ])('parses %s', (input, expected) => {
            expectDeclarations(input, expected);
        });
    });

    describe('!important', () => {
        test.each<[string, ExpectedDeclaration[]]>([
            ['display: none !important', [['display', 'none', true]]],
            ['display: none ! important', [['display', 'none', true]]],
            ['display: none !IMPORTANT', [['display', 'none', true]]],
            ['display: none !ImPoRtAnT', [['display', 'none', true]]],
            ['display: none; padding: 10px !important', [['display', 'none'], ['padding', '10px', true]]],
            ['display: none; color: red !important', [['display', 'none'], ['color', 'red', true]]],
            ['display: none !important; padding: 10px', [['display', 'none', true], ['padding', '10px']]],
            [
                'display: none !important; padding: 10px !important',
                [['display', 'none', true], ['padding', '10px', true]],
            ],
            ['content: !test', [['content', '!test']]],
        ])('separates the flag from the value in %s', (input, expected) => {
            expectDeclarations(input, expected);
        });
    });

    describe('whitespace and semicolons', () => {
        test.each<[string, ExpectedDeclaration[]]>([
            ['  display : none  ', [['display', 'none']]],
            ['  display  :  none  ', [['display', 'none']]],
            ['display: none  ;  padding: 10px', [['display', 'none'], ['padding', '10px']]],
            ['display: none;', [['display', 'none']]],
            ['display: none;;', [['display', 'none']]],
            [';display: none', [['display', 'none']]],
            [';;display: none;;', [['display', 'none']]],
            ['; ; display: none ; ; padding: 10px ; ;', [['display', 'none'], ['padding', '10px']]],
            ['display: none;padding: 10px', [['display', 'none'], ['padding', '10px']]],
        ])('ignores the separators around declarations: "%s"', (input, expected) => {
            expectDeclarations(input, expected);
        });

        test.each(['', '   ', ';;;', '  ;  ;  '])('returns no declarations for "%s"', (input) => {
            expectDeclarations(input, []);
        });
    });

    describe('values', () => {
        test.each<[string, ExpectedDeclaration[]]>([
            ['background: url(foo.png)', [['background', 'url(foo.png)']]],
            ['background: url(data:text/css;base64,abc)', [['background', 'url(data:text/css;base64,abc)']]],
            ['background: url(foo.png); color: red', [['background', 'url(foo.png)'], ['color', 'red']]],
            ['transform: translate(10px, 20px)', [['transform', 'translate(10px, 20px)']]],
            ['grid: [row1] 100px [row2] auto', [['grid', '[row1] 100px [row2] auto']]],
            ['background: url(a;b); color: rgb(1, 2, 3); display: none', [
                ['background', 'url(a;b)'],
                ['color', 'rgb(1, 2, 3)'],
                ['display', 'none'],
            ]],
            ['background: url(a(b;c)d); color: red', [['background', 'url(a(b;c)d)'], ['color', 'red']]],
            ['background: url(foo.png) no-repeat center', [['background', 'url(foo.png) no-repeat center']]],
            ['background: url(foo.png) no-repeat', [['background', 'url(foo.png) no-repeat']]],
            ['font: bold 12px/1.5 Arial, sans-serif', [['font', 'bold 12px/1.5 Arial, sans-serif']]],
            ['background: url(a/*b); color: red', [['background', 'url(a/*b)'], ['color', 'red']]],
            ["content: 'hello world'", [['content', "'hello world'"]]],
            ['border: 1px solid #ccc', [['border', '1px solid #ccc']]],
            ['margin: 10px 20px 30px 40px', [['margin', '10px 20px 30px 40px']]],
            [
                'background: linear-gradient(to right, red, blue)',
                [['background', 'linear-gradient(to right, red, blue)']],
            ],
            ['background: url(https://example.com)', [['background', 'url(https://example.com)']]],
            ["grid-template: 'a a' 1fr / 100px", [['grid-template', "'a a' 1fr / 100px"]]],
        ])('keeps the complete value in %s', (input, expected) => {
            expectDeclarations(input, expected);
        });
    });

    describe('declaration ranges', () => {
        test.each<[string, string[]]>([
            ['display: none', ['display: none']],
            ['display: none; padding: 10px', ['display: none', 'padding: 10px']],
            ['display: none !important', ['display: none !important']],
            ['display: none; color: red !important', ['display: none', 'color: red !important']],
        ])('cover the property, value, and flag in %s', (input, sources) => {
            const { children } = parseDeclarationFragment(input, true);
            const range = ({ start, end }: Pick<CssDeclaration, 'start' | 'end'>) => ({ start, end });

            expect(children.map(range)).toEqual(sources.map((source) => getRange(input, source, 1)));
            children.forEach((declaration) => {
                expect(range(declaration.property)).toEqual(getRange(input, declaration.property.value, 1));
                expect(range(declaration.value)).toEqual(getRange(input, declaration.value.value, 1));
            });
        });

        test('are omitted when locations are disabled', () => {
            const list = parseDeclarationFragment('display: none', false);

            [list, list.children[0], list.children[0].property, list.children[0].value].forEach((node) => {
                expect(node).not.toHaveProperty('start');
                expect(node).not.toHaveProperty('end');
            });
        });
    });

    describe('syntax errors', () => {
        test.each<[string, string, string, number, number]>([
            ['a missing colon', 'display', 'Expected ":" after property name', 0, 7],
            ['a missing property', ': none', 'Expected a CSS property name', 0, 1],
            ['an at-rule', '@media screen', 'Expected a CSS property name', 0, 1],
            ['a number as a property', '123: value', 'Expected a CSS property name', 0, 3],
            [
                'a missing property after a declaration',
                'display: none; : value',
                'Expected a CSS property name',
                15,
                16,
            ],
            [
                'an at-rule after a declaration',
                'display: none; @import url(foo)',
                'Expected a CSS property name',
                15,
                16,
            ],
            [
                'an unmatched closing parenthesis',
                'color: red)',
                'Unmatched closing bracket in declaration value',
                10,
                11,
            ],
            [
                'an unmatched closing square bracket',
                'background: ]',
                'Unmatched closing bracket in declaration value',
                12,
                13,
            ],
            ['an unclosed parenthesis', 'background: url(foo', 'Unclosed bracket in declaration value', 12, 19],
            ['an unclosed square bracket', 'grid: [row1 100px', 'Unclosed bracket in declaration value', 6, 17],
            [
                'an unclosed parenthesis in the last declaration',
                'color: red; background: url(foo',
                'Unclosed bracket in declaration value',
                24,
                31,
            ],
        ])('rejects %s: "%s"', (_, input, message, start, end) => {
            expect(() => parseDeclarationFragment(input)).toThrow(AdblockSyntaxError);
            expect(() => parseDeclarationFragment(input)).toThrow(expect.objectContaining({ message, start, end }));
        });
    });
});
