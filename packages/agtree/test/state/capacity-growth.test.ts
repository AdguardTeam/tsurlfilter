import { describe, expect, test } from 'vitest';

import type { ParserCapacity } from '../../src/ast-builder/capacity';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { CapacityOverflowError, REGION_SCRIPTLET_BODY } from '../../src/errors/capacity-overflow-error';
import { MAX_DOMAIN_CAPACITY, MAX_SCRIPTLET_BODY_CAPACITY, MAX_TOKEN_CAPACITY } from '../../src/limits';
import { type AnyRule, CosmeticRuleType, NetworkRuleType } from '../../src/nodes';
import type { ParseOptions } from '../../src/options/parse-options';

/**
 * Creates a rule with the given number of items.
 */
type RuleFactory = (count: number) => string;

/**
 * Creates the expected item for an index.
 */
type ItemFactory = (index: number) => string;

const DATA_OVERFLOW = 'Parser data buffer overflow';
const SMALL_RULE = 'example.com##.ad';

/**
 * Joins numbered items.
 *
 * @param count Number of items.
 * @param create Creates the item for an index.
 * @param separator Item separator.
 *
 * @returns Joined items.
 */
const repeat = (count: number, create: (index: number) => string, separator = ','): string => (
    Array.from({ length: count }, (_, index) => create(index)).join(separator)
);

/**
 * Creates an element hiding rule with numbered domains.
 *
 * @param count Number of domains.
 *
 * @returns Rule text.
 */
const createCosmeticRule = (count: number): string => `${repeat(count, (index) => `d${index}.com`)}##.ad`;

/**
 * Creates a network rule with numbered modifiers.
 *
 * @param count Number of modifiers.
 *
 * @returns Rule text.
 */
const createNetworkRule = (count: number): string => `||example.com^$${repeat(count, (index) => `m${index}`)}`;

/**
 * Creates an AdGuard scriptlet rule with numbered parameters.
 *
 * @param count Number of parameters, including the scriptlet name.
 *
 * @returns Rule text.
 */
const createScriptletRule = (count: number): string => (
    `example.com#%#//scriptlet(${repeat(count, (index) => `'p${index}'`, ', ')})`
);

/**
 * Creates a uBO scriptlet rule with numbered parameters.
 *
 * @param count Number of parameters, including the scriptlet name.
 *
 * @returns Rule text.
 */
const createUboScriptletRule = (count: number): string => `##+js(${repeat(count, (index) => `p${index}`)})`;

/**
 * Creates an ABP snippet rule with numbered parameters.
 *
 * @param count Number of parameters, including the snippet name.
 *
 * @returns Rule text.
 */
const createSnippetRule = (count: number): string => `example.com#$#${repeat(count, (index) => `p${index}`, ' ')}`;

/**
 * Reads the numbered items of a created rule.
 *
 * @param rule Parsed rule.
 *
 * @returns Domains, modifier names, or scriptlet parameters.
 */
const readItems = (rule: AnyRule): (string | undefined)[] => {
    switch (rule.type) {
        case CosmeticRuleType.ElementHidingRule:
            return rule.domains.children.map(({ value }) => value);
        case NetworkRuleType.NetworkRule:
            return rule.modifiers?.children.map(({ name }) => name.value) ?? [];
        case CosmeticRuleType.ScriptletInjectionRule:
            expect(rule.body.children).toHaveLength(1);
            return rule.body.children[0].children.map((parameter) => parameter?.value);
        default:
            throw new Error(`Unexpected rule type ${rule.type}`);
    }
};

