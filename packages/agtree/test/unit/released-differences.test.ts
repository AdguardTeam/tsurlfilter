import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import {
    type CommentRule,
    type ElementHidingRule,
    type NetworkRule,
    type PreProcessorCommentRule,
    type ScriptletInjectionRule,
    ValueKind,
} from '../../src/nodes';
import { SYNTAX_ABP, SYNTAX_ADG, SYNTAX_ALL } from '../../src/vocabulary/syntax-flags';

const parser = new RuleParserPipeline();

describe('parsing differences from released versions', () => {
    test('the Safari directive has AdGuard syntax', () => {
        const rule = parser.parse('!#safari_cb_affinity(all)') as CommentRule;

        expect(rule.syntax).toBe(SYNTAX_ADG);
    });

    test.fails('[v6-architecture] conditional and include directives have common syntax', () => {
        for (const source of ['!#if (adguard)', '!#else', '!#endif', '!#include a.txt']) {
            const rule = parser.parse(source) as CommentRule;

            expect(rule.syntax).toBe(SYNTAX_ALL);
        }
    });

    test('a snippet body with text after its block keeps the AdGuard modifier list', () => {
        const source = '[$path=/ads]#$#body { display: block; },domain=example.com';
        const rule = parser.parse(source) as ScriptletInjectionRule;

        expect(rule.type).toBe('ScriptletInjectionRule');
        expect(rule.syntax).toBe(SYNTAX_ABP);
        expect(rule.modifiers?.children).toHaveLength(1);
    });

    test.each([
        ['example.com#$#log a', false],
        ['example.com#$#log a;', true],
    ])('a scriptlet rule records its trailing semicolon: %s', (source, expected) => {
        const rule = parser.parse(source) as ScriptletInjectionRule;

        expect(rule.body.trailingSemicolon).toBe(expected);
    });

    test('text directly after a directive name is not a part of the name', () => {
        const rule = parser.parse('!#endif$third-party') as PreProcessorCommentRule;

        expect(rule.name.value).toBe('endif');
        expect(rule.params).toMatchObject({ type: 'Value', value: '$third-party' });
    });

    test('text after a media query block is an error', () => {
        expect(() => parser.parse('#$#@media (min-width: 1px) { .ad { color: red; } }$important')).toThrow(
            'Unexpected content after the declaration block',
        );
    });

    test('a uBlock Origin :matches-path() before the selector is a modifier', () => {
        const rule = parser.parse('example.com##:matches-path(/page) .ad') as ElementHidingRule;

        expect(rule.modifiers?.children.map((modifier) => modifier.name.value)).toEqual(['matches-path']);
    });

    test('a pattern without a closing slash has kind Pattern', () => {
        const rule = parser.parse('/api/events$xhr') as NetworkRule;

        expect(rule.pattern.kind).toBe(ValueKind.Pattern);
    });

    test('a regex pattern with an unescaped inner slash has kind Regex', () => {
        const rule = parser.parse(String.raw`/\/ads\/2025/\d{2}\.jpg$/$image`) as NetworkRule;

        expect(rule.pattern.kind).toBe(ValueKind.Regex);
    });
});
