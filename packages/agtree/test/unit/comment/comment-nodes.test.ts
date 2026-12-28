import { describe, expect, it } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { RuleGenerator } from '../../../src/generator';
import {
    type AgentCommentRule,
    type AnyExpressionNode,
    type AnyRule,
    type CommentRule,
    CommentRuleType,
    CosmeticRuleType,
    type HintCommentRule,
    type MetadataCommentRule,
    NetworkRuleType,
    type Node,
    NodeType,
    OperatorValue,
    type PreProcessorCommentRule,
    RuleCategory,
} from '../../../src/nodes';
import { QuoteType } from '../../../src/shared/quotes';
import {
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_ALL,
    SYNTAX_UBO,
} from '../../../src/vocabulary/syntax-flags';
import {
    createAstParser,
    listSourceRanges,
    type NodeRange,
    parseAst,
} from '../../helpers/parse';

/**
 * Source text with its start and end offsets.
 */
type Located = [string, number, number];

/**
 * Parses one rule with locations and checks its type.
 *
 * @param input Rule text.
 * @param type Expected rule type.
 *
 * @returns Parsed rule.
 */
function parseLocated<T extends AnyRule>(input: string, type: T['type']): T {
    const rule = parseAst(input, { locations: true });
    if (rule.type !== type) {
        throw new Error(`Expected ${type}, got ${rule.type}`);
    }
    return rule as T;
}

/**
 * Reads the source text covered by a located node.
 *
 * @param input Rule text.
 * @param node Located node.
 *
 * @returns Source text and its offsets, or `undefined` without a node.
 */
function located(input: string, node: Node | undefined): Located | undefined {
    if (node?.start === undefined || node.end === undefined) {
        return undefined;
    }
    return [input.slice(node.start, node.end), node.start, node.end];
}

describe('agent comment nodes', () => {
    it.each<[string, Located[]]>([
        ['[AdBlock]', [['AdBlock', 1, 8]]],
        ['[AdGuard]', [['AdGuard', 1, 8]]],
        ['[uBlock Origin]', [['uBlock Origin', 1, 14]]],
        ['[Adblock Plus 2.0]', [['Adblock Plus 2.0', 1, 17]]],
        ['[uBlock Origin 1.0.0]', [['uBlock Origin 1.0.0', 1, 20]]],
        ['[Adblock Plus 2.0; AdGuard]', [['Adblock Plus 2.0', 1, 17], ['AdGuard', 19, 26]]],
        ['[Adblock Plus 2.0; AdGuard 1.0.1.10]', [['Adblock Plus 2.0', 1, 17], ['AdGuard 1.0.1.10', 19, 35]]],
        [
            '[Adblock Plus 3.1; AdGuard 1.4; uBlock Origin 1.0.15.0]',
            [['Adblock Plus 3.1', 1, 17], ['AdGuard 1.4', 19, 30], ['uBlock Origin 1.0.15.0', 32, 54]],
        ],
        [
            '[Adblock Plus 3.1 ; AdGuard  1.4 ;   uBlock Origin    1.0.15.0    ]',
            [['Adblock Plus 3.1', 1, 17], ['AdGuard  1.4', 20, 32], ['uBlock Origin    1.0.15.0', 37, 62]],
        ],
    ])('locates the agents of %s', (input, agents) => {
        const rule = parseLocated<AgentCommentRule>(input, CommentRuleType.AgentCommentRule);

        expect(rule.children.map((agent) => located(input, agent))).toEqual(agents);
    });

    it.each([
        ['[]', 'Empty agent list'],
        ['[ ]', 'Empty agent list'],
        ['[;]', 'Agent name cannot be empty'],
        ['[ ; ]', 'Agent name cannot be empty'],
        ['[;;]', 'Agent name cannot be empty'],
        ['[ ;; ]', 'Agent name cannot be empty'],
        ['[ ; ; ]', 'Agent name cannot be empty'],
    ])('rejects %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(AdblockSyntaxError);
        expect(() => parseAst(input)).toThrow(message);
    });
});

