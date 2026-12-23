import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { Platform } from '../../src/compatibility-tables';
import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { type ModifierDataSchema } from '../../src/compatibility-tables/schemas';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { RuleValidator } from '../../src/validator';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';

const parser = new RuleParserPipeline();

/**
 * Validates a rule text.
 *
 * @param text Rule text.
 * @param platform Platform to validate against.
 *
 * @returns Messages of the issues, with the type first.
 */
const validate = (text: string, platform: Platform): string[] => {
    const context = new ValidationContext();
    RuleValidator.validate(parser.parse(text, { parseHtmlFilteringRuleBodies: true }), platform, context);
    return (context.issues ?? []).map(({ type, messageId }) => `${type}: ${messageId}`);
};

/**
 * One platform of each product type.
 */
const APP = Platform.AdgOsWindows;
const EXTENSION = Platform.AdgExtChrome;
const UBO = Platform.UboExtFirefox;

/**
 * Products whose data has conflicts.
 */
const PLATFORMS = [
    Platform.AdgOsWindows,
    Platform.AdgExtChrome,
    Platform.AdgExtFirefox,
    Platform.AdgCbIos,
    Platform.AdgCbSafari,
    Platform.UboExtFirefox,
    Platform.AbpExtChrome,
];

/**
 * Gets the modifiers of a platform that have conflicts.
 *
 * @param platform Platform.
 *
 * @returns Compatibility data.
 */
const getRowsWithConflicts = (platform: Platform): ModifierDataSchema[] => [
    ...new Set([...modifiersCompatibilityTable.getAll(platform).values()].flat()),
].filter(({ conflicts }) => conflicts);

describe('modifier conflicts', () => {
    for (const platform of PLATFORMS) {
        for (const { name, conflicts, inverseConflicts } of getRowsWithConflicts(platform)) {
            const scope = inverseConflicts ? 'only outside' : 'inside';
            it(`${platform.toString()} $${name} conflicts ${scope} its list`, () => {
                const listed = conflicts!.filter(
                    (conflict) => modifiersCompatibilityTable.supports(conflict, platform),
                );

                for (const other of listed) {
                    const expected = inverseConflicts ? [] : [other];
                    for (const names of [[name, other], [other, name]]) {
                        expect(modifiersCompatibilityTable.findConflicts(name, names, platform)).toEqual(expected);
                    }
                }

                const unlisted = inverseConflicts ? ['cname'] : [];
                for (const other of unlisted) {
                    for (const names of [[name, other], [other, name]]) {
                        expect(modifiersCompatibilityTable.findConflicts(name, names, platform)).toEqual([other]);
                    }
                }
            });
        }
    }

    it('ignores the modifier itself, its aliases and noop modifiers', () => {
        const names = ['csp', '_', '____', 'csp'];
        expect(modifiersCompatibilityTable.findConflicts('csp', names, Platform.AdgOsWindows)).toEqual([]);
        expect(modifiersCompatibilityTable.findConflicts('csp', ['csp', 'third-party'], Platform.UboExtChrome))
            .toEqual([]);
    });

    it.each([
        "||example.com^$csp=frame-src 'none',script",
        "||example.com^$script,csp=frame-src 'none'",
    ])('reports the conflict of a modifier with a value in %s', (text) => {
        expect(validate(text, Platform.AdgOsWindows)).toEqual([
            `error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: 'csp', 'script'`,
        ]);
    });

    it('reports the conflicts of a modifier with a value in the compatibility table', () => {
        const rule = parser.parse("||example.com^$csp=frame-src 'none',script");
        const [modifier] = rule.type === 'NetworkRule' ? rule.modifiers!.children : [];
        const context = new ValidationContext();
        const names = new Set(['csp', 'script']);
        modifiersCompatibilityTable.validate(modifier, context, Platform.AdgOsWindows, false, names);
        expect(context.valid).toBe(false);
    });

    // [library-defect] `xmlhttpreqeust` in the data of `$removeheader`
    it.fails('the data contains only known modifiers', () => {
        for (const platform of PLATFORMS) {
            for (const { conflicts } of getRowsWithConflicts(platform)) {
                expect(conflicts!.filter((name) => !modifiersCompatibilityTable.has(name))).toEqual([]);
            }
        }
    });
});

