import { CosmeticRuleType, NetworkRuleType, RuleCategory } from '../../src/nodes';
import type { Facts } from '../cases/_schema';
import { SeededRandom } from '../fuzz/random';
import { ParameterComponentDialect } from '../helpers/parse';

import { RegexValues } from './regex';
import {
    type GrammarComponent,
    GrammarComponentKind,
    GrammarFamily,
    type GrammarModel,
} from './types';

/**
 * Cosmetic grammar-selection data.
 */
interface CosmeticDescriptor {
    /**
     * Stable variant name.
     */
    id: string;
    /**
     * Cosmetic separator.
     */
    separator: string;
    /**
     * Rendered body.
     */
    body: string;
    /**
     * Expected rule type.
     */
    type: Facts['type'];
    /**
     * Expected syntax vocabulary value.
     */
    syntax: Facts['syntax'];
    /**
     * Whether this is an exception rule.
     */
    exception: boolean;
    /**
     * Selector component, when present.
     */
    selector?: string;
    /**
     * Declaration-list component, when present.
     */
    declarations?: string;
    /**
     * Expected scriptlet arguments.
     */
    args?: string[];
    /**
     * Scriptlet dialect, when present.
     */
    dialect?: ParameterComponentDialect;
    /**
     * JavaScript body fact, when present.
     */
    javascript?: boolean;
}

/**
 * Comment grammar-selection data.
 */
interface CommentDescriptor {
    /**
     * Stable variant name.
     */
    id: string;
    /**
     * Rendered comment.
     */
    text: string;
    /**
     * Expected behavior facts.
     */
    facts: Facts;
    /**
     * Optional logical-expression component.
     */
    logical?: string;
    /**
     * Optional parameter-list component.
     */
    parameters?: string;
}

const NETWORK_PATTERNS = [
    'example.com',
    '||example.com^',
    '|https://example.com/',
    'https://example.com/|',
    '|https://example.com/|',
    '/example\\.com/',
    '/example.com/i',
    '*/banner/*',
    'example.com/path',
    'localhost',
    '_200x250.png',
    '',
];

const NETWORK_MODIFIERS = [
    'all', 'app=com.example.app|~Example.exe', 'badfilter', 'cname', 'content', 'cookie=example',
    'csp=script-src\'none\'', 'denyallow=example.net|example.org', 'document', 'domain=example.com|~example.org',
    'elemhide', 'empty', 'extension', 'first-party', 'font', 'genericblock', 'generichide', 'header=example',
    'hls=example', 'image', 'important', 'inline-font', 'inline-script', 'ipaddress=127.0.0.1', 'jsinject',
    'jsonprune=example', 'matchcase', 'media', 'method=get|post', 'mp4', 'network', 'noop', 'object-subrequest',
    'object', 'other', 'permissions=camera=()', 'ping', 'popunder', 'popup', 'redirect-rule=noopjs',
    'redirect=noopjs', 'referrerpolicy=no-referrer', 'removeheader=example', 'removeparam=utm_source',
    'replace=/a/b/', 'script', 'specifichide', 'stealth=referrer|ip', 'strict1p', 'strict3p', 'stylesheet',
    'subdocument', 'third-party', 'to=example.com', 'urlblock=example', 'urlskip=example', 'urltransform=/a/b/',
    'webrtc', 'websocket', 'xmlhttprequest', '~third-party', '~script', '~image', '~stylesheet', '~subdocument',
    '~xmlhttprequest', '~domain=example.com', '~app=com.example.app', '~method=get', '~removeparam=utm_source',
    '~important', '~elemhide', '~generichide', '~genericblock', '~matchcase',
];