describe('agent names and versions', () => {
    it.each([
        ['[adblock]', 'adblock', undefined],
        ['[Adblock Plus 2.0]', 'Adblock Plus', '2.0'],
        ['[uBlock Origin 1.0.15.0]', 'uBlock Origin', '1.0.15.0'],
        ['[Adblock Plus 2.0-beta.1+build.5]', 'Adblock Plus', '2.0-beta.1+build.5'],
        ['[Adblock Plus 1.2 beta]', 'Adblock Plus 1.2 beta', undefined],
        ['[AdGuard v1.0]', 'AdGuard v1.0', undefined],
        ['[AdGuard 01.0]', 'AdGuard 01.0', undefined],
        ['[AdGuard 1]', 'AdGuard 1', undefined],
        ['[AdGuard 1.2.3.4.5]', 'AdGuard 1.2.3.4.5', undefined],
    ])('splits %s', (input, name, version) => {
        const [agent] = (parseAst(input) as AgentCommentRule).children;

        expect(agent.adblock.value).toBe(name);
        expect(agent.version?.value).toBe(version);
    });

    it.each([
        '[$path=/page]',
        '[ $path=/page]',
        '[$path=/page] ',
        '[$path=/[a-z]/]',
        '[$domain=/example[0-9]\\.(com|org)/]',
        '[$path=/a]/banner',
        '[$path=/a]/banner[0-9]',
        '[$path=/a]example.com',
        '[$domain=example.com]||example.org^',
        '[$path=/a',
    ])('rejects the AdGuard modifier list %j without a cosmetic rule', (input) => {
        expect(() => parseAst(input)).toThrow('must be followed by a cosmetic rule');
    });

    it.each([
        ['[$path=/page]##[href]', CosmeticRuleType.ElementHidingRule],
        ['[$path=/page]##div[data-x="1"]', CosmeticRuleType.ElementHidingRule],
        ['[$path=/[a-z]/]##.ad', CosmeticRuleType.ElementHidingRule],
        ['[$path=/page]##^script[src]', CosmeticRuleType.HtmlFilteringRule],
        ['[$path=/page]#%#x[0]', CosmeticRuleType.JsInjectionRule],
        ['[a-z].example.com##a[href]', CosmeticRuleType.ElementHidingRule],
        ['[ad]/banner[0-9]', NetworkRuleType.NetworkRule],
    ])('does not take %s for an agent comment', (input, type) => {
        expect(parseAst(input)?.type).toBe(type);
    });
});

describe('simple comment nodes', () => {
    it.each<[string, string, Located]>([
        ['! This is just a comment', '!', ['This is just a comment', 2, 24]],
        ['# This is just a comment', '#', ['This is just a comment', 2, 24]],
        ['!comment', '!', ['comment', 1, 8]],
        ['#comment', '#', ['comment', 1, 8]],
        ['##########################', '#', ['#########################', 1, 26]],
        ['! #########################', '!', ['#########################', 2, 27]],
        ['! hello   ', '!', ['hello', 2, 7]],
    ])('locates the marker and text of %j', (input, marker, text) => {
        const rule = parseLocated<CommentRule>(input, CommentRuleType.CommentRule);

        expect(located(input, rule.marker)).toEqual([marker, 0, 1]);
        expect(located(input, rule.text)).toEqual(text);
        expect(rule.text.value).toBe(text[0]);
    });

    it.each([
        ['#', '#'],
        ['##', '#'],
        ['#comment', '#'],
    ])('reads the marker of %s', (input, marker) => {
        expect(parseLocated<CommentRule>(input, CommentRuleType.CommentRule).marker.value).toBe(marker);
    });
});

describe('hint comment nodes', () => {
    it.each<[string, { name: Located; range: Located; params?: string[] }[]]>([
        ['!+NOT_OPTIMIZED', [{ name: ['NOT_OPTIMIZED', 2, 15], range: ['NOT_OPTIMIZED', 2, 15] }]],
        ['!+ NOT_OPTIMIZED', [{ name: ['NOT_OPTIMIZED', 3, 16], range: ['NOT_OPTIMIZED', 3, 16] }]],
        ['!+ HINT_NAMEA HINT_NAMEB', [
            { name: ['HINT_NAMEA', 3, 13], range: ['HINT_NAMEA', 3, 13] },
            { name: ['HINT_NAMEB', 14, 24], range: ['HINT_NAMEB', 14, 24] },
        ]],
        ['!+ HINT_NAMEA()', [{ name: ['HINT_NAMEA', 3, 13], range: ['HINT_NAMEA()', 3, 15], params: [] }]],
        ['!+ HINT_NAMEA() HINT_NAMEB()', [
            { name: ['HINT_NAMEA', 3, 13], range: ['HINT_NAMEA()', 3, 15], params: [] },
            { name: ['HINT_NAMEB', 16, 26], range: ['HINT_NAMEB()', 16, 28], params: [] },
        ]],
        ['!+ HINT_NAMEA(param0, param1)', [{
            name: ['HINT_NAMEA', 3, 13],
            range: ['HINT_NAMEA(param0, param1)', 3, 29],
            params: ['param0', 'param1'],
        }]],
        ['!+ HINT_NAMEA(param0, param1) HINT_NAMEB(param0)', [
            {
                name: ['HINT_NAMEA', 3, 13],
                range: ['HINT_NAMEA(param0, param1)', 3, 29],
                params: ['param0', 'param1'],
            },
            { name: ['HINT_NAMEB', 30, 40], range: ['HINT_NAMEB(param0)', 30, 48], params: ['param0'] },
        ]],
    ])('locates the hints of %s', (input, hints) => {
        const rule = parseLocated<HintCommentRule>(input, CommentRuleType.HintCommentRule);

        expect(rule.children.map((hint) => ({
            name: located(input, hint.name),
            range: located(input, hint),
            params: hint.params?.children.map((parameter) => parameter?.value),
        }))).toEqual(hints);
    });
});

