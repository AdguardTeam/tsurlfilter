import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { format } from 'prettier';

import { CONVERSION_CASE_OVERRIDES, CONVERSION_CASES } from './conversion-edge-cases.mjs';
import { DOCUMENTED_ROUND_TRIP } from './doc-example-review.mjs';
import { documentedNodeType, GENERIC_HEADING } from './doc-examples-lib.mjs';
import { loadSourceDocuments, sourceRegistryEntry } from './doc-source-io.mjs';
import { documentationSources } from './doc-sources.mjs';
import { SEMANTIC_CASE_OVERRIDES, SEMANTIC_CASES } from './semantic-edge-cases.mjs';
import { CONSTRUCTS, IGNORED_HEADING_REASONS } from './syntax-constructs.mjs';
import { EDGE_CASES } from './syntax-edge-cases.mjs';
import { GENERATED_DEFECTIVE_ROWS, PRODUCT_MISMATCHES, SUPPORT_DEFECT_ROWS } from './syntax-row-review.mjs';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ALL_EDGE_CASES = [...EDGE_CASES, ...SEMANTIC_CASES, ...CONVERSION_CASES];
const PLATFORM = { adg: 'AdgAny', ubo: 'UboAny', abp: 'AbpAny' };
const GENERATED_KIND = { modifier: 'modifier', scriptlet: 'scriptlet', redirect: 'redirect' };
const RESOLVED_PRODUCT_ERRORS = new Set([
    'MOD-adg-strict-first-party', 'MOD-adg-strict-third-party', 'MOD-adg-xmlprune', 'MOD-adg-reason',
]);
const RESOLVED_SUPPORT_NAMES = new Map([
    ['SCRIPTLET-ubo-close-window', new Set(['window-close-if'])],
    ['SCRIPTLET-ubo-trusted-replace-outbound-text', new Set(['trusted-replace-outbound-text'])],
    ['SCRIPTLET-ubo-trusted-replace-node-text', new Set(['trusted-rpnt', 'replace-node-text', 'rpnt'])],
    ['SCRIPTLET-ubo-googletagservices_gpt', new Set(['ubo-googletagservices_gpt.js'])],
]);
const EXTRA_DEFECTS = new Set([
    'PSEUDO-adg-if-not',
    'MOD-ubo-document-not-supported',
    'SCRIPTLET-ubo-googletagservices_gpt',
    'SNIPPET-abp-hide-if-graph-matches',
    'SCRIPTLET-ubo-remove-cache-storage-item',
]);
const CURATED_ERROR_DEFECTS = new Set(['COS-07', 'SCRG-10', 'JS-02', 'SCRG-17', 'NET-11', 'NET-14']);
const CURATED_FACT_DEFECTS = new Set([
    'NET-07', 'NET-12', 'COS-13', 'CMT-03', 'PRE-04', 'PRE-07', 'LIST-01', 'MODG-04', 'SCRG-14',
]);
const CURATED_ROUNDTRIP_DEFECTS = new Set([
    'COS-05', 'COS-19', 'UACT-04', 'SCRG-13', 'HINT-02', 'PRE-04', 'SCRG-14', 'MODG-04',
]);
const SEED_CASES = new Map([
    ['||example.com^$script,third-party', 'net-basic-001'],
    ['@@||example.org^$~third-party,domain=example.com|~example.org', 'net-exception-001'],
    ['127.0.0.1 example.com', 'net-host-001'],
    ['example.com##.ad', 'cos-basic-001'],
    ['example.com##+js(set-constant, a, 1)', 'cos-scriptlet-ubo-001'],
    ["example.com##+js(set-constant,  'a  b',  /x  y/)", 'cos-whitespace-001'],
    ["example.org#%#//scriptlet('set-constant', 'a', '1')", 'cos-scriptlet-adg-001'],
    ['! comment', 'cmt-basic-001'],
    ['! Title: Example list', 'cmt-metadata-001'],
    ['! Title:  Example   list', 'cmt-whitespace-001'],
    ['||example.com^$', 'err-modifier-001'],
    ['  ||example.com^  ', 'net-whitespace-001'],
]);
const EDGE_CASE_MARKERS = {
    'doc-cosmetic-002': { known: 'AG-63802' },
    'doc-cosmetic-003': { known: 'AG-63802' },
    'doc-cosmetic-004': { known: 'AG-63802' },
    'doc-cosmetic-005': { known: 'AG-63802' },
    'doc-cosmetic-006': { known: 'AG-63802' },
    'doc-cosmetic-010': { factsKnown: 'AG-63802' },
    'doc-cosmetic-012': { factsKnown: 'AG-63802' },
    'doc-cosmetic-013': { known: 'AG-63802' },
    'doc-cosmetic-014': { known: 'AG-63802' },
    'doc-cosmetic-016': { known: 'AG-63802' },
    'doc-cosmetic-017': { known: 'AG-63802' },
    'doc-cosmetic-018': { known: 'AG-63806' },
    'doc-cosmetic-019': { known: 'AG-63806' },
    'doc-cosmetic-020': { known: 'AG-63802' },
    'doc-cosmetic-022': { known: 'AG-63802' },
    'doc-cosmetic-023': { known: 'AG-63802' },
    'doc-cosmetic-024': { known: 'AG-63802' },
    'doc-cosmetic-025': { factsKnown: 'AG-63802' },
    'doc-cosmetic-026': { factsKnown: 'AG-63802' },
    'doc-cosmetic-027': { known: 'AG-63802' },
    'doc-cosmetic-028': { known: 'AG-63806' },
    'doc-cosmetic-029': { known: 'AG-63802' },
    'doc-cosmetic-030': { factsKnown: 'AG-63802' },
    'doc-cosmetic-039': { roundTripKnown: 'AG-63802' },
    'doc-cosmetic-043': { known: 'AG-63802' },
    'doc-cosmetic-044': { known: 'AG-63802' },
    'doc-cosmetic-045': { known: 'AG-63802' },
    'doc-cosmetic-052': { known: 'AG-63802' },
    'doc-cosmetic-053': { roundTripKnown: 'AG-63802' },
    'doc-cosmetic-054': { factsKnown: 'AG-63802' },
    'doc-cosmetic-055': { factsKnown: 'AG-63802' },
    'doc-cosmetic-056': { factsKnown: 'AG-63802' },
    'doc-cosmetic-057': { factsKnown: 'AG-63802' },
    'doc-cosmetic-058': { factsKnown: 'AG-63802' },
    'doc-cosmetic-059': { factsKnown: 'AG-63802' },
    'doc-cosmetic-060': { factsKnown: 'AG-63802' },
    'doc-comment-002': { factsKnown: 'AG-63802' },
    'doc-comment-003': { factsKnown: 'AG-63802' },
    'doc-comment-006': { factsKnown: 'AG-63802' },
    'doc-comment-009': { factsKnown: 'AG-63802' },
    'doc-comment-010': { factsKnown: 'AG-63802' },
    'doc-comment-011': { factsKnown: 'AG-63802' },
    'doc-comment-014': { known: 'AG-63806' },
    'doc-comment-015': { known: 'AG-63802' },
    'doc-list-001': { factsKnown: 'AG-63802', roundTripKnown: 'AG-63802' },
    'doc-list-002': { factsKnown: 'AG-63802', roundTripKnown: 'AG-63802' },
    'doc-list-004': { factsKnown: 'AG-63802', roundTripKnown: 'AG-63802' },
    'doc-list-005': { factsKnown: 'AG-63802', roundTripKnown: 'AG-63802' },
};
const CURATED_CASE_OVERRIDES = {
    'NET-07': { input: 'ads.example.com', type: 'HostRule', options: { hostRules: true } },
    'MODG-04': {
        input: '||a.com^$removeparam=/^(a|b),c,d$/',
        modifiers: ['removeparam=/^(a|b),c,d$/'],
    },
    'COS-05': { input: 'example.org#$#body { remove: true; debug: true; }' },
    'COS-07': { input: '~~example.com##.ad', error: true },
    'COS-19': { input: '#$?#.banner { remove: true; debug: true; }' },
    'CMT-03': { input: '! Redirect: http://example.com/list.txt' },
    'SCRG-13': { input: 'example.com#$#race start; snippet 1 2 3; race stop;' },
    'HINT-02': { input: '!+ PLATFORM()' },
    'JS-02': { input: 'example.org#%#//scriptlet()', error: true },
    'SCRG-17': { input: '#$#body{', error: true },
    'SCRG-14': { input: "example.com#$#log 'a'b'c'", args: ['log', 'abc'] },
    'RES-01': { input: '*$script,denyallow=example.com,to=example.org' },
    'LIST-01': { input: '\uFEFF[Adblock Plus 2.0]', type: 'AgentCommentRule' },
    'COS-14': { input: 'example.org##.advert', options: { bodies: { selectors: true } } },
};
const UBO_CURATED = new Map([
    ['UACT-01', ':style'], ['UACT-02', ':remove'], ['UACT-04', ':matches-media'], ['UACT-05', ':style'],
    ['COS-09', '+js'], ['HTML-06', '^'], ['HTML-07', '^'], ['SCRG-06', '+js'], ['SCRG-07', '+js'],
    ['SCRG-08', '+js'], ['SCRG-09', '+js'], ['SCRG-11', 'script:inject'],
]);
const ABP_CURATED = new Map([
    ['SCRG-12', '#$#'], ['SCRG-13', '#$#'], ['SCRG-14', '#$#'], ['SCRG-15', '#@$#'],
]);
const CURATED_VALIDATION = {
    'MODG-09': [
        { kind: 'rule', platform: 'AdgOsWindows', verdict: 'ok', known: 'AG-63802' },
        { kind: 'rule', platform: 'AdgExtChrome', verdict: 'error' },
        { kind: 'rule', platform: 'UboAny', verdict: 'error' },
        { kind: 'rule', platform: 'AbpAny', verdict: 'error' },
    ],
    'HTML-05': [
        { kind: 'rule', platform: 'AdgOsWindows', verdict: 'error', known: 'AG-63802' },
        { kind: 'rule', platform: 'AdgExtChrome', verdict: 'ok' },
    ],
    'RES-01': [{ kind: 'rule', platform: 'AdgAny', verdict: 'error', known: 'AG-63802' }],
    'DIA-02': [{ kind: 'rule', platform: 'AbpAny', verdict: 'ok', known: 'AG-63802' }],
};
const PLATFORM_NAMES = {
    adg_os_windows: 'AdgOsWindows',
    adg_os_linux: 'AdgOsLinux',
    adg_os_mac: 'AdgOsMac',
    adg_os_android: 'AdgOsAndroid',
    adg_ext_chrome: 'AdgExtChrome',
    adg_ext_chromium: 'AdgExtChrome',
    adg_ext_chrome_mv3: 'AdgExtChromeMv3',
    adg_ext_chromium_mv3: 'AdgExtChromeMv3',
    adg_ext_firefox: 'AdgExtFirefox',
    adg_cb_android: 'AdgCbAndroid',
    adg_cb_ios: 'AdgCbIos',
    adg_cb_safari: 'AdgCbSafari',
};
const EXPECTED_TEMPLATES = {
    modifier: {
        tokenizer: 'Name, negation, assignment, comma, and escaped tokens.',
        structure: 'A modifier list with raw name and value ranges. Regex value regions stay whole.',
        ast: 'NetworkRule.modifiers contains Modifier nodes.',
        validation: 'The source product table and value validator own support and value rules.',
        nodeType: 'NetworkRule',
    },
    'cosmetic-modifier': {
        tokenizer: 'The [$…] header uses square, dollar, comma, assignment, and escaped tokens.',
        structure: 'The common cosmetic header contains a modifier list.',
        ast: 'CosmeticRule.modifiers contains the modifier list.',
        validation: 'No cosmetic-modifier name table exists.',
        nodeType: null,
    },
    'pseudo-class': {
        tokenizer: 'The selector stays raw unless selector-body parsing is enabled.',
        structure: 'An optional selector parser retains the pseudo-class and its raw argument.',
        ast: 'ElementHidingRuleBody contains Raw or SelectorList.',
        validation: 'Pseudo-class runtime semantics are outside AGTree.',
        nodeType: null,
    },
    scriptlet: {
        tokenizer: 'Quotes and escaped delimiters control argument boundaries.',
        structure: 'The dialect scriptlet parser produces calls and parameters.',
        ast: 'ScriptletInjectionRule.body contains parameter lists. The first parameter is the name.',
        validation: 'The source product scriptlet table owns name and alias support.',
        nodeType: 'ScriptletInjectionRule',
    },
    redirect: {
        tokenizer: 'The resource name remains inside a modifier value.',
        structure: 'The redirect, redirect-rule, or rewrite value remains raw.',
        ast: 'NetworkRule.modifiers contains the resource value.',
        validation: 'The source product redirect table owns resource and alias support.',
        nodeType: 'NetworkRule',
    },
};
const KB_ALIASES = [
    ['strict1p', 'strict-first-party'], ['strict3p', 'strict-third-party'], ['3p', 'third-party'],
    ['doc', 'document'], ['css', 'stylesheet'], ['frame', 'subdocument'], ['xhr', 'xmlhttprequest'],
    ['ehide', 'elemhide'], ['ghide', 'generichide'], ['shide', 'specifichide'],
];
const UBO_ALIASES = [
    ['first-party', '1p'], ['third-party', '3p'], ['stylesheet', 'css'], ['from', 'domain'],
    ['ehide', 'elemhide'], ['frame', 'subdocument'], ['ghide', 'generichide'], ['shide', 'specifichide'],
    ['xmlhttprequest', 'xhr'], ['redirect', 'empty'], ['redirect', 'mp4'],
];

