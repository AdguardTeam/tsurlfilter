import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { parseCompactRuleset } from '@adguard/dnr-converter';
import { convertFilters } from '@adguard/dnr-converter/cli';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { RESOURCES_DIR } from '../../common/constants';
import { excludeUnsafeRules } from '../../src/lib/unsafe-rules/exclude-unsafe-rules';
import { verifySourceMapsRebuild } from '../../tasks/verify-source-maps';

/**
 * Filter id used by the generated rulesets.
 */
const FILTER_ID = 999;

/**
 * Rules of the generated filter: a plain rule, a rule that becomes several
 * declarative rules, a regexp rule and a redirect rule.
 */
const FILTER_TEXT = [
    '||example.com^',
    '||example.org^$document,domain=example.net',
    '/ad[0-9]+/',
    '||redirect.example.com^$redirect=noopjs',
].join('\n');

/**
 * Temporary directories created by the tests.
 */
const tempDirs: string[] = [];

/**
 * Converts the test filter with the converter CLI API, the same way the
 * dnr-rulesets build does.
 *
 * @param omitSourceMaps Whether to write the rulesets without their source
 * tables.
 *
 * @returns Path to the directory with the built rulesets.
 */
const buildRulesets = async (omitSourceMaps: boolean): Promise<string> => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'verify-source-maps-'));
    tempDirs.push(tempDir);

    const filtersDir = path.join(tempDir, 'filters');
    const rulesetsDir = path.join(tempDir, 'declarative');

    await fs.mkdir(filtersDir, { recursive: true });
    await fs.writeFile(path.join(filtersDir, `filter_${FILTER_ID}.txt`), FILTER_TEXT);
    await fs.writeFile(path.join(filtersDir, 'filters.json'), '{}');

    await convertFilters(filtersDir, RESOURCES_DIR, rulesetsDir, {
        prettifyJson: false,
        omitSourceMaps,
    });

    return rulesetsDir;
};

/**
 * Returns the path of the built ruleset file.
 *
 * @param dir Directory with the built rulesets.
 *
 * @returns Path to the ruleset file.
 */
const getRulesetPath = (dir: string): string => {
    const rulesetId = `ruleset_${FILTER_ID}`;

    return path.join(dir, rulesetId, `${rulesetId}.json`);
};

describe('verifySourceMapsRebuild', () => {
    afterEach(async () => {
        await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
    });

    it('passes for rulesets written without the source tables', async () => {
        const dir = await buildRulesets(true);

        const raw = await fs.readFile(getRulesetPath(dir), 'utf8');
        expect(parseCompactRuleset(`ruleset_${FILTER_ID}`, JSON.parse(raw)).sourceMapsOmitted).toBe(true);

        await expect(verifySourceMapsRebuild(dir, RESOURCES_DIR)).resolves.toBeUndefined();
    });

    it('skips rulesets written with the source tables', async () => {
        const dir = await buildRulesets(false);

        const raw = await fs.readFile(getRulesetPath(dir), 'utf8');
        expect(parseCompactRuleset(`ruleset_${FILTER_ID}`, JSON.parse(raw)).sourceMapsOmitted).toBeUndefined();

        await expect(verifySourceMapsRebuild(dir, RESOURCES_DIR)).resolves.toBeUndefined();
    });

    it('keeps a ruleset map-less after the unsafe rules are excluded', async () => {
        const dir = await buildRulesets(true);

        await excludeUnsafeRules({ dir });

        const raw = await fs.readFile(getRulesetPath(dir), 'utf8');
        const content = parseCompactRuleset(`ruleset_${FILTER_ID}`, JSON.parse(raw));

        expect(content.sourceMapsOmitted).toBe(true);
        expect(content.lazyMetadata.sourceMapRaw).toBe('');
        expect(content.metadata.rulesetHashMapRaw).toBe('[]');
    });

    it('fails when a rule of the file is left without a source entry', async () => {
        const dir = await buildRulesets(true);
        const rulesetPath = getRulesetPath(dir);
        const parsed = JSON.parse(await fs.readFile(rulesetPath, 'utf8')) as unknown[];

        // A rule the conversion of the filter text does not produce.
        parsed.push({
            id: 123456789,
            action: { type: 'block' },
            condition: { urlFilter: '||extra.example^' },
            priority: 1,
        });
        await fs.writeFile(rulesetPath, JSON.stringify(parsed));

        await expect(verifySourceMapsRebuild(dir, RESOURCES_DIR))
            .rejects.toThrow(/without a source entry/);
    });

    it('fails when the rebuilt tables do not match the conversion', async () => {
        const dir = await buildRulesets(true);
        const rulesetPath = getRulesetPath(dir);
        const raw = await fs.readFile(rulesetPath, 'utf8');

        // Another filter text converts to other rules, so the rebuild cannot
        // reproduce the tables of the conversion.
        await fs.writeFile(rulesetPath, raw.replace('||example.com^', '||other.example.net^'));

        await expect(verifySourceMapsRebuild(dir, RESOURCES_DIR))
            .rejects.toThrow(/cannot rebuild its source tables exactly/);
    });
});