describe('metadata comment nodes', () => {
    it.each<[string, string, Located, Located]>([
        ['! Title: FilterList Title', '!', ['Title', 2, 7], ['FilterList Title', 9, 25]],
        ['# Title: FilterList Title', '#', ['Title', 2, 7], ['FilterList Title', 9, 25]],
        ['! title: FilterList Title', '!', ['title', 2, 7], ['FilterList Title', 9, 25]],
        ['!    title:    Filter   ', '!', ['title', 5, 10], ['Filter', 15, 21]],
        [
            '! Homepage: https://github.com/AdguardTeam/some-repo/wiki',
            '!',
            ['Homepage', 2, 10],
            ['https://github.com/AdguardTeam/some-repo/wiki', 12, 57],
        ],
    ])('locates the marker, header, and value of %j', (input, marker, header, value) => {
        const rule = parseLocated<MetadataCommentRule>(input, CommentRuleType.MetadataCommentRule);

        expect(located(input, rule.marker)).toEqual([marker, 0, 1]);
        expect(located(input, rule.header)).toEqual(header);
        expect(located(input, rule.value)).toEqual(value);
    });
});

describe('preprocessor comment nodes', () => {
    it.each<[string, Located, Located | undefined]>([
        ['!#endif', ['endif', 2, 7], undefined],
        ['!#endif-x', ['endif', 2, 7], ['-x', 7, 9]],
        ['!#else//x', ['else', 2, 6], ['//x', 6, 9]],
        ['!#if!adguard', ['if', 2, 4], ['!adguard', 4, 12]],
        ['!#include ../sections/ads.txt', ['include', 2, 9], ['../sections/ads.txt', 10, 29]],
        // Locations of a parenthesized expression or list exclude the parentheses.
        ['!#if (adguard)', ['if', 2, 4], ['adguard', 6, 13]],
        ['!#if      (adguard)', ['if', 2, 4], ['adguard', 11, 18]],
        ['!#safari_cb_affinity(content_blockers)', ['safari_cb_affinity', 2, 20], ['content_blockers', 21, 37]],
    ])('locates the name and parameters of %s', (input, name, params) => {
        const rule = parseLocated<PreProcessorCommentRule>(input, CommentRuleType.PreProcessorCommentRule);

        expect(located(input, rule.name)).toEqual(name);
        expect(located(input, rule.params)).toEqual(params);
    });
});

describe('names of condition directives', () => {
    it.each([
        ['!#endifx', 'endif', 7],
        ['!#else_1', 'else', 6],
        ['!#iframe', 'if', 4],
    ])('rejects %s', (input, name, start) => {
        expect(() => parseAst(input)).toThrow(new AdblockSyntaxError(
            `Unexpected text after the name of the "${name}" directive`,
            start,
            input.length,
        ));
    });

    it.each([
        '!#includes',
        '!#include-x y',
        '!#safari_cb_affinity-x',
        '!# endif',
    ])('reads %s as a comment', (input) => {
        expect(parseAst(input).type).toBe(CommentRuleType.CommentRule);
    });
});

describe('quotes and commas in parameters', () => {
    it.each([
        "!+ PLATFORM('a)",
        '!+ PLATFORM("a, b)',
        "!+ PLATFORM('a\\'b)",
        String.raw`!+ PLATFORM(a\,b)`,
        "!#safari_cb_affinity('a)",
        String.raw`!#safari_cb_affinity(a\,b)`,
    ])('keeps %s', (input) => {
        expect(RuleGenerator.generate(parseAst(input))).toBe(input);
    });
});

const value = (text: string): object => ({ type: NodeType.Value, value: text });