/**
 * Reads a CLI option.
 *
 * @param {string} name Option name.
 * @returns {string|undefined} Option value.
 */
function option(name) {
    const index = process.argv.indexOf(name);
    return index < 0 ? undefined : process.argv[index + 1];
}

/**
 * Converts a source heading reference into a matrix source object.
 *
 * @param {string} reference Reference in DOC#anchor form.
 * @param {object[]} sources Source registry entries.
 * @returns {object} Matrix source reference.
 */
function sourceReference(reference, sources) {
    const [doc, anchor] = reference.split('#');
    const source = sources.find((candidate) => candidate.id === doc);
    if (!source) {
        throw new Error(`Unknown source ${reference}`);
    }
    const heading = source.headings.find((candidate) => candidate.anchor === anchor)
        ?? source.headings.find((candidate) => candidate.anchor.toLowerCase() === anchor.toLowerCase());
    if (!heading) {
        throw new Error(`Unknown heading ${reference}`);
    }
    return {
        doc,
        url: `${source.url}#${heading.anchor}`,
        section: heading.title,
        revision: source.revision,
        anchorFound: true,
    };
}

/**
 * Builds generated name-level rows from the current documents.
 *
 * @param {object[]} documents Loaded documents.
 * @param {object[]} sources Source registry entries.
 * @returns {{ rows: object[], aliases: object[] }} Generated rows and SCT aliases.
 */
