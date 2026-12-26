import {
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { defaultParserOptions, RuleParser } from '../../src/compat/rule-parser';
import { FilterListPipeline } from '../../src/filter-list';
import {
    CommentRuleType,
    type HtmlFilteringRule,
    type InvalidRule,
    NodeType,
    RuleCategory,
} from '../../src/nodes';

describe('RuleParser compat shim', () => {
    test('parses network and cosmetic rules via the v5 pipeline', () => {
        const network = RuleParser.parse('||example.org^$third-party', {
            ...defaultParserOptions,
            isLocIncluded: false,
        });
        expect(network?.category).toBe(RuleCategory.Network);

        const cosmetic = RuleParser.parse('example.com##.ad', {
            ...defaultParserOptions,
            isLocIncluded: false,
        });
        expect(cosmetic?.category).toBe(RuleCategory.Cosmetic);
    });

    test('honors isLocIncluded', () => {
        const located = RuleParser.parse('||example.org^');
        expect(located?.start).toBe(0);
        expect(located?.end).toBe('||example.org^'.length);

        const notLocated = RuleParser.parse('||example.org^', {
            ...defaultParserOptions,
            isLocIncluded: false,
        });
        expect(notLocated?.start).toBeUndefined();
    });

    test('applies the baseOffset argument to node locations', () => {
        const baseOffset = 42;
        const located = RuleParser.parse('||example.org^', defaultParserOptions, baseOffset);
        expect(located?.start).toBe(baseOffset);
        expect(located?.end).toBe(baseOffset + '||example.org^'.length);
    });

    test('an AGLint configuration comment has absolute locations with a base offset and in a list', () => {
        const raw = '! aglint "invalid-modifiers":"off"';
        const listStart = '||example.org^\n';

        const expected = (baseOffset: number) => ({
            type: CommentRuleType.CommentRule,
            start: baseOffset,
            end: baseOffset + raw.length,
            marker: { value: '!', start: baseOffset, end: baseOffset + 1 },
            text: { value: raw.slice(2), start: baseOffset + 2, end: baseOffset + raw.length },
        });

        expect(RuleParser.parse(raw, defaultParserOptions, 17106)).toMatchObject(expected(17106));

        const list = new FilterListPipeline().parse(`${listStart}${raw}`, { isLocIncluded: true });
        expect(list.children[1]).toMatchObject(expected(listStart.length));
    });

    test('forwards parseHtmlFilteringRuleBodies to the v5 pipeline', () => {
        const parsed = RuleParser.parse('example.com$$div[id="ad"]', {
            ...defaultParserOptions,
            parseHtmlFilteringRuleBodies: true,
        }) as HtmlFilteringRule;
        expect(parsed.category).toBe(RuleCategory.Cosmetic);
        expect(parsed.body.type).toBe(NodeType.HtmlFilteringRuleBody);

        const rawBody = RuleParser.parse('example.com$$div[id="ad"]', {
            ...defaultParserOptions,
            parseHtmlFilteringRuleBodies: false,
        }) as HtmlFilteringRule;
        expect(rawBody.body.type).toBe(NodeType.Raw);
    });

    test('throws on syntactically invalid input (non-tolerant mode)', () => {
        // Unclosed ADG scriptlet call — the structural parser throws an
        // AdblockSyntaxError, which the shim must propagate.
        expect(() => RuleParser.parse('example.com#%#//scriptlet(')).toThrow();
    });

    test('tolerant mode returns an InvalidRule instead of throwing', () => {
        const result = RuleParser.parse('example.com#%#//scriptlet(', {
            ...defaultParserOptions,
            tolerant: true,
        }) as InvalidRule;
        expect(result.category).toBe(RuleCategory.Invalid);
        expect(result.type).toBe(NodeType.InvalidRule);
        // The error keeps its own precise span, the outer rule the full span.
        expect(result.error.start).toBe(25);
        expect(result.error.end).toBe(26);
        expect(result.start).toBe(0);
        expect(result.end).toBe('example.com#%#//scriptlet('.length);
    });

    test('applies the baseOffset argument to the location of an error', () => {
        const source = '||example.com^$~';
        const options = { ...defaultParserOptions, tolerant: true };
        const { error } = RuleParser.parse(source, options) as InvalidRule;

        expect(error).toMatchObject({ start: source.length - 1, end: source.length });
        expect(RuleParser.parse(source, options, 10)).toMatchObject({
            start: 10,
            end: 10 + source.length,
            error: { start: 10 + source.length - 1, end: 10 + source.length },
        });
    });

    test.each([0, 10])('a thrown and a reported error have the base offset %i', (baseOffset) => {
        const source = '||example.com^$~';
        const location = { start: baseOffset + source.length - 1, end: baseOffset + source.length };
        const onParseError = vi.fn();

        let thrown: unknown;
        try {
            RuleParser.parse(source, defaultParserOptions, baseOffset);
        } catch (e: unknown) {
            thrown = e;
        }
        expect(thrown).toMatchObject(location);

        const rule = RuleParser.parse(source, { ...defaultParserOptions, tolerant: true, onParseError }, baseOffset);
        expect(onParseError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(location));
        expect(rule).toMatchObject({ error: location });
    });

    test('calls onParseError for parse errors caught in tolerant mode', () => {
        const onParseError = vi.fn();
        RuleParser.parse('example.com#%#//scriptlet(', {
            ...defaultParserOptions,
            tolerant: true,
            onParseError,
        });
        expect(onParseError).toHaveBeenCalledTimes(1);
    });

    test('ignoreComments returns an EmptyRule for comment rules', () => {
        const ignored = RuleParser.parse('! comment', {
            ...defaultParserOptions,
            ignoreComments: true,
        });
        expect(ignored.category).toBe(RuleCategory.Empty);
        expect(ignored.type).toBe(NodeType.EmptyRule);

        const kept = RuleParser.parse('! comment', {
            ...defaultParserOptions,
            ignoreComments: false,
        });
        expect(kept.category).toBe(RuleCategory.Comment);
    });

    test('ignoreComments short-circuits malformed comments before parsing', () => {
        // AGTree 4.2.1 returned an EmptyRule for malformed preprocessor comments
        // when they were ignored; the shim must not validate them first.
        const ignored = RuleParser.parse('!#if (adguard', {
            ...defaultParserOptions,
            ignoreComments: true,
        });
        expect(ignored.category).toBe(RuleCategory.Empty);
        expect(ignored.type).toBe(NodeType.EmptyRule);

        const tolerant = RuleParser.parse('!#if (adguard', {
            ...defaultParserOptions,
            ignoreComments: true,
            tolerant: true,
        });
        expect(tolerant.category).toBe(RuleCategory.Empty);
        expect(tolerant.type).toBe(NodeType.EmptyRule);
    });

    test.each([
        ['an empty', '\uFEFF  ', {}],
        ['an ignored', '\uFEFF! comment', { ignoreComments: true }],
        ['an invalid', '\uFEFF||example.com^$~', { tolerant: true }],
        ['a network', '\uFEFF||example.com^', {}],
    ])('%s rule with a byte order mark has the same location as in a filter list', (_, source, options) => {
        const parserOptions = { ...defaultParserOptions, ...options };
        const rule = RuleParser.parse(source, parserOptions);
        const [listRule] = new FilterListPipeline().parse(source, { isLocIncluded: true }).children;

        expect([rule.start, rule.end]).toEqual([listRule.start, listRule.end]);
        expect(rule.start).toBe(1);
        if (rule.type === NodeType.InvalidRule && listRule.type === NodeType.InvalidRule) {
            expect(rule.raw).toBe(listRule.raw);
        }

        const moved = RuleParser.parse(source, parserOptions, 10);
        expect([moved.start, moved.end]).toEqual([11, 10 + source.length]);
    });

    test.each([0, 10])('an error without a location starts after the byte order mark, base offset %i', (baseOffset) => {
        const source = '\uFEFFexample.com##+js(acs, a)';
        const location = { start: baseOffset + 1, end: baseOffset + source.length };
        const options = { ...defaultParserOptions, tolerant: true, parseUboSpecificRules: false };

        expect(RuleParser.parse(source, options, baseOffset)).toMatchObject({ ...location, error: location });
    });
});