const variable = (name: string): AnyExpressionNode => ({ type: NodeType.Variable, name });
const parenthesis = (expression: AnyExpressionNode): AnyExpressionNode => ({
    type: NodeType.Parenthesis,
    expression,
});
const not = (left: AnyExpressionNode): AnyExpressionNode => ({
    type: NodeType.Operator,
    operator: OperatorValue.Not,
    left,
});
const and = (left: AnyExpressionNode, right: AnyExpressionNode): AnyExpressionNode => ({
    type: NodeType.Operator,
    operator: OperatorValue.And,
    left,
    right,
});
const or = (left: AnyExpressionNode, right: AnyExpressionNode): AnyExpressionNode => ({
    type: NodeType.Operator,
    operator: OperatorValue.Or,
    left,
    right,
});

describe('comment nodes without locations', () => {
    it.each<[string, [name: string, syntax: number, version?: string][]]>([
        ['[AdBlock]', [['AdBlock', SYNTAX_ABP]]],
        ['[AdGuard]', [['AdGuard', SYNTAX_ADG]]],
        ['[uBlock]', [['uBlock', SYNTAX_UBO]]],
        ['[uBlock Origin]', [['uBlock Origin', SYNTAX_UBO]]],
        ['[Adblock Plus 2.0]', [['Adblock Plus', SYNTAX_ABP, '2.0']]],
        ['[uBlock Origin 1.0.0]', [['uBlock Origin', SYNTAX_UBO, '1.0.0']]],
        ['[Adblock Plus 2.0; AdGuard]', [['Adblock Plus', SYNTAX_ABP, '2.0'], ['AdGuard', SYNTAX_ADG]]],
        [
            '[Adblock Plus 2.0; AdGuard 1.0.1.10]',
            [['Adblock Plus', SYNTAX_ABP, '2.0'], ['AdGuard', SYNTAX_ADG, '1.0.1.10']],
        ],
        [
            '[Adblock Plus 3.1; AdGuard 1.4; uBlock Origin 1.0.15.0]',
            [
                ['Adblock Plus', SYNTAX_ABP, '3.1'],
                ['AdGuard', SYNTAX_ADG, '1.4'],
                ['uBlock Origin', SYNTAX_UBO, '1.0.15.0'],
            ],
        ],
        [
            '[Adblock Plus 3.1 ; AdGuard  1.4 ;   uBlock Origin    1.0.15.0    ]',
            [
                ['Adblock Plus', SYNTAX_ABP, '3.1'],
                ['AdGuard', SYNTAX_ADG, '1.4'],
                ['uBlock Origin', SYNTAX_UBO, '1.0.15.0'],
            ],
        ],
    ])('reads the name, syntax, and version of the agents of %s', (input, agents) => {
        expect(parseAst(input)).toEqual({
            type: CommentRuleType.AgentCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_ALL,
            children: agents.map(([name, syntax, version]) => ({
                type: NodeType.Agent,
                adblock: value(name),
                syntax,
                ...(version !== undefined && { version: value(version) }),
            })),
        });
    });

    it.each<[string, [name: string, params?:(string | null)[]][]]>([
        ['!+NOT_OPTIMIZED', [['NOT_OPTIMIZED']]],
        ['!+ NOT_OPTIMIZED', [['NOT_OPTIMIZED']]],
        ['!+ HINT_NAMEA HINT_NAMEB', [['HINT_NAMEA'], ['HINT_NAMEB']]],
        ['!+ HINT_NAMEA()', [['HINT_NAMEA', []]]],
        ['!+ HINT_NAMEA(param0, param1)', [['HINT_NAMEA', ['param0', 'param1']]]],
        [
            '!+ HINT_NAMEA(param0, param1) HINT_NAMEB(param0)',
            [['HINT_NAMEA', ['param0', 'param1']], ['HINT_NAMEB', ['param0']]],
        ],
        ['!+ HINT_NAME(param0, , param1)', [['HINT_NAME', ['param0', null, 'param1']]]],
        ['!+ HINT_NAME(,,,)', [['HINT_NAME', [null, null, null, null]]]],
    ])('reads the names and parameters of the hints of %s', (input, hints) => {
        expect(parseAst(input)).toEqual({
            type: CommentRuleType.HintCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_ADG,
            children: hints.map(([name, params]) => ({
                type: NodeType.Hint,
                name: value(name),
                ...(params && {
                    params: {
                        type: NodeType.ParameterList,
                        children: params.map((param) => (
                            param && { type: NodeType.Parameter, value: param, quoteType: QuoteType.None }
                        )),
                    },
                }),
            })),
        });
    });

    it.each<[string, number, string, string, string]>([
        ['! Title: FilterList Title', SYNTAX_ALL, '!', 'Title', 'FilterList Title'],
        ['# Title: FilterList Title', SYNTAX_ADG | SYNTAX_UBO, '#', 'Title', 'FilterList Title'],
        ['! title: FilterList Title', SYNTAX_ALL, '!', 'title', 'FilterList Title'],
        ['!    title:    Filter   ', SYNTAX_ALL, '!', 'title', 'Filter'],
        [
            '! Homepage: https://github.com/AdguardTeam/some-repo/wiki',
            SYNTAX_ALL,
            '!',
            'Homepage',
            'https://github.com/AdguardTeam/some-repo/wiki',
        ],
        ['! Last Modified: 2024-03-12', SYNTAX_ALL, '!', 'Last Modified', '2024-03-12'],
        ['! last modified: 2024-03-12', SYNTAX_ALL, '!', 'last modified', '2024-03-12'],
        ['! Time Updated: 15:30:00', SYNTAX_ALL, '!', 'Time Updated', '15:30:00'],
    ])('reads the marker, header, and value of %j', (input, syntax, marker, header, text) => {
        expect(parseAst(input)).toEqual({
            type: CommentRuleType.MetadataCommentRule,
            category: RuleCategory.Comment,
            syntax,
            marker: value(marker),
            header: value(header),
            value: value(text),
        });
    });

    it.each<[string, number, string, string, spacing?: string]>([
        ['! aaa: bbb', SYNTAX_ALL, '!', 'aaa: bbb'],
        ['!aaa:bbb', SYNTAX_ALL, '!', 'aaa:bbb', ''],
        ['! This is just a comment', SYNTAX_ALL, '!', 'This is just a comment'],
        ['# This is just a comment', SYNTAX_ADG | SYNTAX_UBO, '#', 'This is just a comment'],
        ['!', SYNTAX_ALL, '!', '', ''],
        ['#', SYNTAX_ADG | SYNTAX_UBO, '#', '', ''],
        ['!comment', SYNTAX_ALL, '!', 'comment', ''],
        ['##########################', SYNTAX_ADG | SYNTAX_UBO, '#', '#########################', ''],
        ['! #########################', SYNTAX_ALL, '!', '#########################'],
        ['! AdGuard comment', SYNTAX_ALL, '!', 'AdGuard comment'],
        ['# some comment', SYNTAX_ADG | SYNTAX_UBO, '#', 'some comment'],
    ])('reads the marker and text of %j', (input, syntax, marker, text, spacing) => {
        expect(parseAst(input)).toEqual({
            type: CommentRuleType.CommentRule,
            category: RuleCategory.Comment,
            syntax,
            marker: value(marker),
            text: value(text),
            ...(spacing !== undefined && { markerSpacing: spacing }),
        });
    });

    it.each<[string, string, number, string | string[] | undefined]>([
        ['!#endif', 'endif', SYNTAX_ADG | SYNTAX_UBO, undefined],
        ['!#include ../sections/ads.txt', 'include', SYNTAX_ADG | SYNTAX_UBO, '../sections/ads.txt'],
        ['!#safari_cb_affinity(content_blockers)', 'safari_cb_affinity', SYNTAX_ADG, ['content_blockers']],
        ['!#include adguard || other', 'include', SYNTAX_ADG | SYNTAX_UBO, 'adguard || other'],
        ['!#safari_cb_affinity(privacy)', 'safari_cb_affinity', SYNTAX_ADG, ['privacy']],
    ])('reads the name and parameters of %s', (input, name, syntax, params) => {
        expect(parseAst(input)).toEqual({
            type: CommentRuleType.PreProcessorCommentRule,
            category: RuleCategory.Comment,
            syntax,
            name: value(name),
            ...(typeof params === 'string' && { params: value(params) }),
            ...(Array.isArray(params) && {
                params: {
                    type: NodeType.ParameterList,
                    children: params.map((param) => (
                        { type: NodeType.Parameter, value: param, quoteType: QuoteType.None }
                    )),
                },
            }),
        });
    });

    it.each<[string, AnyExpressionNode]>([
        ['!#if (adguard)', parenthesis(variable('adguard'))],
        ['!#if      (adguard)', parenthesis(variable('adguard'))],
        ['!#if adguard', variable('adguard')],
        ['!#if adguard && !adguard_ext_safari', and(variable('adguard'), not(variable('adguard_ext_safari')))],
        ['!#if adguard || adguard_ext_android', or(variable('adguard'), variable('adguard_ext_android'))],
        [
            '!#if (adguard && !adguard_ext_safari) && (adguard_ext_android || adguard_ext_chromium)',
            and(
                parenthesis(and(variable('adguard'), not(variable('adguard_ext_safari')))),
                parenthesis(or(variable('adguard_ext_android'), variable('adguard_ext_chromium'))),
            ),
        ],
        ['!#if !adguard', not(variable('adguard'))],
    ])('parses the condition of %s', (input, params) => {
        expect(parseAst(input)).toEqual({
            type: CommentRuleType.PreProcessorCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_ADG | SYNTAX_UBO,
            name: value('if'),
            params,
        });
    });

    it('does not reuse the parameters of an earlier Safari directive', () => {
        const input = '!#safari_cb_affinity()';
        const reused = createAstParser();
        reused.parse('!#safari_cb_affinity(privacy)');

        expect(reused.parse(input)).toEqual({
            type: CommentRuleType.PreProcessorCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_ADG,
            name: value('safari_cb_affinity'),
            params: { type: NodeType.ParameterList, children: [] },
        });
        expect(reused.parse(input)).toEqual(parseAst(input));
    });

    it.each([
        ['[2.0]', 'Agent name cannot be empty'],
        ['[;]', 'Agent name cannot be empty'],
        ['[Adblock Plus 2.0 3.1]', 'Duplicated versions are not allowed'],
        ['[AdGuard 1.0 2.0]', 'Duplicated versions are not allowed'],
        ['[Adblock PlusExtra 1.0 2.0]', 'Duplicated versions are not allowed'],
        ['[Adblock Plus 2.0, 3.1]', 'Duplicated versions are not allowed'],
        ['[Adblock Plus 2.0-beta 3.1]', 'Duplicated versions are not allowed'],
    ])('rejects the agent list %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(AdblockSyntaxError);
        expect(() => parseAst(input)).toThrow(message);
    });
});