function generatedRows(documents, sources) {
    const byId = Object.fromEntries(documents.map((document) => [document.source.id, document]));
    const headings = Object.fromEntries(sources.map((source) => [source.id, source.headings]));
    const rows = [];
    const aliases = [];
    const add = (row) => rows.push(row);
    for (const heading of headings.KB) {
        const match = /^\$?([a-z0-9_-]+)(?: \((removed|deprecated)\))?$/.exec(heading.title);
        if (!match || !heading.anchor.endsWith('-modifier')) {
            continue;
        }
        const name = match[1] === 'noop' ? '_' : match[1];
        const cosmetic = heading.anchor.startsWith('non-basic-');
        const limitations = headings.KB.find((candidate) => (
            candidate.anchor === `${heading.anchor}-limitations`
            || candidate.anchor === `${heading.anchor.replace(/-modifier$/, '')}-modifier-limitations`
        ));
        add({
            id: `${cosmetic ? 'CMOD' : 'MOD'}-adg-${name}`,
            kind: cosmetic ? 'cosmetic-modifier' : 'modifier',
            name,
            dialect: 'adg',
            src: [`KB#${heading.anchor}`, ...(limitations ? [`KB#${limitations.anchor}`] : [])],
            status: match[2] ?? null,
        });
    }
    let section = '';
    for (const heading of headings.UBO) {
        if (heading.level === 2) {
            section = heading.anchor;
        }
        if (heading.level !== 4 || !['not-supported', 'static-network-filtering', 'modifier-filters'].includes(section)) {
            continue;
        }
        if (heading.anchor === 'hosts-files') {
            continue;
        }
        let name = heading.title.replace(/^~|~$/g, '').split(/\s/)[0].replace(/^\$/, '');
        if (heading.anchor.endsWith('aka-all-urls')) {
            name = '*';
        }
        if (!name || name === 'document') {
            name = 'document';
        }
        if (name === '*') {
            continue;
        }
        add({
            id: `MOD-ubo-${name === '*' ? 'all-urls' : name}${section === 'not-supported' ? '-not-supported' : ''}`,
            kind: 'modifier',
            name,
            dialect: 'ubo',
            src: [`UBO#${heading.anchor}`],
            status: section === 'not-supported' && name !== 'elemhide' ? 'not-supported' : null,
        });
    }
    section = '';
    for (const line of byId.ABP.markdown.split('\n')) {
        const heading = /^#{2,4} .*\{#([^}]+)\}/.exec(line);
        if (heading) {
            section = heading[1];
        }
        if (!['Filter-options', 'Exception-only-options', 'Behavior-options'].includes(section)) {
            continue;
        }
        const match = /^`(~?[a-z0-9-]+)=?`$/.exec(line.trim());
        if (match && !match[1].startsWith('~') && !rows.some((row) => row.id === `MOD-abp-${match[1]}`)) {
            add({ id: `MOD-abp-${match[1]}`, kind: 'modifier', name: match[1], dialect: 'abp', src: [`ABP#${section}`] });
        }
    }
    const curatedPseudoAnchors = new Set(['remove-pseudos', 'extended-css-remove-attr', 'extended-css-remove-class']);
    for (const heading of headings.KB) {
        if (!heading.anchor.startsWith('extended-css-') || heading.anchor.endsWith('limitations')
            || heading.anchor === 'extended-css-selectors' || curatedPseudoAnchors.has(heading.anchor)) {
            continue;
        }
        const match = /^(?:Pseudo-class\s+)?:([a-z-]+)(\(\))?/.exec(heading.title);
        if (!match) {
            continue;
        }
        const limitations = headings.KB.find((candidate) => candidate.anchor === `${heading.anchor}-limitations`);
        add({
            id: `PSEUDO-adg-${match[1]}`,
            kind: 'pseudo-class',
            name: match[1],
            dialect: 'adg',
            src: [`KB#${heading.anchor}`, ...(limitations ? [`KB#${limitations.anchor}`] : [])],
            status: /removed/.test(heading.title) ? 'removed' : null,
        });
    }
    add({ id: 'PSEUDO-adg-remove', kind: 'pseudo-class', name: 'remove', dialect: 'adg', src: ['KB#remove-pseudos', 'KB#extended-css-remove-limitations'] });
    for (const heading of headings.PCF) {
        const match = /^subject:([a-z-]+)\(/.exec(heading.title);
        if (match) {
            add({ id: `PSEUDO-ubo-${match[1]}`, kind: 'pseudo-class', name: match[1], dialect: 'ubo', src: [`PCF#${heading.anchor}`] });
        }
    }
    for (const name of ['-abp-has', '-abp-contains', '-abp-properties', 'has', 'has-text', 'not', 'xpath']) {
        add({ id: `PSEUDO-abp-${name}`, kind: 'pseudo-class', name, dialect: 'abp', src: ['ABP#Extended-CSS-selectors'] });
    }
    for (const [id, trusted] of [['SCR', false], ['TSCR', true]]) {
        for (const heading of headings[id]) {
            if (heading.level !== 2) {
                continue;
            }
            add({
                id: `SCRIPTLET-adg-${heading.title}`,
                kind: 'scriptlet',
                name: heading.title,
                dialect: 'adg',
                src: [`${id}#${heading.anchor}`],
                trusted,
            });
        }
    }
    section = '';
    for (const line of byId.RES.markdown.split('\n')) {
        const heading = /^## (.*)$/.exec(line);
        if (heading) {
            section = heading[1];
            if (section === 'General purpose scriptlets') {
                break;
            }
            continue;
        }
        if (/scriptlets$/.test(section)) {
            const match = /^\s*- \[`?(~?)([^\]~`]+)~?`?\]\(#([^)]*)\)(.*)$/.exec(line);
            if (!match) {
                continue;
            }
            const foundAliases = [];
            const aliasText = /_\(([^)]*)\)_/.exec(match[4]);
            if (aliasText && !/</.test(match[4])) {
                foundAliases.push(...aliasText[1].split('/').map((alias) => alias.replace(/~/g, '').trim()));
            }
            add({
                id: `SCRIPTLET-ubo-${match[2]}`,
                kind: 'scriptlet',
                name: match[2],
                dialect: 'ubo',
                src: [`RES#${match[3]}`],
                aliases: foundAliases,
                trusted: /\[Trusted\]/.test(match[4]),
                status: match[1] ? 'deprecated' : null,
            });
        } else if (/redirect resources/.test(section) || /surrogates/.test(section)) {
            const match = /^- `([^`]+)`(?: \(`([^`]+)`\))?/.exec(line) ?? /^- \[([^\]]+)\]\(#([^)]*)\)/.exec(line);
            if (!match) {
                continue;
            }
            const isList = line.startsWith('- `');
            add({
                id: `REDIRECT-ubo-${match[1]}`,
                kind: 'redirect',
                name: match[1],
                dialect: 'ubo',
                src: [isList ? 'RES#available-empty-redirect-resources' : `RES#${match[2]}`],
                aliases: isList && match[2] ? [match[2]] : [],
            });
        }
    }
    for (const heading of headings.RES) {
        if (heading.level !== 4 || !/^[a-z][a-z0-9-]*$/.test(heading.title)) {
            continue;
        }
        const id = `SCRIPTLET-ubo-${heading.title}`;
        if (!rows.some((row) => row.id === id)) {
            add({
                id,
                kind: 'scriptlet',
                name: heading.title,
                dialect: 'ubo',
                src: [`RES#${heading.anchor}`],
                aliases: [],
                trusted: false,
            });
        }
    }
    for (const heading of headings.RED) {
        if (heading.level === 2) {
            add({ id: `REDIRECT-adg-${heading.title}`, kind: 'redirect', name: heading.title, dialect: 'adg', src: [`RED#${heading.anchor}`] });
        }
    }
    section = '';
    let inAbpRedirects = false;
    for (const line of byId.ABP.markdown.split('\n')) {
        if (/\{#Redirecting-requests-to-a-blank-resource\}/.test(line)) {
            inAbpRedirects = true;
        } else if (/^#{2,4} /.test(line)) {
            inAbpRedirects = false;
        }
        const redirect = inAbpRedirects && /^`([a-z0-9-]+)`$/.exec(line.trim());
        if (redirect) {
            add({ id: `REDIRECT-abp-${redirect[1]}`, kind: 'redirect', name: redirect[1], dialect: 'abp', src: ['ABP#Redirecting-requests-to-a-blank-resource'] });
        }
    }
    for (const heading of headings.ABPS) {
        if (heading.level === 2) {
            section = heading.anchor;
        }
        if (['Debugging', 'Performance', 'Behavioral-Snippets', 'Conditional-Hiding-Snippets'].includes(section)
            && heading.level >= 3 && /^[a-z0-9-]+$/.test(heading.title)) {
            add({ id: `SNIPPET-abp-${heading.title}`, kind: 'scriptlet', name: heading.title, dialect: 'abp', src: [`ABPS#${heading.anchor}`] });
        }
    }
    const sctSection = { current: '' };
    for (const line of byId.SCT.markdown.split('\n')) {
        const heading = /^## <a id="([^"]+)"/.exec(line);
        if (heading) {
            sctSection.current = heading[1];
            continue;
        }
        if (!line.startsWith('|') || !['scriptlets', 'redirects'].includes(sctSection.current) || /^\|[-: |]+$/.test(line)) {
            continue;
        }
        const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
        if (cells[0] === 'AdGuard') {
            continue;
        }
        const kind = sctSection.current === 'scriptlets' ? 'scriptlet' : 'redirect';
        cells.forEach((cell, index) => {
            const prefix = kind === 'redirect' ? 'REDIRECT' : index === 2 ? 'SNIPPET' : 'SCRIPTLET';
            if (!cell) {
                return;
            }
            const dialect = ['adg', 'ubo', 'abp'][index];
            const adgLink = /^\[([^\]]+)\]/.exec(cell);
            const plain = cell.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
            const first = (adgLink?.[1] ?? plain.split(/\s/)[0]).replace(/`/g, '');
            if (!first) {
                return;
            }
            const names = [first];
            const parenthesized = /\(([^)]+)\)/.exec(plain);
            if (parenthesized) {
                names.push(...parenthesized[1].split(',').map((name) => name.trim()).filter(Boolean));
            }
            const canonical = kind === 'scriptlet' ? first.replace(/\.js$/, '') : first;
            const rowId = `${prefix}-${dialect}-${canonical}`;
            if (!rows.some((row) => row.id === rowId)) {
                add({ id: rowId, kind, name: canonical, dialect, src: [`SCT#${sctSection.current}`], aliases: names.slice(1) });
            }
            for (const alias of names.slice(1)) {
                aliases.push({ from: alias, to: canonical, source: `SCT#${sctSection.current}` });
            }
        });
    }
    return { rows, aliases };
}

