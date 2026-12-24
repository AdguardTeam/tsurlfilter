import fs from 'node:fs/promises';
import path from 'node:path';

import {
    Filter,
    FilterConverter,
    parseCompactRuleset,
    re2Validator,
    RulesetWithSourceMap,
    RulesHashMap,
    type SerializedSourceMaps,
    SourceMap,
} from '@adguard/dnr-converter';
import { extractRulesetId, getRulesetId, RULESET_FILE_EXT } from '@adguard/dnr-converter/cli';
import { regexValidatorNode } from '@adguard/dnr-converter/node';

import { findFiles } from '../src/utils/find-files';

/**
 * Decodes the source tables and returns them in a canonical order.
 *
 * The conversion fills the tables in the order the asynchronous rule
 * conversion completes, so a rebuild, which may run another validator
 * implementation, can hold the same entries in another order. Two table sets
 * are equal when they hold the same entries.
 *
 * @param sourceMaps Serialized tables.
 *
 * @returns Canonical representation of the tables.
 */
const canonicalize = (sourceMaps: SerializedSourceMaps): string => {
    const sources = SourceMap.deserializeSources(sourceMaps.sourceMapRaw);
    sources.sort((a, b) => (
        a.declarativeRuleId - b.declarativeRuleId
        || a.sourceRuleIndex - b.sourceRuleIndex
        || a.filterId - b.filterId
    ));

    const entries = RulesHashMap.deserializeSources(sourceMaps.rulesetHashMapRaw);
    entries.sort((a, b) => (
        a.hash - b.hash
        || a.source.filterId - b.source.filterId
        || a.source.sourceRuleIndex - b.source.sourceRuleIndex
    ));

    return JSON.stringify({ sources, entries });
};

/**
 * Verifies that the source map and the rules hash map of every ruleset written
 * without them can be rebuilt exactly.
 *
 * For each map-less ruleset file it converts the filter text shipped in the
 * file again, builds a rule set from the file and compares the tables of both:
 * a difference means the rebuild cannot reproduce the conversion, so the
 * shipped rule sets would lose the source data of some rules at runtime.
 *
 * What it covers: the guard installs the Node validator (`regexValidatorNode`,
 * `@adguard/re2-wasm`) on the exported `re2Validator` before converting, as
 * the build does; `convertFilters()` sets the validator on its own copy
 * bundled into the CLI, so the library entry used here needs its own call. It
 * verifies that the rebuild is deterministic with the same validator as the
 * build: same converter, same options, same text. It also fails when a rule of
 * the file is left without a source entry after the rebuild, so a rule that
 * one of the conversions silently dropped cannot pass.
 *
 * What it does not cover: at runtime `@adguard/tswebextension` rebuilds with
 * the browser validator (`chrome.declarativeNetRequest.isRegexSupported`),
 * whose verdict can differ from `re2-wasm` for a regexp near the size limit
 * (the build passes 1979 bytes, Chrome about 2 KB). A rule whose conversion
 * depends on that verdict — the `$removeparam` URL-filter fallback and
 * `UnsupportedRegexpError` drops — can then get another id in the browser; the
 * rule-set id check drops the foreign entry, logs it, and the rule itself
 * keeps no source text for the filtering log and limit reports. Blocking is
 * not affected; only the source attribution of those rules is lost.
 *
 * @param dir Directory with the built rulesets.
 * @param resourcesPath Path to web-accessible resources.
 *
 * @throws Error naming the ruleset if its rebuilt tables differ from the ones
 * the conversion produced.
 */
export const verifySourceMapsRebuild = async (
    dir: string,
    resourcesPath: string,
): Promise<void> => {
    re2Validator.setValidator(regexValidatorNode);

    const rulesetsPaths = await findFiles(
        dir,
        (filePath: string) => filePath.endsWith(RULESET_FILE_EXT),
    );

    let verifiedCount = 0;

    for (const rulesetPath of rulesetsPaths) {
        const filterId = extractRulesetId(rulesetPath);

        if (filterId === null) {
            throw new Error(`Failed to extract ruleset ID from path: ${rulesetPath}.`);
        }

        const rulesetId = getRulesetId(filterId);
        const rulesetLocation = `${rulesetId} at ${path.dirname(rulesetPath)}`;
        const rawRuleset = await fs.readFile(rulesetPath, 'utf8');
        const content = parseCompactRuleset(rulesetId, JSON.parse(rawRuleset));

        if (content.sourceMapsOmitted !== true) {
            continue;
        }

        const filter = new Filter(filterId, content.filterContent);

        // The tables the conversion produces in memory.
        const [conversionResult] = await new FilterConverter().convert(
            [filter],
            { resourcesPath, withSourceMap: true },
        );
        const expected = await conversionResult.ruleset.getSerializedSourceMaps();

        // The tables rebuilt from the file that was written to disk.
        const ruleset = RulesetWithSourceMap.fromCompact(
            rulesetId,
            content,
            [filter],
            { resourcesPath },
        );
        const actual = await ruleset.getSerializedSourceMaps();

        if (canonicalize(actual) !== canonicalize(expected)) {
            throw new Error(
                `Ruleset ${rulesetId} at ${path.dirname(rulesetPath)} cannot rebuild its source tables exactly`,
            );
        }

        // Every rule of the file must keep a source entry: a rule that the
        // rebuild did not convert would otherwise pass unnoticed, with its
        // log source text and limit report ids missing at runtime.
        const ownIds = new Set(content.declarativeRules.map((rule) => rule.id));
        content.metadata.unsafeRules.forEach((rule) => ownIds.add(rule.id));
        const rebuiltIds = new Set(
            SourceMap.deserializeSources(actual.sourceMapRaw).map(({ declarativeRuleId }) => declarativeRuleId),
        );
        const withoutSource = [...ownIds].filter((id) => !rebuiltIds.has(id));

        if (withoutSource.length > 0) {
            throw new Error(
                `Ruleset ${rulesetLocation} leaves ${withoutSource.length} rules without a source entry`,
            );
        }

        verifiedCount += 1;
    }

    console.log(`Verified source tables rebuild for ${verifiedCount} ruleset(s) in ${dir}`);
};