describe('modifier combinations', () => {
    const { REPEATED_MODIFIER, ...messages } = RULE_VALIDATION_MESSAGE;

    it.each([
        ['||example.com^$domain=a.com,domain=b.com', `${REPEATED_MODIFIER}: 'domain'`, [APP, UBO]],
        ['||example.com^$to=a.com,to=b.com', `${REPEATED_MODIFIER}: 'to'`, [APP, UBO]],
        ['||example.com^$domain=a.com,from=b.com', `${REPEATED_MODIFIER}: 'from'`, [APP, UBO]],
        ['*$script,denyallow=a.com,denyallow=b.com,domain=c.com', `${REPEATED_MODIFIER}: 'denyallow'`, [APP, UBO]],
        ['/example/$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['||example.com^$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['|https://$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['||$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['*$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['*$script,denyallow=example.com', messages.DENYALLOW_WITHOUT_DOMAIN, [UBO]],
        ['*$script,denyallow=example.com,from=a.com', messages.DENYALLOW_WITHOUT_DOMAIN, []],
        ['$removeparam=/x/g', messages.INVALID_REMOVEPARAM_FLAGS, [APP]],
        ['$removeparam=/x/ii', messages.INVALID_REMOVEPARAM_FLAGS, [APP]],
        ['$removeparam=/x/i', messages.INVALID_REMOVEPARAM_FLAGS, []],
        ['$removeparam=/x/', messages.INVALID_REMOVEPARAM_FLAGS, []],
        ['$removeparam=x', messages.INVALID_REMOVEPARAM_FLAGS, []],
        ['*$header=a:b,removeheader=request:c', messages.HEADER_WITH_REQUEST_HEADER, [EXTENSION]],
        ['*$header=a:b,removeheader=c', messages.HEADER_WITH_REQUEST_HEADER, []],
        ['||example.com/Ad$match-case', messages.MATCH_CASE_WITHOUT_REGEXP, [UBO]],
        [String.raw`/Ad\d/$match-case`, messages.MATCH_CASE_WITHOUT_REGEXP, []],
    ])('%s: %s', (text, message, expected) => {
        for (const platform of [APP, EXTENSION, UBO]) {
            const count = validate(text, platform).filter((issue) => issue === `error: ${message}`).length;
            expect([platform.toString(), count]).toEqual([platform.toString(), expected.includes(platform) ? 1 : 0]);
        }
    });
});

describe('rule validator', () => {
    it.each([
        ['$$div:contains(ad) > p', Platform.AdgOsWindows, 1],
        ['$$div:contains(ad) > p', Platform.AdgExtChrome, 0],
        ['$$div[min-length="5"] > p', Platform.AdgOsWindows, 1],
        ['$$div > p:contains(ad)', Platform.AdgOsWindows, 0],
        ['$$div:contains(ad), body > p', Platform.AdgOsWindows, 0],
        ['||example.com##.ad', Platform.AdgAny, 1],
        ['||example.com##.ad', Platform.UboAny, 1],
        ['example.com/path##.ad', Platform.AdgAny, 1],
        // uBlock Origin accepts a path after the domain
        ['example.com/path##.ad', Platform.UboAny, 0],
        [String.raw`/example\.(com|org)/##.ad`, Platform.AdgAny, 0],
        ['example.org#$#ul:has(li)', Platform.AbpAny, 1],
        ['example.org#$#log a', Platform.AbpAny, 0],
        ['||example.com/path$file.js', Platform.AdgAny, 0],
        ['||example.com/ad$script.js', Platform.AdgAny, 1],
        ['/ad$script.js/', Platform.AdgAny, 0],
        ['||ex ample.com^', Platform.AdgAny, 1],
        ['/ex ample/', Platform.AdgAny, 0],
        ['1.2.3.4.5$network', Platform.AdgOsWindows, 1],
        [String.raw`$cookie=/a\,b/`, Platform.AdgOsWindows, 0],
        ['$cookie=/a,b/', Platform.AdgOsWindows, 1],
        ['$cookie=/a,b/', Platform.AdgExtChrome, 1],
    ])('%s for %s has %i issue(s)', (text, platform, count) => {
        expect(validate(text, platform)).toHaveLength(count);
    });

    it('names the lower-case modifier', () => {
        expect(validate('||example.com^$SCRIPT', Platform.UboAny)).toEqual([
            "error: Modifier names are case-sensitive: 'SCRIPT', use 'script'",
        ]);
        expect(validate('||example.com^$SCRIPT', Platform.AdgOsMac)).toEqual([
            "warn: Modifier names are written in lower case: 'SCRIPT'",
        ]);
    });
});

describe('false rejections', () => {
    /**
     * Counts the issues of a filter list. Conflicts are left out, because their
     * data is under review.
     *
     * @param fixture Fixture name.
     * @param platform Platform to validate against.
     *
     * @returns Issue counts by message.
     */
    const countIssues = (fixture: string, platform: Platform): Record<string, number> => {
        const counts: Record<string, number> = {};
        const text = readFileSync(new URL(`../fixtures/${fixture}.txt`, import.meta.url), 'utf8');
        for (const line of text.split(/\r?\n/)) {
            let issues: string[];
            try {
                issues = validate(line, platform);
            } catch {
                continue;
            }
            for (const issue of issues) {
                if (!issue.includes(VALIDATION_ERROR_PREFIX.CONFLICTS_WITH)) {
                    counts[issue] = (counts[issue] ?? 0) + 1;
                }
            }
        }
        return counts;
    };

    it.each([
        Platform.AdgOsWindows,
        Platform.AdgOsMac,
        Platform.AdgOsAndroid,
    ])('AdGuard Base on %s', (platform) => {
        expect(countIssues('ag-base', platform)).toEqual({
            // `||<IP address>^$network`: the apps discard these rules
            'error: The pattern of a `$network` rule must be an IP address or a regular expression': 2,
            // [library-defect] waits for an update of the compatibility data
            "error: Value is not allowed for the modifier: 'extension'": 7,
            "error: Non-existent modifier: 'xmlprune'": 2,
        });
    });

    it('uBlock Origin list', () => {
        expect(countIssues('ubo-filters', Platform.UboExtFirefox)).toEqual({
            // [library-defect] waits for an update of the compatibility data
            "error: Unknown scriptlet: 'disable-newtab-links'": 2,
            "error: Unknown scriptlet: 'nofab'": 10,
            "error: Unknown scriptlet: 'refresh-defuser'": 2,
            "error: Value is invalid for the modifier: 'replace'": 1,
            "error: Value is required for the modifier: 'removeparam'": 1,
        });
    });
});
