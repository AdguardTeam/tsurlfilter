import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    CONTRACT_FILES,
    ContractEntry,
    OLD_ENTRIES,
    REMOVED_ENTRIES,
    ROOT_REEXPORTS,
    ROOT_SLICES,
} from './contract-entries';
import { ContractModel } from './contract-model';

/**
 * Entries that have a contract file.
 */
const ENTRIES = Object.keys(CONTRACT_FILES) as ContractEntry[];

/**
 * Compatibility tables of the modifiers, one file for each modifier.
 */
const MODIFIERS_DIRECTORY = fileURLToPath(new URL('../../src/compatibility-tables/modifiers', import.meta.url));

/**
 * Values of the root entry that none of its parts exports.
 */
const ROOT_ONLY_VALUES = [
    'AGTREE_BUILD_ID',
    'AGTREE_VERSION',
    'AGTreeError',
    'AdblockSyntax',
    'AdblockSyntaxError',
    'CommentMarker',
    'CommentRuleType',
    'CosmeticRuleSeparator',
    'CosmeticRuleType',
    'Dialect',
    'DomainItemKind',
    'DomainListSeparator',
    'FilterListParser',
    'LimitName',
    'NetworkRuleType',
    'NewLine',
    'NodeType',
    'OperatorValue',
    'ParserLimitError',
    'RuleKind',
    'RuleParser',
    'SyntaxErrorCode',
    'parseAppList',
    'parseCommentRule',
    'parseCosmeticRule',
    'parseDomainList',
    'parseFilterList',
    'parseLogicalExpression',
    'parseMethodList',
    'parseModifier',
    'parseModifierList',
    'parseNetworkPattern',
    'parseNetworkRule',
    'parseRule',
    'parseScriptletCall',
    'parseStealthOptionList',
];

/**
 * Finds the items that occur more than once.
 *
 * @param items Items to check.
 *
 * @returns The second and every further occurrence.
 */
function getDuplicates<T>(items: readonly T[]): T[] {
    return items.filter((item, index) => items.indexOf(item) !== index);
}