const COSMETIC: CosmeticDescriptor[] = [
    {
        id: 'element-hiding',
        separator: '##',
        body: '.ad',
        type: CosmeticRuleType.ElementHidingRule,
        syntax: 'Common',
        exception: false,
        selector: '.ad',
    },
    {
        id: 'element-hiding-exception',
        separator: '#@#',
        body: '.ad',
        type: CosmeticRuleType.ElementHidingRule,
        syntax: 'Common',
        exception: true,
        selector: '.ad',
    },
    {
        id: 'extended-element-hiding',
        separator: '#?#',
        body: 'div:has(> .ad)',
        type: CosmeticRuleType.ElementHidingRule,
        syntax: 'Common',
        exception: false,
        selector: 'div:has(> .ad)',
    },
    {
        id: 'extended-element-hiding-exception',
        separator: '#@?#',
        body: 'div:has(> .ad)',
        type: CosmeticRuleType.ElementHidingRule,
        syntax: 'Common',
        exception: true,
        selector: 'div:has(> .ad)',
    },
    {
        id: 'adg-css',
        separator: '#$#',
        body: '.ad { color: red; }',
        type: CosmeticRuleType.CssInjectionRule,
        syntax: 'AdGuard',
        exception: false,
        selector: '.ad',
        declarations: 'color: red;',
    },
    {
        id: 'adg-css-exception',
        separator: '#@$#',
        body: '.ad { color: red; }',
        type: CosmeticRuleType.CssInjectionRule,
        syntax: 'AdGuard',
        exception: true,
        selector: '.ad',
        declarations: 'color: red;',
    },
    {
        id: 'adg-extended-css',
        separator: '#$?#',
        body: '.ad { remove: true; }',
        type: CosmeticRuleType.CssInjectionRule,
        syntax: 'AdGuard',
        exception: false,
        selector: '.ad',
        declarations: 'remove: true;',
    },
    {
        id: 'adg-extended-css-exception',
        separator: '#@$?#',
        body: '.ad { remove: true; }',
        type: CosmeticRuleType.CssInjectionRule,
        syntax: 'AdGuard',
        exception: true,
        selector: '.ad',
        declarations: 'remove: true;',
    },
    {
        id: 'ubo-style',
        separator: '##',
        body: '.ad:style(color: red)',
        type: CosmeticRuleType.CssInjectionRule,
        syntax: 'UblockOrigin',
        exception: false,
        selector: '.ad',
        declarations: 'color: red',
    },
    {
        id: 'ubo-remove',
        separator: '##',
        body: '.ad:remove()',
        type: CosmeticRuleType.CssInjectionRule,
        syntax: 'UblockOrigin',
        exception: false,
        selector: '.ad',
    },
    {
        id: 'ubo-matches-path',
        separator: '##',
        body: '.ad:matches-path(/page)',
        type: CosmeticRuleType.ElementHidingRule,
        syntax: 'UblockOrigin',
        exception: false,
        selector: '.ad',
    },
    {
        id: 'adg-javascript',
        separator: '#%#',
        body: 'window.example = 1;',
        type: CosmeticRuleType.JsInjectionRule,
        syntax: 'AdGuard',
        exception: false,
        javascript: true,
    },
    {
        id: 'adg-javascript-exception',
        separator: '#@%#',
        body: 'window.example = 1;',
        type: CosmeticRuleType.JsInjectionRule,
        syntax: 'AdGuard',
        exception: true,
        javascript: true,
    },
    {
        id: 'adg-scriptlet',
        separator: '#%#',
        body: "//scriptlet('set-constant', 'example', 'true')",
        type: CosmeticRuleType.ScriptletInjectionRule,
        syntax: 'AdGuard',
        exception: false,
        args: ['set-constant', 'example', 'true'],
        dialect: ParameterComponentDialect.Adg,
    },
    {
        id: 'adg-scriptlet-backslash',
        separator: '#%#',
        body: '//scriptlet("set-constant", \'a\\\\b\')',
        type: CosmeticRuleType.ScriptletInjectionRule,
        syntax: 'AdGuard',
        exception: false,
        args: ['set-constant', 'a\\\\b'],
        dialect: ParameterComponentDialect.Adg,
    },
    {
        id: 'ubo-scriptlet',
        separator: '##',
        body: '+js(set-constant, example, true)',
        type: CosmeticRuleType.ScriptletInjectionRule,
        syntax: 'UblockOrigin',
        exception: false,
        args: ['set-constant', 'example', 'true'],
        dialect: ParameterComponentDialect.Ubo,
    },
    {
        id: 'ubo-scriptlet-backslash',
        separator: '##',
        body: '+js(set-constant, "a\\\\b")',
        type: CosmeticRuleType.ScriptletInjectionRule,
        syntax: 'UblockOrigin',
        exception: false,
        args: ['set-constant', 'a\\\\b'],
        dialect: ParameterComponentDialect.Ubo,
    },
    {
        id: 'abp-snippet',
        separator: '#$#',
        body: 'snippet example value; other final',
        type: CosmeticRuleType.ScriptletInjectionRule,
        syntax: 'AdblockPlus',
        exception: false,
        args: ['snippet', 'example', 'value', 'other', 'final'],
        dialect: ParameterComponentDialect.Abp,
    },
    {
        id: 'abp-snippet-backslash',
        separator: '#$#',
        body: 'snippet "a\\\\b"',
        type: CosmeticRuleType.ScriptletInjectionRule,
        syntax: 'AdblockPlus',
        exception: false,
        args: ['snippet', 'a\\\\b'],
        dialect: ParameterComponentDialect.Abp,
    },
    {
        id: 'adg-html',
        separator: '$$',
        body: 'script[tag-content="example"]',
        type: CosmeticRuleType.HtmlFilteringRule,
        syntax: 'AdGuard',
        exception: false,
    },
    {
        id: 'adg-html-exception',
        separator: '$@$',
        body: 'script[tag-content="example"]',
        type: CosmeticRuleType.HtmlFilteringRule,
        syntax: 'AdGuard',
        exception: true,
    },
    {
        id: 'ubo-html',
        separator: '##',
        body: '^script:has-text(example)',
        type: CosmeticRuleType.HtmlFilteringRule,
        syntax: 'UblockOrigin',
        exception: false,
    },
    {
        id: 'ubo-html-exception',
        separator: '#@#',
        body: '^script:has-text(example)',
        type: CosmeticRuleType.HtmlFilteringRule,
        syntax: 'UblockOrigin',
        exception: true,
    },
];