/**
 * Returns a source dialect's normal parser syntax name.
 *
 * @param {string} text Rule text.
 * @param {string} type Documented node type.
 * @param {string} dialect Source dialect.
 * @returns {string} Case syntax fact.
 */
function syntaxFor(text, type, dialect) {
    if (text.startsWith('!#safari_cb_affinity')) {
        return 'AdGuard';
    }
    if (type === 'NetworkRule' || type === 'HostRule' || ['CommentRule', 'MetadataCommentRule', 'AgentCommentRule', 'PreProcessorCommentRule'].includes(type)) {
        return 'Common';
    }
    if (type === 'HintCommentRule' || text.startsWith('[$') || text.startsWith('!#safari_cb_affinity')) {
        return 'AdGuard';
    }
    if (text.includes('#%#') || text.includes('#@%#') || text.includes('$$') || text.includes('$@$') || text.includes('#$?#') || text.includes('#@$?#')) {
        return 'AdGuard';
    }
    if (/#@?#\+js\(/.test(text) || /#@?#\^/.test(text) || /:style\(|:remove\(\)|:matches-(?:media|path)\(/.test(text) || text.includes('##script:inject(')) {
        return 'UblockOrigin';
    }
    if (/#@?\$#/.test(text) && !/\{[\s\S]*\}\s*$/.test(text.split(/#@?\$#/).at(-1) ?? '')) {
        return 'AdblockPlus';
    }
    if (/#@?\$#/.test(text) || /\{[\s\S]*\}\s*$/.test(text)) {
        return dialect === 'adg' && !/#@?#/.test(text) ? 'AdGuard' : 'AdblockPlus';
    }
    return 'Common';
}

/**
 * Creates disabled-dialect expectations for a dialect-specific marker.
 *
 * @param {string[]} dialects Disabled configurations.
 * @param {string} at Marker substring.
 * @returns {object} Dialect expectations.
 */
function dialectRejections(dialects, at) {
    return Object.fromEntries(dialects.map((dialect) => [dialect, {
        error: { code: 'DialectNotAccepted', at },
        known: 'AG-63806',
    }]));
}

/**
 * Tests whether a generated compatibility expectation is a current known defect.
 *
 * @param {object} row Generated row.
 * @param {string} name Documented name or alias.
 * @returns {boolean} Whether to mark the expectation.
 */
