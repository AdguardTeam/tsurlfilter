import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { format } from 'prettier';

import {
    type Case,
    DialectConfiguration,
    type DialectExpectation,
    type Facts,
    type ValidationExpectation,
    ValidationKind,
    ValidationPlatform,
    ValidationVerdict,
} from '../test/cases/_schema';
import commentBasic from '../test/cases/comment/basic.cases';
import cosmeticBasic from '../test/cases/cosmetic/basic.cases';
import modifierErrors from '../test/cases/errors/modifier.cases';
import networkBasic from '../test/cases/network/basic.cases';
import whitespace from '../test/cases/whitespace.cases';

import { CONVERSION_CASE_OVERRIDES, CONVERSION_CASES } from './conversion-edge-cases';
import { DOCUMENTED_ROUND_TRIP } from './doc-example-review';
import {
    type DocExamplesFixture,
    ExampleRole,
    type FixtureExample,
    RoundTripMode,
    type SourceDocument,
    type SourceRegistryEntry,
} from './doc-example-types';
import { documentedNodeType, GENERIC_HEADING } from './doc-examples-lib';
import { loadSourceDocuments, sourceRegistryEntry } from './doc-source-io';
import { documentationSources } from './doc-sources';
import { SEMANTIC_CASE_OVERRIDES, SEMANTIC_CASES } from './semantic-edge-cases';
import { CONSTRUCTS, IGNORED_HEADING_REASONS } from './syntax-constructs';
import { EDGE_CASES } from './syntax-edge-cases';
import {
    type Alias,
    type Construct,
    type CuratedCaseOverride,
    Disposition,
    type DocumentationError,
    type EdgeCase,
    GeneratedKind,
    type GeneratedRow,
    type LayerExpectations,
    type MatrixRow,
    type Responsibility,
    type RowBase,
    type SourceReference,
    type SyntaxMatrix,
} from './syntax-matrix-types';
import { GENERATED_DEFECTIVE_ROWS, PRODUCT_MISMATCHES, SUPPORT_DEFECT_ROWS } from './syntax-row-review';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ALL_EDGE_CASES = [...EDGE_CASES, ...SEMANTIC_CASES, ...CONVERSION_CASES];
const PLATFORM = {
    adg: ValidationPlatform.AdgAny,
    ubo: ValidationPlatform.UboAny,
    abp: ValidationPlatform.AbpAny,
};
const VALIDATION_KIND: Partial<Record<GeneratedKind, ValidationKind>> = {
    [GeneratedKind.Modifier]: ValidationKind.Modifier,
    [GeneratedKind.Scriptlet]: ValidationKind.Scriptlet,
    [GeneratedKind.Redirect]: ValidationKind.Redirect,
};
const RESOLVED_PRODUCT_ERRORS = new Set([
    'MOD-adg-strict-first-party',
    'MOD-adg-strict-third-party',
    'MOD-adg-xmlprune',
    'MOD-adg-reason',
]);
const RESOLVED_SUPPORT_NAMES = new Map([
    ['SCRIPTLET-ubo-close-window', new Set(['window-close-if'])],
    ['SCRIPTLET-ubo-trusted-replace-outbound-text', new Set(['trusted-replace-outbound-text'])],
    ['SCRIPTLET-ubo-trusted-replace-node-text', new Set(['trusted-rpnt', 'replace-node-text', 'rpnt'])],
    ['SCRIPTLET-ubo-googletagservices_gpt', new Set(['ubo-googletagservices_gpt.js'])],
]);
/**
 * Rows whose documented behavior has no test, with the reason.
 */
