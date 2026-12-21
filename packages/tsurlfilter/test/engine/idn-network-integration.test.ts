import { describe, expect, it } from 'vitest';

import { Engine } from '../../src/engine/engine';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { NetworkRule } from '../../src/rules/network-rule';
import { Pattern } from '../../src/rules/pattern';

const unicode = 'жкхнсо.рф';
const ascii = 'xn--f1aijeow.xn--p1ai';
const source = 'https://source.example/';
const request = (host: string, type: RequestType = RequestType.Script) => new Request(`https://${host}/ad`, source, type);

describe('IDN and upstream network matching integration', () => {
    it('checks a document exception scope without testing its IDN pattern', () => {
        const rule = new NetworkRule('@@||пример.рф/ads$document,domain=example.com');
        const allowed = new Request('https://unrelated.example/', 'https://example.com/', RequestType.Document);
        const denied = new Request('https://unrelated.example/', 'https://other.example/', RequestType.Document);
        const wrongType = new Request('https://unrelated.example/', 'https://example.com/', RequestType.Script);

        expect(rule.matchModifiers(allowed)).toBe(true);
        expect(rule.match(allowed)).toBe(false);
        expect(rule.matchModifiers(denied)).toBe(false);
        expect(rule.matchModifiers(wrongType)).toBe(false);
    });

    it('checks modifiers independently of IDN patterns, shortcuts, and host guards', () => {
        const rule = new NetworkRule(`||${unicode}^$script,domain=source.example`);
        const unrelated = request('other.example');
        const matching = request(ascii);
        const wrongType = request(ascii, RequestType.Image);
        const wrongSource = new Request(`https://${ascii}/ad`, 'https://other.example/', RequestType.Script);

        expect(rule.matchModifiers(unrelated)).toBe(true);
        expect(rule.match(unrelated)).toBe(false);
        expect(rule.matchModifiers(matching)).toBe(true);
        expect(rule.match(matching)).toBe(true);
        expect(rule.matchModifiers(wrongType)).toBe(false);
        expect(rule.match(wrongType)).toBe(false);
        expect(rule.matchModifiers(wrongSource)).toBe(false);
        expect(rule.match(wrongSource)).toBe(false);
    });

    it('requires modifiers even when an unanchored IDN matches literally in a path', () => {
        const rule = new NetworkRule(`${unicode}$script`);
        const url = `https://other.example/${unicode}/`;
        const matching = new Request(url, source, RequestType.Script);
        const wrongType = new Request(url, source, RequestType.Image);

        expect(rule.matchModifiers(matching)).toBe(true);
        expect(rule.match(matching)).toBe(true);
        expect(rule.matchModifiers(wrongType)).toBe(false);
        expect(rule.match(wrongType)).toBe(false);
        expect(rule.match(new Request(`https://other.example/${ascii}/`, source, RequestType.Script))).toBe(false);
    });

    it('does not treat an ASCII IDN in foreign credentials, path, or query as the target host', () => {
        const rule = new NetworkRule(`${unicode}^$script`);
        const engine = Engine.createSync({ filters: [{ id: 1, content: `${unicode}^$script` }] });
        for (const url of [
            `https://${ascii}@other.example/ad`,
            `https://other.example/${ascii}/ad`,
            `https://other.example/ad?host=${ascii}`,
        ]) {
            const target = new Request(url, source, RequestType.Script);
            expect(rule.matchModifiers(target), url).toBe(true);
            expect(rule.match(target), url).toBe(false);
            expect(rule.match(target, false), url).toBe(false);
            expect(engine.matchRequest(target).basicRule, url).toBeNull();
        }
    });

    it.each([unicode, ascii])('applies both literal $to lists with target %s', (host) => {
        const text = `*$to=${unicode}|~blocked.${unicode}`;
        const rule = new NetworkRule(text);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        for (const [target, expected] of [
            [host, true],
            [`sub.${host}`, true],
            [`blocked.${host}`, false],
            [`sub.blocked.${host}`, false],
            ['unrelated.example', false],
        ] as const) {
            const targetRequest = request(target);
            expect(rule.matchModifiers(targetRequest), target).toBe(expected);
            expect(rule.match(targetRequest), target).toBe(expected);
            expect(Boolean(engine.matchRequest(targetRequest).basicRule), target).toBe(expected);
        }
    });

    it.each([
        ['cafe\u0301.example', 'xn--caf-dma.example'],
        ['пример。рф', 'xn--e1afmkfd.xn--p1ai'],
        ['ΟΣ-abc.gr', 'xn---abc-zndy.gr'],
    ])('uses browser mapping in both $to lists for %s', (host, browserHost) => {
        const rule = new NetworkRule(`*$to=${host}|~blocked.${host}`);
        expect(rule.getPermittedToDomains()).toEqual([browserHost]);
        expect(rule.getRestrictedToDomains()).toEqual([`blocked.${browserHost}`]);
        for (const target of [host, browserHost]) {
            expect(rule.match(request(target)), target).toBe(true);
            expect(rule.match(request(`blocked.${target}`)), target).toBe(false);
        }
        expect(rule.match(request('unrelated.example'))).toBe(false);
    });

    it('applies a bare permitted wildcard to IPs while honoring an IDN exclusion', () => {
        const rule = new NetworkRule(`*$to=*|~${unicode}`);
        for (const [host, expected] of [
            ['192.168.0.1', true],
            ['unrelated.example', true],
            [unicode, false],
            [ascii, false],
            [`sub.${ascii}`, false],
        ] as const) {
            expect(rule.match(request(host)), host).toBe(expected);
        }
    });

    it('combines ASCII-normalized $to wildcards and raw-host regexes with IDN domains', () => {
        const wildcard = new NetworkRule(`*$to=жкхнсо.*|~blocked.${unicode}`);
        const regex = new NetworkRule(String.raw`*$to=/жкхнсо\.рф/|~blocked.${unicode}`);
        const excludedRegex = new NetworkRule(String.raw`*$to=${unicode}|~/blocked\.жкхнсо\.рф/`);
        const excludedWildcard = new NetworkRule(`*$to=${unicode}|~blocked.жкхнсо.*`);

        for (const host of [unicode, ascii]) {
            expect(wildcard.match(request(host)), host).toBe(true);
            expect(wildcard.match(request(`blocked.${host}`)), host).toBe(false);
            expect(excludedWildcard.match(request(host)), host).toBe(true);
            expect(excludedWildcard.match(request(`blocked.${host}`)), host).toBe(false);
        }
        expect(wildcard.match(request('unrelated.example'))).toBe(false);
        expect(regex.match(request(unicode))).toBe(true);
        expect(regex.match(request(`blocked.${unicode}`))).toBe(false);
        expect(regex.match(request(ascii))).toBe(false);
        expect(regex.match(request('unrelated.example'))).toBe(false);
        expect(excludedRegex.match(request(unicode))).toBe(true);
        expect(excludedRegex.match(request(ascii))).toBe(true);
        expect(excludedRegex.match(request(`blocked.${unicode}`))).toBe(false);
        expect(excludedRegex.match(request(`blocked.${ascii}`))).toBe(true);
        expect(excludedRegex.match(request('unrelated.example'))).toBe(false);
    });

    describe.each([['', true], ['~', false]] as const)('numeric IDN wildcard with negation "%s"', (
        negation,
        expected,
    ) => {
        it.each([
            ['１２７.*', '127.com'],
            ['１２７。*', '127.com'],
            ['１２７．*', '127.com'],
            ['１２７｡*', '127.com'],
            ['０３７７.*', '0377.com'],
            ['０ｘｆｆ.*', '0xff.com'],
        ])('matches %s as a domain label', (scope, host) => {
            const text = `*$to=${negation}${scope}`;
            const rule = new NetworkRule(text);
            const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
            for (const target of [host, `sub.${host}`]) {
                const targetRequest = request(target);
                expect(rule.matchModifiers(targetRequest), target).toBe(expected);
                expect(rule.match(targetRequest), target).toBe(expected);
                expect(Boolean(engine.matchRequest(targetRequest).basicRule), target).toBe(expected);
            }
            const unrelated = request('unrelated.example');
            expect(rule.match(unrelated)).toBe(!expected);
            expect(Boolean(engine.matchRequest(unrelated).basicRule)).toBe(!expected);
        });
    });

    it.each([
        ['*$to=１２７.*', [true, true, true, false, false, false, false, false, false, false]],
        ['*$to=~１２７.*', [false, false, false, true, true, true, true, true, true, true]],
        ['*$to=１２７.*|пример.рф|~blocked.１２７.*|~www.пример.рф',
            [true, true, false, false, true, true, false, false, false, false]],
        ['*$to=cafe\u0301.*|~blocked.cafe\u0301.*',
            [false, false, false, false, false, false, false, true, true, false]],
    ])('matches serialized hosts and IDNs through direct and indexed paths: %s', (text, expected) => {
        const rule = new NetworkRule(text);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        const hosts = [
            ['foo.127.com', 'foo.127.com'],
            ['foo.１２７.com', 'foo.127.com'],
            ['blocked.127.com', 'blocked.127.com'],
            ['other.example', 'other.example'],
            ['пример.рф', 'xn--e1afmkfd.xn--p1ai'],
            ['xn--e1afmkfd.xn--p1ai', 'xn--e1afmkfd.xn--p1ai'],
            ['www.пример.рф', 'www.xn--e1afmkfd.xn--p1ai'],
            ['café.com', 'xn--caf-dma.com'],
            ['xn--caf-dma.com', 'xn--caf-dma.com'],
            ['blocked.café.com', 'blocked.xn--caf-dma.com'],
        ];

        hosts.forEach(([written, serialized], index) => {
            const browserUrl = new URL(`https://${written}/ad`);
            expect(browserUrl.hostname, written).toBe(serialized);
            for (const url of [`https://${written}/ad`, browserUrl.href]) {
                const target = new Request(url, source, RequestType.Script);
                expect(rule.matchModifiers(target), url).toBe(expected[index]);
                expect(rule.match(target, false), url).toBe(expected[index]);
                expect(rule.match(target, true), url).toBe(expected[index]);
                expect(Boolean(engine.matchRequest(target).basicRule), url).toBe(expected[index]);
            }
        });
    });

    describe.each([['', true], ['~', false]] as const)('unsafe IDN wildcard with negation "%s"', (
        negation,
        expected,
    ) => {
        it.each([
            ['foo\u200b.１２７.*', 'foo\u200b.１２７.com', ['foo\u200b.127.com']],
            ['１２７.foo\u200b.*', '１２７.foo\u200b.com', ['127.foo\u200b.com']],
            ['１２７.foo\u200b.café.*', '１２７.foo\u200b.café.com', [
                '127.foo\u200b.café.com',
                '１２７.foo\u200b.xn--caf-dma.com',
                '127.foo\u200b.xn--caf-dma.com',
            ]],
            ['１２７\u200b.café.*', '１２７\u200b.café.com', ['１２７\u200b.xn--caf-dma.com']],
            ['\u2060foo.１２７.*', '\u2060foo.１２７.com', ['\u2060foo.127.com']],
            ['foo\ufe0f.１２７.*', 'foo\ufe0f.１２７.com', ['foo\ufe0f.127.com']],
            ['foo\u0378.１２７.*', 'foo\u0378.１２７.com', ['foo\u0378.127.com']],
        ])('matches %s without partial conversion', (scope, writtenHost, convertedHosts) => {
            const text = `*$to=${negation}${scope}`;
            const rule = new NetworkRule(text);
            const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
            const values = negation ? rule.getRestrictedToDomains() : rule.getPermittedToDomains();
            expect(values).toEqual([scope]);
            for (const [host, matches] of [
                [writtenHost, expected],
                [`sub.${writtenHost}`, expected],
                ...convertedHosts.map((converted) => [converted, !expected] as const),
                ['other.example', !expected],
            ] as const) {
                const target = request(host);
                expect(rule.matchModifiers(target), host).toBe(matches);
                expect(rule.match(target), host).toBe(matches);
                expect(Boolean(engine.matchRequest(target).basicRule), host).toBe(matches);
            }
        });
    });

    it('keeps regex case and escaped alternatives in mixed $to lists', () => {
        const rule = new NetworkRule(String.raw`*$to=/foo\D\.(com\|org)/|~${unicode}`);
        expect(rule.getPermittedToDomains()).toEqual([String.raw`/foo\D\.(com|org)/`]);
        for (const host of ['foox.com', 'foox.org']) {
            expect(rule.match(request(host)), host).toBe(true);
        }
        expect(rule.match(request('foo1.com'))).toBe(false);
        expect(rule.match(request(ascii))).toBe(false);
    });

    it('matches the complete URL for converted IDN patterns', () => {
        const text = `||${unicode}^*/end|`;
        const rule = new NetworkRule(text);
        const pattern = new Pattern(`||${ascii}^*/end|`);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        const tail = 'a'.repeat(Request.MAX_URL_MATCH_LENGTH + 100);
        for (const host of [unicode, ascii]) {
            const matching = new Request(`https://${host}/${tail}/end`, source, RequestType.Script);
            const longer = new Request(`https://${host}/${tail}/end/more`, source, RequestType.Script);
            for (const [target, expected] of [[matching, true], [longer, false]] as const) {
                expect(pattern.matchPattern(target, false), host).toBe(expected);
                expect(rule.match(target, false), host).toBe(expected);
                expect(rule.match(target, true), host).toBe(expected);
                expect(Boolean(engine.matchRequest(target).basicRule), host).toBe(expected);
            }
        }
    });

    it('does not match an end anchor at the compacted URL boundary', () => {
        const text = `||${unicode}^*/end|`;
        const rule = new NetworkRule(text);
        const pattern = new Pattern(`||${ascii}^*/end|`);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        for (const host of [unicode, ascii]) {
            const prefix = `https://${host}/`;
            const padding = 'a'.repeat(Request.MAX_URL_MATCH_LENGTH - prefix.length - '/end'.length);
            const target = new Request(`${prefix}${padding}/end/more`, source, RequestType.Script);
            expect(target.urlLowercase.endsWith('/end')).toBe(true);
            expect(pattern.matchPattern(target, false), host).toBe(false);
            expect(rule.match(target, false), host).toBe(false);
            expect(rule.match(target, true), host).toBe(false);
            expect(engine.matchRequest(target).basicRule, host).toBeNull();
        }
    });

    it('checks the direct and indexed paths separately when a shortcut is beyond the URL limit', () => {
        const text = '*late-boundary-token|';
        const rule = new NetworkRule(text);
        const pattern = new Pattern(text);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        const padding = 'a'.repeat(Request.MAX_URL_MATCH_LENGTH + 100);
        for (const host of [unicode, ascii]) {
            const target = new Request(`https://${host}/${padding}/late-boundary-token`, source, RequestType.Script);
            expect(target.urlLowercase.includes('late-boundary-token')).toBe(false);
            expect(pattern.matchPattern(target, false), host).toBe(true);
            expect(rule.match(target, false), host).toBe(true);
            expect(rule.match(target, true), host).toBe(false);
            expect(engine.matchRequest(target).basicRule, host).toBeNull();
        }
    });

    it.each([unicode, ascii])('keeps path case and hostname guards for indexed %s requests', (host) => {
        const text = `||${unicode}:8080/Ad$match-case`;
        const rule = new NetworkRule(text);
        const engine = Engine.createSync({ filters: [{ id: 1, content: text }] });
        for (const [url, expected] of [
            [`https://user@${host}:8080/Ad`, true],
            [`https://user@${host}:8080/ad`, false],
            [`https://user@${host}:8081/Ad`, false],
            [`https://${host}:8080@other.example/Ad`, false],
        ] as const) {
            const target = new Request(url, source, RequestType.Script);
            expect(rule.match(target, false), url).toBe(expected);
            expect(rule.match(target, true), url).toBe(expected);
            expect(Boolean(engine.matchRequest(target).basicRule), url).toBe(expected);
        }
    });

    it('preserves upstream case-insensitive hostname and case-sensitive wildcard optimizations', () => {
        expect(new Pattern('||EXAMPLE.org^').matchPattern(request('example.org'), false)).toBe(true);
        const pattern = new Pattern('/Ad*', true);
        expect(pattern.matchPattern(new Request('https://example.org/Ad', source, RequestType.Script), false)).toBe(true);
        expect(pattern.matchPattern(new Request('https://example.org/ad', source, RequestType.Script), false)).toBe(false);
    });
});
