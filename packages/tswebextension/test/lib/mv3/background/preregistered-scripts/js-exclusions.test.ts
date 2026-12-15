import { describe, expect, it } from 'vitest';

import {
    collectExceptionLines,
    type JsExclusions,
    resolveHostExclusions,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/js-exclusions';

const HOSTNAMES = ['youtube.com', 'www.youtube.com'];

/**
 * Runs the scan over the given filter lists.
 *
 * @param lists Filter id and raw content of each source.
 * @param hostnames Hostnames to build exclusions for.
 *
 * @returns Scan result.
 */
const scan = (
    lists: { filterId: number; content: string; unsafeIgnored?: boolean }[],
    hostnames: string[] = HOSTNAMES,
): JsExclusions => resolveHostExclusions(
    lists.map(({ filterId, content, unsafeIgnored }) => ({
        filterId,
        lines: collectExceptionLines(content),
        unsafeIgnored,
    })),
    hostnames,
);

describe('resolveHostExclusions', () => {
    it('keeps only the affected hosts dynamic for bare authority exceptions', () => {
        const { dynamicHosts, exclusions } = scan([
            { filterId: 2, content: '@@localhost/ads$document\n@@example.com:8080/ads$document' },
        ], ['localhost', 'example.com', 'unrelated.org']);

        expect([...dynamicHosts.keys()]).toEqual(['localhost', 'example.com']);
        expect(exclusions.size).toBe(0);
    });

    it.each([
        '@@ads/track$document,domain=example.com',
        '@@localhost/ads$document,domain=example.com',
        '@@localhost:8080/ads$document,domain=example.com',
        '@@example.org:8080/ads$document,domain=example.com',
    ])('preserves the host-less $domain fallback for %s', (content) => {
        const { dynamicHosts, exclusions } = scan([{ filterId: 2, content }], ['example.com', 'unrelated.example']);

        expect([...dynamicHosts.keys()]).toEqual(['example.com']);
        expect(exclusions.size).toBe(0);
    });

    it('still reports unscoped bare text that does not name a registered host', () => {
        const content = '@@ads/track$document';
        const { dynamicHosts, unanchoredExceptions } = scan([{ filterId: 2, content }], ['example.com']);

        expect(dynamicHosts.size).toBe(0);
        expect(unanchoredExceptions).toEqual([content]);
    });

    it.each([
        '@@ads/track$document,domain=/example\\.com/',
        '@@ads/track$document,domain=example.*',
        '@@ads/track$document,domain=~unrelated.example',
    ])('retains host-less $domain matching for %s', (content) => {
        const { dynamicHosts } = scan([{ filterId: 2, content }], ['example.com', 'unrelated.example']);

        expect([...dynamicHosts.keys()]).toEqual(['example.com']);
    });

    it('preserves the host-less root-page fallback for bare text with a colon', () => {
        const { dynamicHosts } = scan([{
            filterId: 2,
            content: '@@https:/$document',
        }], ['example.com']);

        expect(dynamicHosts.get('example.com')).toContain('names no host but matches the page');
    });

    it('does not keep a host dynamic when the bare exception is cancelled or its domain excludes it', () => {
        const content = '@@ads/track$document,domain=example.com';
        const cancelled = scan([{
            filterId: 2,
            content: `${content}\n${content},badfilter`,
        }], ['example.com']);
        const restricted = scan([{
            filterId: 2,
            content: '@@ads/track$document,domain=~example.com',
        }], ['example.com']);

        expect(cancelled.dynamicHosts.size).toBe(0);
        expect(restricted.dynamicHosts.size).toBe(0);
    });

    it('preserves cross-filter cancellation for the host-less $domain fallback', () => {
        const content = '@@ads/track$document,domain=example.com';
        const { dynamicHosts } = scan([
            { filterId: 2, content },
            { filterId: 3, content: `${content},badfilter` },
        ], ['example.com']);

        expect(dynamicHosts.size).toBe(0);
    });

    it('does not make a host dynamic for a domain-scoped keeping exception alone', () => {
        const { dynamicHosts } = scan([{
            filterId: 2,
            content: '@@ads/track$generichide,domain=example.com',
        }], ['example.com']);

        expect(dynamicHosts.size).toBe(0);
    });

    it('uses a domain-scoped bare keeping exception to shield a disabling exception', () => {
        const { dynamicHosts, exclusions } = scan([{
            filterId: 2,
            content: '@@ads/track$elemhide,important,domain=example.com\n@@||example.com/ads/track$jsinject',
        }], ['example.com']);

        expect(dynamicHosts.has('example.com')).toBe(true);
        expect(exclusions.size).toBe(0);
    });

    it('turns a path-scoped $document exception into an excludeMatches pattern', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/my_video_ad$document\n',
        }]);

        // A `||` pattern accepts subdomains, and each host is registered on
        // its own, so both anchors get their own pattern.
        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/my_video_ad*']);
        expect(exclusions.get('www.youtube.com')).toEqual(['*://www.youtube.com/my_video_ad*']);
        expect(dynamicHosts.size).toBe(0);
    });

    it('keeps a subdomain-only exception off the apex registration', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@|https://www.youtube.com/ads$document\n',
        }]);

        // A scheme-anchored pattern never matches the apex, so excluding an
        // apex page would drop a page the engine does not disable. The
        // exclusion keeps the scheme of the rule: the engine disables JS on
        // https only.
        expect(exclusions.has('youtube.com')).toBe(false);
        expect(exclusions.get('www.youtube.com')).toEqual(['https://www.youtube.com/ads*']);
    });

    it('excludes every page a disabling exception names', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$document\n@@||youtube.com/shorts$jsinject\n',
        }]);

        expect(exclusions.get('youtube.com'))
            .toEqual(['*://youtube.com/ads*', '*://youtube.com/shorts*']);
    });

    it('keeps a host dynamic when the exception cannot be expressed as a pattern', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/*.php?__query=$document\n',
        }]);

        // A query (and a wildcard inside the path) has no match-pattern form:
        // the registration would exclude nothing, so the host keeps the
        // dynamic path where the engine has the final say.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com')).toContain('cannot be expressed as an excludeMatches pattern');
    });

    it('keeps a host dynamic when an exception disables every URL of it', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com^$document\n',
        }]);

        // Excluding `*://youtube.com/*` would be the same as not registering
        // the host at all, which is what the dynamic path does.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toBe('@@||youtube.com^$document: the exception covers every URL of the host');
    });

    it('keeps a host dynamic when an outranking host-less exception keeps JS on', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@/ads$elemhide,important\n@@||youtube.com/ads$jsinject\n',
        }]);

        // The host-less rule wins the cosmetic slot and does not clear the JS
        // bit, so the engine keeps JS on while the exclusion would drop it:
        // the host has to stay dynamic.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('an exception ranked at least as high keeps JS injection on');

        // A host-less rule without `$important` is scanned as well, so the
        // shield sees it and the host still falls back instead of being baked.
        const quiet = scan([{
            filterId: 2,
            content: '@@/ads$elemhide\n@@||youtube.com/ads$jsinject\n',
        }]);

        expect(quiet.exclusions.size).toBe(0);
    });

    it('keeps a host registered when a host-less keeping exception is its only exception', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@$generichide,domain=youtube.com\n',
        }]);

        // The engine keeps JS on: `$generichide` disables cosmetic filtering
        // only. Such a rule must not cost the host its registration, whatever
        // its pattern — the base filter ships exactly this shape.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
    });

    it('keeps a host registered when an unanchored keeping exception carries a wildcard host', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.*^$generichide\n',
        }]);

        // A wildcard host would otherwise send the host dynamic, but a rule
        // that keeps JS injection on cannot decide a page.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
    });

    it('excludes the pages of a scheme-anchored host-wide exception', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@|https://youtube.com^$document\n',
        }]);

        // The exception disables https pages only, so the exclusion still says
        // something the registration's `matches` does not.
        expect(exclusions.get('youtube.com')).toEqual(['https://youtube.com/*']);
        expect(dynamicHosts.size).toBe(0);
    });

    it('drops an unsafe exception of an untrusted remote filter', () => {
        // The engine creates such a filter with `ignoreUnsafe`, so a rule with
        // an advanced modifier never decides a page there.
        const { exclusions } = scan([{
            filterId: 3,
            content: '@@||youtube.com/ads$document,cookie=foo\n',
            unsafeIgnored: true,
        }]);

        expect(exclusions.size).toBe(0);

        const trusted = scan([{
            filterId: 3,
            content: '@@||youtube.com/ads$document,cookie=foo\n',
        }]);

        expect(trusted.exclusions.get('youtube.com')).toEqual(['*://youtube.com/ads*']);
    });

    it('keeps a host dynamic when the exception names the root page only', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/$document\n',
        }]);

        // `*://youtube.com/*` would be identical to the registration's
        // `matches`: the registration could never inject, so the host takes
        // the dynamic path instead of counting as covered.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toBe('@@||youtube.com/$document: the exception covers every URL of the host');
    });

    it('keeps a root-page exception that names one scheme as an exclusion', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@|https://www.youtube.com/$document\n',
        }]);

        // The exception disables JS on https only, so the http pages of the
        // host stay preregistered: the exclusion still says something the
        // registration's `matches` does not.
        expect(exclusions.get('www.youtube.com')).toEqual(['https://www.youtube.com/*']);
        expect(dynamicHosts.size).toBe(0);
    });

    it('ignores an exception of another site', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||example.org/ads$document\n',
        }]);

        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
    });

    it('ignores an exception that does not disable JS injection', () => {
        // `$elemhide` disables cosmetic filtering only, and a blocking rule
        // is not an exception at all.
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$elemhide\n||youtube.com/ads\n',
        }]);

        expect(exclusions.size).toBe(0);
    });

    it('resolves a $badfilter of another enabled filter', () => {
        const { exclusions, dynamicHosts } = scan([
            { filterId: 2, content: '@@||youtube.com/my_video_ad$document\n' },
            { filterId: 3, content: '@@||youtube.com/my_video_ad$document,badfilter\n' },
        ]);

        // Only the enabled filters are scanned, so the cancellation is final
        // and nothing is excluded — no need to drop the host.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
    });

    it('excludes nothing when the exception is cancelled inside its own filter', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/my_video_ad$document\n@@||youtube.com/my_video_ad$document,badfilter\n',
        }]);

        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
    });

    it('keeps a host dynamic when an exception ranked at least as high shields the page', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com^$urlblock\n@@||youtube.com/video$jsinject\n',
        }]);

        // Which page the priority decides is a per-URL question the
        // registration cannot answer, so the host keeps the engine's verdict.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com')).toContain('an exception ranked at least as high keeps JS injection on');
    });

    it('is not shielded by an exception of another site', () => {
        // A keeping exception of another site reaches the cosmetic slot but
        // not this host, so it must not outrank the disabling one and send
        // the host to the dynamic path.
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||example.org^$generichide\n@@||youtube.com/video$jsinject\n',
        }]);

        expect(dynamicHosts.size).toBe(0);
        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/video*']);
    });

    it('keeps the scheme of a scheme-anchored exception', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@|http://youtube.com/ads$document\n',
        }]);

        // The engine disables JS on the http page only, and the registration
        // matches both schemes, so an any-scheme exclusion would drop rules
        // on the https page the engine allows.
        expect(exclusions.get('youtube.com')).toEqual(['http://youtube.com/ads*']);
    });

    it('keeps a host dynamic when the exception is not anchored to it', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@youtube.com/ads$document\n',
        }]);

        // A bare pattern is a substring search over the whole URL, so it also
        // matches `https://youtube.com/watch?u=youtube.com/ads`. An exclusion
        // can only name a URL prefix, which would be narrower than the rule.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('reaches the host but is not anchored to its name');
    });

    it('keeps a host dynamic when a bare pattern disables every URL of it', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@youtube.com^$document\n',
        }]);

        // Without the `||` anchor the rule still matches the host and its
        // subdomains: the host cannot be registered at all.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com')).toContain('@@youtube.com^$document');
        expect(dynamicHosts.get('www.youtube.com')).toContain('@@youtube.com^$document');
    });

    it('reads a leading dot as "a label is required" and keeps the host dynamic', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@.youtube.com/ads$document\n',
        }]);

        // The dot is part of the substring, so the rule is about a subdomain
        // of the host; the reach of a substring search still cannot be pinned.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.has('www.youtube.com')).toBe(true);
    });

    it('keeps a host dynamic when a wildcard or truncated host reaches it', () => {
        const wildcard = scan([{
            filterId: 2,
            content: '@@||*.youtube.com/ads$document\n',
        }]);
        const truncated = scan([{
            filterId: 2,
            content: '@@||youtube.$document\n',
        }]);

        // Both reach the host in the engine (a wildcard host and a truncated
        // host part are prefixes of the hostname), but no match-pattern
        // anchor can pin the exclusion to the registered host.
        expect(wildcard.dynamicHosts.get('www.youtube.com')).toContain('not anchored to its name');
        expect(truncated.dynamicHosts.has('youtube.com')).toBe(true);
    });

    it('keeps every configured host and alias dynamic for a bare wildcard host', () => {
        const hosts = ['example.com', 'www.example.com', 'example.org', 'www.example.org'];
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@*/ads$document',
        }], hosts);

        expect([...dynamicHosts.keys()]).toEqual(hosts);
        expect(exclusions.size).toBe(0);
        expect(unanchoredExceptions).toEqual([]);
    });

    it('resolves a cross-filter $badfilter for a bare wildcard host', () => {
        const content = '@@*/ads$document';
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([
            { filterId: 2, content },
            { filterId: 3, content: `${content},badfilter` },
        ], ['example.com', 'www.example.com', 'example.org']);

        expect([...dynamicHosts.keys()]).toEqual([]);
        expect(exclusions.size).toBe(0);
        expect(unanchoredExceptions).toEqual([]);
    });

    it('limits a bare wildcard host to its $domain scope', () => {
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@*/ads$document,domain=example.com',
        }], ['example.com', 'www.example.com', 'example.org', 'www.example.org']);

        expect([...dynamicHosts.keys()]).toEqual(['example.com', 'www.example.com']);
        expect(exclusions.size).toBe(0);
        expect(unanchoredExceptions).toEqual([]);
    });

    it('keeps a host dynamic when a wildcard host reaches it through a subdomain', () => {
        // A `||` pattern lets the engine prefix any subdomain before the glob.
        for (const content of [
            '@@||youtu*.com/ads$document\n',
            '@@||youtube.*/ads$document\n',
            '@@||youtube.co*/ads$document\n',
            '@@||you*.com/ads$document\n',
        ]) {
            const { exclusions, dynamicHosts } = scan([{ filterId: 2, content }]);

            expect(exclusions.size).toBe(0);
            expect(dynamicHosts.has('youtube.com')).toBe(true);
            expect(dynamicHosts.has('www.youtube.com')).toBe(true);
        }

        // `*.youtube.com` still misses the apex in the engine.
        const apex = scan([{ filterId: 2, content: '@@||*.youtube.com/ads$document\n' }]);
        expect(apex.dynamicHosts.has('youtube.com')).toBe(false);
        expect(apex.dynamicHosts.has('www.youtube.com')).toBe(true);
    });

    it('narrows a wildcard scheme to the document schemes it matches', () => {
        const anyScheme = scan([{ filterId: 2, content: '@@|*://youtube.com/ads$document\n' }]);
        const httpAny = scan([{ filterId: 2, content: '@@|http*://youtube.com/ads$document\n' }]);
        const httpsOnly = scan([{ filterId: 2, content: '@@|h*ps://youtube.com/ads$document\n' }]);
        const none = scan([{ filterId: 2, content: '@@|ws*://youtube.com/ads$document\n' }]);

        // The engine expands `*` in a scheme to `.*`, so these three reach a
        // document; only the last one can never match.
        expect(anyScheme.exclusions.get('youtube.com')).toEqual(['*://youtube.com/ads*']);
        expect(httpAny.exclusions.get('youtube.com')).toEqual(['*://youtube.com/ads*']);
        expect(httpsOnly.exclusions.get('youtube.com')).toEqual(['https://youtube.com/ads*']);
        expect(none.exclusions.size).toBe(0);
        expect(none.dynamicHosts.size).toBe(0);
        expect(none.unanchoredExceptions).toEqual([]);
    });

    it('keeps the host dynamic for a scheme written without the pipe', () => {
        const wildcard = scan([{ filterId: 2, content: '@@*://youtube.com/ads$document\n' }]);
        const httpGlob = scan([{ filterId: 2, content: '@@http*://youtube.com/ads$document\n' }]);
        const protocolRelative = scan([{ filterId: 2, content: '@@//youtube.com/ads$document\n' }]);

        // The engine expands `*` in a scheme to `.*` and tests a pattern
        // without `|` as a substring, so all three disable JS on
        // `https://youtube.com/ads`. The reach cannot be pinned to a URL
        // prefix, but the scan must not read them as host-less and apply
        // nothing at all.
        for (const result of [wildcard, httpGlob, protocolRelative]) {
            expect(result.exclusions.size).toBe(0);
            expect(result.dynamicHosts.has('youtube.com')).toBe(true);
            expect(result.unanchoredExceptions).toEqual([]);
        }
    });

    it('drops an uppercase scheme only when the exception is $match-case', () => {
        const plain = scan([{ filterId: 2, content: '@@|HTTPS://youtube.com/ads$document\n' }]);
        const matchCase = scan([{ filterId: 2, content: '@@|HTTPS://youtube.com/ads$document,match-case\n' }]);

        // The scheme is lowercased for the exclusion; with `$match-case` the
        // engine compares it case-sensitively and matches nothing.
        expect(plain.exclusions.get('youtube.com')).toEqual(['https://youtube.com/ads*']);
        expect(matchCase.exclusions.size).toBe(0);
        expect(matchCase.dynamicHosts.has('youtube.com')).toBe(true);
    });

    it('keeps a host dynamic when an exception matches every URL', () => {
        const { exclusions, dynamicHosts } = scan([{ filterId: 2, content: '@@$jsinject\n' }]);

        // `@@$jsinject` disables JS everywhere; no registration is safe.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com')).toContain('matches every URL');
    });

    it('ignores a document-slot exception the engine cannot match on a main frame', () => {
        // `@@*` has neither a hostname nor a shortcut, so the engine files it
        // in the domains table; that table cannot match a main-frame request
        // (it has no source), so the exception never decides the JS verdict
        // there — and it must not shield the disabling one either.
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@*$urlblock,domain=youtube.com\n@@||youtube.com/video$jsinject\n',
        }]);

        expect(dynamicHosts.size).toBe(0);
        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/video*']);
    });

    it('reports host-less exceptions without an exclusion', () => {
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@/prison/universal.php$document\n',
        }]);

        // A pattern without a host may match URLs on different hosts. This one
        // is reported without an exclusion, and the host keeps its registration.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
        expect(unanchoredExceptions).toEqual(['@@/prison/universal.php$document']);
    });

    it('drops patterns no http(s) document can match', () => {
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@|ftp://youtube.com/ads$document\n@@|//youtube.com/watch$document\n@@||youtube.com/ads$document\n',
        }]);

        // A document is never loaded over ftp or over a protocol-relative URL,
        // so the engine matches neither rule: reporting them as host-less
        // would point a maintainer at the wrong thing.
        expect(unanchoredExceptions).toEqual([]);
        expect(dynamicHosts.size).toBe(0);
        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/ads*']);
    });

    it('keeps a host dynamic when a pipe-anchored prefix matches every page', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@|http$document\n',
        }]);

        // `|http` is plain text, not a scheme: it prefixes every http(s) URL,
        // and the engine disables JS with it. It must stay a candidate.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('names no host but matches the page');
    });

    it('keeps the scheme of a scheme-anchored exception and its host scope', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@|http://youtube.com/ads$document\n',
        }]);

        // A `|scheme://` anchor pins the scheme and does not accept
        // subdomains, so only the apex gets an http-only exclusion.
        expect(exclusions.get('youtube.com')).toEqual(['http://youtube.com/ads*']);
        expect(exclusions.has('www.youtube.com')).toBe(false);
    });

    it('keeps a host dynamic when the path is written in uppercase', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/MyVideo$document\n',
        }]);

        // The browser compares the exclusion path case-sensitively while the
        // engine does not, so one spelling would leave `/myvideo` uncovered.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('cannot be expressed as an excludeMatches pattern');
    });

    it('reports no host-less exceptions for a host that turned dynamic', () => {
        const { dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@/prison/universal.php$document\n@@||youtube.com/MyVideo$document\n',
        }]);

        // What the scan collected before the host fell back depends on the
        // iteration order, and the caller logs only the union across hosts.
        expect(dynamicHosts.size).toBe(2);
        expect(unanchoredExceptions).toEqual([]);
    });

    it('keeps an uppercase path when the exception is $match-case', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/MyVideo$document,match-case\n',
        }]);

        // `$match-case` makes the engine case-sensitive too, so the written
        // spelling is the whole exclusion.
        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/MyVideo*']);
        expect(dynamicHosts.size).toBe(0);
    });

    it('ignores a keeping exception of another site', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@adsense.google.com/ads$generichide\n@@||youtube.com/video$jsinject\n',
        }]);

        // A bare `host/path` token also occurs inside the URLs of every other
        // host, but the rule is about another site: it must not keep JS
        // injection on here.
        expect(dynamicHosts.size).toBe(0);
        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/video*']);
    });

    it('does not shield with a lower-ranked keeping exception', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@||youtube.com/video$document,important\n@@||youtube.com/other$generichide\n',
        }]);

        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/video*']);
    });

    it('deduplicates the pattern two exceptions produce', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$document\n@@||youtube.com/ads$jsinject\n',
        }]);

        expect(exclusions.get('youtube.com')).toEqual(['*://youtube.com/ads*']);
    });

    it('matches a $domain of a document exception against the page itself', () => {
        const { exclusions } = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$document,domain=youtube.com\n@@||youtube.com/other$jsinject\n',
        }]);

        // The engine tests `$domain` of a document rule with a host-scoped
        // pattern against the request hostname, and the page request is the
        // request here.
        expect(exclusions.get('youtube.com'))
            .toEqual(['*://youtube.com/ads*', '*://youtube.com/other*']);
    });

    it('keeps a host dynamic when a $domain cosmetic exception competes', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$generichide,domain=youtube.com\n@@||youtube.com/other$jsinject\n',
        }]);

        // The cosmetic slot has a source, so the exception matches and ranks
        // equal to the disabling one: the winner depends on the page.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(2);
    });

    it('leaves a third-party exception out and keeps a first-party one', () => {
        const thirdParty = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$document,third-party\n@@||youtube.com/other$jsinject\n',
        }]);
        const firstParty = scan([{
            filterId: 2,
            content: '@@||youtube.com/ads$document,~third-party\n@@||youtube.com/other$jsinject\n',
        }]);

        // A main-frame document is first-party to itself.
        expect(thirdParty.exclusions.get('youtube.com')).toEqual(['*://youtube.com/other*']);
        expect(firstParty.exclusions.get('youtube.com'))
            .toEqual(['*://youtube.com/ads*', '*://youtube.com/other*']);
    });

    it('keeps a host dynamic when a truncated host part of the pattern reaches it', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube$document\n',
        }]);

        // The engine anchors `||youtube` at a label boundary, so it disables
        // JS on `www.youtube.com`, while the text names no host of the
        // registration.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.has('www.youtube.com')).toBe(true);
    });

    it('keeps a host dynamic when a host-less exception matches its page', () => {
        // The rule the extension generates for its own allowlist.
        const { exclusions, dynamicHosts } = scan([{
            filterId: 4,
            content: '@@///(www\\.)?youtube\\.com/$document,important\n',
        }]);

        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('names no host but matches the page');
    });

    it('keeps the host dynamic when $match-case spells the host differently', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||YouTube.com/ads$document,match-case\n',
        }]);

        // The engine compares a `$match-case` pattern case-sensitively, so the
        // uppercased host misses; the exclusion names the lowercased host.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('cannot be expressed as an excludeMatches pattern');
    });

    it('keeps the host dynamic when the pattern spells the host in uppercase', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||YouTube.com/ads$document\n',
        }]);

        // In an engine probe, `@@||YouTube.com/ads$document` did not match
        // `https://youtube.com/ads`, but a lowercased exclusion would exclude
        // that page and drop scriptlets the engine would inject.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(2);
    });

    it('keeps a host dynamic when a bare wildcard token matches it', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@*.youtube.com/ads$document\n',
        }]);

        // The engine compares the whole URL with the pattern's regexp, so the
        // wildcard token reaches `www.youtube.com` while no exclusion can be
        // anchored to it.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('www.youtube.com'))
            .toContain('reaches the host but is not anchored to its name');
    });

    it('keeps a host dynamic when the bare token occurs inside the hostname', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@tube.com/ads$document\n',
        }]);

        // `tube.com/ads` is a substring of `https://youtube.com/ads`, so the
        // engine disables JS there.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.has('youtube.com')).toBe(true);
        expect(dynamicHosts.has('www.youtube.com')).toBe(true);
    });

    it('reads a scheme prefix without the pipe anchor as a substring', () => {
        const scoped = scan([{ filterId: 2, content: '@@https://youtube.com/ads$document\n' }]);
        const relative = scan([{ filterId: 2, content: '@@://youtube.com/ads$document\n' }]);

        // No `|`, so the engine matches the text anywhere in the URL — also
        // inside the query of another page of the host.
        expect(scoped.exclusions.size).toBe(0);
        expect(scoped.dynamicHosts.has('youtube.com')).toBe(true);
        expect(relative.exclusions.size).toBe(0);
        expect(relative.dynamicHosts.has('youtube.com')).toBe(true);
    });

    it('matches a bare wildcard token anywhere inside the hostname', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@youtube.*/ads$document\n',
        }]);

        // `youtube.*` occurs inside `www.youtube.com`, and the engine tests the
        // text against the whole URL.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.has('www.youtube.com')).toBe(true);
    });

    it('keeps a host dynamic when a bare wildcard token runs into the path', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@youtube.com*ads$document\n',
        }]);

        // `youtube.com*ads` is a substring regexp over the whole URL, and the
        // `*` reaches past the hostname into the path: the engine disables JS
        // on `/ads`, while the token cannot be anchored to the host name.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('reaches the host but is not anchored to its name');
    });

    it('keeps a host dynamic when a host-less exception is pinned by $domain', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@/watch$document,domain=youtube.com\n',
        }]);

        // `$domain` names the host, but the pattern stays a substring, so it
        // also matches inside the query of another page: an exclusion would be
        // narrower than the engine's reach, and the host falls back whole.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com')).toContain('its $domain list allows this host');
        expect(dynamicHosts.get('www.youtube.com')).toContain('its $domain list allows this host');
    });

    it.each([
        // A regexp list, a wildcard and a restricted-only list all allow the
        // host in the engine, so the host must fall back for each of them.
        ['@@/watch$document,domain=/youtu.*/', 'a regexp domain'],
        ['@@/watch$document,domain=youtube.*', 'a wildcard domain'],
        ['@@/watch$document,domain=~foo.com', 'a restricted-only list'],
    ])('keeps a host dynamic for %s (%s)', (content) => {
        const { exclusions, dynamicHosts } = scan([{ filterId: 2, content: `${content}\n` }]);

        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.has('youtube.com')).toBe(true);
    });

    it('leaves a host alone when $domain excludes it', () => {
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@/watch$document,domain=~youtube.com\n',
        }]);

        // The engine does not apply the rule here, so neither exclusion nor a
        // fallback is needed.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
        expect(unanchoredExceptions).toEqual([]);
    });

    it('ignores a bare pattern of another site, as documented', () => {
        const { exclusions, dynamicHosts, unanchoredExceptions } = scan([{
            filterId: 2,
            content: '@@example.org/ads$document\n',
        }]);

        // The engine matches the text anywhere in a URL, so a registered page
        // whose path or query contains it would get no scriptlets from the
        // engine. Reading every bare pattern as reaching every host would keep
        // every registered host on the dynamic path — the base filter carries
        // six such rules — so the fast path is kept and the divergence is
        // stated in the README Known limitations.
        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.size).toBe(0);
        expect(unanchoredExceptions).toEqual([]);
    });

    it('keeps a host dynamic when the exception covers every URL with a wildcard path', () => {
        const { exclusions, dynamicHosts } = scan([{
            filterId: 2,
            content: '@@||youtube.com/*$document\n',
        }]);

        expect(exclusions.size).toBe(0);
        expect(dynamicHosts.get('youtube.com'))
            .toContain('cannot be expressed as an excludeMatches pattern');
    });
});