describe('contract of 6.0.0', () => {
    const model = ContractModel.load();
    const root = model.getExports(ContractEntry.Root);

    it.each(ENTRIES)('%s exports everything it declares', (entry) => {
        const hidden = model.getDeclarations(entry).filter(({ isExported }) => !isExported);

        expect(hidden).toEqual([]);
    });

    it('declares every name once', () => {
        const declarations = ENTRIES.map((entry) => model.getDeclarations(entry));
        const inFiles = declarations.map((items) => items.map(({ name, isType }) => (isType ? `type ${name}` : name)));
        // A type and a value can have the same name, but only in one file.
        const inPackage = declarations.flatMap((items) => [...new Set(items.map(({ name }) => name))]);

        expect(inFiles.flatMap(getDuplicates)).toEqual([]);
        expect(getDuplicates(inPackage)).toEqual([]);
    });

    it.each(ENTRIES)('%s describes every export', (entry) => {
        const undocumented = [...model.getExports(entry)].filter(([, { isDocumented }]) => !isDocumented);

        expect(undocumented.map(([name]) => name)).toEqual([]);
    });

    it.each(ENTRIES)('%s accepts readonly nodes wherever it takes a node', (entry) => {
        expect(model.getParametersForMutableNodes(entry)).toEqual([]);
    });

    it('returns mutable nodes for readonly ones only from the functions that copy', () => {
        const names = ENTRIES.flatMap((entry) => model.getFunctionsWithMutableResults(entry));

        expect(names).toEqual(['cloneNode', 'detachNode']);
    });

    it('assigns every value of the root entry to a place', () => {
        const values = [...root].filter(([, { isValue }]) => isValue);
        const ownValues = values.filter(([, { entry }]) => entry === ContractEntry.Root).map(([name]) => name);
        const ownNames = new Set(ownValues);
        const placed = [
            ...ROOT_ONLY_VALUES,
            ...Object.values(ROOT_SLICES).flat().filter((name) => ownNames.has(name)),
        ];

        expect([...placed].sort()).toEqual([...ownValues].sort());
    });

    it.each(Object.entries(ROOT_SLICES))('%s holds only exports of the root entry', (_, names) => {
        expect(names.filter((name) => !root.get(name)?.isValue)).toEqual([]);
        expect(names).toEqual([...names].sort());
    });

    it('exports the documented names of the other entries from the root entry', () => {
        const names = ENTRIES.filter((entry) => entry !== ContractEntry.Root).flatMap((entry) => (
            [...root]
                .filter(([, exported]) => exported.entry === entry)
                .map(([name, { isValue }]) => `${entry} ${isValue ? name : `type ${name}`}`)
        ));
        const expected = Object.entries(ROOT_REEXPORTS).flatMap(([entry, items]) => (
            items.map((item) => `${entry} ${item}`)
        ));

        expect(names.sort()).toEqual(expected.sort());
    });

    it('has only DomainItemKind in both the root entry and the cursor entry', () => {
        const shared = [...model.getExports(ContractEntry.Cursor)]
            .filter(([name]) => root.has(name))
            .map(([name, { isValue }]) => (isValue ? name : `type ${name}`));

        expect(shared).toEqual(['DomainItemKind']);
    });

    it.each([
        ['CommentRuleType', 'NodeType'],
        ['CosmeticRuleType', 'NodeType'],
        ['NetworkRuleType', 'NodeType'],
        ['Dialect', 'AdblockSyntax'],
        ['ConversionTarget', 'Dialect'],
    ])('%s has only members of %s', (part, whole) => {
        const members = model.getValueSet(ContractEntry.Root, whole);
        const other = [...model.getValueSet(ContractEntry.Root, part)]
            .filter(([name, value]) => members.get(name) !== value);

        expect(other).toEqual([]);
    });

    it.each([
        ['CommentRuleType', 'AnyCommentRule'],
        ['CosmeticRuleType', 'AnyCosmeticRule'],
        ['NetworkRuleType', 'AnyNetworkRule'],
        ['NodeType', 'AnyNode'],
    ])('%s has the types of %s', (values, union) => {
        const types = [...model.getValueSet(ContractEntry.Root, values).values()];

        expect(types.sort()).toEqual(model.getUnionTypes(union).sort());
    });

    it.each(['ModifierId', 'ProductCode'])('%s has only numbers', (name) => {
        const values = [...model.getValueSet(ContractEntry.Vocabulary, name).values()];

        expect(values.filter((value) => typeof value !== 'number')).toEqual([]);
    });

    it.each(ENTRIES)('%s gives each member of a value set its own value', (entry) => {
        const duplicates = [...model.getValueSets(entry)].flatMap(([name, members]) => (
            getDuplicates([...members.values()]).map((value) => `${name}: ${value}`)
        ));

        expect(duplicates).toEqual([]);
    });

    it('has a ModifierId for every modifier of the compatibility tables', () => {
        const { Unknown: unknown, ...ids } = Object.fromEntries(
            model.getValueSet(ContractEntry.Vocabulary, 'ModifierId'),
        );
        const names = readdirSync(MODIFIERS_DIRECTORY)
            .filter((file) => file.endsWith('.yml'))
            .map((file) => path.basename(file, '.yml').split('-'))
            .map((words) => words.map((word) => word[0].toUpperCase() + word.slice(1)).join(''));

        expect(Object.keys(ids).sort()).toEqual(names.sort());
        expect(unknown).toBe(-1);
    });

    it('describes every entry', () => {
        const entries = [...ENTRIES, ...Object.keys(ROOT_SLICES)];

        expect(entries.sort()).toEqual(Object.values(ContractEntry).sort());
    });

    it('keeps or removes every entry before 6.0.0', () => {
        const entries: string[] = Object.values(ContractEntry);

        expect(OLD_ENTRIES.filter((entry) => !entries.includes(entry))).toEqual(REMOVED_ENTRIES);
    });
});

