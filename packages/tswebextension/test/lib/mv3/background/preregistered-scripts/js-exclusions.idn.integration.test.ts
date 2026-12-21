import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { Filter } from '@adguard/dnr-converter';
import {
    CosmeticOption,
    Engine,
    FilterList,
    NetworkRule,
    Request,
    RequestType,
} from '@adguard/tsurlfilter';

import { USER_FILTER_ID } from '../../../../../src/lib/common/constants';
import { appContext } from '../../../../../src/lib/mv3/background/app-context';
import { preregisteredScriptsConfigValidator } from '../../../../../src/lib/mv3/background/configuration';
import { ContentScriptManager } from '../../../../../src/lib/mv3/background/content-script-manager';
import { engineApi } from '../../../../../src/lib/mv3/background/engine-api';
import FiltersApi from '../../../../../src/lib/mv3/background/filters-api';
import {
    computeRuleHash,
    MANIFEST_SCHEMA_VERSION,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/hasher';
import {
    getHostnameScriptRules,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/hostname-rule-resolver';
import {
    collectExceptionLines,
    resolveHostExclusions,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/js-exclusions';
import { parsePattern } from '../../../../../src/lib/mv3/background/preregistered-scripts/js-exclusions/pattern';
import { resolveScope } from '../../../../../src/lib/mv3/background/preregistered-scripts/js-exclusions/scope';
import { PatternReach, Scope } from '../../../../../src/lib/mv3/background/preregistered-scripts/js-exclusions/types';
import { clearManifestCache } from '../../../../../src/lib/mv3/background/preregistered-scripts/manifest-reader';
import {
    PreregisteredScriptsService,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/preregistered-scripts-service';

const UNICODE_HOST = 'жкхнсо.рф';
const ASCII_HOST = 'xn--f1aijeow.xn--p1ai';
const HOSTS = [ASCII_HOST, `www.${ASCII_HOST}`, 'unrelated.example'];

/**
 * Resolves the main-frame JS verdict using the engine's document and cosmetic slots.
 *
 * @param engine Engine to query.
 * @param url Page URL.
 *
 * @returns Whether the engine disables JS injection.
 */
const disablesJs = (engine: Engine, url: string): boolean => {
    const frameRule = engine.matchFrame(url);
    const option = engine
        .matchRequest(new Request(url, url, RequestType.Document), frameRule ?? undefined)
        .getCosmeticOption();
    return (option & CosmeticOption.CosmeticOptionJS) === 0;
};

describe('IDN preregistered script exclusions with the real engine', () => {
    afterEach(() => {
        engineApi.stopEngine();
        clearManifestCache();
        appContext.preregisteredScriptRules = undefined;
        appContext.preregisteredScriptRulesAtBoot = undefined;
        appContext.preregisteredScriptRulesAtBootFailed = undefined;
        appContext.preregisteredScripts = undefined;
        appContext.preregisteredScriptsKey = undefined;
        appContext.preregisteredScriptsRegistered = undefined;
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it.each([
        { exception: `@@||${UNICODE_HOST}/ads$document`, credentials: '' },
        { exception: `@@|https://user:pass@${UNICODE_HOST}/ads$document`, credentials: 'user:pass@' },
    ])('safely registers IDN hosts with exception $exception', async ({ exception, credentials }) => {
        const scripts = `${ASCII_HOST},unrelated.example#%#window.testFlag=1`;
        vi.spyOn(FiltersApi, 'loadFilterContent').mockResolvedValue(
            new FilterList(scripts, 1, FilterList.createEmptyConversionData()),
        );
        await engineApi.startEngine({
            localFilters: [new Filter(1, async () => scripts)],
            remoteFilters: [],
            userRulesFilter: new Filter(USER_FILTER_ID, async () => exception),
            allowlistRulesList: null,
            verbose: false,
        });

        expect(engineApi.matchFrame(`https://${credentials}${ASCII_HOST}/ads`)).not.toBeNull();
        expect(engineApi.matchFrame(`https://${credentials}${ASCII_HOST}/watch`)).toBeNull();
        const rules = getHostnameScriptRules(ASCII_HOST);
        expect(rules).toHaveLength(1);
        const hash = await computeRuleHash(rules[0]);
        vi.stubGlobal('chrome', {
            ...chrome,
            runtime: { ...chrome.runtime, getURL: (path: string): string => `chrome-extension://test/${path}` },
        });
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async (): Promise<unknown> => ({
                schemaVersion: MANIFEST_SCHEMA_VERSION,
                hashes: [hash],
                scriptletFiles: {},
            }),
        })));
        const sync = vi.spyOn(ContentScriptManager, 'sync').mockResolvedValue({ errors: [], failedScriptIds: [] });

        const coverage = await PreregisteredScriptsService.sync(
            true,
            [ASCII_HOST, 'unrelated.example'],
            'filters/preregistered-scripts',
        );

        expect(coverage.get('unrelated.example')).toEqual(new Set([hash]));
        const [, registrations] = sync.mock.calls[0];
        expect(registrations.find(({ id }) => id === ASCII_HOST)).toBeUndefined();
        expect(coverage.has(ASCII_HOST)).toBe(false);
        expect(registrations.find(({ id }) => id === 'unrelated.example')?.excludeMatches).toEqual([]);
    });

    it.each([
        { authority: `user:pass@${UNICODE_HOST}`, urlAuthority: `user:pass@${ASCII_HOST}`, related: true },
        { authority: `user@${UNICODE_HOST}`, urlAuthority: `user@${ASCII_HOST}`, related: true },
        { authority: UNICODE_HOST, urlAuthority: ASCII_HOST, related: true },
        { authority: `user:pass@${ASCII_HOST}`, urlAuthority: `user:pass@${ASCII_HOST}`, related: true },
        { authority: `user:*@${ASCII_HOST}`, urlAuthority: `user:pass@${ASCII_HOST}`, related: false },
        { authority: 'user:pass@*.xn--p1ai', urlAuthority: `user:pass@${ASCII_HOST}`, related: false },
    ])('keeps a matching authority $authority dynamic', async ({ authority, urlAuthority, related }) => {
        const content = `@@|https://${authority}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = `https://${urlAuthority}/ads`;
        expect(disablesJs(engine, url)).toBe(true);
        expect(disablesJs(engine, `https://${urlAuthority}/watch`)).toBe(false);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual(related ? [ASCII_HOST] : HOSTS);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('lets the engine distinguish missing or different credentials on a dynamic host', async () => {
        const content = `@@|https://user:pass@${UNICODE_HOST}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        for (const [authority, disabled] of [
            [`user:pass@${ASCII_HOST}`, true],
            [ASCII_HOST, false],
            [`user@${ASCII_HOST}`, false],
            [`user:other@${ASCII_HOST}`, false],
        ] as const) {
            expect(disablesJs(engine, `https://${authority}/ads`), authority).toBe(disabled);
        }

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual([ASCII_HOST]);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        'user:pass@жкх*.рф',
        'user:pass@жкх\u200bнсо.рф',
        `user:*@${UNICODE_HOST}`,
    ])('does not narrow an unsafe Unicode authority %s', async (authority) => {
        const content = `@@|https://${authority}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, `https://${authority}/ads`)).toBe(true);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual(HOSTS);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        'user:pass@foo%2eexample',
        'user:pass@foo..example',
        'user:pass@foo\\bar',
    ])('does not narrow an ambiguous ASCII authority %s', async (authority) => {
        const content = `@@|https://${authority}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, `https://${ASCII_HOST}/ads`)).toBe(false);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual(HOSTS);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('uses written badfilter identity for a credentialed keeping rule at higher priority', async () => {
        const disabling = `@@||${ASCII_HOST}/ads$jsinject`;
        const keeping = `@@|https://user:pass@${UNICODE_HOST}/ads$elemhide,important`;
        for (const cancelled of [false, true]) {
            const filters = [{ id: 1, content: disabling }, { id: 2, content: keeping }];
            if (cancelled) {
                filters.push({ id: 3, content: `${keeping},badfilter` });
            }
            // eslint-disable-next-line no-await-in-loop
            const engine = await Engine.createAsync({ filters });
            expect(disablesJs(engine, `https://user:pass@${ASCII_HOST}/ads`)).toBe(cancelled);
            const { dynamicHosts, exclusions } = resolveHostExclusions(
                filters.map(({ id, content }) => ({ filterId: id, lines: collectExceptionLines(content) })),
                [ASCII_HOST],
            );
            expect(dynamicHosts.has(ASCII_HOST)).toBe(!cancelled);
            expect(exclusions.get(ASCII_HOST)).toEqual(cancelled ? [`*://${ASCII_HOST}/ads*`] : undefined);
        }
    });

    it.each([
        { host: ASCII_HOST, dynamic: false },
        { host: '*.xn--p1ai', dynamic: true },
    ])('retains ASCII authority behavior without credentials: $host', async ({ host, dynamic }) => {
        const content = `@@|https://${host}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, `https://${ASCII_HOST}/ads`)).toBe(true);
        expect(disablesJs(engine, `https://${ASCII_HOST}/watch`)).toBe(false);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            [ASCII_HOST],
        );
        expect(dynamicHosts.has(ASCII_HOST)).toBe(dynamic);
        expect(exclusions.get(ASCII_HOST)).toEqual(dynamic ? undefined : [`https://${ASCII_HOST}/ads*`]);
    });

    it.each([
        {
            content: `@@||${ASCII_HOST}/ads$jsinject\n@@|https://user:pass@${UNICODE_HOST}/ads$elemhide,important`,
            disabled: false,
            dynamic: true,
        },
        {
            content: `@@||${ASCII_HOST}/ads$jsinject,important\n@@|https://user:pass@${UNICODE_HOST}/ads$elemhide`,
            disabled: true,
            dynamic: false,
        },
        {
            content: `@@|https://user:pass@${UNICODE_HOST}/ads$jsinject,important\n@@||${ASCII_HOST}/ads$elemhide`,
            disabled: true,
            dynamic: true,
        },
        {
            content: `@@|https://user:pass@${UNICODE_HOST}/ads$jsinject\n@@||${ASCII_HOST}/ads$elemhide,important`,
            disabled: false,
            dynamic: true,
        },
    ])('honors the engine priority for credentials: $content', async ({ content, disabled, dynamic }) => {
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const credentialed = `https://user:pass@${ASCII_HOST}/ads`;
        expect(disablesJs(engine, credentialed)).toBe(disabled);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            [ASCII_HOST],
        );
        expect(dynamicHosts.has(ASCII_HOST)).toBe(dynamic);
        expect(exclusions.get(ASCII_HOST)).toEqual(dynamic ? undefined : [`*://${ASCII_HOST}/ads*`]);
    });

    it('treats an invalid empty-host authority as unknown rather than excluding another rule', async () => {
        const content = `@@||${ASCII_HOST}/ads$jsinject\n@@|https://user:pass@$elemhide,important`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = `https://user:pass@${ASCII_HOST}/ads`;
        expect(disablesJs(engine, url)).toBe(false);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            [ASCII_HOST],
        );
        expect(dynamicHosts.has(ASCII_HOST)).toBe(true);
        expect(exclusions.has(ASCII_HOST)).toBe(false);
    });

    it.each([
        { authority: '[::1]', scheme: 'https' },
        { authority: 'alice@[::1]', scheme: 'https' },
        { authority: '[::1]:8443', scheme: 'https' },
        { authority: 'user:pass@[::1]:8443', scheme: 'https' },
        { authority: 'alice%40example.org@[::1]', scheme: 'https' },
        { authority: 'alice%40example.org@[::1]:443', scheme: 'https' },
        { authority: '[::1]:80', scheme: 'http' },
    ])('limits a literal IPv6 authority $scheme://$authority to IPv6 hosts', async ({ authority, scheme }) => {
        const content = `@@|${scheme}://${authority}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = `${scheme}://${authority}`;
        expect(disablesJs(engine, `${url}/ads`)).toBe(true);
        expect(disablesJs(engine, `${url}/watch`)).toBe(false);
        expect(disablesJs(engine, `${scheme}://example.com/ads`)).toBe(false);
        if (authority.endsWith(':443') || authority.endsWith(':80')) {
            // Browser URL serialization omits default ports; the engine receives
            // the supplied URL and must not be assumed to rewrite the rule.
            expect(disablesJs(engine, new URL(`${url}/ads`).href)).toBe(false);
        }

        const parsed = parsePattern(`|${scheme}://${authority}/ads`);
        expect(parsed.kind).toBe(PatternReach.Host);
        if (parsed.kind === PatternReach.Host) {
            expect(parsed.host.host).toBe('[::1]');
            expect(resolveScope(parsed.host, 'example.com')).toBe(Scope.Other);
            expect(resolveScope(parsed.host, '[::1]')).toBe(Scope.Unknown);
            expect(resolveScope(parsed.host, '::1')).toBe(Scope.Unknown);
        }
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['[::1]', '[0:0:0:0:0:0:0:1]', '[::2]', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['[::1]', '[0:0:0:0:0:0:0:1]', '[::2]']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        { authority: '[::1]', path: '/ads*' },
        { authority: 'alice@[::1]:8443', path: '/ads*tracker' },
    ])('keeps a wildcard path after IPv6 authority $authority conservative', async ({ authority, path }) => {
        const content = `@@|https://${authority}${path}$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = `https://${authority}/ads/tracker`;
        expect(disablesJs(engine, url)).toBe(true);
        expect(disablesJs(engine, `https://${authority}/watch`)).toBe(false);
        expect(disablesJs(engine, `https://example.com/?next=${authority}/ads/tracker`)).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['[::1]', '[0:0:0:0:0:0:0:1]', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['[::1]', '[0:0:0:0:0:0:0:1]', 'example.com']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        '|https://alice@[::1]',
        '|https://alice@[::1]?q',
        '|https://alice@[::1]^ads',
        '|https://alice@[::1]:bad/ads',
        '|https://alice@[::1]:/ads',
        '|https://alice@[::1]:443:80/ads',
        '|https://alice@[:::1]/ads',
        '|https://alice@[::1/ads',
        '|https://alice@[::1]\\ads',
        '|https://alice@@[::1]/ads',
        '|https://alice*@[::1]/ads',
        '|https://alice@[::*]/ads',
        '|https://*[::1]/ads',
        '|https://example.*[::1]/ads',
        '|https://alice@[::1]/a*',
        '|https://[::1]/ads*',
        '|https://alice@[::1]/a^',
        '|http*://alice@[::1]/ads',
        '||alice@[::1]/ads',
        'https://alice@[::1]/ads',
    ])('does not narrow ambiguous IPv6 pattern %s', (pattern) => {
        const parsed = parsePattern(pattern);
        expect(parsed.kind).toBe(PatternReach.Host);
        if (parsed.kind === PatternReach.Host) {
            expect(resolveScope(parsed.host, 'example.com')).toBe(Scope.Unknown);
            expect(resolveScope(parsed.host, '[::1]')).toBe(Scope.Unknown);
        }
    });

    it('does not classify IPv6-looking text inside a regular expression', () => {
        const parsed = parsePattern('/https?:\\/\\/.*\\[::1\\]/');
        expect(parsed.kind).toBe(PatternReach.Hostless);
    });

    it('does not classify brackets in userinfo as a bracketed host', async () => {
        const content = '@@|https://user[foo]@example.org/ads$document';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const raw = 'https://user[foo]@example.org/ads';
        const serialized = new URL(raw).href;
        expect(serialized).toBe('https://user%5Bfoo%5D@example.org/ads');
        expect(disablesJs(engine, raw)).toBe(true);
        expect(disablesJs(engine, serialized)).toBe(false);
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.org', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['example.org']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('preserves non-IPv6 bracketed hostname handling without credentials', async () => {
        const content = '@@|https://example.org[foo]/ads$document';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        // This raw URL is not a valid browser URL; it exercises the engine's
        // literal pattern matching, not a browser navigation.
        expect(disablesJs(engine, 'https://example.org[foo]/ads')).toBe(true);
        expect(disablesJs(engine, 'https://example.org/ads')).toBe(false);
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.org', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('keeps a malformed bracketed hostname with credentials unknown', () => {
        const content = '@@|https://alice@example.org[foo]/ads$document';
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.org', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['example.org', 'example.com']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        {
            pattern: '|https://alice@*[::1]/ads',
            url: 'https://alice@example.com/?next=[::1]/ads',
        },
        {
            pattern: '|http*://alice@[::1]/ads',
            url: 'https://example.com/?next=://alice@[::1]/ads',
        },
    ])('keeps a wildcard before an IPv6 host conservative: $pattern', async ({ pattern, url }) => {
        const content = `@@${pattern}$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, url)).toBe(true);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com', '[::1]'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['example.com', '[::1]']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('keeps a wildcard in bracketed userinfo unknown for other hosts', async () => {
        const content = '@@|https://user[*]@example.org/ads$document';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = 'https://user[foo]@example.com/?next=]@example.org/ads';
        expect(disablesJs(engine, url)).toBe(true);
        // URL serialization changes the raw brackets in credentials;
        // the test only establishes the engine's reach for the supplied URL.
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.org', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['example.org', 'example.com']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('keeps the real service plan and coverage for an unrelated hostname', async () => {
        const scripts = 'example.com#%#window.testFlag=1';
        const exception = '@@|https://alice@[::1]/ads$document';
        expect(preregisteredScriptsConfigValidator.safeParse({
            domains: ['example.com'],
            path: 'filters/preregistered-scripts',
        }).success).toBe(true);
        expect(preregisteredScriptsConfigValidator.safeParse({
            domains: ['[::1]'],
            path: 'filters/preregistered-scripts',
        }).success).toBe(false);

        vi.spyOn(FiltersApi, 'loadFilterContent').mockResolvedValue(
            new FilterList(scripts, 1, FilterList.createEmptyConversionData()),
        );
        await engineApi.startEngine({
            localFilters: [new Filter(1, async () => scripts)],
            remoteFilters: [],
            userRulesFilter: new Filter(USER_FILTER_ID, async () => exception),
            allowlistRulesList: null,
            verbose: false,
        });
        expect(engineApi.matchFrame('https://alice@[::1]/ads')).not.toBeNull();
        expect(engineApi.matchFrame('https://example.com/ads')).toBeNull();
        const rules = getHostnameScriptRules('example.com');
        expect(rules).toHaveLength(1);
        const hash = await computeRuleHash(rules[0]);
        vi.stubGlobal('chrome', {
            ...chrome,
            runtime: { ...chrome.runtime, getURL: (path: string): string => `chrome-extension://test/${path}` },
        });
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async (): Promise<unknown> => ({
                schemaVersion: MANIFEST_SCHEMA_VERSION,
                hashes: [hash],
                scriptletFiles: {},
            }),
        })));
        const sync = vi.spyOn(ContentScriptManager, 'sync').mockResolvedValue({ errors: [], failedScriptIds: [] });

        const coverage = await PreregisteredScriptsService.sync(true, ['example.com'], 'filters/preregistered-scripts');
        const [, registrations] = sync.mock.calls[0];
        expect(registrations.find(({ id }) => id === 'example.com')).toMatchObject({
            matches: ['*://example.com/*'],
            excludeMatches: [],
            runAt: 'document_start',
        });
        expect(coverage.get('example.com')).toEqual(new Set([hash]));
        expect(appContext.preregisteredScriptRules?.get('example.com')).toEqual(new Set([hash]));
    });

    it('does not let a literal IPv6 keeping rule shield an unrelated hostname', async () => {
        const content = '@@||example.com/ads$jsinject\n@@|https://alice@[::1]/ads$elemhide,important';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(true);
        expect(disablesJs(engine, 'https://example.com/watch')).toBe(false);
        expect(disablesJs(engine, 'https://alice@[::1]/ads')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com'],
        );
        expect(dynamicHosts.has('example.com')).toBe(false);
        expect(exclusions.get('example.com')).toEqual(['*://example.com/ads*']);
    });

    it('keeps an IPv6 keeping rule with a wildcard path as a conservative shield', async () => {
        const content = '@@||example.com/ads$jsinject\n@@|https://[::1]/ads*$elemhide,important';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(true);
        expect(disablesJs(engine, 'https://[::1]/ads/tracker')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com'],
        );
        expect(dynamicHosts.has('example.com')).toBe(true);
        expect(exclusions.has('example.com')).toBe(false);
    });

    it.each([
        { disabling: '$jsinject', keeping: '$elemhide,important', disabled: false },
        { disabling: '$jsinject,important', keeping: '$elemhide', disabled: true },
    ])('keeps the IPv6 host dynamic regardless of keeping priority', async ({ disabling, keeping, disabled }) => {
        const content = `@@|https://alice@[::1]/ads${disabling}\n@@|https://alice@[::1]/ads${keeping}`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, 'https://alice@[::1]/ads')).toBe(disabled);
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['[::1]', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['[::1]']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('retains an IPv6 keeping rule as a priority shield for a possible disabling rule', () => {
        const content = '@@||[::1]/ads$jsinject\n@@|https://alice@[::1]/ads$elemhide,important';
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['[::1]'],
        );
        expect(dynamicHosts.get('[::1]')).toContain('@@||[::1]/ads$jsinject');
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        {
            disabling: '$jsinject',
            keeping: '$elemhide,important',
            disabled: false,
            dynamic: true,
        },
        {
            disabling: '$jsinject,important',
            keeping: '$elemhide',
            disabled: true,
            dynamic: false,
        },
    ])('keeps a crossing wildcard shield according to priority', async ({
        disabling,
        keeping,
        disabled,
        dynamic,
    }) => {
        const content = `@@||example.com/ads${disabling}\n@@|https://*@[::1]/ads${keeping}`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = 'https://example.com/ads?next=@[::1]/ads';
        expect(disablesJs(engine, url)).toBe(disabled);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com'],
        );
        expect(dynamicHosts.has('example.com')).toBe(dynamic);
        expect(exclusions.get('example.com')).toEqual(dynamic ? undefined : ['*://example.com/ads*']);
    });

    it('keeps a wildcard IPv6 disabling rule dynamic when it crosses into the query', async () => {
        const content = '@@|https://*@[::1]/ads$document';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, 'https://example.com/?next=@[::1]/ads')).toBe(true);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com', '[::1]'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['example.com', '[::1]']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('keeps a wildcard before an IPv6 bracket dynamic when it crosses into a serialized query', async () => {
        const content = '@@|https://*[::1]/ads$document';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = new URL('https://example.com/?next=[::1]/ads').href;
        expect(url).toBe('https://example.com/?next=[::1]/ads');
        expect(disablesJs(engine, url)).toBe(true);
        expect(disablesJs(engine, new URL('https://example.com/watch').href)).toBe(false);
        expect(disablesJs(engine, new URL('https://[::1]/ads').href)).toBe(true);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com', '[::1]'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['example.com', '[::1]']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        {
            disabling: '$jsinject',
            keeping: '$elemhide,important',
            disabled: false,
            dynamic: true,
        },
        {
            disabling: '$jsinject,important',
            keeping: '$elemhide',
            disabled: true,
            dynamic: false,
        },
    ])('honors a wildcard-before-bracket keeping rule priority on a serialized URL', async ({
        disabling,
        keeping,
        disabled,
        dynamic,
    }) => {
        const content = `@@||example.com/ads${disabling}\n@@|https://*[::1]/ads${keeping}`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = new URL('https://example.com/ads?next=[::1]/ads').href;
        expect(url).toBe('https://example.com/ads?next=[::1]/ads');
        expect(disablesJs(engine, url)).toBe(disabled);
        expect(disablesJs(engine, new URL('https://example.com/ads').href)).toBe(true);
        expect(disablesJs(engine, new URL('https://[::1]/ads').href)).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com'],
        );
        expect(dynamicHosts.has('example.com')).toBe(dynamic);
        expect(exclusions.get('example.com')).toEqual(dynamic ? undefined : ['*://example.com/ads*']);
    });

    it.each([
        {
            disabling: '$jsinject',
            keeping: '$elemhide,important',
            disabled: false,
        },
        {
            disabling: '$jsinject,important',
            keeping: '$elemhide',
            disabled: true,
        },
    ])('keeps a crossing IPv6 disabling rule dynamic with an ordinary keeping rule', async ({
        disabling,
        keeping,
        disabled,
    }) => {
        const content = `@@|https://*@[::1]/ads${disabling}\n@@||example.com/ads${keeping}`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, 'https://example.com/ads?next=@[::1]/ads')).toBe(disabled);
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            ['example.com'],
        );
        expect(dynamicHosts.has('example.com')).toBe(true);
        expect(exclusions.has('example.com')).toBe(false);
    });

    it.each([false, true])('uses written badfilter identity for an IPv6 keeping rule: %s', async (cancelled) => {
        const disabling = '@@|https://alice@[::1]/ads$jsinject';
        const keeping = '@@|https://alice@[::1]/ads$elemhide,important';
        const filters = [{ id: 1, content: disabling }, { id: 2, content: keeping }];
        if (cancelled) {
            filters.push({ id: 3, content: `${keeping},badfilter` });
        }
        const engine = await Engine.createAsync({ filters });
        expect(disablesJs(engine, 'https://alice@[::1]/ads')).toBe(cancelled);
        expect(disablesJs(engine, 'https://example.com/ads')).toBe(false);
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            filters.map(({ id, content }) => ({ filterId: id, lines: collectExceptionLines(content) })),
            ['[::1]', 'example.com'],
        );
        expect([...dynamicHosts.keys()]).toEqual(['[::1]']);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('keeps a wildcard in userinfo dynamic when it reaches another hostname through the query', async () => {
        const content = `@@|https://user:*@${ASCII_HOST}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = `https://user:pass@unrelated.example/?next=@${ASCII_HOST}/ads`;
        expect(disablesJs(engine, url)).toBe(true);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual(HOSTS);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('keeps a wildcard userinfo keeping rule as a shield on another hostname', async () => {
        const content = `@@||${ASCII_HOST}/ads$jsinject\n`
            + '@@|https://user:*@unrelated.example/ads$elemhide,important';
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const url = `https://user:pass@${ASCII_HOST}/ads?next=@unrelated.example/ads`;
        expect(disablesJs(engine, url)).toBe(false);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            [ASCII_HOST],
        );
        expect(dynamicHosts.has(ASCII_HOST)).toBe(true);
        expect(exclusions.has(ASCII_HOST)).toBe(false);
    });

    it.each(['/path@token', '/path?next=@token', '/path#@token'])(
        'does not treat @ in %s as authority userinfo',
        async (path) => {
            const content = `@@|https://unrelated.example${path}$elemhide,important\n@@||${ASCII_HOST}/ads$jsinject`;
            const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
            expect(disablesJs(engine, `https://${ASCII_HOST}/ads`)).toBe(true);
            expect(disablesJs(engine, `https://unrelated.example${path}`)).toBe(false);

            const { dynamicHosts, exclusions } = resolveHostExclusions(
                [{ filterId: 1, lines: collectExceptionLines(content) }],
                [ASCII_HOST],
            );
            expect(dynamicHosts.has(ASCII_HOST)).toBe(false);
            expect(exclusions.get(ASCII_HOST)).toEqual([`*://${ASCII_HOST}/ads*`]);
        },
    );

    it('does not make a host dynamic for a keeping-only credential rule', async () => {
        const content = `@@|https://user:pass@${UNICODE_HOST}/ads$elemhide,important`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, `https://user:pass@${ASCII_HOST}/ads`)).toBe(false);

        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        `@@||${UNICODE_HOST}/ads$document`,
        `@@||${UNICODE_HOST.replace('.', '。')}/ads$document`,
        `@@||${UNICODE_HOST.toUpperCase()}/ads$document,match-case`,
        `@@|https://${UNICODE_HOST}/ads$document`,
    ])('keeps IDN literal exception %s dynamic for the hosts it can reach', async (content) => {
        const hosts = [...HOSTS, `sub.www.${ASCII_HOST}`, `other.${ASCII_HOST}`];
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            hosts,
        );
        const expected = content.startsWith('@@|https://')
            ? [ASCII_HOST]
            : [ASCII_HOST, `www.${ASCII_HOST}`, `sub.www.${ASCII_HOST}`, `other.${ASCII_HOST}`];
        expect([...dynamicHosts.keys()]).toEqual(expected);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it('honors a Unicode hostname exception source scope', () => {
        const blocked = `@@||${UNICODE_HOST}/ads$jsinject,domain=unrelated.example`;
        const allowed = `@@||${UNICODE_HOST}/ads$jsinject,domain=${UNICODE_HOST}`;
        for (const [content, expected] of [
            [blocked, []],
            [allowed, HOSTS.slice(0, 2)],
        ] as const) {
            const { dynamicHosts, exclusions } = resolveHostExclusions(
                [{ filterId: 1, lines: collectExceptionLines(content) }],
                HOSTS,
            );
            expect([...dynamicHosts.keys()], content).toEqual(expected);
            expect([...exclusions.entries()], content).toEqual([]);
        }
    });

    it('preserves written identity for cross-filter badfilter on Unicode host exceptions', async () => {
        const exception = `@@||${UNICODE_HOST}/ads$document`;
        for (const [badfilter, cancelled] of [
            [`${exception},badfilter`, true],
            [`@@||${ASCII_HOST}/ads$document,badfilter`, false],
        ] as const) {
            const filters = [{ id: 1, content: exception }, { id: 2, content: badfilter }];
            // eslint-disable-next-line no-await-in-loop
            const engine = await Engine.createAsync({ filters });
            const { dynamicHosts, exclusions } = resolveHostExclusions(
                filters.map(({ id, content }) => ({ filterId: id, lines: collectExceptionLines(content) })),
                HOSTS,
            );
            expect([...dynamicHosts.keys()], badfilter).toEqual(cancelled ? [] : HOSTS.slice(0, 2));
            expect([...exclusions.entries()], badfilter).toEqual([]);
            expect(disablesJs(engine, `https://${ASCII_HOST}/ads`), badfilter).toBe(!cancelled);
        }
    });

    it('honors the priority and badfilter of Unicode-host keeping rules', async () => {
        const disabling = `@@||${ASCII_HOST}/ads$jsinject`;
        const keeping = `@@||${UNICODE_HOST}/ads$elemhide,important`;
        for (const cancelled of [false, true]) {
            const filters = [{ id: 1, content: disabling }, { id: 2, content: keeping }];
            if (cancelled) {
                filters.push({ id: 3, content: `${keeping},badfilter` });
            }
            // eslint-disable-next-line no-await-in-loop
            const engine = await Engine.createAsync({ filters });
            const { dynamicHosts, exclusions } = resolveHostExclusions(
                filters.map(({ id, content }) => ({ filterId: id, lines: collectExceptionLines(content) })),
                HOSTS,
            );
            expect([...dynamicHosts.keys()]).toEqual(cancelled ? [] : HOSTS.slice(0, 2));
            expect([...exclusions.entries()]).toEqual(cancelled ? [
                [ASCII_HOST, [`*://${ASCII_HOST}/ads*`]],
                [`www.${ASCII_HOST}`, [`*://www.${ASCII_HOST}/ads*`]],
            ] : []);
            expect(disablesJs(engine, `https://${ASCII_HOST}/ads`)).toBe(cancelled);
        }
    });

    it('does not let a lower-priority Unicode keeping rule shield a disabling exception', async () => {
        const content = `@@||${ASCII_HOST}/ads$jsinject,important\n@@||${UNICODE_HOST}/ads$elemhide`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([
            [ASCII_HOST, [`*://${ASCII_HOST}/ads*`]],
            [`www.${ASCII_HOST}`, [`*://www.${ASCII_HOST}/ads*`]],
        ]);
        expect(disablesJs(engine, `https://${ASCII_HOST}/ads`)).toBe(true);
    });

    it('does not normalize Unicode wildcard hosts and keeps possible matches dynamic', () => {
        const content = '@@||жкх*.рф/ads$document';
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual(HOSTS);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        UNICODE_HOST,
        UNICODE_HOST.replace('.', '。'),
        `.${UNICODE_HOST}`,
    ])('keeps bare Unicode host %s dynamic when it can match a URL', async (host) => {
        const content = `@@${host}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual(HOSTS);
        expect([...exclusions.entries()]).toEqual([]);
        expect(disablesJs(engine, `https://${ASCII_HOST}/ads`)).toBe(!host.startsWith('.'));
        expect(disablesJs(engine, `https://unrelated.example/${host}/ads`)).toBe(true);
    });

    it('keeps a bare Unicode keeping exception as a possible shield on other hosts', async () => {
        const content = `@@||unrelated.example/ads$jsinject\n@@${UNICODE_HOST}$elemhide,important`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );

        const url = `https://unrelated.example/ads?next=${UNICODE_HOST}`;
        expect(disablesJs(engine, url)).toBe(false);
        expect(dynamicHosts.has('unrelated.example')).toBe(true);
        expect(exclusions.has('unrelated.example')).toBe(false);
    });

    it('preserves ASCII wildcard and bare-host fallback for hosts they reach', () => {
        for (const [content, expected] of [
            [`@@${ASCII_HOST}/ads$document`, HOSTS.slice(0, 2)],
            ['@@||*.xn--p1ai/ads$document', HOSTS.slice(0, 2)],
            ['@@|https://*.xn--p1ai/ads$document', HOSTS.slice(0, 2)],
        ] as const) {
            const { dynamicHosts, exclusions } = resolveHostExclusions(
                [{ filterId: 1, lines: collectExceptionLines(content) }],
                HOSTS,
            );
            expect([...dynamicHosts.keys()], content).toEqual(expected);
            expect([...exclusions.entries()], content).toEqual([]);
        }
    });

    it('keeps unterminated Unicode-host patterns dynamic on longer hostnames', async () => {
        const content = `@@||${UNICODE_HOST}$document`;
        const longHost = `${ASCII_HOST}x`;
        const { dynamicHosts, exclusions } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            [longHost, 'unrelated.example'],
        );
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        expect(disablesJs(engine, `https://${longHost}/`)).toBe(true);
        expect([...dynamicHosts.keys()]).toEqual([longHost]);
        expect([...exclusions.entries()]).toEqual([]);
    });

    it.each([
        { name: 'Unicode', host: UNICODE_HOST, mayFallback: true },
        { name: 'punycode', host: ASCII_HOST, mayFallback: false },
    ])('routes a $name host exception to its registrations', async ({ host, mayFallback }) => {
        const content = `@@||${host}/ads$document`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        for (const hostname of HOSTS) {
            for (const path of ['/ads', '/watch']) {
                const url = `https://${hostname}${path}`;
                expect(disablesJs(engine, url), url)
                    .toBe(hostname !== 'unrelated.example' && path === '/ads');
            }
        }

        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect(dynamicHosts.has('unrelated.example')).toBe(false);
        expect(exclusions.has('unrelated.example')).toBe(false);
        for (const hostname of HOSTS.slice(0, 2)) {
            if (dynamicHosts.has(hostname)) {
                expect(mayFallback).toBe(true);
                expect(exclusions.has(hostname)).toBe(false);
            } else {
                expect(exclusions.get(hostname)).toEqual([`*://${hostname}/ads*`]);
            }
        }
    });

    it('checks modifiers without matching the path when scanning an IDN-scoped exception', async () => {
        const content = `@@||${ASCII_HOST}/ads$jsinject,domain=${UNICODE_HOST}`;
        const rule = new NetworkRule(content);
        const rootUrl = `https://${ASCII_HOST}/`;
        const root = new Request(rootUrl, rootUrl, RequestType.Document);
        const unrelated = new Request('https://unrelated.example/', 'https://unrelated.example/', RequestType.Document);

        // The scanner evaluates modifiers on the root request and the pattern
        // separately. A full match here would discard this path exception.
        expect(rule.matchModifiers(root)).toBe(true);
        expect(rule.match(root)).toBe(false);
        expect(rule.matchModifiers(unrelated)).toBe(false);

        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );
        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([
            [ASCII_HOST, [`*://${ASCII_HOST}/ads*`]],
            [`www.${ASCII_HOST}`, [`*://www.${ASCII_HOST}/ads*`]],
        ]);

        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        for (const hostname of HOSTS) {
            for (const path of ['/ads', '/watch']) {
                const url = `https://${hostname}${path}`;
                expect(disablesJs(engine, url), url)
                    .toBe(hostname !== 'unrelated.example' && path === '/ads');
            }
        }
    });

    it('does not apply the IDN pattern guard during modifier matching', () => {
        const rule = new NetworkRule(`@@||${UNICODE_HOST}/ads$document,domain=example.com`);
        const target = 'https://unrelated.example/ads';
        const allowedSource = new Request(target, 'https://example.com/', RequestType.Document);
        const deniedSource = new Request(target, 'https://other.example/', RequestType.Document);
        const wrongType = new Request(target, 'https://example.com/', RequestType.Image);

        expect(rule.matchModifiers(allowedSource)).toBe(true);
        expect(rule.match(allowedSource)).toBe(false);
        expect(rule.matchModifiers(deniedSource)).toBe(false);
        expect(rule.matchModifiers(wrongType)).toBe(false);
    });

    it('does not turn a third-party IDN exception into a first-party exclusion', async () => {
        const content = `@@||${ASCII_HOST}/ads$jsinject,domain=example.com`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );

        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([]);
        const url = `https://${ASCII_HOST}/ads`;
        for (const [source, disabled] of [
            ['https://example.com/', true],
            ['https://other.example/', false],
            [`https://${ASCII_HOST}/`, false],
        ] as const) {
            const option = engine.matchRequest(new Request(url, source, RequestType.Document)).getCosmeticOption();
            expect((option & CosmeticOption.CosmeticOptionJS) === 0, source).toBe(disabled);
        }
    });

    it('keeps IDN domain-scoped wildcard exceptions dynamic, including their cross-filter cancellation', async () => {
        const exception = `@@*/ads$document,domain=${UNICODE_HOST}`;
        for (const cancelled of [false, true]) {
            const filters = [{ id: 1, content: exception }];
            if (cancelled) {
                filters.push({ id: 2, content: `${exception},badfilter` });
            }
            // eslint-disable-next-line no-await-in-loop
            const engine = await Engine.createAsync({ filters });
            const { exclusions, dynamicHosts } = resolveHostExclusions(
                filters.map(({ id, content }) => ({ filterId: id, lines: collectExceptionLines(content) })),
                HOSTS,
            );

            expect([...dynamicHosts.keys()]).toEqual(cancelled ? [] : HOSTS.slice(0, 2));
            expect([...exclusions.entries()]).toEqual([]);
            for (const hostname of HOSTS) {
                for (const path of ['/ads', '/watch']) {
                    const url = `https://${hostname}${path}`;
                    expect(disablesJs(engine, url), `${url}, cancelled=${cancelled}`)
                        .toBe(!cancelled && hostname !== 'unrelated.example' && path === '/ads');
                }
            }
        }
    });

    it('ignores an IDN domain-table document exception and retains the disabling path', async () => {
        const content = `@@*$urlblock,domain=${UNICODE_HOST}\n@@||${ASCII_HOST}/video$jsinject`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );

        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([
            [ASCII_HOST, [`*://${ASCII_HOST}/video*`]],
            [`www.${ASCII_HOST}`, [`*://www.${ASCII_HOST}/video*`]],
        ]);
        for (const hostname of HOSTS) {
            for (const path of ['/video', '/watch']) {
                const url = `https://${hostname}${path}`;
                expect(disablesJs(engine, url), url)
                    .toBe(hostname !== 'unrelated.example' && path === '/video');
            }
        }
    });

    it('uses converted IDN shortcuts for document-slot routing', async () => {
        const content = `@@é。$urlblock,domain=${UNICODE_HOST}\n@@||${ASCII_HOST}/video$jsinject`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );

        // The keeping rule is indexed by its converted shortcut, not the
        // domains table. It can therefore win the main-frame document slot.
        expect([...dynamicHosts.keys()]).toEqual(HOSTS.slice(0, 2));
        expect([...exclusions.entries()]).toEqual([]);
        for (const hostname of HOSTS) {
            const url = `https://${hostname}/video?next=é。`;
            const frameRule = engine.matchFrame(url);
            expect(Boolean(frameRule), url).toBe(hostname !== 'unrelated.example');
            expect(disablesJs(engine, url), url).toBe(false);
        }
    });

    it('keeps only the IDN-scoped host dynamic for a bare path exception', async () => {
        const content = `@@ads/track$document,domain=${UNICODE_HOST}`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );

        expect([...dynamicHosts.keys()]).toEqual(HOSTS.slice(0, 2));
        expect([...exclusions.entries()]).toEqual([]);
        for (const hostname of HOSTS) {
            for (const path of ['/ads/track', '/watch']) {
                const url = `https://${hostname}${path}`;
                expect(disablesJs(engine, url), url)
                    .toBe(hostname !== 'unrelated.example' && path === '/ads/track');
            }
        }
    });

    it('uses an IDN domain-scoped keeping exception to shield a disabling path', async () => {
        const content = `@@ads/track$elemhide,important,domain=${UNICODE_HOST}\n@@||${ASCII_HOST}/ads/track$jsinject`;
        const engine = await Engine.createAsync({ filters: [{ id: 1, content }] });
        const { exclusions, dynamicHosts } = resolveHostExclusions(
            [{ filterId: 1, lines: collectExceptionLines(content) }],
            HOSTS,
        );

        expect([...dynamicHosts.keys()]).toEqual(HOSTS.slice(0, 2));
        expect([...exclusions.entries()]).toEqual([]);
        for (const hostname of HOSTS) {
            for (const path of ['/ads/track', '/watch']) {
                const url = `https://${hostname}${path}`;
                expect(disablesJs(engine, url), url).toBe(false);
            }
        }
    });

    it('resolves a written IDN exception and its badfilter across filter lists', async () => {
        const content = `@@||${UNICODE_HOST}/ads$document`;
        const badfilter = `${content},badfilter`;
        const engine = await Engine.createAsync({
            filters: [{ id: 1, content }, { id: 2, content: badfilter }],
        });
        const { exclusions, dynamicHosts } = resolveHostExclusions([
            { filterId: 1, lines: collectExceptionLines(content) },
            { filterId: 2, lines: collectExceptionLines(badfilter) },
        ], HOSTS);

        expect([...dynamicHosts.keys()]).toEqual([]);
        expect([...exclusions.entries()]).toEqual([]);
        for (const hostname of HOSTS) {
            const url = `https://${hostname}/ads`;
            expect(disablesJs(engine, url), url).toBe(false);
        }
    });
});
