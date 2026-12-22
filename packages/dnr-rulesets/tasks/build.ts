import { convertFilters, RULESET_FILE_EXT } from '@adguard/dnr-converter/cli';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

import {
    BrowserFilters,
    DEST_RULESETS_DIR,
    FILTERS_BROWSER_PLACEHOLDER,
    FILTERS_DIR,
    LOCAL_METADATA_FILE_NAME,
    RESOURCES_DIR,
} from '../common/constants';
import { startDownload } from '../common/filters-downloader';
import { findFiles } from '../src/utils/find-files';
import { getVersion, getVersionTimestampMs } from '../src/utils/version-utils';
import { loadAllowedFilterIds } from './helpers';
import { createLocalScriptRulesJs, createLocalScriptRulesJson } from './local-scripts';
import { verifySourceMapsRebuild } from './verify-source-maps';

/**
 * Removes all txt files from the specified directory.
 * Used as a cleanup step after filters conversion to remove unnecessary txt files.
 *
 * @param dir Directory with txt files.
 *
 * @returns Promise that resolves when all txt files are removed.
 */
const removeTxtFiles = async (dir: string): Promise<void> => {
    const files = await fs.promises.readdir(dir);
    const txtFiles = files.filter((file) => file.endsWith('.txt'));

    await Promise.all(
        txtFiles.map((file) => fs.promises.unlink(path.join(dir, file))),
    );
};

/**
 * Removes filters metadata file from the specified directory.
 * This file is generated during the conversion process and is not needed
 * after that.
 *
 * @param dir Directory where the filters metadata file is located.
 */
const removeFiltersMetadata = async (dir: string): Promise<void> => {
    const filtersMetadataPath = path.join(dir, LOCAL_METADATA_FILE_NAME);

    if (fs.existsSync(filtersMetadataPath)) {
        await fs.promises.unlink(filtersMetadataPath);
    }
};

/**
 * Logs the size of the built rulesets, raw and deflated.
 *
 * Deflate level 9 is the compression a store ZIP uses, so the number shows how
 * much the rulesets add to the extension package.
 *
 * @param dir Directory with the built rulesets.
 */
const logRulesetsSize = async (dir: string): Promise<void> => {
    const rulesetsPaths = await findFiles(
        dir,
        (filePath: string) => filePath.endsWith(RULESET_FILE_EXT),
    );

    let rawSize = 0;
    let deflatedSize = 0;

    for (const rulesetPath of rulesetsPaths) {
        const content = await fs.promises.readFile(rulesetPath);
        rawSize += content.length;
        deflatedSize += zlib.deflateRawSync(content, { level: 9 }).length;
    }

    console.log(
        `Rulesets size in ${dir}: ${(rawSize / 2 ** 20).toFixed(2)} MiB raw,`
        + ` ${(deflatedSize / 2 ** 20).toFixed(2)} MiB deflated`,
    );
};

/**
 * Compiles rules to declarative json
 * Actually for each rule set entry in manifest's declarative_net_request.
 *
 * ```json
 * "declarative_net_request": {
 *   "rule_resources": [{
 *     "id": "ruleset_1",
 *     "enabled": true,
 *     "path": "filters/declarative/rules.json"
 *   }]
 * }
 * ```
 *
 * We should find corresponding text file in resources,
 * and then convert and save json to path specified in the manifest.
 *
 * @param browser Browser to build filters for.
 */
const build = async (browser: BrowserFilters): Promise<void> => {
    const filtersDir = FILTERS_DIR.replace(FILTERS_BROWSER_PLACEHOLDER, browser);
    const destRulesetsDir = DEST_RULESETS_DIR.replace(FILTERS_BROWSER_PLACEHOLDER, browser);

    const allowedFilterIds = process.env.DNR_FILTER_KNOWN_ONLY === 'true'
        ? loadAllowedFilterIds(browser)
        : undefined;
    await startDownload(filtersDir, browser, allowedFilterIds);

    await convertFilters(
        filtersDir,
        RESOURCES_DIR,
        destRulesetsDir,
        {
            debug: true,
            prettifyJson: false,
            // The tables are rebuilt by the extension when a feature needs
            // them, which makes the shipped rulesets about 20% smaller.
            omitSourceMaps: true,
            additionalProperties: {
                version: getVersion(),
                versionTimestampMs: getVersionTimestampMs(),
            },
        },
    );

    await verifySourceMapsRebuild(destRulesetsDir, RESOURCES_DIR);

    await logRulesetsSize(destRulesetsDir);

    await createLocalScriptRulesJs(filtersDir);
    await createLocalScriptRulesJson(filtersDir);

    await removeTxtFiles(filtersDir);

    // After single conversion, do not forget to remove filters.json file,
    // since it is packed inside metadata ruleset.
    await removeFiltersMetadata(filtersDir);
};

/**
 * Builds all filters for all browsers.
 *
 * @todo TODO: Builds for different browsers can be done in parallel,
 * but we do it sequentially to keep logging order. Consider improving it in the future.
 */
const buildAll = async (): Promise<void> => {
    await build(BrowserFilters.ChromiumMv3);
    await build(BrowserFilters.EdgeMv3);
    await build(BrowserFilters.OperaMv3);
};

buildAll();
