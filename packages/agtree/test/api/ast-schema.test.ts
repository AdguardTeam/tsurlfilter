import { describe, expect, it } from 'vitest';

import { FieldKind } from '../../src/ast/schema';
import { AstSchema, SCHEMA } from '../invariants/ast-schema';

import { ContractEntry } from './contract-entries';
import { ContractModel, type SchemaField } from './contract-model';

/**
 * Sorts the sets of a field, whose order has no meaning.
 *
 * @param field Description of a field.
 *
 * @returns The description with sorted sets.
 */
function normalize(field: SchemaField): SchemaField {
    const sort = (values: readonly string[] | undefined): string[] | undefined => values && [...values].sort();
    return {
        ...field,
        values: sort(field.values),
        types: sort(field.types),
        rawKinds: sort(field.rawKinds),
    };
}

describe('AST schema', () => {
    const nodeTypes = ContractModel.load().getNodeTypes();

    it('has the node types of the contract', () => {
        const values = [...ContractModel.load().getValueSet(ContractEntry.Root, 'NodeType')];

        expect(values.every(([name, value]) => name === value)).toBe(true);
        expect(Object.keys(SCHEMA)).toEqual(values.map(([name]) => name));
        expect([...nodeTypes.keys()].sort()).toEqual(Object.keys(SCHEMA).sort());
    });

    it.each(Object.keys(SCHEMA))('%s equals the interface of the contract', (type) => {
        const contract = nodeTypes.get(type)!;
        const { fields, isRule } = SCHEMA[type];

        expect(isRule).toBe(contract.isRule);
        expect(Object.keys(fields)).toEqual(Object.keys(contract.fields));
        for (const [name, field] of Object.entries(fields)) {
            expect(normalize(field), name).toEqual(normalize(contract.fields[name]));
        }
    });

    it('allows an empty location only for lists, texts and damaged CSS', () => {
        const types = Object.keys(SCHEMA).filter((type) => SCHEMA[type].canBeEmpty);

        expect(types.sort()).toEqual([
            'CssBlock',
            'CssDeclarationList',
            'CssInvalid',
            'CssStylesheet',
            'DomainList',
            'EmptyRule',
            'FilterList',
            'ModifierList',
            'NetworkPattern',
            'Parameter',
            'ParameterList',
            'Raw',
            'Value',
        ]);
    });

    it('gives every kind of Raw the name of a node type', () => {
        const kinds = SCHEMA.Raw.fields.kind.values ?? [];

        expect(kinds.filter((kind) => !Object.hasOwn(SCHEMA, kind))).toEqual([]);
    });

    it('starts the name of every CSS node type with Css', () => {
        const reachable = new Set<string>();
        const visit = (type: string): void => {
            if (!reachable.has(type)) {
                reachable.add(type);
                Object.values(SCHEMA[type].fields).flatMap(({ types = [] }) => types).forEach(visit);
            }
        };
        visit('CssStylesheet');
        visit('CssSelectorList');
        visit('CssDeclarationList');

        expect([...reachable].filter((type) => !type.startsWith('Css'))).toEqual(['Value']);
    });
});

/**
 * Describes a node type in a small contract.
 *
 * @param field Declaration of its only field, named `field`.
 *
 * @returns Description of the field.
 */
function describeField(field: string): SchemaField {
    return ContractModel.compile(`
        export interface Value { type: 'Value'; ${field} }
        export interface Other { type: 'Other' }
        export type AnyNode = Value | Other;
    `).getNodeTypes().get('Value')!.fields.field;
}

describe('fields of the contract', () => {
    it.each([
        ['field: string | null;', { kind: FieldKind.String, nullable: true }],
        ['field: Value;', { kind: FieldKind.Node, types: ['Value'] }],
    ])('describes `%s`', (field, expected) => {
        expect(describeField(field)).toEqual(expected);
    });

    it.each([
        'field: string | number;',
        "field: 'a' | 1;",
        'field: 1;',
        'field: null;',
        'field: string | undefined;',
        'field: true;',
        'field: Value | string;',
        'field: { a: string };',
        'field?: string;',
    ])('cannot describe `%s`', (field) => {
        expect(() => describeField(field)).toThrow(/^Value\.field\b/);
    });
});

/**
 * Error of a rule that exceeded a limit.
 */
const LIMIT_ERROR = {
    code: 'LimitExceeded', message: '', start: 0, end: 1, limit: 'maxModifiers', max: 1, actual: 2,
};