describe('buffer growth beyond the default capacity', () => {
    test.each<[string, number, RuleFactory, ItemFactory]>([
        ['domains', 200, createCosmeticRule, (index) => `d${index}.com`],
        ['domains', 1400, createCosmeticRule, (index) => `d${index}.com`],
        ['modifiers', 128, createNetworkRule, (index) => `m${index}`],
        ['scriptlet parameters', 80, createScriptletRule, (index) => `p${index}`],
        ['uBO scriptlet parameters', 300, createUboScriptletRule, (index) => `p${index}`],
        ['snippet parameters', 300, createSnippetRule, (index) => `p${index}`],
    ])('keeps all %s of a rule with %d', (_, count, createRule, createItem) => {
        const items = readItems(new RuleParserPipeline().parse(createRule(count)));

        expect(items).toEqual(Array.from({ length: count }, (__, index) => createItem(index)));
    });

    test.each<[string, number, RuleFactory]>([
        ['domains', 150, createCosmeticRule],
        ['modifiers', 100, createNetworkRule],
        ['scriptlet parameters', 70, createScriptletRule],
    ])('gives the same rule when grown buffers are reused for %s', (_, count, createRule) => {
        const parser = new RuleParserPipeline();
        const source = createRule(count);
        const first = parser.parse(source);

        expect(readItems(first)).toHaveLength(count);
        expect(parser.parse(source)).toEqual(first);
        expect(parser.parse(source)).toEqual(first);
    });
});

describe('scriptlet parameters at the end of the region', () => {
    test.each([62, 63, 64, 65, 127, 128, 200])('keep an empty last parameter after %d others', (count) => {
        const rule = new RuleParserPipeline().parse(createUboScriptletRule(count).replace(')', ',)'));

        expect(readItems(rule)).toEqual([...Array.from({ length: count }, (_, index) => `p${index}`), undefined]);
    });

    test.each<[string, RuleFactory]>([
        ['AdGuard', createScriptletRule],
        ['uBO', createUboScriptletRule],
        ['ABP', createSnippetRule],
    ])('are limited in a rule in %s syntax', (_, createRule) => {
        const parser = new RuleParserPipeline();
        const source = createRule(MAX_SCRIPTLET_BODY_CAPACITY / 2);

        expect(() => parser.parse(source)).toThrow(CapacityOverflowError);
        expect(() => parser.parse(source)).toThrow(expect.objectContaining({ region: REGION_SCRIPTLET_BODY }));
        expect(parser.parse(SMALL_RULE)).toEqual(new RuleParserPipeline().parse(SMALL_RULE));
    });
});

describe('regions preserved during growth', () => {
    const SELECTOR = repeat(20, (index) => `div.c${index}`, ' ');
    const HTML_BODIES: ParseOptions = { parseHtmlFilteringRuleBodies: true };

    /**
     * Checks that a small initial capacity does not change the result.
     *
     * @param rule Rule text.
     * @param capacity Initial capacity.
     * @param options Parse options.
     */
    const expectSameRule = (rule: string, capacity: ParserCapacity, options: ParseOptions = {}): void => {
        for (const isLocIncluded of [true, false]) {
            expect(new RuleParserPipeline(capacity).parse(rule, { ...options, isLocIncluded }))
                .toEqual(new RuleParserPipeline().parse(rule, { ...options, isLocIncluded }));
        }
    };

    test.each([1, 2, 3, 4])('keep the selector with uBO modifiers at an item capacity of %d', (itemCapacity) => {
        expectSameRule(
            `example.com,example.org##${SELECTOR}:style(color: red)`,
            { itemCapacity, secondaryCapacity: 2 },
        );
    });

    test.each([1, 2, 3, 4])(
        'keep the domains and selector with AdGuard modifiers at an item capacity of %d',
        (itemCapacity) => {
            expectSameRule(
                `[$m0=v0,m1=v1,m2=v2]example.com,example.org##^${SELECTOR}`,
                { itemCapacity, secondaryCapacity: 2 },
                HTML_BODIES,
            );
        },
    );

    test.each([1, 2, 3, 4])(
        'keep the modifiers and selector with many domains at a domain capacity of %d',
        (secondaryCapacity) => {
            expectSameRule(
                `[$path=/x]${repeat(20, (index) => `d${index}.example`)}##^${SELECTOR}`,
                { itemCapacity: 2, secondaryCapacity },
                HTML_BODIES,
            );
        },
    );
});

