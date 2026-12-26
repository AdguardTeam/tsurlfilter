import { readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import packageJson from '../../package.json';

import {
    CONTRACT_FILES,
    ContractEntry,
    ContractFile,
    REMOVED_ENTRIES,
    ROOT_SLICES,
} from './contract-entries';
import { ContractModel } from './contract-model';

const FILES = Object.values(ContractFile);

/**
 * Compatibility tables of the modifiers, one file for each modifier.
 */
const MODIFIERS_DIRECTORY = path.join(__dirname, '../../src/compatibility-tables/modifiers');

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
    'QuoteType',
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

describe('contract of 6.0.0', () => {
    const model = ContractModel.load();

    it.each(FILES)('%s exports everything it declares', (file) => {
        const hidden = [...model.getDeclarations(file)].filter(([, isExported]) => !isExported);

        expect(hidden).toEqual([]);
    });

    it('declares every name once', () => {
        const names = FILES.flatMap((file) => [...model.getDeclarations(file).keys()]);

        expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
    });

    it.each(FILES)('%s describes every export', (file) => {
        const undocumented = [...model.getExports(file)].filter(([, { isDocumented }]) => !isDocumented);

        expect(undocumented.map(([name]) => name)).toEqual([]);
    });

    it.each(FILES)('%s accepts readonly nodes wherever it takes a node', (file) => {
        expect(model.getFunctionsForMutableNodes(file)).toEqual([]);
    });

    it('assigns every value of the root entry to a place', () => {
        const values = [...model.getExports(ContractFile.Root)].filter(([, { isValue }]) => isValue);
        const ownValues = values.filter(([, { file }]) => file === ContractFile.Root).map(([name]) => name);
        const ownNames = new Set(ownValues);
        const placed = [
            ...ROOT_ONLY_VALUES,
            ...Object.values(ROOT_SLICES).flat().filter((name) => ownNames.has(name)),
        ];

        expect([...placed].sort()).toEqual([...ownValues].sort());
    });

    it.each(Object.entries(ROOT_SLICES))('%s holds only exports of the root entry', (entry, names) => {
        const root = model.getExports(ContractFile.Root);

        expect(names.filter((name) => !root.get(name)?.isValue)).toEqual([]);
        expect(names).toEqual([...names].sort());
    });

    it('exports no name of the cursor entry from the root entry', () => {
        const root = model.getExports(ContractFile.Root);
        const cursor = [...model.getDeclarations(ContractFile.Cursor).keys()];

        expect(cursor.filter((name) => root.has(name))).toEqual([]);
    });

    it('has a number for every modifier of the compatibility tables', () => {
        const values = model.getValueSet(ContractFile.Vocabulary, 'ModifierId');
        const { Unknown: unknown, ...ids } = Object.fromEntries(values);
        const names = readdirSync(MODIFIERS_DIRECTORY)
            .filter((file) => file.endsWith('.yml'))
            .map((file) => path.basename(file, '.yml').split('-'))
            .map((words) => words.map((word) => word[0].toUpperCase() + word.slice(1)).join(''));

        expect(Object.keys(ids).sort()).toEqual(names.sort());
        expect(new Set(Object.values(ids)).size).toBe(names.length);
        expect(unknown).toBe(-1);
    });

    it('describes every entry', () => {
        const entries = [...Object.keys(CONTRACT_FILES), ...Object.keys(ROOT_SLICES)];

        expect(entries.sort()).toEqual(Object.values(ContractEntry).sort());
    });

    it('keeps or removes every entry of 5.x', () => {
        const entries: string[] = Object.values(ContractEntry);
        const missing = Object.keys(packageJson.exports).filter((entry) => !entries.includes(entry));

        expect(missing).toEqual(REMOVED_ENTRIES);
    });
});
