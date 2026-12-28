/**
 * @file Script to generate compatibility tables for the wiki.
 */

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ensureDir } from 'fs-extra';
import { markdownTable } from 'markdown-table';
import * as prettier from 'prettier';

import { type CompatibilityTableBase } from '../src/compatibility-tables/base';
import { extendedCssPseudoClassesCompatibilityTable } from '../src/compatibility-tables/extended-css-pseudo-classes';
import { modifiersCompatibilityTable } from '../src/compatibility-tables/modifiers';
import { Platform } from '../src/compatibility-tables/platform';
import { redirectsCompatibilityTable } from '../src/compatibility-tables/redirects';
import { type BaseCompatibilityDataSchema } from '../src/compatibility-tables/schemas';
import { scriptletsCompatibilityTable } from '../src/compatibility-tables/scriptlets';
import { EMPTY, NEWLINE } from '../src/shared/constants';

const WIKI_PATH = fileURLToPath(new URL('../src/compatibility-tables/wiki', import.meta.url));

const LABELS = {
    AdGuard: ['CoreLibs', 'Chromium', 'Firefox', 'Safari CB', 'Android CB'],
    'uBlock Origin': ['Chromium', 'Firefox'],
    'Adblock Plus / AdBlock': ['Chromium', 'Firefox'],
};

const DNS_LABELS = ['AdGuard Home', 'AdGuard DNS', 'DNS filtering of AdGuard apps'];

type CompatibilityEntityData = Pick<BaseCompatibilityDataSchema, 'name' | 'aliases' | 'docs'>;

/**
 * Helper function to get the name with aliases, e.g. `name (alias1, alias2)`.
 *
 * @param data Compatibility data to get the name with aliases from.
 * @param html Whether to generate HTML or Markdown.
 *
 * @returns Name with aliases.
 */
const getNameWithAliases = (
    data: CompatibilityEntityData,
    html = false,
): string => {
    let { name } = data;

    if (data.docs) {
        name = html
            ? `<a href="${data.docs}">${name}</a>`
            : `[${name}](${data.docs})`;
    }

    if (data.aliases) {
        name += ` (${data.aliases.join(', ')})`;
    }

    return name;
};

/**
 * Helper function to get the first compatible entity for a platform.
 *
 * @param table Compatibility table to query.
 * @param featureName Name of the feature to query.
 * @param platform Platform to check compatibility for.
 *
 * @returns First compatible entity data or empty.
 */
const getFirstCompatibleEntity = <T extends BaseCompatibilityDataSchema>(
    table: CompatibilityTableBase<T>,
    featureName: string,
    platform: Platform,
): CompatibilityEntityData => {
    // The feature is named after the first product's entry, so the name has to be
    // translated onto the other products' entries; translate() also supports
    // wildcard platforms
    return table.translate(featureName, platform) ?? { name: EMPTY, aliases: null, docs: null };
};

/**
 * Sort function for the compatibility table.
 * It takes first (AdGuard) column as a base and moves empty cells to the end.
 *
 * @param a First row to compare.
 * @param b Second row to compare.
 *
 * @returns Comparison result.
 */
const sortFn = (a: CompatibilityEntityData[], b: CompatibilityEntityData[]) => {
    if (!a[0].name && !b[0].name) {
        return 0;
    }

    if (!a[0].name) {
        return 1;
    }

    if (!b[0].name) {
        return -1;
    }

    return a[0].name.localeCompare(b[0].name);
};

/**
 * Helper function to get the rows by product.
 *
 * @param table Compatibility table to get the rows from.
 * @param extended Whether to include extended compatibility information.
 *
 * @returns Rows by product.
 */
const getRowsByProduct = <T extends CompatibilityTableBase<BaseCompatibilityDataSchema>>(
    table: T,
    extended = false,
): string[][] => {
    // Get all unique feature names across all products
    const grouped = table.groupByProduct();

    // Collect all unique features across all products
    // Use a Map to deduplicate by the actual data content (same feature, different names across products)
    const seenFeatures = new Map<string, Set<string>>();
    const allFeatureNames = new Set<string>();

    for (const [, featureMap] of grouped.entries()) {
        for (const [featureName, dataArray] of featureMap.entries()) {
            if (dataArray.length > 0) {
                const canonicalName = dataArray[0].name;

                // Track which feature names map to this canonical name
                if (!seenFeatures.has(canonicalName)) {
                    seenFeatures.set(canonicalName, new Set());
                    allFeatureNames.add(featureName); // Use first encountered name
                }
                seenFeatures.get(canonicalName)!.add(featureName);
            }
        }
    }

    const result: CompatibilityEntityData[][] = [];

    for (const featureName of allFeatureNames) {
        if (extended) {
            result.push([
                getFirstCompatibleEntity(table, featureName, Platform.AdgOsAny),
                getFirstCompatibleEntity(table, featureName, Platform.AdgExtChrome),
                getFirstCompatibleEntity(table, featureName, Platform.AdgExtFirefox),
                getFirstCompatibleEntity(table, featureName, Platform.AdgCbIos),
                getFirstCompatibleEntity(table, featureName, Platform.AdgCbAndroid),

                getFirstCompatibleEntity(table, featureName, Platform.UboExtChrome),
                getFirstCompatibleEntity(table, featureName, Platform.UboExtFirefox),

                getFirstCompatibleEntity(table, featureName, Platform.AbpExtChrome),
                getFirstCompatibleEntity(table, featureName, Platform.AbpExtFirefox),
            ]);
        } else {
            result.push([
                getFirstCompatibleEntity(table, featureName, Platform.AdgAny),
                getFirstCompatibleEntity(table, featureName, Platform.UboAny),
                getFirstCompatibleEntity(table, featureName, Platform.AbpAny),
            ]);
        }
    }

    return result.sort(sortFn).map((row) => row.map((cell) => getNameWithAliases(cell, extended)));
};