describe('checks of the contract', () => {
    const nodes = `
        type DeepReadonly<T> = { readonly [K in keyof T]: DeepReadonly<T[K]> };
        export interface Node { type: string }
    `;

    it.each([
        ['a node', 'type Result = Node;'],
        ['a list', 'type Result = readonly Node[];'],
        ['a field', 'interface Result { value: Node }'],
        ['a field of a field', 'interface Result { value: Inner } interface Inner { value?: Node }'],
        ['a base interface', 'interface Result extends Base<string> {} interface Base<T> { value: Node; text: T }'],
        ['a type argument', 'interface Result extends Base<Node> {} interface Base<T> { value: T }'],
        ['an interface that contains itself', 'interface Result { next: Result; value: Node }'],
        ['the result of a method', 'interface Result { getOwner(): Node }'],
        ['a parameter of a function', 'interface Result { change: (node: Node) => void }'],
        ['a class', 'class Result { value: Node; }'],
        ['a method of a class', 'class Result { getOwner(): Node; }'],
        ['a tuple', 'type Result = [string, Node];'],
        ['a map', 'type Result = ReadonlyMap<string, Node>;'],
        ['an index signature', 'interface Result { [name: string]: Node }'],
        ['an indexed type', "type Result = Inner['value']; interface Inner { value: Node }"],
        ['the default of a type parameter', 'type Result = Inner; interface Inner<T = Node> { value: T }'],
    ])('finds a mutable node in %s', (_, declaration) => {
        const small = ContractModel.compile(`
            ${nodes}
            export ${declaration}
            export function read(node: DeepReadonly<Node>): Result;
            export function write(result: Result): void;
        `);

        expect(small.getFunctionsWithMutableResults(ContractEntry.Root)).toEqual(['read']);
        expect(small.getParametersForMutableNodes(ContractEntry.Root)).toEqual(['write(result)']);
    });

    it.each([
        ['a readonly field', 'interface Result { value: DeepReadonly<Node> }'],
        ['a method with a readonly result', 'interface Result { getOwner(): DeepReadonly<Node> }'],
        ['an alias for a readonly node', 'type Result = DeepReadonly<Node>;'],
        ['a field of a node', "interface Result { value: Node['type'] }"],
        ['the names of the fields', 'interface Result { value: keyof Node }'],
        [
            'a type parameter with another default',
            'type Result = Inner<DeepReadonly<Node>>; interface Inner<T = Node> { value: T }',
        ],
        ['no node', 'interface Result { value: string }'],
    ])('finds no mutable node in %s', (_, declaration) => {
        const small = ContractModel.compile(`
            ${nodes}
            export ${declaration}
            export function read(node: DeepReadonly<Node>): Result;
            export function write(result: Result): void;
        `);

        expect(small.getFunctionsWithMutableResults(ContractEntry.Root)).toEqual([]);
        expect(small.getParametersForMutableNodes(ContractEntry.Root)).toEqual([]);
    });

    it.each([
        ['a function', 'function write(node: Node): void;', 'write(node)'],
        ['a method of a class', 'class Writer { write(node: Node): void; }', 'Writer.write(node)'],
        ['a method of an interface', 'interface Writer { write(node: Node): void }', 'Writer.write(node)'],
        ['a constructor', 'class Writer { constructor(node: Node); }', 'Writer.constructor(node)'],
    ])('finds a parameter for a mutable node in %s', (_, declaration, expected) => {
        const small = ContractModel.compile(`${nodes} export ${declaration}`);

        expect(small.getParametersForMutableNodes(ContractEntry.Root)).toEqual([expected]);
    });

    it('lists every declaration and whether it is exported', () => {
        const small = ContractModel.compile(`
            export const First: 1;
            declare const Second: 2;
            declare class Third {}
            interface Fourth {}
            export function fifth(value: string): void;
            export function fifth(value: number): void;
            export type First = 1;
        `);

        expect(small.getDeclarations(ContractEntry.Root)).toEqual([
            { name: 'First', isType: false, isExported: true },
            { name: 'Second', isType: false, isExported: false },
            { name: 'Third', isType: true, isExported: false },
            { name: 'Third', isType: false, isExported: false },
            { name: 'Fourth', isType: true, isExported: false },
            { name: 'fifth', isType: false, isExported: true },
            { name: 'First', isType: true, isExported: true },
        ]);
    });

    it('tells which exports have a comment', () => {
        const small = ContractModel.compile(`
            /** With a comment. */
            export const First: 1;
            // No documentation
            export const Second: 2;
        `);
        const exports = [...small.getExports(ContractEntry.Root)];

        expect(exports.map(([name, { isDocumented }]) => [name, isDocumented])).toEqual([
            ['First', true],
            ['Second', false],
        ]);
    });

    it.each([
        'readonly A: 1; readonly B: number',
        "readonly A: 1; readonly B: 'B'",
        'readonly A: number; readonly B: number',
        '',
    ])('refuses the value set { %s }', (members) => {
        const small = ContractModel.compile(`
            export const Values: { ${members} };
            export type Values = typeof Values[keyof typeof Values];
        `);

        expect(() => small.getValueSets(ContractEntry.Root)).toThrow('Values must be a literal of the same type');
    });

    it('does not take a constant without a type for a value set', () => {
        const small = ContractModel.compile('export const values: { readonly A: number };');

        expect(small.getValueSets(ContractEntry.Root)).toEqual(new Map());
    });

    it.each(['string', "'A' | 'B'"])('refuses a union with a member whose type is %s', (type) => {
        const small = ContractModel.compile(`
            interface First { type: 'First' }
            interface Second { type: ${type} }
            export type Both = First | Second;
        `);

        expect(() => small.getUnionTypes('Both')).toThrow('Second in Both has no single value for `type`');
    });
});
