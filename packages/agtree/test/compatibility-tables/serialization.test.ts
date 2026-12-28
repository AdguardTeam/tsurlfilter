/**
 * @file Round-trip tests for the compact compatibility table serialization.
 */

import { describe, expect, it } from 'vitest';

import { generateDataModuleCode, serializeCompact } from '../../rollup.plugins';
import {
    extendedCssPseudoClassesCompatibilityTableData,
    modifiersCompatibilityTableData,
    redirectsCompatibilityTableData,
    scriptletsCompatibilityTableData,
} from '../../src/compatibility-tables/compatibility-table-data';
import { Platform } from '../../src/compatibility-tables/platform';
import { TrieNode } from '../../src/compatibility-tables/trie';
import { type CompatibilityTable, type HybridCompatibilityTableRow } from '../../src/compatibility-tables/types';

/**
 * Rebuilds the rows map from the generated module code.
 *
 * @param varName Variable name for the generated export.
 * @param table Compatibility table to serialize.
 *
 * @returns Rebuilt rows map.
 */
const rebuildRows = <T>(
    varName: string,
    table: CompatibilityTable<T>,
): Map<string, HybridCompatibilityTableRow<T>[]> => {
    const code = generateDataModuleCode(varName, serializeCompact(table))
        .replace("import { Platform } from './platform';", '')
        .replace("import { TrieNode } from './trie';", '')
        .replace(`export const ${varName} = wrapper;`, 'return wrapper.rows;');

    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const factory = new Function('Platform', 'TrieNode', code) as (
        platform: typeof Platform,
        trieNode: typeof TrieNode,
    ) => Map<string, HybridCompatibilityTableRow<T>[]>;

    return factory(Platform, TrieNode);
};

/**
 * Compares a source table with its rebuilt rows.
 *
 * @param label Label for assertion messages.
 * @param source Source compatibility table.
 * @param rebuilt Rebuilt rows map.
 */
const compareTables = <T extends object>(
    label: string,
    source: CompatibilityTable<T>,
    rebuilt: Map<string, HybridCompatibilityTableRow<T>[]>,
): void => {
    expect(rebuilt.size, `${label}: key count`).toBe(source.rows.size);

    for (const [name, sourceRows] of source.rows.entries()) {
        const rebuiltRows = rebuilt.get(name);
        expect(rebuiltRows, `${label}: missing ${name}`).toBeDefined();
        expect(rebuiltRows!.length, `${label}: row count for ${name}`).toBe(sourceRows.length);

        sourceRows.forEach((row, index) => {
            const rebuiltRow = rebuiltRows![index];
            expect(Array.from(rebuiltRow.flatMap.keys()), `${label}: platforms for ${name}`)
                .toEqual(Array.from(row.flatMap.keys()));
            expect(rebuiltRow.shared, `${label}: data for ${name}`).toEqual(row.shared);
            expect(rebuiltRow.trie, `${label}: trie for ${name}`).toStrictEqual(row.trie);
        });
    }
};

describe('Compatibility table serialization', () => {
    it('round-trips every table', () => {
        const redirects = rebuildRows('redirectsCompatibilityTableData', redirectsCompatibilityTableData);
        compareTables('redirects', redirectsCompatibilityTableData, redirects);
        expect(redirects.get('silent-noeval.js')).toHaveLength(2);
        expect(redirects.has('nowebrtc')).toBe(false);

        const scriptlets = rebuildRows('scriptletsCompatibilityTableData', scriptletsCompatibilityTableData);
        compareTables('scriptlets', scriptletsCompatibilityTableData, scriptlets);

        const modifiers = rebuildRows('modifiersCompatibilityTableData', modifiersCompatibilityTableData);
        compareTables('modifiers', modifiersCompatibilityTableData, modifiers);

        const pseudoClasses = rebuildRows(
            'extendedCssPseudoClassesCompatibilityTableData',
            extendedCssPseudoClassesCompatibilityTableData,
        );
        compareTables('pseudo-classes', extendedCssPseudoClassesCompatibilityTableData, pseudoClasses);
    });

    it('freezes row lists in the source loader', () => {
        const rows = redirectsCompatibilityTableData.rows.get('silent-noeval.js');
        expect(Object.isFrozen(rows)).toBe(true);
        expect(rows).toHaveLength(2);
    });
});
