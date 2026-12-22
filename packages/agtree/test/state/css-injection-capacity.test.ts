import { describe, expect, it } from 'vitest';

import type { ParserCapacity } from '../../src/ast-builder/capacity';
import {
    CosmeticRuleType,
    type CssInjectionRule,
    NodeType,
    ValueKind,
} from '../../src/nodes';
import { type CaseParseOptions, createAstParser, parseAstWithParser } from '../helpers/parse';

/**
 * Parses a CSS injection rule with a fresh parser.
 *
 * @param input Rule text.
 * @param options Parse options.
 * @param capacity Initial parser capacity.
 *
 * @returns Parsed rule.
 */
function parseRule(input: string, options: CaseParseOptions, capacity?: ParserCapacity): CssInjectionRule {
    const rule = parseAstWithParser(createAstParser(capacity), input, options);
    if (rule.type !== CosmeticRuleType.CssInjectionRule) {
        throw new Error(`Expected a CSS injection rule, got ${rule.type}`);
    }
    return rule;
}

describe('CSS injection capacity', () => {
    it('keeps the media query when selector data overlaps a small buffer', () => {
        // The builder must read the media query offsets before the selector
        // parser overwrites the shared buffer.
        const { body } = parseRule(
            'example.com#$#@media screen { .a.b.c.d.e.f { color: red; } }',
            { bodies: { selectors: true } },
            { itemCapacity: 4, secondaryCapacity: 1 },
        );

        expect(body.mediaQueryList?.value).toBe('screen');
        expect(body.selectorList.type).toBe('SelectorList');
    });

    it.each([
        ['a: 1', ['a']],
        ['a: 1; b: 2; c: 3', ['a', 'b', 'c']],
        [
            'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16',
            ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p'],
        ],
    ])('parses declarations within the capacity: %s', (declarations, properties) => {
        const { declarationList } = parseRule(
            `#$#body { ${declarations} }`,
            { bodies: { declarations: true } },
        ).body;

        expect(declarationList).toMatchObject({
            type: 'CssDeclarationList',
            children: properties.map((value) => ({ property: { value } })),
        });
    });

    it('keeps declarations over the capacity raw', () => {
        // The declaration parser reports overflow through the context status
        // after 16 declarations. The builder then falls back to raw text.
        const declarations = 'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17';

        expect(parseRule(`#$#body { ${declarations} }`, { bodies: { declarations: true } }).body.declarationList)
            .toEqual({ type: NodeType.Raw, value: declarations, kind: ValueKind.CssDeclaration });
    });
});

describe('AdGuard modifier list capacity', () => {
    it('rejects an extra modifier when growth is disabled', () => {
        const parser = createAstParser({ itemCapacity: 1, grow: false });

        expect(() => parseAstWithParser(parser, '[$a,b]example.com##.ad')).toThrow(/Too many modifiers/);
    });

    it('grows for an extra modifier by default', () => {
        expect(parseAstWithParser(createAstParser({ itemCapacity: 1 }), '[$a,b]example.com##.ad')).toMatchObject({
            modifiers: { children: [{ name: { value: 'a' } }, { name: { value: 'b' } }] },
        });
    });
});
