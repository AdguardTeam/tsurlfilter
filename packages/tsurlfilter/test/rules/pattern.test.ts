import { describe, expect, it } from 'vitest';

import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { Pattern } from '../../src/rules/pattern';

describe('Pattern Tests', () => {
    it('matches shortcut simple cases', () => {
        const pattern = new Pattern('example');

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            true,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://test.org', null, RequestType.Document),
            false,
        )).toBeFalsy();

        expect(pattern.matchPattern(
            new Request('https://test.org', null, RequestType.Document),
            true,
        )).toBeTruthy();
    });

    it('matches shortcut wildcard cases', () => {
        const pattern = new Pattern('/example*');

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            true,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://test.org', null, RequestType.Document),
            false,
        )).toBeFalsy();

        expect(pattern.matchPattern(
            new Request('https://test.org', null, RequestType.Document),
            true,
        )).toBeTruthy();
    });

    it('matches hostname cases', () => {
        const pattern = new Pattern('||example.org^');

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://sub.example.org', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://test.org', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches hostname case-insensitively', () => {
        const pattern = new Pattern('||EXAMPLE.COM^');

        expect(pattern.matchPattern(
            new Request('https://example.com/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://sub.example.com/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.org/', null, RequestType.Document),
            false,
        )).toBeFalsy();

        expect(pattern.matchPattern(
            new Request('https://notexample.com/', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches mixed-case hostname case-insensitively', () => {
        const pattern = new Pattern('||Example.Com^');

        expect(pattern.matchPattern(
            new Request('https://EXAMPLE.com/', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('keeps hostname matching case-insensitive with $match-case', () => {
        const pattern = new Pattern('||EXAMPLE.COM^', true);

        expect(pattern.matchPattern(
            new Request('https://example.com/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://sub.example.com/', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('matches a Unicode hostname pattern and its subdomains', () => {
        const pattern = new Pattern('||пример.рф^');

        expect(pattern.matchPattern(
            new Request('https://пример.рф/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://под.пример.рф/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.com/', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('keeps Unicode hostname matching case-insensitive with $match-case', () => {
        const pattern = new Pattern('||ПРИМЕР.рф^', true);

        expect(pattern.matchPattern(
            new Request('https://пример.рф/', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('matches a port in a domain-anchored pattern', () => {
        const pattern = new Pattern('||example.com:8080^');

        expect(pattern.matchPattern(
            new Request('https://example.com:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://ads.example.com:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.com:9090/a', null, RequestType.Document),
            false,
        )).toBeFalsy();

        expect(pattern.matchPattern(
            new Request('https://example.com/a', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches a port in an upper-case domain-anchored pattern', () => {
        const pattern = new Pattern('||EXAMPLE.COM:8080^');

        expect(pattern.matchPattern(
            new Request('https://example.com:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('matches a plain hostname on any port', () => {
        const pattern = new Pattern('||example.com^');

        expect(pattern.matchPattern(
            new Request('https://example.com:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('keeps port hostname matching case-insensitive with $match-case', () => {
        const pattern = new Pattern('||EXAMPLE.COM:8080^', true);

        expect(pattern.matchPattern(
            new Request('https://example.com:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://EXAMPLE.COM:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('matches bare IPv6 host patterns', () => {
        const loopback = new Pattern('||::1^');

        expect(loopback.matchPattern(
            new Request('http://[::1]:8000/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        const full = new Pattern('||2001:db8::1^');

        expect(full.matchPattern(
            new Request('http://[2001:db8::1]:8080/', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('matches a bracketed IPv6 host pattern with a port', () => {
        const pattern = new Pattern('||[::1]:8080^');

        expect(pattern.matchPattern(
            new Request('http://[::1]:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('http://[::1]:9090/a', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches a bracketed IPv6 host pattern without a port', () => {
        const loopback = new Pattern('||[::1]^');

        expect(loopback.matchPattern(
            new Request('http://[::1]:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();

        const unspecified = new Pattern('||[::]^');

        expect(unspecified.matchPattern(
            new Request('http://[::]:8000/', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('matches a host with a port without treating userinfo as the host', () => {
        const pattern = new Pattern('||example.com:8080^');

        expect(pattern.matchPattern(
            new Request('https://user:pw@example.com:8080/a', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.com:8080@evil.com/a', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches a path after a host with a port case-insensitively for the host', () => {
        const pattern = new Pattern('||EXAMPLE.COM:8080/path', true);

        expect(pattern.matchPattern(
            new Request('https://example.com:8080/path', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://user:pw@example.com:8080/path', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://EXAMPLE.COM:8080/path', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.com:8080/Path', null, RequestType.Document),
            false,
        )).toBeFalsy();

        expect(pattern.matchPattern(
            new Request('https://example.com:8080@evil.com/path', null, RequestType.Document),
            false,
        )).toBeFalsy();

        expect(pattern.matchPattern(
            new Request('https://example.com:9090/path', null, RequestType.Document),
            false,
        )).toBeFalsy();

        const trailingSlash = new Pattern('||example.com:8080/path/');

        expect(trailingSlash.matchPattern(
            new Request('https://example.com:8080/path/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(trailingSlash.matchPattern(
            new Request('https://example.com:8080/path', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('does not match a host with a port on an unsupported scheme', () => {
        const request = new Request('httpfoo://example.com:8080/path', null, RequestType.Document);
        const portPattern = new Pattern('||example.com:8080^');
        const pathPattern = new Pattern('||example.com:8080/path');

        expect(portPattern.matchPattern(request, false)).toBeFalsy();
        expect(pathPattern.matchPattern(request, false)).toBeFalsy();
    });

    it('does not match non hostname cases', () => {
        const pattern = new Pattern('||*/te/^');

        expect(pattern.matchPattern(
            new Request('https://test.ru/te/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://test.ru/other/', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches regexp', () => {
        const pattern = new Pattern('/example/');

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://test.org', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('treats a pattern with an escaped closing slash as a basic pattern', () => {
        // The `match-case` flag disables the shortcut branch, so this test
        // checks the compiled regexp for the escaped basic pattern.
        const pattern = new Pattern('/example\\/', true);

        expect(pattern.matchPattern(
            new Request('https://example.org/example\\/', null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.org', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches the regex against the whole URL', () => {
        const pattern = new Pattern('/tech.*top');
        const tail = 'a'.repeat(Request.MAX_URL_MATCH_LENGTH + 500);

        // The regex sees the whole URL: a cut at a fixed length would both
        // hide a match that lives past it and let an end-anchored pattern
        // match at the cut.
        expect(pattern.matchPattern(
            new Request(`https://example.org/tech.${tail}top`, null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.org/tech.xatop', null, RequestType.Document),
            false,
        )).toBeTruthy();
    });

    it('does not treat the cut of a long URL as its end', () => {
        const pattern = new Pattern('||example.org^*.js|');
        const tail = 'a'.repeat(Request.MAX_URL_MATCH_LENGTH - 'https://example.org/.js'.length);

        // `.js` ends exactly at the cut, but the URL continues: an end anchor
        // must not match there.
        expect(pattern.matchPattern(
            new Request(`https://example.org/${tail}.js&more=1`, null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('keeps an escaped backslash before the closing slash as a regexp', () => {
        // The shortcut of `/a\\/` is `a`, so `prepare()` compiles the regexp
        // whether or not `match-case` is set. The flag only removes the `i`
        // flag in this test.
        const pattern = new Pattern(String.raw`/a\\/`, true);

        expect(pattern.matchPattern(
            new Request(String.raw`https://example.org/a\/`, null, RequestType.Document),
            false,
        )).toBeTruthy();

        expect(pattern.matchPattern(
            new Request('https://example.org/b', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('does not match a pattern whose regexp fails to compile', () => {
        const pattern = new Pattern('/a++/', true);

        expect(pattern.matchPattern(
            new Request('https://example.org/a', null, RequestType.Document),
            false,
        )).toBeFalsy();
    });

    it('matches hostname with regexp', () => {
        const pattern = new Pattern('/path/');

        const request = new Request('https://example.org/path', null, RequestType.Document);

        request.isHostnameRequest = false;
        expect(pattern.matchPattern(
            request,
            false,
        )).toBeTruthy();

        request.isHostnameRequest = true;
        expect(pattern.matchPattern(
            request,
            false,
        )).toBeFalsy();
    });

    it('does not shortcut the `pattern*` shape with $match-case', () => {
        const pattern = new Pattern('/example/*', true);
        const request = new Request('https://example.org/EXAMPLE/x', null, RequestType.Document);

        // A substring search is case-insensitive: `$match-case` must keep the
        // regex, otherwise the rule matches a page it does not match in the
        // engine.
        expect(pattern.matchPattern(request, false)).toBeFalsy();
    });
});

describe('Pattern.isPathIndependent', () => {
    it.each([
        '*',
        '',
        '|',
        '||',
        '||example.com^',
        '||example.com',
        '||sub.example.com^',
        '||EXAMPLE.COM^',
        '||EXAMPLE.COM',
        '||localhost^',
    ])('returns true for the path-independent pattern %s', (text) => {
        expect(new Pattern(text).isPathIndependent()).toBe(true);
    });

    it.each([
        '||check24.de/suche/?q',
        '||tiktok.com/@*/video/*',
        '||kickstarter.com/projects',
        '|https://example.com/',
        '||example.com^|',
        '||example.com/',
        String.raw`/^https:\/\/example\.com\/search/`,
        'example.com/path',
        'example.com',
        '||example.com^*',
        '||example.com:8080^',
    ])('returns false for the path-scoped or unproven pattern %s', (text) => {
        expect(new Pattern(text).isPathIndependent()).toBe(false);
    });
});