const COMMENTS: CommentDescriptor[] = [
    {
        id: 'simple',
        text: '! example comment',
        facts: {
            kind: RuleCategory.Comment, type: 'CommentRule', syntax: 'Common', marker: '!',
        },
    },
    {
        id: 'hash',
        text: '# example comment',
        facts: {
            kind: RuleCategory.Comment, type: 'CommentRule', syntax: 'Common', marker: '#',
        },
    },
    {
        id: 'aglint',
        text: '! aglint-disable example-rule',
        facts: {
            kind: RuleCategory.Comment, type: 'CommentRule', syntax: 'Common', marker: '!',
        },
    },
    {
        id: 'metadata',
        text: '! Title: Example list',
        facts: {
            kind: RuleCategory.Comment, type: 'MetadataCommentRule', syntax: 'Common', marker: '!',
        },
    },
    {
        id: 'agent',
        text: '[AdGuard 1.0; uBlock Origin 1.50.0]',
        facts: { kind: RuleCategory.Comment, type: 'AgentCommentRule', syntax: 'Common' },
    },
    {
        id: 'hint',
        text: '!+ PLATFORM(windows, mac) NOT_OPTIMIZED',
        facts: { kind: RuleCategory.Comment, type: 'HintCommentRule', syntax: 'AdGuard' },
        parameters: 'windows, mac',
    },
    {
        id: 'if',
        text: '!#if (adguard && !adguard_ext_safari)',
        facts: { kind: RuleCategory.Comment, type: 'PreProcessorCommentRule', syntax: 'Common' },
        logical: '(adguard && !adguard_ext_safari)',
    },
    {
        id: 'else',
        text: '!#else',
        facts: { kind: RuleCategory.Comment, type: 'PreProcessorCommentRule', syntax: 'Common' },
    },
    {
        id: 'endif',
        text: '!#endif',
        facts: { kind: RuleCategory.Comment, type: 'PreProcessorCommentRule', syntax: 'Common' },
    },
    {
        id: 'include',
        text: '!#include https://example.org/list.txt',
        facts: { kind: RuleCategory.Comment, type: 'PreProcessorCommentRule', syntax: 'Common' },
    },
    {
        id: 'safari-affinity',
        text: '!#safari_cb_affinity(general, content_blocker)',
        facts: { kind: RuleCategory.Comment, type: 'PreProcessorCommentRule', syntax: 'AdGuard' },
        parameters: 'general, content_blocker',
    },
];

