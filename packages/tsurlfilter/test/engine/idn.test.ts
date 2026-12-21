import { describe, expect, it } from 'vitest';

import { CosmeticOption } from '../../src/engine/cosmetic-option';
import { DnsEngine } from '../../src/engine/dns-engine';
import { Engine } from '../../src/engine/engine';
import { FilterList } from '../../src/filterlist/filter-list';
import { RuleStorage } from '../../src/filterlist/rule-storage';
import { StringRuleList } from '../../src/filterlist/string-rule-list';
import { DomainModifier, PIPE_SEPARATOR } from '../../src/modifiers/domain-modifier';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { NetworkRule } from '../../src/rules/network-rule';
import { RuleSyntaxUtils } from '../../src/utils/rule-syntax-utils';

const unicode = 'жкхнсо.рф';
const ascii = 'xn--f1aijeow.xn--p1ai';
const site = `https://${ascii}/`;
const other = 'https://other.example/';
const createEngine = (content: string) => Engine.createSync({ filters: [{ id: 1, content }] });
const script = (url: string, source = other) => new Request(url, source, RequestType.Script);
const cosmetics = (engine: Engine, url: string) => engine.getCosmeticResult(
    new Request(url, null, RequestType.Document),
    CosmeticOption.CosmeticOptionAll,
);

describe.each([unicode, ascii])('Rules written with %s', (host) => {
    it('matches a cosmetic domain and its subdomains', () => {
        const engine = createEngine(`${host}##.ad`);
        for (const url of [site, `https://sub.${ascii}/`]) {
            expect(cosmetics(engine, url).elementHiding.specific.map((rule) => rule.getContent())).toEqual(['.ad']);
        }
        expect(cosmetics(engine, other).elementHiding.specific).toHaveLength(0);
    });

    it('matches the initiator of a hostname-indexed rule', () => {
        const engine = createEngine(`||ads.example^$domain=${host}`);
        expect(engine.matchRequest(script('https://ads.example/ad', site)).basicRule).not.toBeNull();
        expect(engine.matchRequest(script('https://ads.example/ad', other)).basicRule).toBeNull();
    });

    it('matches a document exception only on the intended site', () => {
        const engine = createEngine(`@@||${host}^$document`);
        expect(engine.matchFrame(site)?.isAllowlist()).toBe(true);
        expect(engine.matchFrame(`https://${ascii}.example/`)).toBeNull();
    });

    it.each(['createSync', 'createAsync'] as const)('%s indexes the pattern and keeps its text', async (factory) => {
        const content = `||${host}^*/blocked.js`;
        const engine = await Engine[factory]({ filters: [{ id: 1, content }] });
        const rule = engine.matchRequest(script(`${site}a/blocked.js`)).basicRule;
        expect(rule?.getPattern()).toBe(content);
        expect(engine.retrieveRuleText(1, rule!.getIndex())).toBe(content);
        expect(engine.matchRequest(script(`${site}a/other.js`)).basicRule).toBeNull();
        expect(engine.matchRequest(script(`${other}${ascii}/a/blocked.js`)).basicRule).toBeNull();
        expect(engine.matchRequest(script(`https://${ascii}@other.example/a/blocked.js`)).basicRule).toBeNull();
    });

    it.each([
        ['domain', true], ['domain=~', false], ['to', true], ['to=~', false], ['denyallow', false],
    ] as const)('applies %s to the correct side of a request', (modifier, permitted) => {
        const option = modifier.endsWith('~') ? modifier : `${modifier}=`;
        const engine = createEngine(`*$${option}${host}`);
        const match = (url: string) => engine.matchRequest(
            modifier.startsWith('domain') ? script(other, url) : script(url),
        ).basicRule;
        expect(Boolean(match(site))).toBe(permitted);
        expect(Boolean(match(`https://sub.${ascii}/`))).toBe(permitted);
        expect(Boolean(match('https://unrelated.example/'))).toBe(!permitted);
    });
});

