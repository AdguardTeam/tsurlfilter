/**
 * @file The result of a rule must not depend on the text next to it, or on the rules
 * that the parser read before. The token buffers are reused, so they can have tokens
 * of other rules after the end of the current one.
 */

import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { hasAdgModifierList } from '../../../src/structural/misc/modifier-list-end';
import { outlineRule } from '../../helpers/outline';
import { createTokenizedContext } from '../../helpers/tokenized-context';

const RULES = [
    '##.ad',
    'a.com##.ad',
    '/a##b/##.ad',
    '/a##b/,c.com##.ad',
    '[$path=/a]a.com##.ad',
    '[$path=/a]b##/]##.ad',
    '[$domain=/a]##/i]##.ad',
    '[$domain=/a]b.com##/]##.ad',
    '[$a',
    '[$a]',
    '/a/',
    '/a##b/',
    '/a$b,c/',
    '/a/$script',
    '||a^',
    '||a^$a',
    '||a^$a,b=c',
    '||a^$a=',
    '||a^$a=/b/',
    '||a^$a=/b/i',
    '||a^$a=/b,c/',
    '||a^$a=/b',
    '||a^$a=/[b',
    '||a^$a=/[,]/',
    '||a^$a=/[,]b/',
    '||a^$a=~',
    '||a^$a=b|',
    '||a^$a=b|~/c,d/',
    '||a^$header=a',
    '||a^$header=a:',
    '||a^$header=a:/b,c/',
    "||a^$replace='a,b'",
    "||a^$replace='a",
    '||a^$replace=/a/b,c/i',
    '||a^$replace=/a,b',
    '||a^$urlskip=/a,b/ +https',
    '||a^$urlskip=/[ab/|x',
    '||a^$removeparam=/a##b/',
    '||a^$removeparam=/a##b/i',
    'a,b=/c$d=e$f=/',
    '##+js',
    '##+js(a',
    '##+js(a)',
    "##+js(a, 'b",
    '##+js(a, b):matches-path(/a',
    '##+js(a, b):matches-path(/a)',
    "#%#//scriptlet('a', 'b')",
    '#$#a b',
    '#$#a b;',
    '#$#a {',
    '#$#a { b: c }',
    '#$#a { b: c',
    '#$#a { remove',
    '#$#a { remove:',
    '#$#a { remove: true',
    '#$#a { remove: true }',
    '#$#a { remove: true !important }',
    '#$#@media (a) { b { c: d } }',
    '#$#@media (a) { b { c: d }',
    '#$#@a',
    '##a:style(b: c)',
    '##a:matches-path(/b)',
    '##a:matches-path(/b',
    '#@#^responseheader(a)',
    '~##.ad',
    'a.com,##.ad',
    'example.com',
    '127.0.0.1 example.com',
    '127.0.0.1 example.com # a',
];

const NEIGHBORS = [
    ',', '/', '~', ':', ']', '|', '#', '$', '\'', '{', ')', '=', ' ',
    ' ,', '/,', '/i,', '##.x', ' ##.x', '$a', ',b=/c/',
];

/**
 * Parses a part of a source.
 *
 * @param before Text before the rule.
 * @param rule Rule text.
 * @param after Text after the rule.
 *
 * @returns Outline of the rule, or `undefined` if the rule and the text next to it
 * have a common token.
 */
function outlinePart(before: string, rule: string, after: string): unknown {
    const ctx = createTokenizedContext(`${before}${rule}${after}`);
    const start = before.length;
    const end = start + rule.length;
    const startTi = start === 0 ? 0 : ctx.ends.indexOf(start) + 1;
    const endTi = ctx.ends.indexOf(end) + 1;
    if (endTi === 0 || (start > 0 && startTi === 0)) {
        return undefined;
    }

    // The pipeline is only the interface that `outlineRule()` needs
    const pipeline = new RuleParserPipeline();
    pipeline.parse = (_, options) => pipeline.parseRange(ctx, startTi, endTi, 0, options);
    return outlineRule(rule, { parseHostRules: true }, pipeline);
}

describe('independence of a rule', () => {
    it.each(RULES)('reads %s without the text next to it', (rule) => {
        const expected = outlineRule(rule, { parseHostRules: true });
        let count = 0;

        for (const text of NEIGHBORS) {
            for (const [before, after] of [['', text], [text, ''], [text, text]]) {
                const actual = outlinePart(before, rule, after);
                if (actual !== undefined) {
                    expect(actual).toEqual(expected);
                    count += 1;
                }
            }
        }
        expect(count).toBeGreaterThan(NEIGHBORS.length);
    });

    it.each(RULES)('reads %s in the same way after other rules', (rule) => {
        const expected = outlineRule(rule, { parseHostRules: true });
        const parser = new RuleParserPipeline();

        for (const previous of [...NEIGHBORS.map((text) => text.repeat(40)), ...RULES]) {
            outlineRule(previous, { parseHostRules: true }, parser);
            expect(outlineRule(rule, { parseHostRules: true }, parser)).toEqual(expected);
        }
    });

    it.each([
        // The first rules leave the end of a class, or an open class
        ['||a^$x=/[,]/abc/', '||a^$x=/[/,]bcd/'],
        ['||a^$x=/[],y=/a/b', '||a^$x=/a/,y=/[,/'],
        ['/[/##.ad', '/a[/,##b]/##.ad'],
        ['/[/##]/##.ad', '/[/##]/##.ad'],
    ])('reads the next rule after %s', (previous, rule) => {
        const parser = new RuleParserPipeline();

        outlineRule(previous, {}, parser);
        expect(outlineRule(rule, {}, parser)).toEqual(outlineRule(rule));
    });

    it('needs both characters of the start of a modifier list in the range', () => {
        const ctx = createTokenizedContext('[$a]##.ad');

        expect(hasAdgModifierList(ctx, 0, 2)).toBe(true);
        expect(hasAdgModifierList(ctx, 0, 1)).toBe(false);
        expect(hasAdgModifierList(ctx, 1, 2)).toBe(false);
    });
});