const HOSTS = [
    '127.0.0.1 example.com example.org',
    '0.0.0.0 localhost',
    '::1 example.com',
    '127.0.0.1 localhost',
];

const CROSS_SELECTIONS = [
    '||example.com^$script',
    '127.0.0.1 example.com',
    ...COSMETIC.filter((item) => item.id !== 'adg-scriptlet-backslash')
        .map((item) => `example.com${item.separator}${item.body}`),
    ...COMMENTS.map((item) => item.text),
];

/**
 * Deterministic grammar model generator.
 */
export class GrammarGenerator {
    /**
     * Returns the required grammar shape counts.
     *
     * @returns Pattern, modifier, and kind counts.
     */
    public static shapeCounts(): Record<string, number> {
        return {
            networkPatterns: NETWORK_PATTERNS.length,
            networkModifiers: NETWORK_MODIFIERS.length,
            cosmeticKinds: COSMETIC.length,
            commentKinds: COMMENTS.length,
        };
    }

    /**
     * Returns all variant names in a family.
     *
     * @param family Grammar family.
     *
     * @returns Stable variant names.
     */
    public static variants(family: GrammarFamily): string[] {
        switch (family) {
            case GrammarFamily.Network:
                return NETWORK_PATTERNS.flatMap((pattern) => (
                    NETWORK_MODIFIERS.map((modifier) => `${pattern}$${modifier}`)
                ));
            case GrammarFamily.Cosmetic:
                return COSMETIC.map((item) => item.id);
            case GrammarFamily.Comment:
                return COMMENTS.map((item) => item.id);
            case GrammarFamily.Host:
                return HOSTS;
            case GrammarFamily.LargeBody:
                return ['600', '700', '800'];
            case GrammarFamily.Lenient:
                return ['regex-commas'];
            case GrammarFamily.CrossFamily:
                return CROSS_SELECTIONS;
            default: {
                const unhandled: never = family;
                throw new Error(`Unknown grammar family ${unhandled}`);
            }
        }
    }

    /**
     * Creates one model as a pure function of family, seed, and index.
     *
     * @param family Grammar family.
     * @param seed Run seed.
     * @param index Case index.
     *
     * @returns Rendered model.
     */
    public static make(family: GrammarFamily, seed: number, index: number): GrammarModel {
        switch (family) {
            case GrammarFamily.Network:
                return GrammarGenerator.network(index);
            case GrammarFamily.Cosmetic:
                return GrammarGenerator.cosmetic(index);
            case GrammarFamily.Comment:
                return GrammarGenerator.comment(index);
            case GrammarFamily.Host:
                return GrammarGenerator.host(index);
            case GrammarFamily.LargeBody:
                return GrammarGenerator.largeBody(index);
            case GrammarFamily.Lenient:
                return GrammarGenerator.lenient(seed, index);
            case GrammarFamily.CrossFamily:
                return GrammarGenerator.crossFamily(seed, index);
            default: {
                const unhandled: never = family;
                throw new Error(`Unknown grammar family ${unhandled}`);
            }
        }
    }

    /**
     * Renders one network pattern and modifier combination.
     *
     * @param index Case index.
     *
     * @returns Network model.
     */
    private static network(index: number): GrammarModel {
        const pattern = NETWORK_PATTERNS[index % NETWORK_PATTERNS.length];
        const first = NETWORK_MODIFIERS[Math.floor(index / NETWORK_PATTERNS.length) % NETWORK_MODIFIERS.length];
        const modifiers = [first];
        if (index % 10 === 0) {
            modifiers.push(
                NETWORK_MODIFIERS[(index + 17) % NETWORK_MODIFIERS.length],
                NETWORK_MODIFIERS[(index + 43) % NETWORK_MODIFIERS.length],
            );
        }
        const exception = index % 2 === 1;
        const prefix = `${exception ? '@@' : ''}${pattern}$`;
        const components = GrammarGenerator.networkComponents(prefix.length, modifiers);
        return {
            family: GrammarFamily.Network,
            variant: `${pattern}$${first}`,
            text: `${prefix}${modifiers.join(',')}`,
            facts: {
                kind: RuleCategory.Network,
                type: NetworkRuleType.NetworkRule,
                syntax: 'Common',
                pattern,
                modifiers,
                exception,
            },
            components,
        };
    }