describe('comment node locations', () => {
    it.each<[string, NodeRange[]]>([
        ['[AdBlock]', [['Agent', 'AdBlock', 1, 8], ['Value', 'AdBlock', 1, 8]]],
        ['[AdGuard]', [['Agent', 'AdGuard', 1, 8], ['Value', 'AdGuard', 1, 8]]],
        ['[uBlock]', [['Agent', 'uBlock', 1, 7], ['Value', 'uBlock', 1, 7]]],
        ['[uBlock Origin]', [['Agent', 'uBlock Origin', 1, 14], ['Value', 'uBlock Origin', 1, 14]]],
        [
            '[Adblock Plus 2.0]',
            [['Agent', 'Adblock Plus 2.0', 1, 17], ['Value', 'Adblock Plus', 1, 13], ['Value', '2.0', 14, 17]],
        ],
        [
            '[uBlock Origin 1.0.0]',
            [
                ['Agent', 'uBlock Origin 1.0.0', 1, 20],
                ['Value', 'uBlock Origin', 1, 14],
                ['Value', '1.0.0', 15, 20],
            ],
        ],
        [
            '[Adblock Plus 2.0; AdGuard]',
            [
                ['Agent', 'Adblock Plus 2.0', 1, 17],
                ['Value', 'Adblock Plus', 1, 13],
                ['Value', '2.0', 14, 17],
                ['Agent', 'AdGuard', 19, 26],
                ['Value', 'AdGuard', 19, 26],
            ],
        ],
        [
            '[Adblock Plus 2.0; AdGuard 1.0.1.10]',
            [
                ['Agent', 'Adblock Plus 2.0', 1, 17],
                ['Value', 'Adblock Plus', 1, 13],
                ['Value', '2.0', 14, 17],
                ['Agent', 'AdGuard 1.0.1.10', 19, 35],
                ['Value', 'AdGuard', 19, 26],
                ['Value', '1.0.1.10', 27, 35],
            ],
        ],
        [
            '[Adblock Plus 3.1; AdGuard 1.4; uBlock Origin 1.0.15.0]',
            [
                ['Agent', 'Adblock Plus 3.1', 1, 17],
                ['Value', 'Adblock Plus', 1, 13],
                ['Value', '3.1', 14, 17],
                ['Agent', 'AdGuard 1.4', 19, 30],
                ['Value', 'AdGuard', 19, 26],
                ['Value', '1.4', 27, 30],
                ['Agent', 'uBlock Origin 1.0.15.0', 32, 54],
                ['Value', 'uBlock Origin', 32, 45],
                ['Value', '1.0.15.0', 46, 54],
            ],
        ],
        [
            '[Adblock Plus 3.1 ; AdGuard  1.4 ;   uBlock Origin    1.0.15.0    ]',
            [
                ['Agent', 'Adblock Plus 3.1', 1, 17],
                ['Value', 'Adblock Plus', 1, 13],
                ['Value', '3.1', 14, 17],
                ['Agent', 'AdGuard  1.4', 20, 32],
                ['Value', 'AdGuard', 20, 27],
                ['Value', '1.4', 29, 32],
                ['Agent', 'uBlock Origin    1.0.15.0', 37, 62],
                ['Value', 'uBlock Origin', 37, 50],
                ['Value', '1.0.15.0', 54, 62],
            ],
        ],
        ['!+NOT_OPTIMIZED', [['Hint', 'NOT_OPTIMIZED', 2, 15], ['Value', 'NOT_OPTIMIZED', 2, 15]]],
        ['!+ NOT_OPTIMIZED', [['Hint', 'NOT_OPTIMIZED', 3, 16], ['Value', 'NOT_OPTIMIZED', 3, 16]]],
        [
            '!+ HINT_NAMEA HINT_NAMEB',
            [
                ['Hint', 'HINT_NAMEA', 3, 13],
                ['Value', 'HINT_NAMEA', 3, 13],
                ['Hint', 'HINT_NAMEB', 14, 24],
                ['Value', 'HINT_NAMEB', 14, 24],
            ],
        ],
        [
            '!+ HINT_NAMEA()',
            [['Hint', 'HINT_NAMEA()', 3, 15], ['Value', 'HINT_NAMEA', 3, 13], ['ParameterList', '', 14, 14]],
        ],
        [
            '!+ HINT_NAMEA(param0, param1)',
            [
                ['Hint', 'HINT_NAMEA(param0, param1)', 3, 29],
                ['Value', 'HINT_NAMEA', 3, 13],
                ['ParameterList', 'param0, param1', 14, 28],
                ['Parameter', 'param0', 14, 20],
                ['Parameter', 'param1', 22, 28],
            ],
        ],
        [
            '!+ HINT_NAMEA(param0, param1) HINT_NAMEB(param0)',
            [
                ['Hint', 'HINT_NAMEA(param0, param1)', 3, 29],
                ['Value', 'HINT_NAMEA', 3, 13],
                ['ParameterList', 'param0, param1', 14, 28],
                ['Parameter', 'param0', 14, 20],
                ['Parameter', 'param1', 22, 28],
                ['Hint', 'HINT_NAMEB(param0)', 30, 48],
                ['Value', 'HINT_NAMEB', 30, 40],
                ['ParameterList', 'param0', 41, 47],
                ['Parameter', 'param0', 41, 47],
            ],
        ],
        [
            '!+ HINT_NAME(param0, , param1)',
            [
                ['Hint', 'HINT_NAME(param0, , param1)', 3, 30],
                ['Value', 'HINT_NAME', 3, 12],
                ['ParameterList', 'param0, , param1', 13, 29],
                ['Parameter', 'param0', 13, 19],
                ['Parameter', 'param1', 23, 29],
            ],
        ],
        [
            '!+ HINT_NAME(,,,)',
            [['Hint', 'HINT_NAME(,,,)', 3, 17], ['Value', 'HINT_NAME', 3, 12], ['ParameterList', ',,,', 13, 16]],
        ],
        [
            '! Title: FilterList Title',
            [['Value', '!', 0, 1], ['Value', 'Title', 2, 7], ['Value', 'FilterList Title', 9, 25]],
        ],
        [
            '# Title: FilterList Title',
            [['Value', '#', 0, 1], ['Value', 'Title', 2, 7], ['Value', 'FilterList Title', 9, 25]],
        ],
        [
            '! title: FilterList Title',
            [['Value', '!', 0, 1], ['Value', 'title', 2, 7], ['Value', 'FilterList Title', 9, 25]],
        ],
        [
            '!    title:    Filter   ',
            [['Value', '!', 0, 1], ['Value', 'title', 5, 10], ['Value', 'Filter', 15, 21]],
        ],
        [
            '! Homepage: https://github.com/AdguardTeam/some-repo/wiki',
            [
                ['Value', '!', 0, 1],
                ['Value', 'Homepage', 2, 10],
                ['Value', 'https://github.com/AdguardTeam/some-repo/wiki', 12, 57],
            ],
        ],
        [
            '! Last Modified: 2024-03-12',
            [['Value', '!', 0, 1], ['Value', 'Last Modified', 2, 15], ['Value', '2024-03-12', 17, 27]],
        ],
        [
            '! last modified: 2024-03-12',
            [['Value', '!', 0, 1], ['Value', 'last modified', 2, 15], ['Value', '2024-03-12', 17, 27]],
        ],
        [
            '! Time Updated: 15:30:00',
            [['Value', '!', 0, 1], ['Value', 'Time Updated', 2, 14], ['Value', '15:30:00', 16, 24]],
        ],
        ['! aaa: bbb', [['Value', '!', 0, 1], ['Value', 'aaa: bbb', 2, 10]]],
        ['!aaa:bbb', [['Value', '!', 0, 1], ['Value', 'aaa:bbb', 1, 8]]],
        ['!#endif', [['Value', 'endif', 2, 7]]],
        [
            '!#include ../sections/ads.txt',
            [['Value', 'include', 2, 9], ['Value', '../sections/ads.txt', 10, 29]],
        ],
        [
            '!#if (adguard)',
            [['Value', 'if', 2, 4], ['Parenthesis', 'adguard', 6, 13], ['Variable', 'adguard', 6, 13]],
        ],
        [
            '!#if      (adguard)',
            [['Value', 'if', 2, 4], ['Parenthesis', 'adguard', 11, 18], ['Variable', 'adguard', 11, 18]],
        ],
        ['!#if adguard', [['Value', 'if', 2, 4], ['Variable', 'adguard', 5, 12]]],
        [
            '!#safari_cb_affinity(content_blockers)',
            [
                ['Value', 'safari_cb_affinity', 2, 20],
                ['ParameterList', 'content_blockers', 21, 37],
                ['Parameter', 'content_blockers', 21, 37],
            ],
        ],
        [
            '!#if adguard && !adguard_ext_safari',
            [
                ['Value', 'if', 2, 4],
                ['Operator', 'adguard && !adguard_ext_safari', 5, 35],
                ['Variable', 'adguard', 5, 12],
                ['Operator', '!adguard_ext_safari', 16, 35],
                ['Variable', 'adguard_ext_safari', 17, 35],
            ],
        ],
        [
            '!#if adguard || adguard_ext_android',
            [
                ['Value', 'if', 2, 4],
                ['Operator', 'adguard || adguard_ext_android', 5, 35],
                ['Variable', 'adguard', 5, 12],
                ['Variable', 'adguard_ext_android', 16, 35],
            ],
        ],
        [
            '!#if (adguard && !adguard_ext_safari) && (adguard_ext_android || adguard_ext_chromium)',
            [
                ['Value', 'if', 2, 4],
                [
                    'Operator',
                    'adguard && !adguard_ext_safari) && (adguard_ext_android || adguard_ext_chromium',
                    6,
                    85,
                ],
                ['Parenthesis', 'adguard && !adguard_ext_safari', 6, 36],
                ['Operator', 'adguard && !adguard_ext_safari', 6, 36],
                ['Variable', 'adguard', 6, 13],
                ['Operator', '!adguard_ext_safari', 17, 36],
                ['Variable', 'adguard_ext_safari', 18, 36],
                ['Parenthesis', 'adguard_ext_android || adguard_ext_chromium', 42, 85],
                ['Operator', 'adguard_ext_android || adguard_ext_chromium', 42, 85],
                ['Variable', 'adguard_ext_android', 42, 61],
                ['Variable', 'adguard_ext_chromium', 65, 85],
            ],
        ],
        [
            '!#if !adguard',
            [['Value', 'if', 2, 4], ['Operator', '!adguard', 5, 13], ['Variable', 'adguard', 6, 13]],
        ],
        ['!#include adguard || other', [['Value', 'include', 2, 9], ['Value', 'adguard || other', 10, 26]]],
        [
            '!#safari_cb_affinity(privacy)',
            [
                ['Value', 'safari_cb_affinity', 2, 20],
                ['ParameterList', 'privacy', 21, 28],
                ['Parameter', 'privacy', 21, 28],
            ],
        ],
        ['! This is just a comment', [['Value', '!', 0, 1], ['Value', 'This is just a comment', 2, 24]]],
        ['# This is just a comment', [['Value', '#', 0, 1], ['Value', 'This is just a comment', 2, 24]]],
        ['!', [['Value', '!', 0, 1], ['Value', '', 1, 1]]],
        ['#', [['Value', '#', 0, 1], ['Value', '', 1, 1]]],
        ['!comment', [['Value', '!', 0, 1], ['Value', 'comment', 1, 8]]],
        ['##########################', [['Value', '#', 0, 1], ['Value', '#########################', 1, 26]]],
        ['! #########################', [['Value', '!', 0, 1], ['Value', '#########################', 2, 27]]],
        ['! AdGuard comment', [['Value', '!', 0, 1], ['Value', 'AdGuard comment', 2, 17]]],
        ['# some comment', [['Value', '#', 0, 1], ['Value', 'some comment', 2, 14]]],
    ])('locates every node of %j', (input, expected) => {
        const rule = parseAst(input, { locations: true });

        expect(listSourceRanges(input, rule)).toEqual([[rule.type, input, 0, input.length], ...expected]);
    });
});