describe('growth up to the hard cap', () => {
    test.each([40_000, MAX_DOMAIN_CAPACITY])('keeps a rule with %d domains', (count) => {
        // Doubling the buffer would exceed the hard cap, but the rule fits.
        const domains = Array.from({ length: count }, (_, index) => index.toString(36));
        const source = `${domains.join(',')}##.ad`;
        const parser = new RuleParserPipeline({ secondaryCapacity: 40_000 - 1 });

        expect(readItems(parser.parse(source))).toEqual(domains);
    });

    test('keeps the uBO modifiers when the item capacity is 1', () => {
        const source = 'example.com,example.org##div:matches-path(/a):style(color: red)';

        expect(new RuleParserPipeline({ itemCapacity: 1 }).parse(source)).toMatchObject({
            type: CosmeticRuleType.CssInjectionRule,
            domains: { children: [{ value: 'example.com' }, { value: 'example.org' }] },
        });
    });

    test('keeps the location of a snippet rule with many calls', () => {
        const source = `#$#${repeat(40, (index) => `log ${index}`, '; ')}`;

        expect(new RuleParserPipeline({ itemCapacity: 0 }).parse(source, { isLocIncluded: true }))
            .toMatchObject({ body: { start: 3, end: source.length } });
    });
});

describe('disabled growth', () => {
    test.each<[string, ParserCapacity, string]>([
        ['6 domains', { secondaryCapacity: 5 }, 'a.com,b.com,c.com,d.com,e.com,f.com##.ad'],
        ['3 domains', { secondaryCapacity: 2 }, 'a,b,c##.ad'],
        ['10 domains', { secondaryCapacity: 9 }, createCosmeticRule(10)],
        ['4 modifiers', { itemCapacity: 3 }, createNetworkRule(4)],
    ])('rejects %s over the capacity with a generic error', (_, capacity, source) => {
        const parser = new RuleParserPipeline({ ...capacity, grow: false });

        expect(() => parser.parse(source)).toThrow(DATA_OVERFLOW);
        expect(() => parser.parse(source)).not.toThrow(CapacityOverflowError);
    });
});

describe('domain hard cap', () => {
    // Short names keep the token count far below the token hard cap.
    const source = `${repeat(MAX_DOMAIN_CAPACITY + 1, (index) => {
        const suffix = Math.floor(index / 26);
        return `${String.fromCharCode(97 + (index % 26))}${suffix || ''}`;
    })}##.ad`;

    test('is reported as a typed error, and the next rule still parses', () => {
        const parser = new RuleParserPipeline({
            tokenCapacity: MAX_TOKEN_CAPACITY,
            secondaryCapacity: MAX_DOMAIN_CAPACITY,
        });

        expect(() => parser.parse(source)).toThrow(CapacityOverflowError);
        expect(() => parser.parse(source)).toThrow(expect.objectContaining({ region: 'domains' }));
        expect(parser.parse(SMALL_RULE)).toEqual(new RuleParserPipeline().parse(SMALL_RULE));
    });
});

describe('reset()', () => {
    test.each<[string, number, number]>([
        ['before the first rule', 0, 1],
        ['after buffer growth', 200, 1],
        ['twice after buffer growth', 200, 2],
    ])('allows the next rule to parse when called %s', (_, domainCount, resetCount) => {
        const parser = new RuleParserPipeline();
        if (domainCount > 0) {
            expect(readItems(parser.parse(createCosmeticRule(domainCount)))).toHaveLength(domainCount);
        }

        for (let index = 0; index < resetCount; index += 1) {
            parser.reset();
        }
        const rule = parser.parse(SMALL_RULE);

        expect(rule.type).toBe(CosmeticRuleType.ElementHidingRule);
        expect(readItems(rule)).toEqual(['example.com']);
    });
});