    /**
     * Computes modifier and typed-value component ranges.
     *
     * @param prefixLength Modifier-list source start.
     * @param modifiers Rendered modifier values.
     *
     * @returns Network component ranges.
     */
    private static networkComponents(prefixLength: number, modifiers: string[]): GrammarComponent[] {
        const components: GrammarComponent[] = [{
            kind: GrammarComponentKind.ModifierList,
            start: prefixLength,
            end: prefixLength + modifiers.join(',').length,
        }];
        let offset = prefixLength;
        for (const [index, modifier] of modifiers.entries()) {
            components.push({
                kind: GrammarComponentKind.Modifier,
                start: offset,
                end: offset + modifier.length,
                index,
            });
            const equals = modifier.indexOf('=');
            if (equals !== -1) {
                const name = modifier.slice(0, equals).replace(/^~/, '');
                let kind: GrammarComponentKind | null = null;
                if (name === 'domain' || name === 'denyallow') {
                    kind = GrammarComponentKind.Domain;
                } else if (name === 'app') {
                    kind = GrammarComponentKind.App;
                } else if (name === 'method') {
                    kind = GrammarComponentKind.Method;
                } else if (name === 'stealth') {
                    kind = GrammarComponentKind.Stealth;
                }
                if (kind) {
                    components.push({
                        kind,
                        start: offset + equals + 1,
                        end: offset + modifier.length,
                        separator: kind === GrammarComponentKind.Domain ? '|' : undefined,
                    });
                }
            }
            offset += modifier.length + 1;
        }
        return components;
    }

    /**
     * Renders one cosmetic grammar selection.
     *
     * @param index Case index.
     *
     * @returns Cosmetic model.
     */
    private static cosmetic(index: number): GrammarModel {
        const item = COSMETIC[index % COSMETIC.length];
        const domains = 'example.com,~example.org';
        const bodyStart = domains.length + item.separator.length;
        const components: GrammarComponent[] = [{
            kind: GrammarComponentKind.Domain,
            start: 0,
            end: domains.length,
            separator: ',',
        }];
        if (item.selector) {
            const start = bodyStart + item.body.indexOf(item.selector);
            components.push({ kind: GrammarComponentKind.Selector, start, end: start + item.selector.length });
        }
        if (item.declarations) {
            const start = bodyStart + item.body.indexOf(item.declarations);
            components.push({ kind: GrammarComponentKind.Declarations, start, end: start + item.declarations.length });
        }
        if (item.dialect) {
            components.push({
                kind: GrammarComponentKind.Scriptlet,
                start: bodyStart,
                end: bodyStart + item.body.length,
                dialect: item.dialect,
            });
            GrammarGenerator.addScriptletParameters(components, item.body, bodyStart, item.dialect);
        }
        const facts: Facts = {
            kind: RuleCategory.Cosmetic,
            type: item.type,
            syntax: item.syntax,
            domains: ['example.com', '~example.org'],
            exception: item.exception,
        };
        if (item.args) {
            facts.args = item.args;
        }
        if (item.javascript) {
            facts.body = item.body;
        }
        return {
            family: GrammarFamily.Cosmetic,
            variant: item.id,
            text: `${domains}${item.separator}${item.body}`,
            facts,
            components,
        };
    }

    /**
     * Adds parameter-list ranges for one scriptlet body.
     *
     * @param components Destination component list.
     * @param body Scriptlet body text.
     * @param bodyStart Absolute body start.
     * @param dialect Scriptlet dialect.
     */
    private static addScriptletParameters(
        components: GrammarComponent[],
        body: string,
        bodyStart: number,
        dialect: ParameterComponentDialect,
    ): void {
        if (dialect === ParameterComponentDialect.Abp) {
            let offset = 0;
            for (const [index, call] of body.split('; ').entries()) {
                components.push({
                    kind: GrammarComponentKind.Parameters,
                    start: bodyStart + offset,
                    end: bodyStart + offset + call.length,
                    index,
                    dialect,
                });
                offset += call.length + 2;
            }
            return;
        }
        const start = bodyStart + body.indexOf('(') + 1;
        const end = bodyStart + body.lastIndexOf(')');
        components.push({
            kind: GrammarComponentKind.Parameters,
            start,
            end,
            index: 0,
            dialect,
        });
    }

