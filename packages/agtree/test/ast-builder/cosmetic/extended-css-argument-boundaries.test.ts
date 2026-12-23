import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { HtmlRuleConverter } from '../../../src/converter/cosmetic/html';
import { RuleGenerator } from '../../../src/generator';
import { SelectorListGenerator } from '../../../src/generator/cosmetic/selector/selector-list-generator';
import {
    type HtmlFilteringRule,
    type HtmlFilteringRuleBody,
    NodeType,
    type PseudoClassSelector,
    type SelectorList,
} from '../../../src/nodes';
import { parseSelectorList } from '../../helpers/parse-helpers';

interface PseudoClassExpectation {
    /**
     * Item name.
     */
    name: string;
    /**
     * The argument value.
     */
    argument?: string;
}

interface ArgumentBoundaryCase {
    /**
     * The actual value.
     */
    actual: string;
    /**
     * The expected value.
     */
    expected: PseudoClassExpectation[];
    /**
     * The html error value.
     */
    htmlError?: string;
    /**
     * Round-trip mode.
     */
    roundTrip?: boolean;
}

const parser = new RuleParserPipeline();

const chainedPseudoClassCases: ArgumentBoundaryCase[] = [
    {
        actual: 'div:contains(foo):matches-css(color: /red/)',
        expected: [
            { name: 'contains', argument: 'foo' },
            { name: 'matches-css', argument: 'color: /red/' },
        ],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: String.raw`body > div[class]:empty:matches-css(position: fixed):matches-css(z-index: /\d+/)`,
        expected: [
            { name: 'empty', argument: undefined },
            { name: 'matches-css', argument: 'position: fixed' },
            { name: 'matches-css', argument: String.raw`z-index: /\d+/` },
        ],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: 'div:has(> a:contains(ad)):matches-css(display: /block/)',
        expected: [
            { name: 'has', argument: '> a:contains(ad)' },
            { name: 'matches-css', argument: 'display: /block/' },
        ],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: 'div:matches-css(a: "x)y", b: /c/)',
        expected: [{ name: 'matches-css', argument: 'a: "x)y", b: /c/' }],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: 'div:contains(Ready: "a)b"):contains(/two/)',
        expected: [
            { name: 'contains', argument: 'Ready: "a)b"' },
            { name: 'contains', argument: '/two/' },
        ],
        roundTrip: true,
    },
    {
        actual: 'div:matches-css(a: "x):", b: "z)=")',
        expected: [{ name: 'matches-css', argument: 'a: "x):", b: "z)="' }],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: 'div:matches-css(a: "x):"):contains("y")',
        expected: [
            { name: 'matches-css', argument: 'a: "x):"' },
            { name: 'contains', argument: '"y"' },
        ],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: "div:contains(it's):matches-css(color: /red/)",
        expected: [
            { name: 'contains', argument: "it's" },
            { name: 'matches-css', argument: 'color: /red/' },
        ],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: 'div:matches-css(font-family: "a)b" serif, color: /c/)',
        expected: [{ name: 'matches-css', argument: 'font-family: "a)b" serif, color: /c/' }],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: 'div:matches-css(content: "a) !important")',
        expected: [{ name: 'matches-css', argument: 'content: "a) !important"' }],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: "div:contains(foo:'bar):matches-css(a: /[']/)",
        expected: [
            { name: 'contains', argument: "foo:'bar" },
            { name: 'matches-css', argument: "a: /[']/" },
        ],
        htmlError: 'matches-css',
        roundTrip: true,
    },
    {
        actual: "div:contains(foo:'bar):has-text(/[']/)",
        expected: [
            { name: 'contains', argument: "foo:'bar" },
            { name: 'has-text', argument: "/[']/" },
        ],
        roundTrip: true,
    },
    {
        actual: "div:contains(foo:'bar):has-text(x ' ')",
        expected: [
            { name: 'contains', argument: "foo:'bar" },
            { name: 'has-text', argument: "x ' '" },
        ],
        roundTrip: true,
    },
    {
        actual: "div:contains(foo:'bar):contains(it's)",
        expected: [
            { name: 'contains', argument: "foo:'bar" },
            { name: 'contains', argument: "it's" },
        ],
        roundTrip: true,
    },
];

const unclosedQuoteCases: ArgumentBoundaryCase[] = [
    {
        actual: "div:contains(blockId: 'R-A), div[class*=' ']",
        expected: [{ name: 'contains', argument: "blockId: 'R-A" }],
    },
    {
        actual: 'div:contains(/a:"b/), span:contains(" c")',
        expected: [{ name: 'contains', argument: '/a:"b/' }],
    },
    {
        actual: "div:has(> script:contains(blockId: 'R-A)) + div[class*=' ']",
        expected: [{ name: 'has', argument: "> script:contains(blockId: 'R-A)" }],
        roundTrip: true,
    },
    {
        actual: "div:contains(a:'b), div:contains(it's)",
        expected: [{ name: 'contains', argument: "a:'b" }],
    },
    {
        actual: "div:contains(blockId: 'R-A), div[class*='ad' i]",
        expected: [{ name: 'contains', argument: "blockId: 'R-A" }],
    },
    {
        actual: "div:contains(foo:'bar), div:contains(x ' ')",
        expected: [{ name: 'contains', argument: "foo:'bar" }],
    },
    {
        actual: "div:contains(foo:'bar), div:contains(a'')",
        expected: [{ name: 'contains', argument: "foo:'bar" }],
    },
];

/**
 * Reads the pseudo-classes of the first complex selector.
 *
 * @param selectorList Selector list to inspect.
 *
 * @returns Pseudo-class names and arguments.
 */
function getPseudoClasses(selectorList: SelectorList): PseudoClassExpectation[] {
    return selectorList.children[0].children
        .filter((child): child is PseudoClassSelector => child.type === NodeType.PseudoClassSelector)
        .map((pseudoClass) => ({
            name: pseudoClass.name.value,
            argument: pseudoClass.argument?.value,
        }));
}

/**
 * Parses an HTML-filtering rule body into an AST.
 *
 * @param actual HTML-filtering body.
 *
 * @returns Parsed HTML-filtering rule.
 */
function parseHtmlBody(actual: string): HtmlFilteringRule {
    return parser.parse(`##^${actual}`, {
        parseHtmlFilteringRuleBodies: true,
    }) as HtmlFilteringRule;
}

describe.each([
    ['chained pseudo-classes', chainedPseudoClassCases],
    ['unclosed quotes', unclosedQuoteCases],
])('Extended CSS argument boundaries — %s', (_name, cases) => {
    test.each(cases)('element-hiding body: $actual', ({ actual, expected, roundTrip }) => {
        const selectorList = parseSelectorList(actual);

        expect(getPseudoClasses(selectorList)).toEqual(expected);
        if (roundTrip) {
            expect(SelectorListGenerator.generate(selectorList)).toBe(actual);
        }
    });

    test.each(cases)('HTML-filtering body: $actual', ({
        actual,
        expected,
        htmlError,
        roundTrip,
    }) => {
        const rule = parseHtmlBody(actual);

        if (htmlError) {
            expect(() => HtmlRuleConverter.convertToAdg(rule)).toThrow(htmlError);
            return;
        }

        expect(rule.body.type).toBe(NodeType.HtmlFilteringRuleBody);
        const { selectorList } = rule.body as HtmlFilteringRuleBody;
        expect(getPseudoClasses(selectorList)).toEqual(expected);
        if (roundTrip) {
            expect(RuleGenerator.generate(rule)).toBe(`##^${actual}`);
        }
    });
});
