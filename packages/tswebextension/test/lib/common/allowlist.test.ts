import {
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';

import { Engine } from '@adguard/tsurlfilter';

import { ALLOWLIST_FILTER_ID } from '../../../src/lib/common/constants';
import { Allowlist } from '../../../src/lib/mv2/background/allowlist';
import { AllowlistApi } from '../../../src/lib/mv3/background/allowlist-api';
import { createNetworkRule } from '../../helpers/rule-creator';
import { getConfigurationMv2Fixture } from '../mv2/background/fixtures/configuration';
import { getConfigurationMv3Fixture } from '../mv3/fixtures/configuration';

/**
 * Beginning of the rule generated for an entry without the `*.` prefix: the URL start, which
 * makes the domain match the URL host, the optional credentials and the optional `www.`
 * subdomain.
 */
const DOMAIN_RULE_START = String.raw`@@/^(?:https?|wss?):\/\/(?:[^\/\\?#]*@)?(?:[w]{3}[.])?`;

/**
 * End of the rule generated for an entry without the `*.` prefix: the host end — an optional root
 * label dot, an optional port, the path, the query, the fragment or the end of the URL — and the
 * modifiers.
 */
const DOMAIN_RULE_END = String.raw`(?:[.])?(?::\d*)?(?:[\/\\?#]|$)/$document,important`;

/**
 * Wildcard of an entry: any characters of the host, but not the authority delimiters.
 */
const DOMAIN_WILDCARD = String.raw`[^\/\\?#@]*`;

/**
 * Beginning of the rule generated for an entry with the `*.` prefix: the URL start and the
 * subdomains, each ending with a dot.
 */
const SUBDOMAIN_RULE_START = String.raw`@@/^(?:https?|wss?):\/\/(?:[^\/\\?#]*@)?(?:[^\/\\?#@.]+[.])*`;

/**
 * Creates an engine with the given allowlist rules, the way the application loads them.
 *
 * @param rules Allowlist rules.
 *
 * @returns Engine with the rules loaded.
 */
const createEngine = (rules: string): Engine => Engine.createSync({
    filters: [{
        id: ALLOWLIST_FILTER_ID,
        content: rules,
    }],
});

/**
 * Creates an engine the way MV3 configures the allowlist for the given entries.
 *
 * @param entries Allowlist entries.
 *
 * @returns Engine with the generated rules.
 */
const createMv3Engine = (entries: string[]): Engine => {
    const config = getConfigurationMv3Fixture();

    config.allowlist = entries;
    config.settings.allowlistEnabled = true;

    const allowlistApi = new AllowlistApi();
    allowlistApi.configure(config);

    return createEngine(allowlistApi.getAllowlistRules() ?? '');
};

describe('Allowlist Api', () => {
    let allowlist: Allowlist;

    beforeEach(() => {
        allowlist = new Allowlist();
    });

    describe('configure method', () => {
        const cases = [
            { input: ['example.com'], expected: ['example.com'] },
            { input: ['EXAMPLE.COM'], expected: ['example.com'] },
            { input: ['  Example.COM \t'], expected: ['example.com'] },
            { input: [' \tWWW.Example.COM\n'], expected: ['example.com'] },
            { input: ['www.example.com'], expected: ['example.com'] },
            { input: ['sub.example.com'], expected: ['sub.example.com'] },
            { input: ['www.sub.example.com'], expected: ['sub.example.com'] },
            { input: ['www.sub.sub.example.com'], expected: ['sub.sub.example.com'] },
            // A path is not a part of an entry: settings import and old profiles may carry one.
            { input: ['example.com/path'], expected: ['example.com'] },
            { input: ['www.example.com/path?query'], expected: ['example.com'] },
            // `www.*` describes the hosts under `www.`, so the prefix is kept.
            { input: ['www.*'], expected: ['www.*'] },
            // Entries that produce no rule are dropped, so no consumer sees a match-all domain.
            { input: ['*'], expected: [] },
            { input: ['**'], expected: [] },
            { input: ['*.'], expected: [] },
            { input: ['www.', 'example.com'], expected: ['example.com'] },
            // An entry that fails rule creation, e.g. a hosts-file line from an import, is dropped
            // instead of reaching the generated rules or the DNR `$to` list.
            { input: ['0.0.0.0 example.com'], expected: [] },
            { input: ['0.0.0.0 example.com', 'example.org'], expected: ['example.org'] },
        ];

        it.each(cases)('should parse $input to $expected for MV2', ({ input, expected }) => {
            const config = getConfigurationMv2Fixture();

            config.allowlist = input;

            allowlist.configure(config);

            expect(allowlist.domains).toStrictEqual(expected);
        });

        it.each(cases)('should parse $input to $expected for MV3', ({ input, expected }) => {
            const config = getConfigurationMv3Fixture();

            config.allowlist = input;

            allowlist.configure(config);

            expect(allowlist.domains).toStrictEqual(expected);
        });
    });

    describe('getAllowlistRules method', () => {
        const cases = [
            {
                title: 'should return filter list, when API is enabled and  not inverted',
                enabled: true,
                inverted: false,
                expected: `${DOMAIN_RULE_START}example\\.com${DOMAIN_RULE_END}`,
            },
            {
                title: 'should return null, when API is enabled and inverted',
                enabled: true,
                inverted: true,
                expected: null,
            },
            {
                title: 'should return null, when API is disabled and not inverted',
                enabled: false,
                inverted: false,
                expected: null,
            },
            {
                title: 'should return null, when allowlist is disabled and inverted',
                enabled: false,
                inverted: true,
                expected: null,
            },
        ];

        it.each(cases)('$title', ({
            enabled,
            inverted,
            expected,
        }) => {
            const config = getConfigurationMv2Fixture();

            config.allowlist = ['example.com'];
            config.settings.allowlistEnabled = enabled;
            config.settings.allowlistInverted = inverted;

            allowlist.configure(config);

            expect(allowlist.getAllowlistRules()).toStrictEqual(expected);
        });
    });

    describe('static createAllowlistRule method', () => {
        it('should return null, when domain is empty', () => {
            expect(Allowlist.createAllowlistRule('')).toBeNull();
        });

        describe('should return network rule for valid allowlist domain', () => {
            const testCases = [
                {
                    domain: 'example.com',
                    expected: `${DOMAIN_RULE_START}example\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: 'sub.example.com',
                    expected: `${DOMAIN_RULE_START}sub\\.example\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: 'example.*',
                    expected: `${DOMAIN_RULE_START}example\\.${DOMAIN_WILDCARD}${DOMAIN_RULE_END}`,
                },
                {
                    domain: 'example.*.com',
                    expected: `${DOMAIN_RULE_START}example\\.${DOMAIN_WILDCARD}\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: '*.example.com',
                    expected: `${SUBDOMAIN_RULE_START}example\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: '*.sub.example.*',
                    expected: `${SUBDOMAIN_RULE_START}sub\\.example\\.${DOMAIN_WILDCARD}${DOMAIN_RULE_END}`,
                },
                {
                    domain: '*example.com',
                    expected: `${DOMAIN_RULE_START}${DOMAIN_WILDCARD}example\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: 'example*.com',
                    expected: `${DOMAIN_RULE_START}example${DOMAIN_WILDCARD}\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: 'exam*ple.com',
                    expected: `${DOMAIN_RULE_START}exam${DOMAIN_WILDCARD}ple\\.com${DOMAIN_RULE_END}`,
                },
                {
                    domain: '*.example*.com',
                    expected: `${SUBDOMAIN_RULE_START}example${DOMAIN_WILDCARD}\\.com${DOMAIN_RULE_END}`,
                },
            ];

            it.each(testCases)('should return $expected rule for $domain', ({ domain, expected }) => {
                const rule = Allowlist.createAllowlistRule(domain)!;

                expect(rule).not.toBeUndefined();
                expect(rule).toEqual(createNetworkRule(expected, ALLOWLIST_FILTER_ID));
                expect(rule.getFilterListId()).toBe(ALLOWLIST_FILTER_ID);
            });
        });
    });

    describe('getAllowlistRules matching in MV2', () => {
        let engine: Engine;

        beforeAll(() => {
            const config = getConfigurationMv2Fixture();

            config.allowlist = ['example.com'];
            config.settings.allowlistEnabled = true;

            // A local instance: the suite-scoped `allowlist` is created in the outer `beforeEach`,
            // which runs after this hook.
            const mv2Allowlist = new Allowlist();
            mv2Allowlist.configure(config);

            engine = createEngine(mv2Allowlist.getAllowlistRules()!);
        });

        const matchingCases = [
            { url: 'https://example.com/' },
            { url: 'https://example.com:8080/' },
        ];

        it.each(matchingCases)('matches $url', ({ url }) => {
            expect(engine.matchFrame(url)).not.toBeNull();
        });

        const notMatchingCases = [
            { url: 'https://example.community/' },
            { url: 'https://evil.org//example.com/' },
        ];

        it.each(notMatchingCases)('does not match $url', ({ url }) => {
            expect(engine.matchFrame(url)).toBeNull();
        });
    });

    describe('getAllowlistRules matching in MV3', () => {
        let engine: Engine;

        beforeAll(() => {
            const config = getConfigurationMv3Fixture();

            config.allowlist = ['example.com'];
            config.settings.allowlistEnabled = true;

            const allowlistApi = new AllowlistApi();
            allowlistApi.configure(config);

            engine = createEngine(allowlistApi.getAllowlistRules()!);
        });

        const matchingCases = [
            { url: 'https://example.com/' },
            // MV3 adds a `*.` twin for every entry to mirror DNR domain matching.
            { url: 'https://sub.example.com/' },
        ];

        it.each(matchingCases)('matches $url', ({ url }) => {
            expect(engine.matchFrame(url)).not.toBeNull();
        });

        const notMatchingCases = [
            { url: 'https://example.community/' },
            { url: 'https://example.com.evil.org/' },
            { url: 'https://evil.org//example.com/' },
        ];

        it.each(notMatchingCases)('does not match $url', ({ url }) => {
            expect(engine.matchFrame(url)).toBeNull();
        });
    });

    describe('getAllowlistRules matching in MV3 for an entry without a domain', () => {
        it('does not allowlist anything for a bare `*` entry', () => {
            const engine = createMv3Engine(['*']);

            expect(engine.matchFrame('https://a.com/')).toBeNull();
            expect(engine.matchFrame('https://www.a.com/')).toBeNull();
        });

        it('does not allowlist anything for a bare `**` entry', () => {
            const engine = createMv3Engine(['**']);

            expect(engine.matchFrame('https://a.com/')).toBeNull();
        });

        it('does not allowlist anything for a padded bare `*` entry', () => {
            const engine = createMv3Engine([' * ']);

            expect(engine.matchFrame('https://a.com/')).toBeNull();
        });

        it('keeps the documented full wildcard `*.*`', () => {
            const engine = createMv3Engine(['*.*']);

            expect(engine.matchFrame('https://a.com/')).not.toBeNull();
            expect(engine.matchFrame('https://localhost/')).not.toBeNull();
        });
    });

    describe('getAllowlistRules matching in MV3 for a wildcard entry', () => {
        const matchingCases = [
            // A wildcard entry covers the hosts it describes, and its `*.` twin adds their subdomains.
            { entries: ['example.*'], url: 'https://example.com/' },
            { entries: ['example.*'], url: 'https://sub.example.org/' },
            { entries: ['*example.com'], url: 'https://myexample.com/' },
        ];

        it.each(matchingCases)('matches $url for $entries', ({ entries, url }) => {
            expect(createMv3Engine(entries).matchFrame(url)).not.toBeNull();
        });

        const notMatchingCases = [
            // The `*.` twin stays within the host, so it cannot reach the userinfo or the path.
            { entries: ['example.*'], url: 'https://example.com@evil.org/' },
            { entries: ['example.*'], url: 'https://evil.org//example.com/' },
            { entries: ['*example.com'], url: 'https://example.com@evil.org/' },
            { entries: ['*example.com'], url: 'https://evil.org//example.com/' },
            { entries: ['*example.com'], url: 'https://evil.org/?url=//example.com/' },
        ];

        it.each(notMatchingCases)('does not match $url for $entries', ({ entries, url }) => {
            expect(createMv3Engine(entries).matchFrame(url)).toBeNull();
        });
    });

    describe('getAllowlistRules matching for short and www entries', () => {
        const matchingCases = [
            // A short domain must not lose its own rule to the `www.` group of the pattern.
            { entries: ['t.me'], url: 'https://t.me/' },
            { entries: ['t.me'], url: 'https://www.t.me/' },
            { entries: ['a'], url: 'https://a/' },
            { entries: ['*.a'], url: 'https://a/' },
        ];

        it.each(matchingCases)('matches $url for $entries', ({ entries, url }) => {
            const config = getConfigurationMv2Fixture();

            config.allowlist = entries;
            config.settings.allowlistEnabled = true;

            const mv2Allowlist = new Allowlist();
            mv2Allowlist.configure(config);

            expect(createEngine(mv2Allowlist.getAllowlistRules() ?? '').matchFrame(url)).not.toBeNull();
            expect(createMv3Engine(entries).matchFrame(url)).not.toBeNull();
        });

        it('builds the MV3 twin from the normalized entry', () => {
            // `www.example.com` is normalized to `example.com` first, so the twin covers the real
            // subdomains instead of `*.www.example.com`.
            expect(createMv3Engine(['www.example.com']).matchFrame('https://sub.example.com/')).not.toBeNull();
        });

        const notMatchingCases = [
            { entries: ['t.me'], url: 'https://evil.org//t.me/' },
            { entries: ['t.me'], url: 'https://t.me.evil.org/' },
        ];

        it.each(notMatchingCases)('does not match $url for $entries', ({ entries, url }) => {
            expect(createMv3Engine(entries).matchFrame(url)).toBeNull();
        });
    });

    describe('isDomainListed method', () => {
        const cases = [
            // A `*.` entry covers the apex and every subdomain depth in both manifests.
            {
                entries: ['*.example.com'], host: 'example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['*.example.com'], host: 'b.example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['*.example.com'], host: 'a.b.example.com', expectedMv2: true, expectedMv3: true,
            },
            // A wildcard TLD covers every TLD in MV2 and the DNR-expanded popular TLDs in MV3.
            {
                entries: ['example.*'], host: 'example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['example.*'], host: 'www.example.co.uk', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['example.*'], host: 'b.example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['example.*'], host: 'a.b.example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['example.*'], host: 'example.ly', expectedMv2: true, expectedMv3: false,
            },
            // A plain entry covers the host and `www.`; MV3 adds the `*.` twin for DNR.
            {
                entries: ['example.com'], host: 'example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['example.com'], host: 'www.example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['example.com'], host: 'b.example.com', expectedMv2: false, expectedMv3: true,
            },
            {
                entries: ['example.com'], host: 'a.b.example.com', expectedMv2: false, expectedMv3: true,
            },
            // `www.*` keeps the prefix: it describes the hosts under `www.`, which DNR narrows to
            // the popular TLDs like every other wildcard TLD entry.
            {
                entries: ['www.*'], host: 'www.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['www.*'], host: 'www.example.com', expectedMv2: true, expectedMv3: false,
            },
            {
                entries: ['www.*'], host: 'example.com', expectedMv2: false, expectedMv3: false,
            },
            // A wildcard inside a label is matched literally by the rules, but DNR drops it.
            {
                entries: ['*example.com'], host: 'myexample.com', expectedMv2: true, expectedMv3: false,
            },
            {
                entries: ['*example.com'], host: 'example.com', expectedMv2: true, expectedMv3: false,
            },
            {
                entries: ['example.co*'], host: 'example.community', expectedMv2: true, expectedMv3: false,
            },
            // The full wildcard selects every host; no inverted DNR rule is needed to filter them.
            {
                entries: ['*.*'], host: 'example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['*.*'], host: 'other.org', expectedMv2: true, expectedMv3: true,
            },
            // Unrelated hosts, partial-label hosts and empty lists stay unselected.
            {
                entries: ['other.org', 'example.*'], host: 'b.example.com', expectedMv2: true, expectedMv3: true,
            },
            {
                entries: ['*.example.com'], host: 'example.com.evil.org', expectedMv2: false, expectedMv3: false,
            },
            {
                entries: ['example.*'], host: 'other.org', expectedMv2: false, expectedMv3: false,
            },
            {
                entries: [], host: 'example.com', expectedMv2: false, expectedMv3: false,
            },
            // An imported entry without an allowlist rule is dropped, so no host matches it.
            {
                entries: ['0.0.0.0 example.com'], host: 'example.com', expectedMv2: false, expectedMv3: false,
            },
        ];

        it.each(cases)('matches $host against $entries', ({
            entries,
            host,
            expectedMv2,
            expectedMv3,
        }) => {
            const mv2Config = getConfigurationMv2Fixture();
            mv2Config.allowlist = entries;
            mv2Config.settings.allowlistEnabled = true;
            mv2Config.settings.allowlistInverted = true;
            allowlist.configure(mv2Config);

            expect(allowlist.isDomainListed(host)).toBe(expectedMv2);

            const mv3Config = getConfigurationMv3Fixture();
            mv3Config.allowlist = entries;
            mv3Config.settings.allowlistEnabled = true;
            mv3Config.settings.allowlistInverted = true;
            const allowlistApi = new AllowlistApi();
            allowlistApi.configure(mv3Config);

            expect(allowlistApi.isDomainListed(host)).toBe(expectedMv3);
        });

        it('rebuilds the match when the entry list is assigned directly', () => {
            const mv2 = new Allowlist();
            mv2.domains = ['example.com'];
            expect(mv2.isDomainListed('example.com')).toBe(true);
            expect(mv2.isDomainListed('other.org')).toBe(false);

            mv2.domains = ['other.org'];
            expect(mv2.isDomainListed('example.com')).toBe(false);
            expect(mv2.isDomainListed('other.org')).toBe(true);
        });
    });
});