    /**
     * Renders one comment grammar selection.
     *
     * @param index Case index.
     *
     * @returns Comment model.
     */
    private static comment(index: number): GrammarModel {
        const item = COMMENTS[index % COMMENTS.length];
        const components: GrammarComponent[] = [];
        if (item.logical) {
            const start = item.text.indexOf(item.logical);
            components.push({ kind: GrammarComponentKind.Logical, start, end: start + item.logical.length });
        }
        if (item.parameters) {
            const start = item.text.indexOf(item.parameters);
            components.push({
                kind: GrammarComponentKind.Parameters,
                start,
                end: start + item.parameters.length,
                dialect: ParameterComponentDialect.Ubo,
                index: 0,
            });
        }
        return {
            family: GrammarFamily.Comment,
            variant: item.id,
            text: item.text,
            facts: item.facts,
            components,
        };
    }

    /**
     * Renders one host-rule selection.
     *
     * @param index Case index.
     *
     * @returns Host-rule model.
     */
    private static host(index: number): GrammarModel {
        const text = HOSTS[index % HOSTS.length];
        return {
            family: GrammarFamily.Host,
            variant: text,
            text,
            facts: { kind: RuleCategory.Network, type: NetworkRuleType.HostRule, syntax: 'Common' },
            options: { hostRules: true },
            components: [],
        };
    }

    /**
     * Renders a body above the initial token capacity.
     *
     * @param index Case index.
     *
     * @returns Large-body model.
     */
    private static largeBody(index: number): GrammarModel {
        const count = [600, 700, 800][index % 3];
        const body = `.${Array.from({ length: count }, (_, item) => `a${item}`).join('')}`;
        return {
            family: GrammarFamily.LargeBody,
            variant: String(count),
            text: `example.com##${body}`,
            facts: {
                kind: RuleCategory.Cosmetic,
                type: CosmeticRuleType.ElementHidingRule,
                syntax: 'Common',
                domains: ['example.com'],
                exception: false,
            },
            components: index % 100 === 0 ? [{
                kind: GrammarComponentKind.Domain,
                start: 0,
                end: 11,
                separator: ',',
            }, {
                kind: GrammarComponentKind.Selector,
                start: 13,
                end: 13 + body.length,
            }] : [],
        };
    }

    /**
     * Renders a regex modifier with unescaped commas.
     *
     * @param seed Run seed.
     * @param index Case index.
     *
     * @returns Lenient-regex model.
     */
    private static lenient(seed: number, index: number): GrammarModel {
        const regex = RegexValues.make(seed, index);
        const modifier = `removeparam=${regex}`;
        return {
            family: GrammarFamily.Lenient,
            variant: 'regex-commas',
            text: `||example.com^$${modifier}`,
            facts: {
                kind: RuleCategory.Network,
                type: NetworkRuleType.NetworkRule,
                syntax: 'Common',
                pattern: '||example.com^',
                modifiers: [modifier],
                exception: false,
            },
            components: [{
                kind: GrammarComponentKind.Modifier,
                start: 15,
                end: 15 + modifier.length,
                index: 0,
            }],
        };
    }

    /**
     * Renders source text and selects an independent target parser.
     *
     * @param seed Run seed.
     * @param index Case index.
     *
     * @returns Cross-family model.
     */
    private static crossFamily(seed: number, index: number): GrammarModel {
        const random = new SeededRandom(SeededRandom.hash(seed, index));
        const sourceFamilies = [
            GrammarFamily.Network,
            GrammarFamily.Cosmetic,
            GrammarFamily.Comment,
            GrammarFamily.Host,
            GrammarFamily.LargeBody,
            GrammarFamily.Lenient,
        ];
        const sourceFamily = random.pick(sourceFamilies);
        const source = GrammarGenerator.make(sourceFamily, seed, random.integer(5000));
        const selectionIndex = random.integer(CROSS_SELECTIONS.length);
        return {
            ...source,
            family: GrammarFamily.CrossFamily,
            variant: `${source.family}-${selectionIndex}`,
            components: [],
            selection: CROSS_SELECTIONS[selectionIndex],
        };
    }
}
