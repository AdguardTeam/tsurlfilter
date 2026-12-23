import type { GoldenParseInstruction } from '../helpers/golden';

/**
 * Inputs whose complete ASTs are stored in `ast.json`.
 */
export const goldenInputs = [{
    id: 'network',
    input: '@@||example.com^$script,~third-party,domain=example.com|~example.org',
}, {
    id: 'host',
    input: '127.0.0.1 example.com example.org',
    options: { hostRules: true },
}, {
    id: 'element-hiding',
    input: 'example.com,~example.org#@#.ad',
}, {
    id: 'scriptlet',
    input: "example.com#%#//scriptlet('set-constant', 'a', '1')",
}, {
    id: 'javascript',
    input: 'example.com#%#window.example = 1;',
}, {
    id: 'html-filtering',
    input: 'example.com$$div.class#id[attr="value"]:has-text(ad) > span',
    options: { bodies: { html: true } },
}, {
    id: 'css-injection',
    input: 'example.com#$#div.class#id[attr="value"]:has-text(ad) > span { color: red !important; }',
    options: { bodies: { selectors: true, declarations: true } },
}, {
    id: 'ubo-css-injection',
    input: 'example.com##.ad:style(color: red;)',
    options: { bodies: { selectors: true, declarations: true } },
}, {
    id: 'comment',
    input: '# comment',
}, {
    id: 'metadata',
    input: '! Title: Example list',
}, {
    id: 'agent',
    input: '[AdGuard 1.0; uBlock Origin 2.0]',
}, {
    id: 'hint',
    input: '!+ PLATFORM(windows, mac) NOT_OPTIMIZED',
}, {
    id: 'preprocessor',
    input: '!#if (adguard && !windows)',
}, {
    id: 'empty',
    input: '',
}, {
    id: 'raw',
    input: 'example.com##.ad',
    options: { ignoreCosmetic: true },
}, {
    id: 'filter-list',
    input: '! comment\n||example.com^',
    kind: 'list',
}, {
    id: 'invalid-list',
    input: '||example.com^$',
    kind: 'list',
    tolerant: true,
}, {
    id: 'domain-list',
    input: 'example.com|~example.org',
    kind: 'domainList',
}, {
    id: 'app-list',
    input: 'Example.exe|~Bad.exe',
    kind: 'appList',
}, {
    id: 'method-list',
    input: 'get|post|~put',
    kind: 'methodList',
}, {
    id: 'stealth-list',
    input: 'referrer|~dpi',
    kind: 'stealthOptionList',
}, {
    id: 'modifier',
    input: 'domain=example.com|~example.org',
    kind: 'modifier',
}, {
    id: 'at-rule',
    input: '@media (min-width: 400px) { div { color: red; } }',
    kind: 'atRule',
}, {
    id: 'css-rule',
    input: 'div.class { color: red; }',
    kind: 'cssRule',
}] satisfies GoldenParseInstruction[];