const MISSING_COVERAGE: Readonly<Record<string, string>> = {
    'PSEUDO-adg-if-not':
        'No check reports the removed name, because AGTree has no validator for element hiding rules.',
};
const EXTRA_DEFECTS = new Set([
    'MOD-ubo-document-not-supported',
    'SCRIPTLET-ubo-googletagservices_gpt',
    'SNIPPET-abp-hide-if-graph-matches',
    'SCRIPTLET-ubo-remove-cache-storage-item',
]);
const CURATED_ERROR_DEFECTS = new Set([
    'COS-07',
    'COS-14',
    'SCRG-10',
    'JS-02',
    'SCRG-17',
    'NET-11',
    'NET-14',
]);
const CURATED_FACT_DEFECTS = new Set([
    'NET-07',
    'NET-12',
    'COS-13',
    'CMT-03',
    'PRE-04',
    'PRE-07',
    'LIST-01',
    'MODG-04',
    'SCRG-14',
]);
const CURATED_ROUNDTRIP_DEFECTS = new Set([
    'COS-05',
    'COS-19',
    'UACT-04',
    'SCRG-13',
    'HINT-02',
    'PRE-04',
    'SCRG-14',
    'MODG-04',
]);
const SEED_CASES = new Map(
    [commentBasic, cosmeticBasic, modifierErrors, networkBasic, whitespace]
        .flat()
        .map((testCase) => [testCase.input, testCase]),
);
const EDGE_CASE_MARKERS: Readonly<Record<string, Pick<Case, 'known' | 'factsKnown' | 'roundTripKnown'>>> = {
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
const CURATED_CASE_OVERRIDES: Readonly<Record<string, CuratedCaseOverride>> = {
    'NET-07': { input: 'ads.example.com', type: 'HostRule', options: { hostRules: true } },
    'MODG-04': {
        input: '||a.com^$removeparam=/^(a|b),c,d$/',
        modifiers: ['removeparam=/^(a|b),c,d$/'],
    },
    'COS-05': { input: 'example.org#$#body { remove: true; debug: true; }' },
    'COS-19': { input: '#$?#.banner { remove: true; debug: true; }' },
    'CMT-03': { input: '! Redirect: http://example.com/list.txt' },
    'SCRG-13': { input: 'example.com#$#race start; snippet 1 2 3; race stop;' },
    'HINT-02': { input: '!+ PLATFORM()' },
    'JS-02': { input: 'example.org#%#//scriptlet()', error: true },
    'SCRG-14': { input: "example.com#$#log 'a'b'c'", args: ['log', 'abc'] },
    'RES-01': { input: '*$script,denyallow=example.com,to=example.org' },
    'LIST-01': { input: '\uFEFF[Adblock Plus 2.0]', type: 'AgentCommentRule' },
    'MODG-08': {
        input: '||example.com^$',
        error: true,
        code: 'MissingDelimiter',
        at: '$',
    },
    'COS-07': { input: '~~example.com##.ad', error: true, at: '~~' },
    'SCRG-17': { input: '#$#body{', error: true, at: 'body' },
    'COS-14': {
        input: 'example.org##.a[',
        error: true,
        at: '[',
        options: { bodies: { selectors: true } },
    },
};
const UBO_CURATED = new Map([
    ['UACT-01', ':style'],
    ['UACT-02', ':remove'],
    ['UACT-04', ':matches-media'],
    ['UACT-05', ':style'],
    ['COS-09', '+js'],
    ['HTML-06', '^'],
    ['HTML-07', '^'],
    ['SCRG-06', '+js'],
    ['SCRG-07', '+js'],
    ['SCRG-08', '+js'],
    ['SCRG-09', '+js'],
    ['SCRG-11', 'script:inject'],
]);
const ABP_CURATED = new Map([
    ['SCRG-12', '#$#'],
    ['SCRG-13', '#$#'],
    ['SCRG-14', '#$#'],
    ['SCRG-15', '#@$#'],
]);
const CURATED_VALIDATION: Readonly<Record<string, readonly ValidationExpectation[]>> = {
    'MODG-09': [
        {
            kind: ValidationKind.Rule,
            platform: ValidationPlatform.AdgExtChrome,
            verdict: ValidationVerdict.Error,
        },
        { kind: ValidationKind.Rule, platform: ValidationPlatform.UboAny, verdict: ValidationVerdict.Error },
        { kind: ValidationKind.Rule, platform: ValidationPlatform.AbpAny, verdict: ValidationVerdict.Error },
    ],
    'RES-01': [
        {
            kind: ValidationKind.Rule,
            platform: ValidationPlatform.AdgAny,
            verdict: ValidationVerdict.Error,
            known: 'AG-63802',
        },
    ],
    'DIA-02': [
        {
            kind: ValidationKind.Rule,
            platform: ValidationPlatform.AbpAny,
            verdict: ValidationVerdict.Ok,
            known: 'AG-63802',
        },
    ],
};
const EXPECTED_TEMPLATES: Readonly<Record<GeneratedKind, LayerExpectations>> = {
    [GeneratedKind.Modifier]: {
        tokenizer: 'Name, negation, assignment, comma, and escaped tokens.',
        structure: 'A modifier list with raw name and value ranges. Regex value regions stay whole.',
        ast: 'NetworkRule.modifiers contains Modifier nodes.',
        validation: 'The source product table and value validator own support and value rules.',
        nodeType: 'NetworkRule',
    },
    [GeneratedKind.CosmeticModifier]: {
        tokenizer: 'The [$…] header uses square, dollar, comma, assignment, and escaped tokens.',
        structure: 'The common cosmetic header contains a modifier list.',
        ast: 'CosmeticRule.modifiers contains the modifier list.',
        validation: 'No cosmetic-modifier name table exists.',
        nodeType: null,
    },
    [GeneratedKind.PseudoClass]: {
        tokenizer: 'The selector stays raw unless selector-body parsing is enabled.',
        structure: 'An optional selector parser retains the pseudo-class and its raw argument.',
        ast: 'ElementHidingRuleBody contains Raw or SelectorList.',
        validation: 'Pseudo-class runtime semantics are outside AGTree.',
        nodeType: null,
    },
    [GeneratedKind.Scriptlet]: {
        tokenizer: 'Quotes and escaped delimiters control argument boundaries.',
        structure: 'The dialect scriptlet parser produces calls and parameters.',
        ast: 'ScriptletInjectionRule.body contains parameter lists. The first parameter is the name.',
        validation: 'The source product scriptlet table owns name and alias support.',
        nodeType: 'ScriptletInjectionRule',
    },
    [GeneratedKind.Redirect]: {
        tokenizer: 'The resource name remains inside a modifier value.',
        structure: 'The redirect, redirect-rule, or rewrite value remains raw.',
        ast: 'NetworkRule.modifiers contains the resource value.',
        validation: 'The source product redirect table owns resource and alias support.',
        nodeType: 'NetworkRule',
    },
};
const KB_ALIASES = [
    ['strict1p', 'strict-first-party'],
    ['strict3p', 'strict-third-party'],
    ['3p', 'third-party'],
    ['doc', 'document'],
    ['css', 'stylesheet'],
    ['frame', 'subdocument'],
    ['xhr', 'xmlhttprequest'],
    ['ehide', 'elemhide'],
    ['ghide', 'generichide'],
    ['shide', 'specifichide'],
];
const UBO_ALIASES = [
    ['first-party', '1p'],
    ['third-party', '3p'],
    ['stylesheet', 'css'],
    ['from', 'domain'],
    ['ehide', 'elemhide'],
    ['frame', 'subdocument'],
    ['ghide', 'generichide'],
    ['shide', 'specifichide'],
    ['xmlhttprequest', 'xhr'],
    ['redirect', 'empty'],
    ['redirect', 'mp4'],
];

/**
 * Reads a CLI option.
 *
 * @param name Option name.
 *
 * @returns Option value.
 */
function option(name: string): string | undefined {
    const index = process.argv.indexOf(name);
    return index < 0 ? undefined : process.argv[index + 1];
}

/**
 * Dialect configuration which a case can override.
 */
type DialectName = keyof NonNullable<Case['dialects']>;

/**
 * Configurations which do not accept uBO syntax.
 */
const UBO_DISABLED: DialectName[] = [
    DialectConfiguration.AdGuard,
    DialectConfiguration.Abp,
    DialectConfiguration.AdGuardAbp,
];

/**
 * Configurations which do not accept Adblock Plus syntax.
 */
const ABP_DISABLED: DialectName[] = [
    DialectConfiguration.AdGuard,
    DialectConfiguration.Ubo,
    DialectConfiguration.AdGuardUbo,
];

/**
 * Case data before it gets an identifier.
 */
interface CaseDraft extends Omit<Partial<Case>, 'facts' | 'error'> {
    input: string;
    facts?: Facts | null;
    error?: Case['error'] | null;
}

const SCRIPTLET_SYNTAX = {
    adg: 'AdGuard',
    ubo: 'UblockOrigin',
    abp: 'AdblockPlus',
} as const;

/**
 * Returns the rule category of a node type.
 *
 * @param type Node type.
 *
 * @returns Rule category.
 */
function categoryOf(type: string): Facts['kind'] {
    if (['NetworkRule', 'HostRule'].includes(type)) {
        return 'Network';
    }
    return type.endsWith('CommentRule') ? 'Comment' : 'Cosmetic';
}

/**
 * Converts a source heading reference into a matrix source object.
 *
 * @param reference Reference in DOC#anchor form.
 * @param sources Source registry entries.
 *
 * @returns Matrix source reference.
 */
function sourceReference(reference: string, sources: readonly SourceRegistryEntry[]): SourceReference {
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
 * @param documents Loaded documents.
 * @param sources Source registry entries.
 *
 * @returns Generated rows and SCT aliases.
 */
function generatedRows(
    documents: readonly SourceDocument[],
    sources: readonly SourceRegistryEntry[],
): { rows: GeneratedRow[]; aliases: Alias[] } {
    const byId = Object.fromEntries(documents.map((document) => [document.source.id, document]));
    const headings = Object.fromEntries(sources.map((source) => [source.id, source.headings]));
    const rows: GeneratedRow[] = [];
    const aliases: Alias[] = [];
    const add = (row: GeneratedRow): void => {
        rows.push(row);
    };
    for (const heading of headings.KB) {
        const match = /^\$?([a-z0-9_-]+)(?: \((removed|deprecated)\))?$/.exec(heading.title);
        if (!match || !heading.anchor.endsWith('-modifier')) {
            continue;
        }
        const name = match[1] === 'noop' ? '_' : match[1];
        const cosmetic = heading.anchor.startsWith('non-basic-');
        const limitations = headings.KB.find(
            (candidate) => candidate.anchor === `${heading.anchor}-limitations`
                || candidate.anchor === `${heading.anchor.replace(/-modifier$/, '')}-modifier-limitations`,
        );
        add({
            id: `${cosmetic ? 'CMOD' : 'MOD'}-adg-${name}`,
            kind: cosmetic ? GeneratedKind.CosmeticModifier : GeneratedKind.Modifier,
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
        if (
            heading.level !== 4
            || !['not-supported', 'static-network-filtering', 'modifier-filters'].includes(section)
        ) {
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
            kind: GeneratedKind.Modifier,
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
            [, section] = heading;
        }
        if (!['Filter-options', 'Exception-only-options', 'Behavior-options'].includes(section)) {
            continue;
        }
        const match = /^`(~?[a-z0-9-]+)=?`$/.exec(line.trim());
        if (match && !match[1].startsWith('~') && !rows.some((row) => row.id === `MOD-abp-${match[1]}`)) {
            add({
                id: `MOD-abp-${match[1]}`,
                kind: GeneratedKind.Modifier,
                name: match[1],
                dialect: 'abp',
                src: [`ABP#${section}`],
            });
        }
    }
    const curatedPseudoAnchors = new Set([
        'remove-pseudos',
        'extended-css-remove-attr',
        'extended-css-remove-class',
    ]);
    for (const heading of headings.KB) {
        if (
            !heading.anchor.startsWith('extended-css-')
            || heading.anchor.endsWith('limitations')
            || heading.anchor === 'extended-css-selectors'
            || curatedPseudoAnchors.has(heading.anchor)
        ) {
            continue;
        }
        const match = /^(?:Pseudo-class\s+)?:([a-z-]+)(\(\))?/.exec(heading.title);
        if (!match) {
            continue;
        }
        const limitations = headings.KB.find(
            (candidate) => candidate.anchor === `${heading.anchor}-limitations`,
        );
        add({
            id: `PSEUDO-adg-${match[1]}`,
            kind: GeneratedKind.PseudoClass,
            name: match[1],
            dialect: 'adg',
            src: [`KB#${heading.anchor}`, ...(limitations ? [`KB#${limitations.anchor}`] : [])],
            status: /removed/.test(heading.title) ? 'removed' : null,
        });
    }
    add({
        id: 'PSEUDO-adg-remove',
        kind: GeneratedKind.PseudoClass,
        name: 'remove',
        dialect: 'adg',
        src: ['KB#remove-pseudos', 'KB#extended-css-remove-limitations'],
    });
    for (const heading of headings.PCF) {
        const match = /^subject:([a-z-]+)\(/.exec(heading.title);
        if (match) {
            add({
                id: `PSEUDO-ubo-${match[1]}`,
                kind: GeneratedKind.PseudoClass,
                name: match[1],
                dialect: 'ubo',
                src: [`PCF#${heading.anchor}`],
            });
        }
    }
    for (const name of ['-abp-has', '-abp-contains', '-abp-properties', 'has', 'has-text', 'not', 'xpath']) {
        add({
            id: `PSEUDO-abp-${name}`,
            kind: GeneratedKind.PseudoClass,
            name,
            dialect: 'abp',
            src: ['ABP#Extended-CSS-selectors'],
        });
    }
    for (const [id, trusted] of [
        ['SCR', false],
        ['TSCR', true],
    ] as const) {
        for (const heading of headings[id]) {
            if (heading.level !== 2) {
                continue;
            }
            add({
                id: `SCRIPTLET-adg-${heading.title}`,
                kind: GeneratedKind.Scriptlet,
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
            [, section] = heading;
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
            const foundAliases: string[] = [];
            const aliasText = /_\(([^)]*)\)_/.exec(match[4]);
            if (aliasText && !/</.test(match[4])) {
                foundAliases.push(...aliasText[1].split('/').map((alias) => alias.replace(/~/g, '').trim()));
            }
            add({
                id: `SCRIPTLET-ubo-${match[2]}`,
                kind: GeneratedKind.Scriptlet,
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
                kind: GeneratedKind.Redirect,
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
                kind: GeneratedKind.Scriptlet,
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
            add({
                id: `REDIRECT-adg-${heading.title}`,
                kind: GeneratedKind.Redirect,
                name: heading.title,
                dialect: 'adg',
                src: [`RED#${heading.anchor}`],
            });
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
            add({
                id: `REDIRECT-abp-${redirect[1]}`,
                kind: GeneratedKind.Redirect,
                name: redirect[1],
                dialect: 'abp',
                src: ['ABP#Redirecting-requests-to-a-blank-resource'],
            });
        }
    }
    for (const heading of headings.ABPS) {
        if (heading.level === 2) {
            section = heading.anchor;
        }
        if (
            ['Debugging', 'Performance', 'Behavioral-Snippets', 'Conditional-Hiding-Snippets'].includes(
                section,
            )
            && heading.level >= 3
            && /^[a-z0-9-]+$/.test(heading.title)
        ) {
            add({
                id: `SNIPPET-abp-${heading.title}`,
                kind: GeneratedKind.Scriptlet,
                name: heading.title,
                dialect: 'abp',
                src: [`ABPS#${heading.anchor}`],
            });
        }
    }
    const sctSection = { current: '' };
    for (const line of byId.SCT.markdown.split('\n')) {
        const heading = /^## <a id="([^"]+)"/.exec(line);
        if (heading) {
            [, sctSection.current] = heading;
            continue;
        }
        if (
            !line.startsWith('|')
            || !['scriptlets', 'redirects'].includes(sctSection.current)
            || /^\|[-: |]+$/.test(line)
        ) {
            continue;
        }
        const cells = line
            .split('|')
            .slice(1, -1)
            .map((cell) => cell.trim());
        if (cells[0] === 'AdGuard') {
            continue;
        }
        const kind = sctSection.current === 'scriptlets' ? GeneratedKind.Scriptlet : GeneratedKind.Redirect;
        cells.forEach((cell, index) => {
            const scriptletPrefix = index === 2 ? 'SNIPPET' : 'SCRIPTLET';
            const prefix = kind === GeneratedKind.Redirect ? 'REDIRECT' : scriptletPrefix;
            if (!cell) {
                return;
            }
            const dialect = (['adg', 'ubo', 'abp'] as const)[index];
            const adgLink = /^\[([^\]]+)\]/.exec(cell);
            const plain = cell.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
            const first = (adgLink?.[1] ?? plain.split(/\s/)[0]).replace(/`/g, '');
            if (!first) {
                return;
            }
            const names = [first];
            const parenthesized = /\(([^)]+)\)/.exec(plain);
            if (parenthesized) {
                names.push(
                    ...parenthesized[1]
                        .split(',')
                        .map((name) => name.trim())
                        .filter(Boolean),
                );
            }
            const canonicalName = kind === GeneratedKind.Scriptlet ? first.replace(/\.js$/, '') : first;
            const rowId = `${prefix}-${dialect}-${canonicalName}`;
            if (!rows.some((row) => row.id === rowId)) {
                add({
                    id: rowId,
                    kind,
                    name: canonicalName,
                    dialect,
                    src: [`SCT#${sctSection.current}`],
                    aliases: names.slice(1),
                });
            }
            for (const alias of names.slice(1)) {
                aliases.push({ from: alias, to: canonicalName, source: `SCT#${sctSection.current}` });
            }
        });
    }
    return { rows, aliases };
}

const COMMON_TYPES: ReadonlySet<string> = new Set([
    'NetworkRule',
    'HostRule',
    'CommentRule',
    'MetadataCommentRule',
    'AgentCommentRule',
    'PreProcessorCommentRule',
]);

/**
 * Returns a source dialect's normal parser syntax name.
 *
 * @param text Rule text.
 * @param type Documented node type.
 * @param dialect Source dialect.
 *
 * @returns Case syntax fact.
 */
function syntaxFor(text: string, type: string, dialect: string): Facts['syntax'] {
    if (text.startsWith('!#safari_cb_affinity') || type === 'HintCommentRule') {
        return 'AdGuard';
    }
    if (COMMON_TYPES.has(type)) {
        return 'Common';
    }
    if (text.startsWith('[$') || /#@?%#|\$@?\$|#@?\$\?#/.test(text)) {
        return 'AdGuard';
    }
    if (/#@?#(?:\+js\(|\^|script:inject\()|:style\(|:remove\(\)|:matches-(?:media|path)\(/.test(text)) {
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
 * @param dialects Disabled configurations.
 * @param at Marker substring.
 *
 * @returns Dialect expectations.
 */
function dialectRejections(
    dialects: readonly DialectName[],
    at: string,
): Partial<Record<DialectName, DialectExpectation>> {
    return Object.fromEntries(
        dialects.map((dialect) => [
            dialect,
            {
                error: { code: 'DialectNotAccepted', at },
                known: 'AG-63806',
            },
        ]),
    );
}

/**
 * Tests whether a generated compatibility expectation is a current known defect.
 *
 * @param row Generated row.
 * @param name Documented name or alias.
 *
 * @returns Whether to mark the expectation.
 */
function hasSupportDefect(row: GeneratedRow, name: string): boolean {
    if (!SUPPORT_DEFECT_ROWS.has(row.id) && !EXTRA_DEFECTS.has(row.id)) {
        return false;
    }
    return !RESOLVED_SUPPORT_NAMES.get(row.id)?.has(name);
}

/**
 * Creates a generated-row input and its core facts.
 *
 * @param row Generated row.
 * @param index Stable row index.
 *
 * @returns Case data.
 */
function generatedCase(row: GeneratedRow, index: number): CaseDraft {
    const domain = `d${index + 1}.example.com`;
    const base: CaseDraft & { validation: ValidationExpectation[] } = {
        input: '',
        facts: null,
        validation: [],
    };
    const validationKind = VALIDATION_KIND[row.kind];
    if (row.kind === GeneratedKind.Modifier) {
        base.input = `||${domain}^$${row.name}`;
        base.facts = {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: `||${domain}^`,
            modifiers: [row.name],
        };
    } else if (row.kind === GeneratedKind.CosmeticModifier) {
        base.input = `[$${row.name}=example]${domain}##.ad`;
        base.facts = {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: [domain],
        };
    } else if (row.kind === GeneratedKind.PseudoClass) {
        const separator = row.dialect === 'ubo' ? '##' : '#?#';
        const argument = row.name === 'remove' ? '' : 'x';
        base.input = row.name === 'empty-trimmed'
            ? `${domain}${separator}div:${row.name}`
            : `${domain}${separator}div:${row.name}(${argument})`;
        const type = row.name === 'remove' ? 'CssInjectionRule' : 'ElementHidingRule';
        const uboAction = row.name === 'remove' || ['matches-media', 'matches-path'].includes(row.name);
        base.facts = {
            kind: 'Cosmetic',
            type,
            syntax: uboAction ? 'UblockOrigin' : 'Common',
            domains: [domain],
        };
        if (uboAction) {
            base.dialects = dialectRejections(UBO_DISABLED, `:${row.name}`);
        }
        if (['matches-media', 'matches-path'].includes(row.name)) {
            base.roundTripKnown = 'AG-63802';
        }
    } else if (row.kind === GeneratedKind.Scriptlet) {
        base.facts = {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: SCRIPTLET_SYNTAX[row.dialect],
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
    } else if (row.kind === GeneratedKind.Redirect) {
        const modifier = row.dialect === 'abp' ? `rewrite=abp-resource:${row.name}` : `redirect=${row.name}`;
        base.input = `||${domain}^$${modifier}`;
        base.facts = {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: `||${domain}^`,
            modifiers: [modifier],
        };
    } else {
        throw new Error(`Unknown generated row kind ${row.kind}`);
    }
    if (validationKind) {
        base.validation.push({
            kind: validationKind,
            name: row.name,
            platform: PLATFORM[row.dialect],
            verdict: ValidationVerdict.Ok,
            ...(hasSupportDefect(row, row.name) ? { known: 'AG-63802' } : {}),
        });
        for (const alias of row.aliases ?? []) {
            base.validation.push({
                kind: validationKind,
                name: alias,
                platform: PLATFORM[row.dialect],
                verdict: ValidationVerdict.Ok,
                ...(hasSupportDefect(row, alias) ? { known: 'AG-63802' } : {}),
            });
        }
        for (const mismatch of PRODUCT_MISMATCHES[row.id] ?? []) {
            base.validation.push({
                kind: validationKind,
                name: row.name,
                platform: mismatch.platform,
                verdict: mismatch.verdict,
                ...(mismatch.verdict === ValidationVerdict.Error && RESOLVED_PRODUCT_ERRORS.has(row.id)
                    ? {}
                    : { known: 'AG-63802' }),
            });
        }
    }
    if (validationKind && (row.status === 'removed' || row.status === 'not-supported')) {
        base.validation = [
            {
                kind: ValidationKind.Rule,
                platform: PLATFORM[row.dialect],
                verdict: ValidationVerdict.Error,
                ...(EXTRA_DEFECTS.has(row.id) ? { known: 'AG-63802' } : {}),
            },
        ];
    }
    return base;
}

/**
 * Creates curated-row case data.
 *
 * @param row Curated construct row.
 *
 * @returns Case data.
 */
function curatedCase(row: Construct): CaseDraft | null {
    const override: Partial<CuratedCaseOverride> = CURATED_CASE_OVERRIDES[row.id] ?? {};
    const input = override.input ?? row.ex?.[0] ?? row.rej?.[0];
    if (!input) {
        return null;
    }
    const error = override.error || (!row.ex?.length && row.rej?.length) || row.type === 'AdblockSyntaxError';
    const type = override.type ?? row.type ?? documentedNodeType(input);
    const result: CaseDraft = {
        input,
        facts: error
            ? null
            : {
                kind: categoryOf(type),
                type,
                syntax: syntaxFor(input, type, row.d.split(' ')[0]),
                ...(override.modifiers ? { modifiers: override.modifiers } : {}),
                ...(override.args ? { args: override.args } : {}),
            },
        error: error ? { code: override.code ?? 'AdblockSyntaxError', at: override.at ?? input[0] } : null,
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
        if (DOCUMENTED_ROUND_TRIP[input].mode !== RoundTripMode.Whitespace) {
            throw new Error(`${row.id}: a case cannot express a normalized round trip`);
        }
        result.roundTrip = 'whitespace';
        result.roundTripOutput = DOCUMENTED_ROUND_TRIP[input].output;
    }
    if (row.id === 'COS-06') {
        result.dialects = {
            adguard: { facts: result.facts!, factsKnown: 'AG-63802' },
            ubo: { error: { code: 'DialectNotAccepted', at: '{' }, known: 'AG-63806' },
            'adguard+ubo': { facts: result.facts!, factsKnown: 'AG-63802' },
        };
    } else if (UBO_CURATED.has(row.id)) {
        result.dialects = dialectRejections(UBO_DISABLED, UBO_CURATED.get(row.id)!);
    } else if (ABP_CURATED.has(row.id)) {
        result.dialects = dialectRejections(ABP_DISABLED, ABP_CURATED.get(row.id)!);
    }
    if (row.id === 'SCRG-11') {
        result.roundTrip = 'none';
    }
    return result;
}

/**
 * Returns dialect rejection expectations for a dialect-specific scriptlet case.
 *
 * @param row Matrix row.
 *
 * @returns Dialect expectations.
 */
function scriptletDialects(row: GeneratedRow): Case['dialects'] {
    const disabled: DialectName[] = row.dialect === 'ubo' ? UBO_DISABLED : ABP_DISABLED;
    const at = row.dialect === 'ubo' ? '+js' : '#$#';
    return dialectRejections(disabled, at);
}

/**
 * Tests whether a case contains a current AG-63802 expectation failure.
 *
 * @param testCase Case to inspect.
 *
 * @returns Whether an AG-63802 marker is present.
 */
function hasBehaviorDefect(testCase: Partial<Case> | CaseDraft | undefined): boolean {
    if (!testCase) {
        return false;
    }
    return Boolean(
        [testCase.known, testCase.factsKnown, testCase.roundTripKnown].includes('AG-63802')
            || testCase.validation?.some((expectation) => expectation.known === 'AG-63802')
            || testCase.conversion?.known === 'AG-63802'
            || Object.values(testCase.dialects ?? {}).some((dialect) => (
                [dialect.known, dialect.factsKnown, dialect.roundTripKnown].includes('AG-63802')
            )),
    );
}

/**
 * Returns the dialect expectations of an edge case, with a rejection for every disabled dialect.
 *
 * @param testCase Edge case.
 *
 * @returns Dialect expectations.
 */
function edgeDialects(testCase: EdgeCase): Case['dialects'] {
    const syntax = testCase.facts?.syntax;
    let disabled: DialectName[];
    let at: string;
    if (syntax === 'AdblockPlus') {
        disabled = ABP_DISABLED;
        at = testCase.input.includes('#@$#') ? '#@$#' : '#$#';
    } else if (syntax === 'UblockOrigin' || testCase.spec.includes('HTML-07')) {
        disabled = UBO_DISABLED;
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
            return testCase.dialects;
        }
    } else {
        return testCase.dialects;
    }
    return { ...dialectRejections(disabled, at), ...testCase.dialects };
}

/**
 * Resolves the disposition of a curated row.
 *
 * @param data Curated row.
 *
 * @returns Disposition.
 */
function rowDisposition(data: Construct): Disposition {
    if (data.disp) {
        return data.disp as Disposition;
    }
    return data.gap ? Disposition.SupportedDefective : Disposition.SupportedAndTested;
}

/**
 * Resolves the disposition of a generated row.
 *
 * @param data Generated row.
 *
 * @returns Disposition.
 */
function generatedDisposition(data: GeneratedRow): Disposition {
    if (MISSING_COVERAGE[data.id]) {
        return Disposition.SupportedMissingTest;
    }
    if (EXTRA_DEFECTS.has(data.id)) {
        return Disposition.SupportedDefective;
    }
    if (data.status === 'not-supported') {
        return Disposition.IntentionallyUnsupported;
    }
    return GENERATED_DEFECTIVE_ROWS.has(data.id)
        ? Disposition.SupportedDefective
        : Disposition.SupportedAndTested;
}

/**
 * Creates the release note of a defective row.
 *
 * @param row Matrix row.
 *
 * @returns Release note.
 */
function defectNote(row: RowBase): string {
    return `${row.construct} does not yet match the pinned documentation. AG-63802 tracks the correction.`;
}

/**
 * Describes the intentional limitation of a generated row.
 *
 * @param data Generated row.
 *
 * @returns Limitation, if any.
 */
function generatedLimitation(data: GeneratedRow): string | null {
    if (data.status === 'not-supported') {
        return 'The documentation explicitly excludes this construct.';
    }
    return data.kind === GeneratedKind.PseudoClass
        ? 'AGTree does not evaluate pseudo-class semantics.'
        : null;
}

/**
 * Serializes a value for a comparison that ignores the key order.
 *
 * @param value JSON value.
 *
 * @returns Canonical text.
 */
function canonical(value: unknown): string {
    return JSON.stringify(value, (_key, nested) => (nested && typeof nested === 'object' && !Array.isArray(nested)
        ? Object.fromEntries(Object.entries(nested).sort(([left], [right]) => (left < right ? -1 : 1)))
        : nested));
}

/**
 * Lists the expectations of an edge case that another case does not have.
 *
 * @param edge Edge case.
 * @param existing Case with the same input.
 *
 * @returns Names of the absent expectations.
 *
 * @throws If both cases state a different expectation for the same thing.
 */
function absentExpectations(edge: EdgeCase, existing: Case): string[] {
    const absent: string[] = [];
    const compare = (name: string, wanted: unknown, present: unknown): void => {
        if (wanted === undefined) {
            return;
        }
        if (present === undefined) {
            absent.push(name);
        } else if (canonical(wanted) !== canonical(present)) {
            throw new Error(
                `${edge.id} and ${existing.id} expect a different ${name} for ${JSON.stringify(edge.input)}: `
                    + `${canonical(wanted)} and ${canonical(present)}`,
            );
        }
    };
    if (Boolean(edge.error) !== Boolean(existing.error)) {
        throw new Error(
            `${edge.id} and ${existing.id} disagree whether ${JSON.stringify(edge.input)} is valid`,
        );
    }
    for (const [fact, value] of Object.entries(edge.facts ?? {})) {
        compare(`facts.${fact}`, value, existing.facts?.[fact as keyof Facts]);
    }
    for (const [path, value] of Object.entries(edge.loc ?? {})) {
        compare(`loc.${path}`, value, existing.loc?.[path]);
    }
    for (const expectation of edge.validation ?? []) {
        const { kind, name, platform } = expectation;
        const others = (existing.validation ?? []).filter(
            (other) => other.kind === kind && other.name === name && other.platform === platform,
        );
        const contrary = others.find((other) => other.verdict !== expectation.verdict);
        compare(
            `validation.${kind}.${platform}`,
            expectation.verdict,
            contrary?.verdict ?? expectation.verdict,
        );
        // The same verdict with a message is an additional expectation.
        if (!others.some((other) => canonical(other) === canonical(expectation))) {
            absent.push(`validation ${canonical(expectation)}`);
        }
    }
    compare('error', edge.error, existing.error);
    compare('options', edge.options, existing.options);
    compare('conversion', edge.conversion, existing.conversion);
    if (edge.roundTrip) {
        compare('roundTrip', edge.roundTrip, existing.roundTrip);
        compare('roundTripOutput', edge.roundTripOutput, existing.roundTripOutput);
    }
    return absent;
}

/**
 * Checks that a hand-written case already states everything an edge case expects.
 *
 * @param edge Edge case.
 * @param seed Hand-written case with the same input.
 *
 * @throws If an expectation of the edge case would be lost.
 */
function assertCoveredBySeed(edge: EdgeCase, seed: Case): void {
    const absent = absentExpectations(edge, seed);
    if (absent.length > 0) {
        throw new Error(`${edge.id}: add ${absent.join(', ')} to ${seed.id}, which has the same input`);
    }
}

/**
 * Adds the expectations of an edge case to the generated case with the same input.
 *
 * @param generated Generated case. It is modified in place.
 * @param edge Edge case.
 *
 * @throws If the cases contradict each other.
 */
function mergeEdgeCase(generated: Case, edge: EdgeCase): void {
    const absent = absentExpectations(edge, generated);
    if (absent.includes('options')) {
        throw new Error(`${edge.id} needs parser options that ${generated.id} does not use`);
    }
    const validation = [
        ...(generated.validation ?? []),
        ...(edge.validation ?? []).filter((expectation) => absent.includes(`validation ${canonical(expectation)}`)),
    ];
    Object.assign(
        generated,
        { spec: [...new Set([...generated.spec, ...edge.spec])] },
        generated.facts ? { facts: { ...generated.facts, ...edge.facts } } : {},
        edge.loc ? { loc: { ...generated.loc, ...edge.loc } } : {},
        validation.length > 0 ? { validation } : {},
        edge.conversion ? { conversion: edge.conversion } : {},
        edge.roundTrip ? { roundTrip: edge.roundTrip } : {},
        edge.roundTripOutput === undefined ? {} : { roundTripOutput: edge.roundTripOutput },
    );
    for (const key of ['known', 'factsKnown', 'roundTripKnown'] as const) {
        if (edge[key] && !generated[key]) {
            Object.assign(generated, { [key]: edge[key] });
        }
    }
}

/**
 * Returns concise upstream documentation error records and owner filing state.
 *
 * @returns Documentation error records.
 */
function documentationErrors(): DocumentationError[] {
    const pending = (
        id: string,
        source: string,
        summary: string,
        reportDraft: string,
        reportUrl: string | null,
    ): DocumentationError => ({
        id,
        source,
        summary,
        reportDraft,
        reportUrl,
        filingStatus: 'owner-pending',
    });
    return [
        pending(
            'KB-METHOD-CASE',
            'KB',
            'Upper-case methods conflict with the method modifier section.',
            'Use lower-case method names in the rule-priority example, '
                + 'or change the modifier section to document upper-case names.',
            'https://github.com/AdguardTeam/KnowledgeBase/issues/new',
        ),
        pending(
            'KB-WILDCARD-QUOTES',
            'KB',
            'The wildcard attribute example has invalid quote doubling.',
            'Change the wildcard example to use the quote-doubling form '
                + 'accepted by the documented HTML filtering grammar.',
            'https://github.com/AdguardTeam/KnowledgeBase/issues/new',
        ),
        pending(
            'SCR-PARDOT-NAME',
            'RED',
            'Two examples use pardot instead of the pardot-1.0 resource name.',
            'Use redirect=pardot-1.0 in both pardot examples.',
            'https://github.com/AdguardTeam/Scriptlets/issues/new',
        ),
        pending(
            'SCT-JSON-EDIT-ANCHORS',
            'SCT',
            'Three json-edit compatibility links have no target in about-scriptlets.',
            'Add the three json-edit alias sections or point the links to the matching json-prune sections.',
            'https://github.com/AdguardTeam/Scriptlets/issues/new',
        ),
        pending(
            'TSCR-FENCE',
            'TSCR',
            'The trusted-set-cookie example fence is not closed.',
            'Close the adblock fence after the cookie-with-no-path example.',
            'https://github.com/AdguardTeam/Scriptlets/issues/new',
        ),
        pending(
            'RES-HREF-TRUNCATED',
            'RES',
            'The href-sanitizer example lacks a closing parenthesis.',
            'Close the href-sanitizer scriptlet call and review its query argument.',
            'https://github.com/gorhill/uBlock/issues/new',
        ),
        pending(
            'UBO-HEADER-VALUE',
            'UBO',
            'The generic header exception omits the required value.',
            'Add a header value to the generic exception example or document valueless header exceptions.',
            'https://github.com/gorhill/uBlock/issues/new',
        ),
        pending(
            'ABPS-UNICODE-ESCAPE',
            'ABPS',
            'Examples 4 and 5 do not encode the claimed emoji.',
            'Use a Unicode escape sequence that represents the intended emoji, '
                + 'or document the actual decoded characters.',
            null,
        ),
    ];
}

/**
 * Builds the complete matrix and generated cases.
 *
 * @param documents Loaded source documents.
 * @param fixture Reviewed example fixture.
 *
 * @returns Matrix and cases.
 */
function build(
    documents: readonly SourceDocument[],
    fixture: DocExamplesFixture,
): { matrix: SyntaxMatrix; cases: Case[]; edgeCases: EdgeCase[] } {
    if (
        new Set(ALL_EDGE_CASES.map((testCase) => testCase.input)).size !== ALL_EDGE_CASES.length
        || new Set(ALL_EDGE_CASES.map((testCase) => testCase.id)).size !== ALL_EDGE_CASES.length
    ) {
        throw new Error('Edge-case ids and inputs must be unique');
    }
    const sources = documents.map(sourceRegistryEntry);
    const generated = generatedRows(documents, sources);
    const rows: MatrixRow[] = [];
    const cases: Case[] = [];
    const productCaseIds: string[] = [];
    const resourceCaseIds: string[] = [];
    const caseByInput = new Map<string, string>();
    const knownFixtureByText = new Map(
        fixture.examples.filter((example) => example.known).map((example) => [example.text, example]),
    );
    const fixtureByAnchor = new Map<string, FixtureExample[]>();
    for (const example of fixture.examples) {
        const key = `${example.source}#${example.anchor}`;
        fixtureByAnchor.set(key, [...(fixtureByAnchor.get(key) ?? []), example]);
    }
    const addRow = (
        row: RowBase,
        entry: { generated: GeneratedRow; curated?: never } | { generated?: never; curated: Construct },
    ): void => {
        const { generated: named, curated } = entry;
        const data = named ?? curated;
        const index = rows.length;
        const sourceRefs = data.src.map((reference) => sourceReference(reference, sources));
        const fixtureIds = [
            ...new Set(
                data.src
                    .flatMap((reference) => fixtureByAnchor.get(reference) ?? [])
                    .filter(
                        (example) => example.role !== ExampleRole.NonRule && example.role !== ExampleRole.Template,
                    )
                    .map((example) => example.id),
            ),
        ];
        const testCase = named ? generatedCase(named, index) : curatedCase(curated);
        const tests: string[] = [];
        if (testCase) {
            const seed = SEED_CASES.get(testCase.input);
            let id = seed?.id ?? caseByInput.get(testCase.input);
            if (id) {
                const existing = seed ?? cases.find((other) => other.id === id)!;
                const absent = absentExpectations(
                    {
                        ...testCase,
                        id: data.id,
                        facts: testCase.facts ?? undefined,
                        error: testCase.error ?? undefined,
                    } as Case,
                    existing,
                );
                if (absent.length > 0) {
                    throw new Error(
                        `${data.id}: add ${absent.join(', ')} to ${id}, which has the same input`,
                    );
                }
            }
            if (!id) {
                id = `doc-matrix-${String(cases.length + 1).padStart(3, '0')}`;
                const defined = {
                    id,
                    input: testCase.input,
                    spec: [data.id],
                    ...(testCase.facts ? { facts: testCase.facts } : { error: testCase.error }),
                    ...(testCase.roundTrip
                        ? { roundTrip: testCase.roundTrip, roundTripOutput: testCase.roundTripOutput }
                        : {}),
                    ...(testCase.known ? { known: testCase.known } : {}),
                    ...(testCase.factsKnown ? { factsKnown: testCase.factsKnown } : {}),
                    ...(testCase.roundTripKnown ? { roundTripKnown: testCase.roundTripKnown } : {}),
                    ...(testCase.options ? { options: testCase.options } : {}),
                    ...(testCase.dialects ? { dialects: testCase.dialects } : {}),
                    ...(testCase.validation?.length ? { validation: testCase.validation } : {}),
                    ...(row.gap ? { refs: [row.gap] } : {}),
                } as Case;
                if (named?.kind === GeneratedKind.Scriptlet && named.dialect !== 'adg') {
                    defined.dialects = scriptletDialects(named);
                }
                cases.push(defined);
                caseByInput.set(testCase.input, id);
            }
            tests.push(id);
            if (named && PRODUCT_MISMATCHES[named.id]) {
                productCaseIds.push(id);
            }
            if (named && [GeneratedKind.Scriptlet, GeneratedKind.Redirect].includes(named.kind)) {
                resourceCaseIds.push(id);
            }
        }
        if (data.id === 'RES-07') {
            tests.push(...productCaseIds);
        } else if (data.id === 'ALIAS-03') {
            tests.push(...resourceCaseIds);
        }
        const exampleTexts = [...(curated?.ex ?? []), ...(curated?.rej ?? [])];
        const knownFixture = new Set(
            fixtureIds.filter((id) => fixture.examples.find((example) => example.id === id)?.known),
        );
        for (const text of exampleTexts) {
            const example = knownFixtureByText.get(text);
            if (example) {
                knownFixture.add(example.id);
            }
        }
        const defective = row.disposition === Disposition.SupportedAndTested && knownFixture.size > 0;
        const disposition = defective ? Disposition.SupportedDefective : row.disposition;
        tests.push(...knownFixture);
        rows.push({
            ...row,
            disposition,
            gap: defective ? 'AG-63802' : row.gap,
            sources: sourceRefs,
            examples: {
                input: curated?.ex ?? [],
                mustReject: curated?.rej ?? [],
                fixtureIds,
            },
            tests,
            releaseNote: disposition === Disposition.SupportedDefective ? defectNote(row) : undefined,
        });
    };
    for (const data of generated.rows) {
        const aliasNote = data.aliases?.length ? `; aliases: ${data.aliases.join(', ')}` : '';
        const missingCoverage = MISSING_COVERAGE[data.id] ?? null;
        const disposition = generatedDisposition(data);
        addRow(
            {
                id: data.id,
                category: data.kind,
                construct: `${data.kind} \`${data.name}\`${aliasNote}`,
                dialects: [data.dialect],
                responsibility:
                    data.kind === GeneratedKind.PseudoClass ? ['syntax', 'runtime'] : ['syntax', 'semantic'],
                expected: EXPECTED_TEMPLATES[data.kind],
                missingCoverage,
                intentionalLimitation: generatedLimitation(data),
                dialectDifferences: null,
                gap: disposition === Disposition.SupportedDefective || missingCoverage ? 'AG-63802' : null,
                disposition,
                notes: data.trusted ? 'Trust policy is a runtime concern.' : null,
            },
            { generated: data },
        );
    }
    for (const data of CONSTRUCTS) {
        const disposition = rowDisposition(data);
        const responsibility: Responsibility[] = Array.isArray(data.resp) ? data.resp : [data.resp];
        const missingCoverage = data.missing ?? null;
        addRow(
            {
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
                missingCoverage,
                intentionalLimitation: data.limit ?? null,
                dialectDifferences: data.diff ?? null,
                gap:
                    disposition === Disposition.SupportedDefective || (missingCoverage && data.gap)
                        ? 'AG-63802'
                        : null,
                disposition,
                notes:
                    disposition === Disposition.OutsideResponsibility
                        ? `${data.note ?? 'The engine or another owning component handles this policy.'}`
                        : (data.note ?? null),
            },
            { curated: data },
        );
    }
    const ignoredHeadings: SyntaxMatrix['ignoredHeadings'] = {};
    const mapped = new Set(
        rows.flatMap((row) => row.sources.map((source) => `${source.doc}#${source.url.split('#').at(-1)}`)),
    );
    for (const source of sources) {
        const explicit = IGNORED_HEADING_REASONS[source.id] ?? {};
        ignoredHeadings[source.id] = source.headings
            .filter((heading) => !mapped.has(`${source.id}#${heading.anchor}`))
            .map((heading) => {
                const generic = GENERIC_HEADING.test(heading.title.replace(/:/g, '').trim());
                let reason = explicit[heading.anchor];
                if (!reason && heading.level === 1) {
                    reason = 'Document title.';
                } else if (!reason && generic) {
                    reason = `The ${heading.title} subsection belongs to a mapped parent construct.`;
                }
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
    const edgeCases: EdgeCase[] = [];
    for (const reviewed of ALL_EDGE_CASES) {
        const edge = {
            ...reviewed,
            ...SEMANTIC_CASE_OVERRIDES[reviewed.id],
            ...CONVERSION_CASE_OVERRIDES[reviewed.id],
            ...EDGE_CASE_MARKERS[reviewed.id],
        } as EdgeCase;
        const seed = SEED_CASES.get(edge.input);
        const sameInput = generatedByInput.get(edge.input);
        if (seed) {
            assertCoveredBySeed(edge, seed);
        } else if (sameInput) {
            mergeEdgeCase(sameInput, edge);
        } else {
            edgeCases.push(edge);
        }
        const testId = seed?.id ?? sameInput?.id ?? edge.id;
        const defective = hasBehaviorDefect(sameInput ?? edge);
        for (const spec of edge.spec) {
            const row = rowById.get(spec);
            if (!row) {
                throw new Error(`Edge case ${edge.id} references unknown row ${spec}`);
            }
            if (defective && row.disposition === Disposition.SupportedAndTested) {
                row.disposition = Disposition.SupportedDefective;
                row.gap = 'AG-63802';
                row.releaseNote = defectNote(row);
            }
            row.tests.push(testId);
        }
    }
    for (const edge of edgeCases) {
        edge.dialects = edgeDialects(edge);
    }
    const finalCasesById = new Map(
        [...SEED_CASES.values(), ...cases, ...edgeCases].map((testCase) => [testCase.id, testCase]),
    );
    const fixtureById = new Map(fixture.examples.map((example) => [example.id, example]));
    for (const row of rows) {
        const defective = row.tests.some(
            (id) => hasBehaviorDefect(finalCasesById.get(id)) || fixtureById.get(id)?.known,
        );
        if (defective && row.disposition === Disposition.SupportedAndTested) {
            row.disposition = Disposition.SupportedDefective;
            row.gap = 'AG-63802';
            row.releaseNote = defectNote(row);
        }
        row.tests = [...new Set(row.tests)];
        const rejects = row.examples.mustReject.length > 0;
        const checksRejection = row.tests.some((id) => finalCasesById.get(id)?.error)
            || row.examples.fixtureIds.some((id) => fixtureById.get(id)?.role === ExampleRole.InvalidSyntax);
        if (row.disposition === Disposition.SupportedAndTested && rejects && !checksRejection) {
            row.disposition = Disposition.SupportedMissingTest;
            row.missingCoverage = 'No linked case checks that the invalid form is rejected.';
        }
        if ((row.disposition === Disposition.SupportedMissingTest) !== (row.missingCoverage !== null)) {
            throw new Error(
                `${row.id}: a missing test needs an explanation, and only a missing test has one`,
            );
        }
    }
    const matrix: SyntaxMatrix = {
        format: 'agtree-syntax-traceability/1',
        sources,
        dispositionDefinitions: {
            [Disposition.SupportedAndTested]:
                'AGTree matches the documented behavior and at least one real case covers the row.',
            [Disposition.SupportedMissingTest]:
                'No case checks the documented behavior yet. `missingCoverage` names what is missing.',
            [Disposition.SupportedDefective]:
                'A known case and a release-note entry record a documented AGTree defect.',
            [Disposition.IntentionallyUnsupported]:
                'AGTree deliberately does not replicate the documented behavior for a written reason.',
            [Disposition.OutsideResponsibility]:
                'Another named component owns the runtime or policy behavior.',
            [Disposition.Ambiguous]: 'Only the six approved owner questions remain unresolved.',
        },
        responsibilitySplit: {
            syntax: [
                'Rule families and separators.',
                'Domain lists and modifier grammar.',
                'Comments, directives, hints, and list lines.',
            ],
            semantic: [
                'Product support and aliases.',
                'Value formats and cross-modifier restrictions.',
                'Documented selector and resource restrictions.',
            ],
            runtime: [
                'Rule priorities and minimum lengths.',
                'Trust, downloader, and URL policies.',
                'Regular-expression engine limits and runtime actions.',
            ],
        },
        aliases,
        ignoredHeadings,
        rows,
        documentationErrors: documentationErrors(),
    };
    return { matrix, cases, edgeCases };
}

const documents = await loadSourceDocuments(documentationSources(), { sourceDir: option('--source-dir') });
const registry = { format: 'agtree-doc-sources/1', sources: documents.map(sourceRegistryEntry) };
const storedSources = JSON.parse(await readFile(join(PACKAGE, 'test/compliance/sources.json'), 'utf8'));
if (JSON.stringify(registry) !== JSON.stringify(storedSources)) {
    throw new Error('The extracted sources.json differs from the loaded documents');
}
const fixture = JSON.parse(
    await readFile(join(PACKAGE, 'test/fixtures/doc-examples.json'), 'utf8'),
) as DocExamplesFixture;
const { matrix, cases, edgeCases } = build(documents, fixture);
await writeFile(join(PACKAGE, 'test/compliance/syntax-matrix.json'), `${JSON.stringify(matrix, null, 2)}\n`);

/**
 * Serializes behavior cases as formatted TypeScript.
 *
 * @param fileName Output file under test/cases/upstream.
 * @param group Case catalog group.
 * @param definitions Case definitions.
 * @param description Generated-file description.
 */
async function writeCases(
    fileName: string,
    group: string,
    definitions: readonly Case[],
    description: string,
): Promise<void> {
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
        + ` * ${description} Run scripts/build-syntax-matrix.ts to update.\n`
        + ' */\n'
        + 'const cases: Case[] = ';
    const serialized = JSON.stringify(definitions, null, 4)
        .replace(
            /"kind": "(modifier|scriptlet|redirect|rule)"/g,
            (_match, kind) => `"kind": ValidationKind.${kind[0].toUpperCase()}${kind.slice(1)}`,
        )
        .replace(
            /"platform": "([A-Za-z0-9]+)"/g,
            (_match, platform) => `"platform": ValidationPlatform.${platform}`,
        )
        .replace(
            /"verdict": "(ok|warning|error)"/g,
            (_match, verdict) => `"verdict": ValidationVerdict.${verdict[0].toUpperCase()}${verdict.slice(1)}`,
        )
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
    await writeFile(
        join(PACKAGE, 'test/cases/upstream', fileName),
        formatted.replace(oneLineImport, multilineImport),
    );
}

await writeCases('matrix.cases.ts', 'upstream/matrix', cases, 'Generated documentation-matrix cases.');
await writeCases('docs.cases.ts', 'upstream/docs', edgeCases, 'Generated reviewed edge cases.');
const dispositions: Record<string, number> = {};
for (const { disposition } of matrix.rows) {
    dispositions[disposition] = (dispositions[disposition] ?? 0) + 1;
}
console.log(
    `Wrote ${matrix.rows.length} rows, ${cases.length} generated cases, and ${edgeCases.length} edge cases`,
);
console.log(JSON.stringify(dispositions));
