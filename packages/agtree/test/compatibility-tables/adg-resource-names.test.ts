import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { isValidScriptletName } from '@adguard/scriptlets/validators';

import { Platform } from '../../src/compatibility-tables/platform';
import { redirectsCompatibilityTable } from '../../src/compatibility-tables/redirects';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { RawRuleConverter } from '../../src/converter';

const DIST = new URL('../../node_modules/@adguard/scriptlets/dist/', import.meta.url);

/**
 * Reads a JSON file of the `@adguard/scriptlets` package.
 *
 * @param name File name.
 *
 * @returns File content.
 */
const readDist = (name: string): unknown => JSON.parse(readFileSync(new URL(name, DIST), 'utf8'));

/**
 * Collects the names and aliases of resources, without the removed ones.
 *
 * @param rows Compatibility data by name.
 *
 * @returns Names and aliases.
 */
const collectNames = (
    rows: ReadonlyMap<string, readonly { name: string; aliases: string[] | null; removed: boolean }[]>,
): string[] => [...rows.values()].flat().flatMap(
    ({ name, aliases, removed }) => (removed ? [] : [name, ...(aliases ?? [])]),
);

// Cases with [library-defect] wait for an update of the compatibility data.
describe('names of AdGuard resources', () => {
    it.fails('[library-defect] knows every scriptlet name of the installed Scriptlets version', () => {
        const { scriptlets } = readDist('scriptlets.corelibs.json') as { scriptlets: { names: string[] }[] };
        const names = scriptlets.flatMap((scriptlet) => scriptlet.names);
        expect(names.length).toBeGreaterThan(300);
        expect(names.filter((name) => !scriptletsCompatibilityTable.supports(name, Platform.AdgAny))).toEqual([]);
    });

    it.fails('[library-defect] has no scriptlet name that Scriptlets does not know', () => {
        const names = collectNames(scriptletsCompatibilityTable.getAll(Platform.AdgAny));
        expect(names.filter((name) => !isValidScriptletName(name))).toEqual([]);
    });

    it('has the redirect names of the installed Scriptlets version', () => {
        const redirects = Object.values(
            readDist('redirects.json') as Record<string, { title: string; aliases?: string[] }>,
        );
        const known = new Set(redirects.flatMap(({ title, aliases }) => [title, ...(aliases ?? [])]));
        const names = new Set(collectNames(redirectsCompatibilityTable.getAll(Platform.AdgAny)));
        expect([...known].filter((name) => !names.has(name))).toEqual([]);
        expect([...names].filter((name) => !known.has(name))).toEqual([
            // kept for old filter lists
            'ubo-googlesyndication.com/adsbygoogle.js',
            'googlesyndication.com/adsbygoogle.js',
        ]);
    });

    it.each([
        // [library-defect] AdGuard has no `ubo-` alias for these names
        [
            'ubo',
            Platform.UboAny,
            (name: string) => `example.com##+js(${name})`,
            ['nobab -> ubo-nobab', 'nobab.js -> ubo-nobab.js'],
        ],
        ['abp', Platform.AbpAny, (name: string) => `example.com#$#${name}`, []],
    ])('converts every %s scriptlet to a known name, or throws', (_product, platform, createRule, defects) => {
        const names = new Set(collectNames(scriptletsCompatibilityTable.getAll(platform)));
        const unknown: string[] = [];
        for (const name of names) {
            let converted: string;
            try {
                [converted] = RawRuleConverter.convertToAdg(createRule(name)).result;
            } catch {
                continue;
            }
            const convertedName = /scriptlet\('([^']+)'/.exec(converted)?.[1] ?? '';
            if (!isValidScriptletName(convertedName)) {
                unknown.push(`${name} -> ${convertedName}`);
            }
        }
        expect(unknown).toEqual(defects);
    });

    it('does not convert a scriptlet to a trusted scriptlet', () => {
        expect(() => RawRuleConverter.convertToAdg('example.com##+js(rpnt, script, a, b)')).toThrow(
            "Scriptlet 'rpnt' has no AdGuard equivalent",
        );
    });
});