function hasSupportDefect(row, name) {
    if (!SUPPORT_DEFECT_ROWS.has(row.id) && !EXTRA_DEFECTS.has(row.id)) {
        return false;
    }
    return !RESOLVED_SUPPORT_NAMES.get(row.id)?.has(name);
}

/**
 * Creates a generated-row input and its core facts.
 *
 * @param {object} row Generated row.
 * @param {number} index Stable row index.
 * @returns {object} Case data.
 */
function generatedCase(row, index) {
    const domain = `d${index + 1}.example.com`;
    const base = { input: '', facts: null, validation: [] };
    if (row.kind === 'modifier') {
        base.input = `||${domain}^$${row.name}`;
        base.facts = {
            kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: `||${domain}^`, modifiers: [row.name],
        };
    } else if (row.kind === 'cosmetic-modifier') {
        base.input = `[$${row.name}=example]${domain}##.ad`;
        base.facts = { kind: 'Cosmetic', type: 'ElementHidingRule', syntax: 'AdGuard', domains: [domain] };
    } else if (row.kind === 'pseudo-class') {
        const separator = row.dialect === 'ubo' ? '##' : '#?#';
        const argument = row.name === 'remove' ? '' : 'x';
        base.input = row.name === 'empty-trimmed'
            ? `${domain}${separator}div:${row.name}`
            : `${domain}${separator}div:${row.name}(${argument})`;
        const type = row.name === 'remove' ? 'CssInjectionRule' : 'ElementHidingRule';
        const uboAction = row.name === 'remove' || ['matches-media', 'matches-path'].includes(row.name);
        base.facts = { kind: 'Cosmetic', type, syntax: uboAction ? 'UblockOrigin' : 'Common', domains: [domain] };
        if (uboAction) {
            base.dialects = dialectRejections(['adguard', 'abp', 'adguard+abp'], `:${row.name}`);
        }
        if (['matches-media', 'matches-path'].includes(row.name)) {
            base.roundTripKnown = 'AG-63802';
        }
    } else if (row.kind === 'scriptlet') {
        base.facts = {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: row.dialect === 'adg' ? 'AdGuard' : row.dialect === 'ubo' ? 'UblockOrigin' : 'AdblockPlus',
            domains: [domain],
            args: [row.name],
        };
        if (row.dialect === 'adg') {
            base.input = `${domain}#%#//scriptlet('${row.name}')`;
        } else if (row.dialect === 'ubo') {
            base.input = `${domain}##+js(${row.name})`;
        } else {
            base.input = `${domain}#$#${row.name}`;
        }
    } else if (row.kind === 'redirect') {
        const modifier = row.dialect === 'abp' ? `rewrite=abp-resource:${row.name}` : `redirect=${row.name}`;
        base.input = `||${domain}^$${modifier}`;
        base.facts = { kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: `||${domain}^`, modifiers: [modifier] };
    } else {
        throw new Error(`Unknown generated row kind ${row.kind}`);
    }
    if (GENERATED_KIND[row.kind]) {
        base.validation.push({
            kind: GENERATED_KIND[row.kind],
            name: row.name,
            platform: PLATFORM[row.dialect],
            verdict: 'ok',
            ...(hasSupportDefect(row, row.name) ? { known: 'AG-63802' } : {}),
        });
        for (const alias of row.aliases ?? []) {
            base.validation.push({
                kind: GENERATED_KIND[row.kind],
                name: alias,
                platform: PLATFORM[row.dialect],
                verdict: 'ok',
                ...(hasSupportDefect(row, alias) ? { known: 'AG-63802' } : {}),
            });
        }
        for (const mismatch of PRODUCT_MISMATCHES[row.id] ?? []) {
            base.validation.push({
                kind: GENERATED_KIND[row.kind],
                name: row.name,
                platform: PLATFORM_NAMES[mismatch.platform],
                verdict: mismatch.verdict,
                ...(mismatch.verdict === 'error' && RESOLVED_PRODUCT_ERRORS.has(row.id) ? {} : { known: 'AG-63802' }),
            });
        }
    }
    if (row.status === 'removed' || row.status === 'not-supported') {
        base.validation = [{
            kind: 'rule',
            platform: PLATFORM[row.dialect],
            verdict: 'error',
            ...(EXTRA_DEFECTS.has(row.id) ? { known: 'AG-63802' } : {}),
        }];
    }
    return base;
}

/**
 * Creates curated-row case data.
 *
 * @param {object} row Curated construct row.
 * @returns {object} Case data.
 */
function curatedCase(row) {
    const override = CURATED_CASE_OVERRIDES[row.id] ?? {};
    const input = override.input ?? row.ex?.[0] ?? row.rej?.[0];
    if (!input) {
        return null;
    }
    const error = override.error || (!row.ex?.length && row.rej?.length) || row.type === 'AdblockSyntaxError';
    const type = override.type ?? (error ? null : row.type ?? documentedNodeType(input));
    const result = {
        input,
        facts: error ? null : {
            kind: ['NetworkRule', 'HostRule'].includes(type) ? 'Network' : type.endsWith('CommentRule') ? 'Comment' : 'Cosmetic',
            type,
            syntax: syntaxFor(input, type, row.d.split(' ')[0]),
            ...(override.modifiers ? { modifiers: override.modifiers } : {}),
            ...(override.args ? { args: override.args } : {}),
        },
        error: error ? { code: 'AdblockSyntaxError', at: input[0] } : null,
        validation: (CURATED_VALIDATION[row.id] ?? []).map((expectation) => ({ ...expectation })),
        options: override.options,
    };
    if (CURATED_ERROR_DEFECTS.has(row.id)) {
        result.known = 'AG-63802';
    }
    if (CURATED_FACT_DEFECTS.has(row.id)) {
        result.factsKnown = 'AG-63802';
    }
    if (CURATED_ROUNDTRIP_DEFECTS.has(row.id)) {
        result.roundTripKnown = 'AG-63802';
    }
    if (DOCUMENTED_ROUND_TRIP[input]) {
        result.roundTrip = DOCUMENTED_ROUND_TRIP[input].mode;
        result.roundTripOutput = DOCUMENTED_ROUND_TRIP[input].output;
    }
    if (row.id === 'COS-06') {
        result.dialects = {
            adguard: { facts: result.facts, factsKnown: 'AG-63802' },
            ubo: { error: { code: 'DialectNotAccepted', at: '{' }, known: 'AG-63806' },
            'adguard+ubo': { facts: result.facts, factsKnown: 'AG-63802' },
        };
    } else if (UBO_CURATED.has(row.id)) {
        result.dialects = dialectRejections(['adguard', 'abp', 'adguard+abp'], UBO_CURATED.get(row.id));
    } else if (ABP_CURATED.has(row.id)) {
        result.dialects = dialectRejections(['adguard', 'ubo', 'adguard+ubo'], ABP_CURATED.get(row.id));
    }
    if (row.id === 'SCRG-11') {
        result.roundTrip = 'none';
    }
    return result;
}

/**
 * Adds dialect rejection expectations for a dialect-specific scriptlet case.
 *
 * @param {object} testCase Case data.
 * @param {object} row Matrix row.
 */
