import {
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { SelectorListGenerator } from '../../../src/generator/cosmetic/selector/selector-list-generator';
import { type PseudoClassSelector, type SelectorList } from '../../../src/nodes';
import { SelectorListParser } from '../../../src/parser/cosmetic/selector/selector-list-parser';
import { NodeExpectContext, type NodeExpectFn } from '../../helpers/node-utils';

describe('CssSelectorListParser', () => {
    describe('CssSelectorListParser.parse - valid cases', () => {
        test.each<{ actual: string; expected: NodeExpectFn<SelectorList> }>([
            // universal type selector only
            {
                actual: '*',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: '*',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // tag name only
            {
                actual: 'div',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // tag name only - with hyphen
            {
                actual: 'my-tag',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'my-tag',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // tag name only - with underscore
            {
                actual: 'my_tag',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'my_tag',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // id only
            {
                actual: '#id',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'IdSelector',
                            value: 'id',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // id only - with hyphen
            {
                actual: '#my-id',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'IdSelector',
                            value: 'my-id',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // id only - with underscore
            {
                actual: '#my_id',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'IdSelector',
                            value: 'my_id',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // id only - start with hyphen
            {
                actual: '#-myid',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'IdSelector',
                            value: '-myid',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // class name only
            {
                actual: '.class',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'ClassSelector',
                            value: 'class',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // class name only - with hyphen
            {
                actual: '.my-class',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'ClassSelector',
                            value: 'my-class',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // class name only - with underscore
            {
                actual: '.my_class',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'ClassSelector',
                            value: 'my_class',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // class name only - start with hyphen
            {
                actual: '.-myclass',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'ClassSelector',
                            value: '-myclass',
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only
            {
                actual: '[attr="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - no value
            {
                actual: '[attr]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - unquoted value
            {
                actual: '[attr=value]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - single quoted value
            {
                actual: "[attr='value']",
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - with flag
            {
                actual: '[attr="value" i]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            flag: {
                                type: 'Value',
                                value: 'i',
                                ...context.getRangeFor('i'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - with flag and without space
            {
                actual: '[attr="value"i]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            flag: {
                                type: 'Value',
                                value: 'i',
                                ...context.getRangeFor('i'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - with flag and unquoted value
            {
                actual: '[attr=value i]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            flag: {
                                type: 'Value',
                                value: 'i',
                                ...context.getRangeFor('i'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - with flag and single quoted value
            {
                actual: "[attr='value' i]",
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            flag: {
                                type: 'Value',
                                value: 'i',
                                ...context.getRangeFor('i'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - ~= operator
            {
                actual: '[attr~="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '~=',
                                ...context.getRangeFor('~='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - ^= operator
            {
                actual: '[attr^="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '^=',
                                ...context.getRangeFor('^='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - $= operator
            {
                actual: '[attr$="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '$=',
                                ...context.getRangeFor('$='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - *= operator
            {
                actual: '[attr*="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '*=',
                                ...context.getRangeFor('*='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - |= operator
            {
                actual: '[attr|="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '|=',
                                ...context.getRangeFor('|='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - name with hyphens
            {
                actual: '[data-test-value="x"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'data-test-value',
                                ...context.getRangeFor('data-test-value'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'x',
                                ...context.getRangeFor('x'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - name with underscore
            {
                actual: '[data_test_value="x"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'data_test_value',
                                ...context.getRangeFor('data_test_value'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'x',
                                ...context.getRangeFor('x'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - name starting with hyphen
            {
                actual: '[-data="x"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: '-data',
                                ...context.getRangeFor('-data'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'x',
                                ...context.getRangeFor('x'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - empty value
            {
                actual: '[attr=""]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: '',
                                start: 7,
                                end: 7,
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // attribute only - multiple attributes
            {
                actual: '[attr1="value1"][attr2^="value2"][attr3]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr1',
                                ...context.getRangeFor('attr1'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value1',
                                ...context.getRangeFor('value1'),
                            },
                            ...context.getRangeFor('[attr1="value1"]'),
                        }, {
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr2',
                                ...context.getRangeFor('attr2'),
                            },
                            operator: {
                                type: 'Value',
                                value: '^=',
                                ...context.getRangeFor('^='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value2',
                                ...context.getRangeFor('value2'),
                            },
                            ...context.getRangeFor('[attr2^="value2"]'),
                        }, {
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr3',
                                ...context.getRangeFor('attr3'),
                            },
                            ...context.getRangeFor('[attr3]'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only
            {
                actual: ':pseudo(arg)',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo',
                                ...context.getRangeFor('pseudo'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'arg',
                                ...context.getRangeFor('arg'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - without argument
            {
                actual: ':pseudo()',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo',
                                ...context.getRangeFor('pseudo'),
                            },
                            argument: {
                                type: 'Value',
                                value: '',
                                start: 8,
                                end: 8,
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - non function
            {
                actual: ':pseudo',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo',
                                ...context.getRangeFor('pseudo'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - name with hyphens
            {
                actual: ':pseudo-class-name(arg)',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo-class-name',
                                ...context.getRangeFor('pseudo-class-name'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'arg',
                                ...context.getRangeFor('arg'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - name with underscore
            {
                actual: ':pseudo_class_name(arg)',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo_class_name',
                                ...context.getRangeFor('pseudo_class_name'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'arg',
                                ...context.getRangeFor('arg'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - name starting with hyphen
            {
                actual: ':-pseudo(arg)',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: '-pseudo',
                                ...context.getRangeFor('-pseudo'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'arg',
                                ...context.getRangeFor('arg'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - multiple pseudo-classes
            {
                actual: ':pseudo1(arg):pseudo2():pseudo3',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo1',
                                ...context.getRangeFor('pseudo1'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'arg',
                                ...context.getRangeFor('arg'),
                            },
                            ...context.getRangeFor(':pseudo1(arg)'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo2',
                                ...context.getRangeFor('pseudo2'),
                            },
                            argument: {
                                type: 'Value',
                                value: '',
                                start: 22,
                                end: 22,
                            },
                            ...context.getRangeFor(':pseudo2()'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo3',
                                ...context.getRangeFor('pseudo3'),
                            },
                            ...context.getRangeFor(':pseudo3'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class only - native pseudo-classes with nested selector
            {
                actual: ':not(div, span.class)',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'div, span.class',
                                ...context.getRangeFor('div, span.class'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class with nested attribute selector - :not([class])
            {
                actual: 'div:not([class])',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not'),
                            },
                            argument: {
                                type: 'Value',
                                value: '[class]',
                                ...context.getRangeFor('[class]'),
                            },
                            ...context.getRangeFor(':not([class])'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class with nested attribute selector - multiple :not() with attributes
            {
                actual: 'a:not([href]):not([id])',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'a',
                            ...context.getRangeFor('a'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not'),
                            },
                            argument: {
                                type: 'Value',
                                value: '[href]',
                                ...context.getRangeFor('[href]'),
                            },
                            ...context.getRangeFor(':not([href])'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not', 2),
                            },
                            argument: {
                                type: 'Value',
                                value: '[id]',
                                ...context.getRangeFor('[id]'),
                            },
                            ...context.getRangeFor(':not([id])'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class with nested attribute selector - :has([data-value="test"])
            {
                actual: 'span:has([data-value="test"])',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'has',
                                ...context.getRangeFor('has'),
                            },
                            argument: {
                                type: 'Value',
                                value: '[data-value="test"]',
                                ...context.getRangeFor('[data-value="test"]'),
                            },
                            ...context.getRangeFor(':has([data-value="test"])'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class with nested attribute selector - :is([type="text"])
            {
                actual: 'p:is([type="text"])',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'p',
                            ...context.getRangeFor('p'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'is',
                                ...context.getRangeFor('is'),
                            },
                            argument: {
                                type: 'Value',
                                value: '[type="text"]',
                                ...context.getRangeFor('[type="text"]'),
                            },
                            ...context.getRangeFor(':is([type="text"])'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class with nested attribute selector - exact reported selector body
            {
                actual: 'iframe[name]:not([class]):not([id]):not([src])[style="display:none"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'iframe',
                            ...context.getRangeFor('iframe'),
                        }, {
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'name',
                                ...context.getRangeFor('name'),
                            },
                            ...context.getRangeFor('[name]'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not'),
                            },
                            argument: {
                                type: 'Value',
                                value: '[class]',
                                ...context.getRangeFor('[class]'),
                            },
                            ...context.getRangeFor(':not([class])'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not', 2),
                            },
                            argument: {
                                type: 'Value',
                                value: '[id]',
                                ...context.getRangeFor('[id]'),
                            },
                            ...context.getRangeFor(':not([id])'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not', 3),
                            },
                            argument: {
                                type: 'Value',
                                value: '[src]',
                                ...context.getRangeFor('[src]'),
                            },
                            ...context.getRangeFor(':not([src])'),
                        }, {
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'style',
                                ...context.getRangeFor('style'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'display:none',
                                ...context.getRangeFor('display:none'),
                            },
                            ...context.getRangeFor('[style="display:none"]'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // pseudo-class with nested attribute selector - nested brackets in attribute value
            {
                actual: 'div:not([attr="value with [brackets]"])',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'not',
                                ...context.getRangeFor('not'),
                            },
                            argument: {
                                type: 'Value',
                                value: '[attr="value with [brackets]"]',
                                ...context.getRangeFor('[attr="value with [brackets]"]'),
                            },
                            ...context.getRangeFor(':not([attr="value with [brackets]"])'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // combined selector
            {
                actual: 'div#id.class[attr~="value" i]:pseudo(arg)',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'IdSelector',
                            value: 'id',
                            ...context.getRangeFor('#id'),
                        }, {
                            type: 'ClassSelector',
                            value: 'class',
                            ...context.getRangeFor('.class'),
                        }, {
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '~=',
                                ...context.getRangeFor('~='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            flag: {
                                type: 'Value',
                                value: 'i',
                                ...context.getRangeFor('i', 3),
                            },
                            ...context.getRangeFor('[attr~="value" i]'),
                        }, {
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo',
                                ...context.getRangeFor('pseudo'),
                            },
                            argument: {
                                type: 'Value',
                                value: 'arg',
                                ...context.getRangeFor('arg'),
                            },
                            ...context.getRangeFor(':pseudo(arg)'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // combinator - descendant
            {
                actual: 'div span',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: ' ',
                            ...context.getRangeFor(' '),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // combinator - child
            {
                actual: 'div > span',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '>',
                            ...context.getRangeFor('>'),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // combinator - next sibling
            {
                actual: 'div + span',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '+',
                            ...context.getRangeFor('+'),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // combinator - sibling
            {
                actual: 'div ~ span',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '~',
                            ...context.getRangeFor('~'),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // combinator - mixed
            {
                actual: 'div > span + a ~ h1',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '>',
                            ...context.getRangeFor('>'),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '+',
                            ...context.getRangeFor('+'),
                        }, {
                            type: 'TypeSelector',
                            value: 'a',
                            ...context.getRangeFor('a', 2),
                        }, {
                            type: 'SelectorCombinator',
                            value: '~',
                            ...context.getRangeFor('~'),
                        }, {
                            type: 'TypeSelector',
                            value: 'h1',
                            ...context.getRangeFor('h1'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // multiple complex selectors
            {
                actual: 'div, span[attr="value"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }],
                        ...context.getRangeFor('div'),
                    }, {
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }, {
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getRangeFor('[attr="value"]'),
                        }],
                        ...context.getRangeFor('span[attr="value"]'),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // multiple selector lists with combinators
            {
                actual: 'div > span, .class + #id',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '>',
                            ...context.getRangeFor('>'),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }],
                        ...context.getRangeFor('div > span'),
                    }, {
                        type: 'ComplexSelector',
                        children: [{
                            type: 'ClassSelector',
                            value: 'class',
                            ...context.getRangeFor('.class'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '+',
                            ...context.getRangeFor('+'),
                        }, {
                            type: 'IdSelector',
                            value: 'id',
                            ...context.getRangeFor('#id'),
                        }],
                        ...context.getRangeFor('.class + #id'),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - leading and trailing whitespace
            {
                actual: '   div   ',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }],
                        ...context.getRangeFor('div'),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - spaces around combinators
            {
                actual: 'div   >    span',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'TypeSelector',
                            value: 'div',
                            ...context.getRangeFor('div'),
                        }, {
                            type: 'SelectorCombinator',
                            value: '>',
                            ...context.getRangeFor('>'),
                        }, {
                            type: 'TypeSelector',
                            value: 'span',
                            ...context.getRangeFor('span'),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - spaces around attribute operator
            {
                actual: '[  attr   =   "value"  ]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - spaces around attribute operator and unquoted value
            {
                actual: '[  attr   =   value  ]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value',
                                ...context.getRangeFor('value'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - spaces in pseudo-class function argument are kept as-is
            // (the argument is the raw text between the parentheses, no trimming)
            {
                actual: ':pseudo(  arg with spaces  )',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'PseudoClassSelector',
                            name: {
                                type: 'Value',
                                value: 'pseudo',
                                ...context.getRangeFor('pseudo'),
                            },
                            argument: {
                                type: 'Value',
                                value: '  arg with spaces  ',
                                ...context.getRangeFor('  arg with spaces  '),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - quote escape - double quotes
            {
                actual: '[attr="value with \\"escaped\\" quotes"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value with "escaped" quotes',
                                ...context.getRangeFor('value with \\"escaped\\" quotes'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - quote escape - single quotes
            {
                actual: "[attr='value with \\'escaped\\' quotes']",
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: "value with 'escaped' quotes",
                                ...context.getRangeFor("value with \\'escaped\\' quotes"),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - quote escape - single quotes in double quotes (no escape needed)
            {
                actual: '[attr="value with \'escaped\' quotes"]',
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: "value with 'escaped' quotes",
                                ...context.getRangeFor("value with 'escaped' quotes"),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },

            // edge case - quote escape - double quotes in single quotes (no escape needed)
            {
                actual: "[attr='value with \"escaped\" quotes']",
                expected: (context) => ({
                    type: 'SelectorList',
                    children: [{
                        type: 'ComplexSelector',
                        children: [{
                            type: 'AttributeSelector',
                            name: {
                                type: 'Value',
                                value: 'attr',
                                ...context.getRangeFor('attr'),
                            },
                            operator: {
                                type: 'Value',
                                value: '=',
                                ...context.getRangeFor('='),
                            },
                            value: {
                                type: 'Value',
                                value: 'value with "escaped" quotes',
                                ...context.getRangeFor('value with "escaped" quotes'),
                            },
                            ...context.getFullRange(),
                        }],
                        ...context.getFullRange(),
                    }],
                    ...context.getFullRange(),
                }),
            },
        ])("should parse '$actual'", ({ actual, expected: expectedFn }) => {
            expect(SelectorListParser.parse(actual)).toEqual(
                expectedFn(new NodeExpectContext(actual)),
            );
        });
    });

    describe('CssSelectorListParser.parse - extended CSS pseudo-classes after each other', () => {
        test.each([
            {
                // a regexp in the following pseudo-class must not extend the
                // argument of the previous one
                actual: 'div:contains(foo):matches-css(color: /red/)',
                expected: [
                    { name: 'contains', argument: 'foo' },
                    { name: 'matches-css', argument: 'color: /red/' },
                ],
            },
            {
                // the same for a chain of matches-css pseudo-classes
                actual: String.raw`body > div[class]:empty:matches-css(position: fixed):matches-css(z-index: /\d+/)`,
                expected: [
                    { name: 'empty', argument: undefined },
                    { name: 'matches-css', argument: 'position: fixed' },
                    { name: 'matches-css', argument: String.raw`z-index: /\d+/` },
                ],
            },
            {
                // a nested pseudo-class stays inside the outer argument, and the
                // following pseudo-class stays outside it
                actual: 'div:has(> a:contains(ad)):matches-css(display: /block/)',
                expected: [
                    { name: 'has', argument: '> a:contains(ad)' },
                    { name: 'matches-css', argument: 'display: /block/' },
                ],
            },
            {
                // a right parenthesis inside a quoted value does not close the argument
                actual: 'div:matches-css(a: "x)y", b: /c/)',
                expected: [
                    { name: 'matches-css', argument: 'a: "x)y", b: /c/' },
                ],
            },
            {
                // a right parenthesis inside a quoted value does not close the
                // argument, and the following pseudo-class stays outside it
                actual: 'div:contains(Ready: "a)b"):contains(/two/)',
                expected: [
                    { name: 'contains', argument: 'Ready: "a)b"' },
                    { name: 'contains', argument: '/two/' },
                ],
            },
            {
                // a quoted value may end with a colon, a comma or an equals sign,
                // which also start a quoted value
                actual: 'div:matches-css(a: "x):", b: "z)=")',
                expected: [
                    { name: 'matches-css', argument: 'a: "x):", b: "z)="' },
                ],
            },
            {
                // the same when the quoted value ends with a colon and a following
                // pseudo-class contains a quote
                actual: 'div:matches-css(a: "x):"):contains("y")',
                expected: [
                    { name: 'matches-css', argument: 'a: "x):"' },
                    { name: 'contains', argument: '"y"' },
                ],
            },
            {
                // an apostrophe in plain text does not open a quoted value
                actual: "div:contains(it's):matches-css(color: /red/)",
                expected: [
                    { name: 'contains', argument: "it's" },
                    { name: 'matches-css', argument: 'color: /red/' },
                ],
            },
            {
                // a quoted value that continues with more tokens keeps the whole
                // argument, so the parenthesis inside the quotes does not close it
                actual: 'div:matches-css(font-family: "a)b" serif, color: /c/)',
                expected: [
                    { name: 'matches-css', argument: 'font-family: "a)b" serif, color: /c/' },
                ],
            },
            {
                // a right parenthesis inside a quoted value does not close the argument
                // when an important token follows it
                actual: 'div:matches-css(content: "a) !important")',
                expected: [
                    { name: 'matches-css', argument: 'content: "a) !important"' },
                ],
            },
            {
                // an unclosed quote must not pair with a quote inside a regexp
                // literal of the following pseudo-class
                actual: "div:contains(foo:'bar):matches-css(a: /[']/)",
                expected: [
                    { name: 'contains', argument: "foo:'bar" },
                    { name: 'matches-css', argument: "a: /[']/" },
                ],
            },
            {
                // the same when the regexp is the whole argument of the following
                // pseudo-class
                actual: "div:contains(foo:'bar):has-text(/[']/)",
                expected: [
                    { name: 'contains', argument: "foo:'bar" },
                    { name: 'has-text', argument: "/[']/" },
                ],
            },
            {
                // an unclosed quote must not extend the argument into a following
                // pseudo-class function whose argument contains a quote
                actual: "div:contains(foo:'bar):has-text(x ' ')",
                expected: [
                    { name: 'contains', argument: "foo:'bar" },
                    { name: 'has-text', argument: "x ' '" },
                ],
            },
            {
                // an unclosed quote in plain text must not pair with an apostrophe
                // in the following pseudo-class
                actual: "div:contains(foo:'bar):contains(it's)",
                expected: [
                    { name: 'contains', argument: "foo:'bar" },
                    { name: 'contains', argument: "it's" },
                ],
            },
        ])("should parse '$actual' as separate pseudo-classes", ({ actual, expected }) => {
            const selectorList = SelectorListParser.parse(actual);

            const pseudoClasses = selectorList.children[0].children
                .filter((child): child is PseudoClassSelector => child.type === 'PseudoClassSelector')
                .map((pseudoClass) => ({
                    name: pseudoClass.name.value,
                    argument: pseudoClass.argument?.value,
                }));

            expect(pseudoClasses).toEqual(expected);
            expect(SelectorListGenerator.generate(selectorList)).toBe(actual);
        });
    });

    describe('CssSelectorListParser.parse - unclosed quotes in extended CSS arguments', () => {
        test.each([
            {
                // an unclosed quote must not pair with the opening quote of an
                // attribute selector in the following selector
                actual: "div:contains(blockId: 'R-A), div[class*=' ']",
                expected: [{ name: 'contains', argument: "blockId: 'R-A" }],
            },
            {
                // an unclosed quote inside a regexp literal must not pair with a
                // quote inside the following pseudo-class even when its value starts
                // with a space
                actual: 'div:contains(/a:"b/), span:contains(" c")',
                expected: [{ name: 'contains', argument: '/a:"b/' }],
            },
            {
                // the same for a quote inside a nested pseudo-class
                actual: "div:has(> script:contains(blockId: 'R-A)) + div[class*=' ']",
                expected: [{ name: 'has', argument: "> script:contains(blockId: 'R-A)" }],
            },
            {
                // an unclosed quote in plain text must not pair with an apostrophe
                // in the following selector
                actual: "div:contains(a:'b), div:contains(it's)",
                expected: [{ name: 'contains', argument: "a:'b" }],
            },
            {
                // an unclosed quote must not pair with an attribute value that
                // has an attribute flag
                actual: "div:contains(blockId: 'R-A), div[class*='ad' i]",
                expected: [{ name: 'contains', argument: "blockId: 'R-A" }],
            },
            {
                // an unclosed quote must not pair with a quoted value of the
                // following selector that starts with whitespace
                actual: "div:contains(foo:'bar), div:contains(x ' ')",
                expected: [{ name: 'contains', argument: "foo:'bar" }],
            },
            {
                // an unclosed quote must not pair with an adjacent pair of quotes
                // in the following selector
                actual: "div:contains(foo:'bar), div:contains(a'')",
                expected: [{ name: 'contains', argument: "foo:'bar" }],
            },
        ])("should parse '$actual' without swallowing the following selector", ({ actual, expected }) => {
            const selectorList = SelectorListParser.parse(actual);

            const pseudoClasses = selectorList.children[0].children
                .filter((child): child is PseudoClassSelector => child.type === 'PseudoClassSelector')
                .map((pseudoClass) => ({
                    name: pseudoClass.name.value,
                    argument: pseudoClass.argument?.value,
                }));

            expect(pseudoClasses).toEqual(expected);
        });
    });

    describe('CssSelectorListParser.parse - invalid cases', () => {
        test.each<{ actual: string; expected: NodeExpectFn<AdblockSyntaxError> }>([
            // empty input
            {
                actual: '',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected a token, but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // empty input with whitespace
            {
                actual: '   ',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected a token, but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // two tag names
            {
                actual: 'div[attr="value"]span',
                expected: (context) => (new AdblockSyntaxError(
                    'Type selector is already set for the compound selector',
                    ...context.toTuple(context.getRangeFor('span')),
                )),
            },

            // tag name after attribute
            {
                actual: '[attr="value"]div',
                expected: (context) => (new AdblockSyntaxError(
                    'Type selector must be first in the compound selector',
                    ...context.toTuple(context.getRangeFor('div')),
                )),
            },

            // invalid attribute name - name as string
            {
                actual: '["attr"="value"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<ident-token>', but got '<string-token>'",
                    ...context.toTuple(context.getRangeFor('"attr"')),
                )),
            },

            // invalid attribute name - starts with digit
            {
                actual: '[1attr="value"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<ident-token>', but got '<dimension-token>'",
                    ...context.toTuple(context.getRangeFor('1attr')),
                )),
            },

            // invalid attribute name - contains invalid character
            {
                actual: '[at@tr="value"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<delim-token>', but got '<at-keyword-token>'",
                    ...context.toTuple(context.getRangeFor('@tr')),
                )),
            },

            // invalid attribute name - empty
            {
                actual: '[]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<ident-token>', but got '<]-token>'",
                    ...context.toTuple(context.getRangeFor(']')),
                )),
            },

            // invalid attribute value - missing closing quote
            {
                actual: '[attr="value]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<]-token>', but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid attribute - missing closing bracket
            {
                actual: '[attr="value"',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<]-token>', but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid attribute - missing operator
            {
                actual: '[attr "value"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<delim-token>', but got '<string-token>'",
                    ...context.toTuple(context.getRangeFor('"value"')),
                )),
            },

            // invalid attribute - invalid operator
            {
                actual: '[attr!="value"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Invalid attribute selector operator '!'",
                    ...context.toTuple(context.getRangeFor('!')),
                )),
            },

            // invalid attribute - invalid operator (not equal sign)
            {
                actual: '[attr~!"value"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<delim-token>' with value '=', but got '!'",
                    ...context.toTuple(context.getRangeFor('!')),
                )),
            },

            // invalid attribute - missing value
            {
                actual: '[attr=]',
                expected: (context) => (new AdblockSyntaxError(
                    // eslint-disable-next-line max-len
                    "Expected '<ident-token>' or '<string-token>' as attribute selector value, but got '<]-token>' with value ']'",
                    ...context.toTuple(context.getRangeFor(']')),
                )),
            },

            // invalid attribute - invalid flag
            {
                actual: '[attr="value" "i"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<ident-token>', but got '<string-token>'",
                    ...context.toTuple(context.getRangeFor('"i"')),
                )),
            },

            // invalid pseudo-class name - empty
            {
                actual: ':',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected a token, but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid pseudo-class name - as string
            {
                actual: ':"pseudo"',
                expected: (context) => (new AdblockSyntaxError(
                    // eslint-disable-next-line max-len
                    "Expected '<ident-token>' or '<function-token>' as pseudo-class selector name, but got '<string-token>' with value '\"pseudo\"'",
                    ...context.toTuple(context.getRangeFor('"pseudo"')),
                )),
            },

            // invalid pseudo-class function - missing closing parenthesis (without argument)
            {
                actual: ':pseudo(',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<)-token>', but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid pseudo-class function - missing closing parenthesis (with argument)
            {
                actual: ':pseudo(arg',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<)-token>', but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid class name
            {
                actual: '."class"',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<ident-token>', but got '<string-token>'",
                    ...context.toTuple(context.getRangeFor('"class"')),
                )),
            },

            // invalid combinator - empty before
            {
                actual: '>div',
                expected: (context) => (new AdblockSyntaxError(
                    "Unexpected token '<delim-token>' with value '>'",
                    ...context.toTuple(context.getRangeFor('>')),
                )),
            },

            // invalid combinator - empty after
            {
                actual: 'div+',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected a token, but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid combinator - two in a row
            {
                actual: 'div > + span',
                expected: (context) => (new AdblockSyntaxError(
                    "Unexpected token '<delim-token>' with value '+'",
                    ...context.toTuple(context.getRangeFor('+')),
                )),
            },

            // invalid combinator - unknown symbol
            {
                actual: 'div $ span',
                expected: (context) => (new AdblockSyntaxError(
                    "Unexpected token '<delim-token>' with value '$'",
                    ...context.toTuple(context.getRangeFor('$')),
                )),
            },

            // invalid comma separator - empty before
            {
                actual: ',div',
                expected: (context) => (new AdblockSyntaxError(
                    "Unexpected token '<comma-token>' with value ','",
                    ...context.toTuple(context.getRangeFor(',')),
                )),
            },

            // invalid comma separator - empty after
            {
                actual: 'div,',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected a token, but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid comma separator - two in a row
            {
                actual: 'div, ,span',
                expected: (context) => (new AdblockSyntaxError(
                    "Unexpected token '<comma-token>' with value ','",
                    ...context.toTuple(context.getRangeFor(',', 2)),
                )),
            },

            // invalid selector - media query-like input
            {
                actual: '@media screen and (max-width: 600px)',
                expected: (context) => (new AdblockSyntaxError(
                    "Unexpected token '<at-keyword-token>' with value '@media'",
                    ...context.toTuple(context.getRangeFor('@media')),
                )),
            },

            // invalid attribute - unescaped double quote in attribute value (error thrown in tokenizer)
            {
                actual: '[attr="value with " quotes"]',
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<]-token>', but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },

            // invalid attribute - unescaped single quote in attribute value (error thrown in tokenizer)
            {
                actual: "[attr='value with ' quotes']",
                expected: (context) => (new AdblockSyntaxError(
                    "Expected '<]-token>', but got 'end of input'",
                    context.getFullRange().end - 1,
                    context.getFullRange().end,
                )),
            },
        ])("should throw on input: '$actual'", ({ actual, expected: expectedFn }) => {
            const fn = vi.fn(() => SelectorListParser.parse(actual));

            // parse should throw
            expect(fn).toThrow();

            const expected = expectedFn(new NodeExpectContext(actual));

            // check the thrown error
            const error = fn.mock.results[0].value;
            expect(error).toBeInstanceOf(AdblockSyntaxError);
            expect(error).toHaveProperty('message', expected.message);
            expect(error).toHaveProperty('start', expected.start);
            expect(error).toHaveProperty('end', expected.end);
        });
    });

    describe('HtmlFilteringBodyGenerator.generate', () => {
        test.each<{ actual: string; expected: string }>([
            {
                actual: '*',
                expected: '*',
            },
            {
                actual: 'div',
                expected: 'div',
            },
            {
                actual: 'my-tag',
                expected: 'my-tag',
            },
            {
                actual: 'my_tag',
                expected: 'my_tag',
            },
            {
                actual: '#id',
                expected: '#id',
            },
            {
                actual: '#my-id',
                expected: '#my-id',
            },
            {
                actual: '#my_id',
                expected: '#my_id',
            },
            {
                actual: '#-myid',
                expected: '#-myid',
            },
            {
                actual: '.class',
                expected: '.class',
            },
            {
                actual: '.my-class',
                expected: '.my-class',
            },
            {
                actual: '.my_class',
                expected: '.my_class',
            },
            {
                actual: '.-myclass',
                expected: '.-myclass',
            },
            {
                actual: '[attr="value"]',
                expected: '[attr="value"]',
            },
            {
                actual: '[attr]',
                expected: '[attr]',
            },
            {
                actual: '[attr=value]',
                expected: '[attr="value"]',
            },
            {
                actual: "[attr='value']",
                expected: '[attr="value"]',
            },
            {
                actual: '[attr="value" i]',
                expected: '[attr="value" i]',
            },
            {
                actual: '[attr="value"i]',
                expected: '[attr="value" i]',
            },
            {
                actual: '[attr=value i]',
                expected: '[attr="value" i]',
            },
            {
                actual: "[attr='value' i]",
                expected: '[attr="value" i]',
            },
            {
                actual: '[attr~="value"]',
                expected: '[attr~="value"]',
            },
            {
                actual: '[attr^="value"]',
                expected: '[attr^="value"]',
            },
            {
                actual: '[attr$="value"]',
                expected: '[attr$="value"]',
            },
            {
                actual: '[attr*="value"]',
                expected: '[attr*="value"]',
            },
            {
                actual: '[attr|="value"]',
                expected: '[attr|="value"]',
            },
            {
                actual: '[data-test-value="x"]',
                expected: '[data-test-value="x"]',
            },
            {
                actual: '[data_test_value="x"]',
                expected: '[data_test_value="x"]',
            },
            {
                actual: '[-data="x"]',
                expected: '[-data="x"]',
            },
            {
                actual: '[attr=""]',
                expected: '[attr=""]',
            },
            {
                actual: '[attr1="value1"][attr2^="value2"][attr3]',
                expected: '[attr1="value1"][attr2^="value2"][attr3]',
            },
            {
                actual: ':pseudo(arg)',
                expected: ':pseudo(arg)',
            },
            {
                actual: ':pseudo()',
                expected: ':pseudo()',
            },
            {
                actual: ':pseudo',
                expected: ':pseudo',
            },
            {
                actual: ':pseudo-class-name(arg)',
                expected: ':pseudo-class-name(arg)',
            },
            {
                actual: ':pseudo_class_name(arg)',
                expected: ':pseudo_class_name(arg)',
            },
            {
                actual: ':-pseudo(arg)',
                expected: ':-pseudo(arg)',
            },
            {
                actual: ':pseudo1(arg):pseudo2():pseudo3',
                expected: ':pseudo1(arg):pseudo2():pseudo3',
            },
            {
                actual: ':not(div, span.class)',
                expected: ':not(div, span.class)',
            },
            {
                actual: 'div:not([class])',
                expected: 'div:not([class])',
            },
            {
                actual: 'a:not([href]):not([id])',
                expected: 'a:not([href]):not([id])',
            },
            {
                actual: 'span:has([data-value="test"])',
                expected: 'span:has([data-value="test"])',
            },
            {
                actual: 'p:is([type="text"])',
                expected: 'p:is([type="text"])',
            },
            {
                actual: 'iframe[name]:not([class]):not([id]):not([src])[style="display:none"]',
                expected: 'iframe[name]:not([class]):not([id]):not([src])[style="display:none"]',
            },
            {
                actual: 'div:not([attr="value with [brackets]"])',
                expected: 'div:not([attr="value with [brackets]"])',
            },
            {
                actual: 'div#id.class[attr~="value" i]:pseudo(arg)',
                expected: 'div#id.class[attr~="value" i]:pseudo(arg)',
            },
            {
                actual: 'div span',
                expected: 'div span',
            },
            {
                actual: 'div > span',
                expected: 'div > span',
            },
            {
                actual: 'div + span',
                expected: 'div + span',
            },
            {
                actual: 'div ~ span',
                expected: 'div ~ span',
            },
            {
                actual: 'div > span + a ~ h1',
                expected: 'div > span + a ~ h1',
            },
            {
                actual: 'div, span[attr="value"]',
                expected: 'div, span[attr="value"]',
            },
            {
                actual: 'div > span, .class + #id',
                expected: 'div > span, .class + #id',
            },
            {
                actual: '   div   ',
                expected: 'div',
            },
            {
                actual: 'div   >    span',
                expected: 'div > span',
            },
            {
                actual: '[  attr   =   "value"  ]',
                expected: '[attr="value"]',
            },
            {
                actual: '[  attr   =   value  ]',
                expected: '[attr="value"]',
            },
            // spaces in a pseudo-class function argument are preserved as-is
            {
                actual: ':pseudo(  arg with spaces  )',
                expected: ':pseudo(  arg with spaces  )',
            },
            {
                actual: '[attr="value with \\"escaped\\" quotes"]',
                expected: '[attr="value with \\"escaped\\" quotes"]',
            },
            {
                actual: "[attr='value with \\'escaped\\' quotes']",
                expected: '[attr="value with \'escaped\' quotes"]',
            },
            {
                actual: '[attr="value with \'escaped\' quotes"]',
                expected: '[attr="value with \'escaped\' quotes"]',
            },
            {
                actual: "[attr='value with \"escaped\" quotes']",
                expected: '[attr="value with \\"escaped\\" quotes"]',
            },
        ])("should generate '$expected' from '$actual'", ({ actual, expected }) => {
            const ruleNode = SelectorListParser.parse(actual);

            if (ruleNode === null) {
                throw new Error(`Failed to parse '${actual}' as cosmetic rule`);
            }

            expect(SelectorListGenerator.generate(ruleNode)).toBe(expected);
        });
    });
});