describe('IDN compatibility', () => {
    it.each(['ΟΣ-abc.gr|ος-abc.gr', 'ος-abc.gr|ΟΣ-abc.gr'])('keeps both IDNs in %s', (list) => {
        const permitted = createEngine(`*$domain=${list}\n${list.replace('|', ',')}##.ad`);
        const restricted = createEngine(`*$domain=~${list.replace('|', '|~')}`);
        const denyallow = createEngine(`*$denyallow=${list}`);
        for (const host of ['xn---abc-zndy.gr', 'xn---abc-znds.gr']) {
            const url = `https://${host}/`;
            expect(permitted.matchRequest(script(other, url)).basicRule).not.toBeNull();
            expect(cosmetics(permitted, url).elementHiding.specific).toHaveLength(1);
            expect(restricted.matchRequest(script(other, url)).basicRule).toBeNull();
            expect(denyallow.matchRequest(script(url)).basicRule).toBeNull();
        }
        expect(RuleSyntaxUtils.isRuleForDomain('*$domain=ΟΣ-abc.gr', 'xn---abc-zndy.gr')).toBe(true);
        expect(RuleSyntaxUtils.isRuleForDomain('*$domain=ΟΣ-abc.gr', 'xn---abc-znds.gr')).toBe(false);
    });

    it('keeps an IDN distinct from a different final sigma in a partial badfilter', () => {
        const engine = createEngine('*$domain=ΟΣ-abc.gr|foo.com\n*$domain=ος-abc.gr,badfilter');
        expect(engine.matchRequest(script(other, 'https://xn---abc-zndy.gr/')).basicRule).not.toBeNull();
    });

    it('matches current entries of a mutable domain list', () => {
        const rule = new NetworkRule('*$domain=example.org');
        rule.getPermittedDomains()!.push(unicode);
        expect(rule.match(script(other, `https://${unicode}/`))).toBe(true);
        expect(rule.match(script(other, site))).toBe(true);
        rule.getPermittedDomains()!.pop();
        expect(rule.match(script(other, site))).toBe(false);
    });

    it.each([other, 'https://café.example/', 'https://xn--caf-dma.example/'])(
        'applies one CSP rule for equivalent domains with target %s',
        (target) => {
            const engine = createEngine('*$domain=café.example|cafe\u0301.example,csp=script-src none');
            const request = new Request(target, 'https://xn--caf-dma.example/', RequestType.Document);
            const before = request.subdomains.slice();
            expect(engine.matchRequest(request).cspRules).toHaveLength(1);
            expect(request.subdomains).toEqual(before);
        },
    );

    it.each([unicode, `${unicode}^`])('keeps raw path, query and DNS matches for %s', (text) => {
        const engine = createEngine(text);
        for (const url of [`${other}${unicode}/`, `${other}?q=${unicode}`]) {
            expect(new NetworkRule(text).match(script(url))).toBe(true);
            expect(engine.matchRequest(script(url)).basicRule).not.toBeNull();
            expect(engine.matchRequest(script(url.replace(unicode, ascii))).basicRule).toBeNull();
        }
        const dns = new DnsEngine(new RuleStorage([new StringRuleList(1, text, false, false, false)]));
        for (const hostname of [unicode, ascii]) {
            const result = dns.match(hostname);
            if (text === unicode) {
                // Bare domain lines use hosts-file syntax in the DNS engine.
                expect(result.hostRules).toHaveLength(1);
            } else {
                expect(result.basicRule).not.toBeNull();
            }
        }
    });

    it('does not apply CSP twice for a punycode host and a literal Unicode path', () => {
        const engine = createEngine(`${unicode}$csp=script-src none`);
        const request = new Request(`${site}${unicode}/`, null, RequestType.Document);
        expect(engine.matchRequest(request).cspRules).toHaveLength(1);
    });

    it('matches the hostname in a cosmetic $url restriction', () => {
        const engine = createEngine(`[$url=||${unicode}^]##.ad`);
        const hiding = cosmetics(engine, site).elementHiding;
        expect([...hiding.generic, ...hiding.specific].map((rule) => rule.getContent())).toEqual(['.ad']);
    });

    it('applies a rule listing both names of the same site only once', () => {
        const engine = createEngine(`${unicode},${ascii}##.ad\n*$domain=${unicode}|${ascii},csp=script-src none`);
        expect(cosmetics(engine, site).elementHiding.specific).toHaveLength(1);
        const request = new Request(other, site, RequestType.Document);
        expect(engine.matchRequest(request).cspRules).toHaveLength(1);
    });

    it('uses the same domains for the public syntax helpers and the engine', () => {
        expect(RuleSyntaxUtils.isRuleForUrl(`${unicode}##.ad`, site)).toBe(true);
        expect(RuleSyntaxUtils.isRuleForDomain(`*$domain=${unicode}`, ascii)).toBe(true);
    });

    it('keeps invisible characters literal and still matches the parent domain', () => {
        const engine = createEngine(`${unicode}##.ad\na\u200bb.${unicode}##.specific`);
        const result = (url: string) => cosmetics(engine, url).elementHiding.specific.map((r) => r.getContent());
        expect(result(`https://a\u200bb.${unicode}/`)).toEqual(['.ad', '.specific']);
        expect(result(`https://ab.${ascii}/`)).toEqual(['.ad']);
    });

    it('keeps a leading dot as a subdomain boundary', () => {
        const engine = createEngine(`.${unicode}`);
        expect(engine.matchRequest(script(`https://sub.${ascii}/`)).basicRule).not.toBeNull();
        expect(engine.matchRequest(script(site)).basicRule).toBeNull();
    });

    it.each(['жкхнсо.рф', 'жкхнсо.рф^', '*://жкхнсо.рф^', 'https://жкхнсо.рф/'])(
        'requires the converted host in %s to occur in the hostname',
        (pattern) => {
            const engine = createEngine(pattern);
            expect(engine.matchRequest(script(site)).basicRule).not.toBeNull();
            for (const url of [`${other}${site}`, `${other}?q=${site}`, `https://${ascii}@other.example/`]) {
                expect(engine.matchRequest(script(url)).basicRule, url).toBeNull();
            }
        },
    );

    it('matches a literal host after credentials and before a port', () => {
        const engine = createEngine(`||${unicode}^*/ad.js`);
        const url = `https://user:secret@sub.${ascii}:8080/dir/ad.js`;
        expect(engine.matchRequest(script(url)).basicRule).not.toBeNull();
        expect(createEngine(`||${unicode}:8080^`).matchRequest(script(url)).basicRule).not.toBeNull();
        expect(engine.matchRequest(script(`https://other.example\\@${ascii}/dir/ad.js`)).basicRule).toBeNull();
    });

    it('checks raw hostname case after credentials', () => {
        const engine = createEngine('||ПРИМЕР.рф^$match-case');
        expect(engine.matchRequest(script('https://user@ПРИМЕР.рф/')).basicRule).not.toBeNull();
        expect(engine.matchRequest(script('https://user@пример.рф/')).basicRule).toBeNull();
    });

    it('uses the original hostname for regex and wildcard domain scopes', () => {
        for (const scope of [String.raw`/жкхнсо\.рф/`, 'жкхнсо.*']) {
            const engine = createEngine(`*$domain=${scope}`);
            expect(engine.matchRequest(script(other, `https://${unicode}/`)).basicRule).not.toBeNull();
            expect(engine.matchRequest(script(other, site)).basicRule).toBeNull();
        }
    });

    it('retains the written domain list for getters and partial badfilter comparisons', () => {
        const domains = new DomainModifier(`EXAMPLE.ORG|${unicode}|~sub.${unicode}`, PIPE_SEPARATOR);
        expect(domains.getPermittedDomains()).toEqual(['example.org', unicode]);
        expect(domains.getRestrictedDomains()).toEqual([`sub.${unicode}`]);
        expect(domains.matchDomain(unicode)).toBe(true);
        expect(domains.matchDomain(ascii)).toBe(true);
        expect(domains.matchDomain(`sub.${ascii}`)).toBe(false);
        domains.getPermittedDomains()![1] = 'other.example';
        expect(domains.matchDomain(ascii)).toBe(false);
        expect(domains.matchDomain('other.example')).toBe(true);
        const text = `*$domain=${unicode}`;
        const engine = createEngine(`${text}\n*$domain=${ascii},badfilter`);
        expect(engine.matchRequest(script(other, site)).basicRule).not.toBeNull();
        expect(createEngine(`${text}\n${text},badfilter`).matchRequest(script(other, site)).basicRule).toBeNull();
    });

    it.each([
        ['||пример.рф/Ad$match-case', 'пример.рф', '/Ad'],
        ['|https://ПРИМЕР.РФ:8080/Ad$match-case', 'ПРИМЕР.РФ:8080', '/Ad'],
        ['||пример.рф:8080/Ad$match-case', 'пример.рф:8080', '/Ad'],
        ['||пример.рф^*/Ad$match-case', 'пример.рф', '/dir/Ad'],
        ['||пример.рф/Путь?x=Тест$match-case', 'пример.рф', '/Путь?x=Тест'],
    ])('preserves case outside the host of %s', (text, host, path) => {
        const engine = createEngine(text);
        for (const target of [host, new URL(`https://${host}/`).host]) {
            expect(engine.matchRequest(script(`https://${target}${path}`)).basicRule).not.toBeNull();
            expect(engine.matchRequest(script(`https://${target}${path.toLowerCase()}`)).basicRule).toBeNull();
        }
    });

    it.each([
        ['ΟΣ-abc.gr', 'xn---abc-zndy.gr'],
        ['cafe\u0301.example', 'xn--caf-dma.example'],
        ['пример。рф', 'xn--e1afmkfd.xn--p1ai'],
    ])('uses browser mapping throughout the engine for %s', (host, browser) => {
        const url = `https://${browser}/`;
        const engine = createEngine(`||${host}^$domain=${host}\n${host}##.ad`);
        expect(engine.matchRequest(script(url, url)).basicRule).not.toBeNull();
        expect(cosmetics(engine, url).elementHiding.specific).toHaveLength(1);
        expect(new NetworkRule(`*$to=${host}`).match(script(url))).toBe(true);
        expect(new NetworkRule(`*$denyallow=${host}`).match(script(url))).toBe(false);
    });

    it.each([
        ['[$domain=жкхнсо.рф]##', 'elementHiding', '.ad'],
        ['жкхнсо.рф#$#', 'CSS', '.ad { display: none; }'],
        ['жкхнсо.рф#%#', 'JS', 'window.test = "жкхнсо.рф";'],
        ['жкхнсо.рф#%#', 'JS', "//scriptlet('set-constant', 'test', 'true')"],
    ] as const)('preserves content for %s', (prefix, category, content) => {
        const engine = createEngine(prefix + content);
        expect(cosmetics(engine, site)[category].specific.map((rule) => rule.getContent())).toEqual([content]);
        expect(cosmetics(engine, other)[category].specific).toHaveLength(0);
    });

    it('respects exclusions and cosmetic exceptions', () => {
        const engine = createEngine(`${unicode},~sub.${unicode}##.ad\n${ascii}##.other\n${unicode}#@#.other`);
        expect(cosmetics(engine, site).elementHiding.specific.map((r) => r.getContent())).toEqual(['.ad']);
        expect(cosmetics(engine, `https://sub.${ascii}/`).elementHiding.specific).toHaveLength(0);
    });

    it('keeps written identity for badfilter after filter list reload', () => {
        const target = `||${unicode}^`;
        const original = new FilterList(`${target}\n||${ascii}^$badfilter`, 1);
        const content = new FilterList(original.getContent(), 1, original.getConversionData());
        const engine = Engine.createSync({ filters: [{ id: 1, content }] });
        expect(engine.matchRequest(script(site)).basicRule?.getPattern()).toBe(target);
        expect(createEngine(`${target}\n${target}$badfilter`).matchRequest(script(site)).basicRule).toBeNull();
    });

    it.each([unicode, ascii])('supports raw and ASCII inputs for %s', (host) => {
        const url = `https://${host}/dir/ad.js`;
        const request = script(url, url);
        const engine = createEngine(`||${unicode}^*/ad.js$domain=${unicode}\n${unicode}##.ad`);
        expect(engine.matchRequest(request).basicRule).not.toBeNull();
        expect(cosmetics(engine, url).elementHiding.specific).toHaveLength(1);
        expect(request.url).toBe(url);
        const list = new StringRuleList(1, `||${unicode}^`, false, false, false);
        expect(new DnsEngine(new RuleStorage([list])).match(host).basicRule).not.toBeNull();
    });

    it.each([
        ['/жкхнсо\\.рф/', 'https://жкхнсо.рф/'],
        ['||жк*со.рф^', 'https://жкхнсо.рф/'],
        ['/жкхнсо.рф/banner', 'https://other.example/жкхнсо.рф/banner'],
    ])('leaves nonliteral hosts and paths intact in %s', (text, url) => {
        const engine = createEngine(text);
        expect(engine.matchRequest(script(url)).basicRule).not.toBeNull();
        expect(engine.matchRequest(script(url.replace(unicode, ascii))).basicRule).toBeNull();
    });
});