function addScriptletDialects(testCase, row) {
    const disabled = row.dialect === 'ubo' ? ['adguard', 'abp', 'adguard+abp'] : ['adguard', 'ubo', 'adguard+ubo'];
    const at = row.dialect === 'ubo' ? '+js' : '#$#';
    testCase.dialects = dialectRejections(disabled, at);
}

/**
 * Tests whether a case contains a current AG-63802 expectation failure.
 *
 * @param {object|undefined} testCase Case to inspect.
 * @returns {boolean} Whether an AG-63802 marker is present.
 */
function hasBehaviorDefect(testCase) {
    if (!testCase) {
        return false;
    }
    return Boolean([testCase.known, testCase.factsKnown, testCase.roundTripKnown].includes('AG-63802')
        || testCase.validation?.some((expectation) => expectation.known === 'AG-63802')
        || testCase.conversion?.known === 'AG-63802'
        || Object.values(testCase.dialects ?? {}).some((dialect) => (
            [dialect.known, dialect.factsKnown, dialect.roundTripKnown].includes('AG-63802')
        )));
}

/**
 * Adds disabled-dialect expectations to a dialect-specific edge case.
 *
 * @param {object} testCase Edge case to update.
 */
function addEdgeDialects(testCase) {
    const syntax = testCase.facts?.syntax;
    let disabled;
    let at;
    if (syntax === 'AdblockPlus') {
        disabled = ['adguard', 'ubo', 'adguard+ubo'];
        at = testCase.input.includes('#@$#') ? '#@$#' : '#$#';
    } else if (syntax === 'UblockOrigin' || testCase.spec.includes('HTML-07')) {
        disabled = ['adguard', 'abp', 'adguard+abp'];
        if (testCase.input.includes('+js')) {
            at = '+js';
        } else if (testCase.input.includes(':matches-path')) {
            at = ':matches-path';
        } else if (testCase.input.includes(':matches-media')) {
            at = ':matches-media';
        } else if (testCase.input.includes('##^') || testCase.input.includes('#@#^')) {
            at = '^';
        } else if (testCase.input.includes(':remove-attr')) {
            at = ':remove-attr';
        } else if (testCase.input.includes(':style')) {
            at = ':style';
        } else {
            return;
        }
    } else {
        return;
    }
    testCase.dialects = { ...dialectRejections(disabled, at), ...testCase.dialects };
}

/**
 * Builds the complete matrix and generated cases.
 *
 * @param {object[]} documents Loaded source documents.
 * @param {object} fixture Reviewed example fixture.
 * @returns {{ matrix: object, cases: object[], edgeCases: object[] }} Matrix and cases.
 */