/**
 * Helper function to get the rows of the DNS products.
 *
 * @returns Rows with a cell for each DNS product.
 */
const getDnsRows = (): string[][] => {
    const names = [...modifiersCompatibilityTable.getAll(Platform.AdgDnsAny).values()].flat().map(({ name }) => name);

    return [...new Set(names)].sort().map((name) => (
        [Platform.AdgDnsHome, Platform.AdgDnsCloud, Platform.AdgDnsApps].map((platform) => (
            getNameWithAliases(getFirstCompatibleEntity(modifiersCompatibilityTable, name, platform))
        ))
    ));
};

/**
 * Helper function to get the markdown file content.
 *
 * @param title Title of the markdown file.
 * @param table Markdown table content.
 *
 * @returns Markdown file content.
 */
const getMarkdownFileContent = (title: string, table: string): string => {
    return [
        // disable max line length and embedded HTML
        '<!-- markdownlint-disable MD013 MD033 -->',
        `# ${title}`,
        EMPTY,
        'This table is generated from the compatibility data.',
        EMPTY,
        table,
        EMPTY,
    ].join(NEWLINE);
};

/**
 * Helper function to get the markdown table content.
 *
 * @param bodyData Table body.
 * @param extended Whether to include extended compatibility information.
 *
 * @returns Markdown table content.
 */
const getTableContent = async (bodyData: string[][], extended = false): Promise<string> => {
    if (extended) {
        /* eslint-disable @typescript-eslint/indent */
        const header = `
            <thead>
                <tr>
                    ${Object.entries(LABELS)
                        .map(([mainLabel, subLabels]) => `<th colspan="${subLabels.length}">${mainLabel}</th>`)
                        .join(EMPTY)
                    }
                </tr>
                <tr>
                    ${Object.entries(LABELS)
                        // eslint-disable-next-line @typescript-eslint/no-unused-vars
                        .map(([_, subLabels]) => subLabels.map((subLabel) => `<th>${subLabel}</th>`).join(EMPTY))
                        .join(EMPTY)
                    }
                </tr>
            </thead>
        `;

        const tableBody = `
            <tbody>
                ${bodyData.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join(EMPTY)}</tr>`).join(EMPTY)}
            </tbody>
        `;
        /* eslint-enable @typescript-eslint/indent */

        return prettier.format(`<table>${header}${tableBody}</table>`, {
            parser: 'html',
        });
    }

    return markdownTable([
        Object.keys(LABELS),
        ...bodyData,
    ]);
};

/**
 * Helper function to write a markdown file.
 *
 * @param title Title of the markdown file.
 * @param compatibilityTable Compatibility table to write.
 * @param filePath File path to save the markdown file.
 * @param extended Whether to include extended compatibility information.
 */
const writeMarkdownFile = async <T extends CompatibilityTableBase<BaseCompatibilityDataSchema>>(
    title: string,
    compatibilityTable: T,
    filePath: string,
    extended = false,
) => {
    console.log(`Creating ${title}...`);

    const tableBody = getRowsByProduct(compatibilityTable, extended);
    const tableContent = await getTableContent(tableBody, extended);
    const markdownFileContent = getMarkdownFileContent(title, tableContent);

    await writeFile(filePath, markdownFileContent, 'utf8');
    console.log(`${title} has been saved to ${filePath}`);
};

/**
 * Helper function to write the markdown file of the modifiers of the DNS products.
 *
 * @param filePath File path to save the markdown file.
 */
const writeDnsMarkdownFile = async (filePath: string): Promise<void> => {
    const title = 'DNS Modifiers Compatibility Table';

    console.log(`Creating ${title}...`);
    await writeFile(filePath, getMarkdownFileContent(title, markdownTable([DNS_LABELS, ...getDnsRows()])), 'utf8');
    console.log(`${title} has been saved to ${filePath}`);
};

/**
 * Writes all pages of the wiki.
 *
 * @param directory Directory of the pages.
 */
export const buildWiki = async (directory: string): Promise<void> => {
    console.log('Building compatibility tables for the wiki...');

    console.log('Ensuring the wiki directory exists...');
    await ensureDir(directory);

    console.log('Generating compatibility tables...');

    await writeMarkdownFile(
        'Redirects Compatibility Table',
        redirectsCompatibilityTable,
        path.join(directory, 'redirects-compatibility-table.md'),
    );

    await writeMarkdownFile(
        'Modifiers Compatibility Table',
        modifiersCompatibilityTable,
        path.join(directory, 'modifiers-compatibility-table.md'),
    );

    await writeMarkdownFile(
        'Modifiers Compatibility Table',
        modifiersCompatibilityTable,
        path.join(directory, 'modifiers-compatibility-table-extended.md'),
        true,
    );

    await writeDnsMarkdownFile(path.join(directory, 'dns-modifiers-compatibility-table.md'));

    await writeMarkdownFile(
        'Scriptlets Compatibility Table',
        scriptletsCompatibilityTable,
        path.join(directory, 'scriptlets-compatibility-table.md'),
    );

    await writeMarkdownFile(
        'Extended CSS Pseudo-Classes Compatibility Table',
        extendedCssPseudoClassesCompatibilityTable,
        path.join(directory, 'extended-css-pseudo-classes-compatibility-table.md'),
    );
};

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    buildWiki(WIKI_PATH);
}