describe('check of single nodes', () => {
    const value = { type: 'Value', value: 'a' };

    it.each([
        ['a value', value],
        ['a value with a location', { ...value, start: 1, end: 2 }],
        ['a place of an operator', {
            type: 'Modifier',
            name: value,
            exception: false,
            value,
            place: {
                offset: 2, order: 0, spaceBefore: false, spaceAfter: true,
            },
        }],
        ['an empty location of a value', { ...value, start: 1, end: 1 }],
        ['`raws` on a rule', {
            type: 'EmptyRule', category: 'Empty', syntax: 'Common', raws: { text: '', nl: null },
        }],
        ['an error', {
            type: 'CssInvalid',
            value: 'a',
            error: {
                code: 'MissingName', message: '', start: 0, end: 1,
            },
        }],
        ['a syntax error of a rule', {
            type: 'InvalidRule',
            category: 'Invalid',
            syntax: 'Common',
            raw: '',
            error: {
                code: 'MissingName', message: '', start: 0, end: 1,
            },
        }],
        ['an exceeded limit of a rule', {
            type: 'InvalidRule', category: 'Invalid', syntax: 'Common', raw: '', error: LIMIT_ERROR,
        }],
        ['a missing part', { type: 'Hint', name: value, params: null }],
        ['an unparsed pattern', {
            type: 'NetworkRule',
            category: 'Network',
            syntax: 'Common',
            exception: false,
            isRegexPattern: false,
            pattern: { type: 'Raw', kind: 'NetworkPattern', value: 'a' },
            modifiers: null,
        }],
    ])('accepts %s', (_, node) => {
        expect(AstSchema.checkNode(node)).toEqual([]);
    });

    it.each([
        ['an unknown type', { type: 'Unknown' }],
        ['a name of Object.prototype', { type: 'toString' }],
        ['another order of the keys', { value: 'a', type: 'Value' }],
        ['a missing key', { type: 'Hint', name: value }],
        ['an additional key', { ...value, kind: 'Regex' }],
        ['`raws` on a part of a rule', { ...value, raws: { text: 'a', nl: null } }],
        ['null in a field that needs a node', { type: 'Hint', name: null, params: null }],
        ['another node type', { type: 'Hint', name: { type: 'Raw', kind: 'AppList', value: 'a' }, params: null }],
        ['another kind of Raw', {
            type: 'ElementHidingRuleBody',
            selectorList: { type: 'Raw', kind: 'CssDeclarationList', value: 'a' },
        }],
        ['another text', { type: 'DomainList', separator: ';', children: [] }],
        ['a place without its spaces', {
            type: 'Modifier', name: value, exception: false, value, place: { offset: 2 },
        }],
        ['a place with a number for a space', {
            type: 'Modifier',
            name: value,
            exception: false,
            value,
            place: {
                offset: 2, order: 0, spaceBefore: 0, spaceAfter: true,
            },
        }],
        ['an error without its range', { type: 'CssInvalid', value: 'a', error: { code: 'MissingName', message: '' } }],
        ['an exceeded limit in a CSS node', {
            type: 'CssInvalid',
            value: 'a',
            error: {
                code: 'LimitExceeded', message: '', start: 0, end: 1,
            },
        }],
        ['an exceeded limit without its values', {
            type: 'InvalidRule',
            category: 'Invalid',
            syntax: 'Common',
            raw: '',
            error: {
                code: 'LimitExceeded', message: '', start: 0, end: 1,
            },
        }],
        ['a syntax error with the values of a limit', {
            type: 'InvalidRule',
            category: 'Invalid',
            syntax: 'Common',
            raw: '',
            error: { ...LIMIT_ERROR, code: 'MissingName' },
        }],
        ['a number for a text', { type: 'Value', value: 1 }],
        ['a text for a flag', {
            type: 'Modifier', name: value, exception: 'false', value: null, place: null,
        }],
        ['an object for a list', { type: 'ParameterList', children: {} }],
        ['null in a list', { type: 'ParameterList', children: [null] }],
        ['a hole in a list', { type: 'ParameterList', children: new Array(1) }],
        ['an empty location of a modifier', {
            type: 'Modifier', name: value, exception: false, value: null, place: null, start: 1, end: 1,
        }],
    ])('rejects %s', (_, node) => {
        expect(AstSchema.checkNode(node)).toHaveLength(1);
    });
});