function build(documents, fixture) {
    if (new Set(ALL_EDGE_CASES.map((testCase) => testCase.input)).size !== ALL_EDGE_CASES.length
        || new Set(ALL_EDGE_CASES.map((testCase) => testCase.id)).size !== ALL_EDGE_CASES.length) {
        throw new Error('Edge-case ids and inputs must be unique');
    }
    const sources = documents.map(sourceRegistryEntry);
    const generated = generatedRows(documents, sources);
    const rows = [];
    const cases = [];
    const productCaseIds = [];
    const resourceCaseIds = [];
    const caseByInput = new Map();
    const behaviorById = new Map();
    const knownFixtureByText = new Map(fixture.examples.filter((example) => example.known).map((example) => [example.text, example]));
    const fixtureByAnchor = new Map();
    for (const example of fixture.examples) {
        const key = `${example.source}#${example.anchor}`;
        if (!fixtureByAnchor.has(key)) {
            fixtureByAnchor.set(key, []);
        }
        fixtureByAnchor.get(key).push(example);
    }
    const addRow = (row, data, generatedRow) => {
        const index = rows.length;
        const sourceRefs = data.src.map((reference) => sourceReference(reference, sources));
        const fixtureIds = [...new Set(data.src.flatMap((reference) => fixtureByAnchor.get(reference) ?? [])
            .filter((example) => !['non-rule', 'template'].includes(example.role))
            .map((example) => example.id))];
        const testCase = generatedRow ? generatedCase(data, index) : curatedCase({
            ...data,
            disp: rowDisposition(data, true),
        });
        const tests = [];
        if (testCase) {
            let id = SEED_CASES.get(testCase.input) ?? caseByInput.get(testCase.input);
            if (!id) {
                id = `doc-matrix-${String(cases.length + 1).padStart(3, '0')}`;
                const defined = {
                    id,
                    input: testCase.input,
                    spec: [data.id],
                    ...(testCase.facts ? { facts: testCase.facts } : { error: testCase.error }),
                    ...(testCase.roundTrip ? { roundTrip: testCase.roundTrip, roundTripOutput: testCase.roundTripOutput } : {}),
                    ...(testCase.known ? { known: testCase.known } : {}),
                    ...(testCase.factsKnown ? { factsKnown: testCase.factsKnown } : {}),
                    ...(testCase.roundTripKnown ? { roundTripKnown: testCase.roundTripKnown } : {}),
                    ...(testCase.options ? { options: testCase.options } : {}),
                    ...(testCase.dialects ? { dialects: testCase.dialects } : {}),
                    ...(testCase.validation?.length ? { validation: testCase.validation } : {}),
                    ...(row.disposition === 'supported-defective' ? { refs: ['AG-63802'] } : {}),
                };
                if (generatedRow && data.kind === 'scriptlet' && data.dialect !== 'adg') {
                    addScriptletDialects(defined, data);
                }
                cases.push(defined);
                caseByInput.set(testCase.input, id);
            }
            tests.push(id);
            behaviorById.set(id, testCase);
            if (generatedRow && PRODUCT_MISMATCHES[data.id]) {
                productCaseIds.push(id);
            }
            if (generatedRow && ['scriptlet', 'redirect'].includes(data.kind)) {
                resourceCaseIds.push(id);
            }
        }
        if (data.id === 'RES-07') {
            tests.push(...productCaseIds);
        } else if (data.id === 'ALIAS-03') {
            tests.push(...resourceCaseIds);
        }
        const exampleTexts = [...(data.ex ?? []), ...(data.rej ?? [])];
        const knownFixture = new Set(fixtureIds.filter((id) => fixture.examples.find((example) => example.id === id)?.known));
        for (const text of exampleTexts) {
            const example = knownFixtureByText.get(text);
            if (example) {
                knownFixture.add(example.id);
            }
        }
        if (row.disposition === 'supported-and-tested' && knownFixture.size > 0) {
            row.disposition = 'supported-defective';
            row.gap = 'AG-63802';
            row.releaseNote = `${row.construct} does not yet match the pinned documentation. AG-63802 tracks the correction.`;
        }
        tests.push(...knownFixture);
        rows.push({
            ...row,
            sources: sourceRefs,
            examples: {
                input: generatedRow ? [] : data.ex ?? [],
                mustReject: generatedRow ? [] : data.rej ?? [],
                fixtureIds,
            },
            tests,
            releaseNote: row.disposition === 'supported-defective'
                ? `${row.construct} does not yet match the pinned documentation. AG-63802 tracks the correction.`
                : undefined,
        });
    };
    for (const data of generated.rows) {
        const disposition = data.status === 'not-supported' && !EXTRA_DEFECTS.has(data.id)
            ? 'intentionally-unsupported'
            : GENERATED_DEFECTIVE_ROWS.has(data.id) || EXTRA_DEFECTS.has(data.id)
                ? 'supported-defective'
                : 'supported-and-tested';
        addRow({
            id: data.id,
            category: data.kind,
            construct: `${data.kind} \`${data.name}\`${data.aliases?.length ? `; aliases: ${data.aliases.join(', ')}` : ''}`,
            dialects: [data.dialect],
            responsibility: data.kind === 'pseudo-class' ? ['syntax', 'runtime'] : ['syntax', 'semantic'],
            expected: EXPECTED_TEMPLATES[data.kind],
            missingCoverage: null,
            intentionalLimitation: data.status === 'not-supported'
                ? 'The documentation explicitly excludes this construct.'
                : data.kind === 'pseudo-class' ? 'AGTree does not evaluate pseudo-class semantics.' : null,
            dialectDifferences: null,
            gap: disposition === 'supported-defective' ? 'AG-63802' : null,
            disposition,
            notes: data.trusted ? 'Trust policy is a runtime concern.' : null,
        }, data, true);
    }
    for (const data of CONSTRUCTS) {
        const disposition = rowDisposition(data, true);
        const responsibility = Array.isArray(data.resp) ? data.resp : [data.resp];
        addRow({
            id: data.id,
            category: data.cat,
            construct: data.name,
            dialects: data.d.split(' '),
            responsibility,
            expected: {
                tokenizer: data.tok ?? null,
                structure: data.struct ?? null,
                ast: data.ast ?? null,
                validation: data.val ?? null,
                nodeType: data.type ?? null,
            },
            missingCoverage: null,
            intentionalLimitation: data.limit ?? null,
            dialectDifferences: data.diff ?? null,
            gap: disposition === 'supported-defective' ? 'AG-63802' : null,
            disposition,
            notes: disposition === 'outside-agtree-responsibility'
                ? `${data.note ?? 'The engine or another owning component handles this policy.'}`
                : data.note ?? null,
        }, data, false);
    }
    const ignoredHeadings = {};
    const mapped = new Set(rows.flatMap((row) => row.sources.map((source) => `${source.doc}#${source.url.split('#').at(-1)}`)));
    for (const source of sources) {
        const explicit = IGNORED_HEADING_REASONS[source.id] ?? {};
        ignoredHeadings[source.id] = source.headings.filter((heading) => !mapped.has(`${source.id}#${heading.anchor}`))
            .map((heading) => {
                const generic = GENERIC_HEADING.test(heading.title.replace(/:/g, '').trim());
                const reason = explicit[heading.anchor]
                    ?? (heading.level === 1 ? 'Document title.' : generic
                        ? `The ${heading.title} subsection belongs to a mapped parent construct.`
                        : null);
                if (!reason) {
                    throw new Error(`${source.id}#${heading.anchor}: no reviewed heading-ignore reason`);
                }
                return { anchor: heading.anchor, reason };
            });
    }
    const aliases = {
        KB: KB_ALIASES.map(([from, to]) => ({ from, to, source: `KB#${to}-modifier` })),
        UBO: UBO_ALIASES.map(([from, to]) => ({ from, to, source: 'UBO#extended-syntax' })),
        SCT: generated.aliases,
    };
    const generatedByInput = new Map(cases.map((testCase) => [testCase.input, testCase]));
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const edgeCases = [];
    for (const edge of ALL_EDGE_CASES) {
        Object.assign(
            edge,
            SEMANTIC_CASE_OVERRIDES[edge.id],
            CONVERSION_CASE_OVERRIDES[edge.id],
            EDGE_CASE_MARKERS[edge.id],
        );
        const sharedId = caseByInput.get(edge.input) ?? SEED_CASES.get(edge.input);
        const generated = generatedByInput.get(edge.input);
        if (generated) {
            generated.spec = [...new Set([...generated.spec, ...edge.spec])];
            if (edge.loc) {
                generated.loc = { ...generated.loc, ...edge.loc };
            }
            if (edge.validation) {
                generated.validation = [...generated.validation ?? [], ...edge.validation];
            }
            if (edge.conversion) {
                if (generated.conversion && JSON.stringify(generated.conversion) !== JSON.stringify(edge.conversion)) {
                    throw new Error(`Conflicting conversion expectations for ${edge.input}`);
                }
                generated.conversion = edge.conversion;
            }
            for (const key of ['known', 'factsKnown', 'roundTripKnown']) {
                if (edge[key] && !generated[key]) {
                    generated[key] = edge[key];
                }
            }
        }
        const testId = sharedId ?? edge.id;
        if (!sharedId) {
            edgeCases.push(edge);
        }
        const defective = hasBehaviorDefect(generated ?? edge);
        for (const spec of edge.spec) {
            const row = rowById.get(spec);
            if (!row) {
                throw new Error(`Edge case ${edge.id} references unknown row ${spec}`);
            }
            if (defective && row.disposition === 'supported-and-tested') {
                row.disposition = 'supported-defective';
                row.gap = 'AG-63802';
                row.releaseNote = `${row.construct} does not yet match the pinned documentation. AG-63802 tracks the correction.`;
            }
            row.tests.push(testId);
        }
    }
    for (const edge of edgeCases) {
        addEdgeDialects(edge);
    }
    const finalCasesById = new Map([...behaviorById, ...cases, ...edgeCases].map((testCase) => [testCase.id, testCase]));
    const fixtureById = new Map(fixture.examples.map((example) => [example.id, example]));
    for (const row of rows) {
        const defective = row.tests.some((id) => (
            hasBehaviorDefect(finalCasesById.get(id)) || fixtureById.get(id)?.known === 'AG-63802'
        ));
        if (defective && row.disposition === 'supported-and-tested') {
            row.disposition = 'supported-defective';
            row.gap = 'AG-63802';
            row.releaseNote = `${row.construct} does not yet match the pinned documentation. AG-63802 tracks the correction.`;
        }
        row.tests = [...new Set(row.tests)];
    }
    const matrix = {
        format: 'agtree-syntax-traceability/1',
        sources,
        dispositionDefinitions: {
            'supported-and-tested': 'AGTree matches the documented behavior and at least one real case covers the row.',
            'supported-missing-test': 'Reserved for development. The committed matrix contains no such rows.',
            'supported-defective': 'A known case and a release-note entry record a documented AGTree defect.',
            'intentionally-unsupported': 'AGTree deliberately does not replicate the documented behavior for a written reason.',
            'outside-agtree-responsibility': 'Another named component owns the runtime or policy behavior.',
            'ambiguous-needs-investigation': 'Only the six approved owner questions remain unresolved.',
        },
        responsibilitySplit: {
            syntax: ['Rule families and separators.', 'Domain lists and modifier grammar.', 'Comments, directives, hints, and list lines.'],
            semantic: ['Product support and aliases.', 'Value formats and cross-modifier restrictions.', 'Documented selector and resource restrictions.'],
            runtime: ['Rule priorities and minimum lengths.', 'Trust, downloader, and URL policies.', 'Regular-expression engine limits and runtime actions.'],
        },
        aliases,
        ignoredHeadings,
        rows,
        documentationErrors: documentationErrors(),
    };
    return { matrix, cases, edgeCases };
}

/**
 * Resolves a curated row's reviewed disposition.
 *
 * @param {object} data Curated row.
 * @param {boolean} defaultSupported Whether missing dispositions default to supported-and-tested.
 * @returns {string} Disposition.
 */
function rowDisposition(data, defaultSupported) {
    if (data.disp === 'supported-missing-test') {
        return 'supported-and-tested';
    }
    if (data.disp) {
        return data.disp;
    }
    if (data.gap) {
        return 'supported-defective';
    }
    return defaultSupported ? 'supported-and-tested' : 'supported-missing-test';
}

/**
 * Returns concise upstream documentation error records and owner filing state.
 *
 * @returns {object[]} Documentation error records.
 */
function documentationErrors() {
    const pending = (id, source, summary, reportDraft, reportUrl) => ({
        id, source, summary, reportDraft, reportUrl, filingStatus: 'owner-pending',
    });
    return [
        pending('KB-METHOD-CASE', 'KB', 'Upper-case methods conflict with the method modifier section.', 'Use lower-case method names in the rule-priority example, or change the modifier section to document upper-case names.', 'https://github.com/AdguardTeam/KnowledgeBase/issues/new'),
        pending('KB-WILDCARD-QUOTES', 'KB', 'The wildcard attribute example has invalid quote doubling.', 'Change the wildcard example to use the quote-doubling form accepted by the documented HTML filtering grammar.', 'https://github.com/AdguardTeam/KnowledgeBase/issues/new'),
        pending('SCR-PARDOT-NAME', 'RED', 'Two examples use pardot instead of the pardot-1.0 resource name.', 'Use redirect=pardot-1.0 in both pardot examples.', 'https://github.com/AdguardTeam/Scriptlets/issues/new'),
        pending('SCT-JSON-EDIT-ANCHORS', 'SCT', 'Three json-edit compatibility links have no target in about-scriptlets.', 'Add the three json-edit alias sections or point the links to the matching json-prune sections.', 'https://github.com/AdguardTeam/Scriptlets/issues/new'),
        pending('TSCR-FENCE', 'TSCR', 'The trusted-set-cookie example fence is not closed.', 'Close the adblock fence after the cookie-with-no-path example. The Stage B desync guard inspected line 2091.', 'https://github.com/AdguardTeam/Scriptlets/issues/new'),
        pending('RES-HREF-TRUNCATED', 'RES', 'The href-sanitizer example lacks a closing parenthesis.', 'Close the href-sanitizer scriptlet call and review its query argument.', 'https://github.com/gorhill/uBlock/issues/new'),
        pending('UBO-HEADER-VALUE', 'UBO', 'The generic header exception omits the required value.', 'Add a header value to the generic exception example or document valueless header exceptions.', 'https://github.com/gorhill/uBlock/issues/new'),
        pending('ABPS-UNICODE-ESCAPE', 'ABPS', 'Examples 4 and 5 do not encode the claimed emoji.', 'Use a Unicode escape sequence that represents the intended emoji, or document the actual decoded characters.', null),
    ];
}

const documents = await loadSourceDocuments(documentationSources(), { sourceDir: option('--source-dir') });
const registry = { format: 'agtree-doc-sources/1', sources: documents.map(sourceRegistryEntry) };
const storedSources = JSON.parse(await readFile(join(PACKAGE, 'test/compliance/sources.json'), 'utf8'));
if (JSON.stringify(registry) !== JSON.stringify(storedSources)) {
    throw new Error('The extracted sources.json differs from the loaded documents');
}
const fixture = JSON.parse(await readFile(join(PACKAGE, 'test/fixtures/doc-examples.json'), 'utf8'));
const { matrix, cases, edgeCases } = build(documents, fixture);
await writeFile(join(PACKAGE, 'test/compliance/syntax-matrix.json'), `${JSON.stringify(matrix, null, 2)}\n`);

/**
 * Serializes behavior cases as formatted TypeScript.
 *
 * @param {string} fileName Output file under test/cases/upstream.
 * @param {string} group Case catalog group.
 * @param {object[]} definitions Case definitions.
 * @param {string} description Generated-file description.
 */
async function writeCases(fileName, group, definitions, description) {
    const imports = ['type Case', 'defineCases'];
    if (definitions.some((testCase) => testCase.validation?.length)) {
        imports.push('ValidationKind', 'ValidationPlatform', 'ValidationVerdict');
    }
    if (definitions.some((testCase) => testCase.conversion)) {
        imports.splice(1, 0, 'ConversionTarget');
    }
    const banner = '/* eslint-disable max-len */\n'
        + `import { ${imports.join(', ')} } from '../_schema';\n\n`
        + '/**\n'
        + ` * ${description} Run scripts/build-syntax-matrix.mjs to update.\n`
        + ' */\n'
        + 'const cases: Case[] = ';
    const serialized = JSON.stringify(definitions, null, 4)
        .replace(/"kind": "(modifier|scriptlet|redirect|rule)"/g, (_match, kind) => (
            `"kind": ValidationKind.${kind[0].toUpperCase()}${kind.slice(1)}`
        ))
        .replace(/"platform": "([A-Za-z0-9]+)"/g, (_match, platform) => `"platform": ValidationPlatform.${platform}`)
        .replace(/"verdict": "(ok|warning|error)"/g, (_match, verdict) => (
            `"verdict": ValidationVerdict.${verdict[0].toUpperCase()}${verdict.slice(1)}`
        ))
        .replace(/"target": "adg"/g, '"target": ConversionTarget.AdGuard');
    const formatted = await format(
        `${banner}${serialized};\n\nexport default defineCases('${group}', cases);\n`,
        {
            parser: 'typescript',
            singleQuote: true,
            trailingComma: 'all',
            printWidth: 120,
            tabWidth: 4,
        },
    );
    const oneLineImport = `import { ${imports.join(', ')} } from '../_schema';`;
    const multilineImport = imports.length > 3
        ? `import {\n    ${imports.join(',\n    ')},\n} from '../_schema';`
        : oneLineImport;
    await writeFile(join(PACKAGE, 'test/cases/upstream', fileName), formatted.replace(oneLineImport, multilineImport));
}

await writeCases('matrix.cases.ts', 'upstream/matrix', cases, 'Generated documentation-matrix cases.');
await writeCases('docs.cases.ts', 'upstream/docs', edgeCases, 'Generated reviewed Stage B edge cases.');
const dispositions = matrix.rows.reduce((counts, row) => {
    counts[row.disposition] = (counts[row.disposition] ?? 0) + 1;
    return counts;
}, {});
console.log(`Wrote ${matrix.rows.length} matrix rows, ${cases.length} generated cases, and ${edgeCases.length} edge cases`);
console.log(JSON.stringify(dispositions));
