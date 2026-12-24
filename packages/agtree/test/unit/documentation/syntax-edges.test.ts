import { describe, expect, it } from 'vitest';

import { FilterListConverter } from '../../../src/converter/filter-list';
import { RawFilterListConverter } from '../../../src/converter/raw-filter-list';
import {
    CommentRuleType,
    CosmeticRuleType,
    NodeType,
    type Parameter,
    ValueKind,
} from '../../../src/nodes';
import { fromAst } from '../../cases/_facts';
import {
    generateList,
    generateRule,
    parseAst,
    parseList,
} from '../../helpers/parse';

/**
 * Parses a uBO scriptlet body as a complete generic rule.
 *
 * @param fragment Scriptlet body fragment.
 *
 * @returns Parsed scriptlet parameters.
 */
function uboParameters(fragment: string): (Parameter | null)[] {
    const ast = parseAst(`##${fragment}`);
    if (ast.type !== CosmeticRuleType.ScriptletInjectionRule) {
        throw new Error(`Expected a scriptlet rule, received ${ast.type}`);
    }
    return ast.body.children[0].children;
}

describe('special syntax edges', () => {
    it('keeps single-quoted empty uBO arguments', () => {
        expect(uboParameters("+js(set, a, '')")[2]).toMatchObject({ value: '', quoteType: 'single' });
    });

    it('keeps double-quoted empty uBO arguments', () => {
        expect(uboParameters('+js(set, a, "")')[2]).toMatchObject({ value: '', quoteType: 'double' });
    });

    it.fails('[library-defect] represents an unquoted empty uBO argument — remove `known` if this passes', () => {
        expect(uboParameters('+js(set, a, )')[2]).toMatchObject({ value: '', quoteType: 'none' });
    });

    it.each<[body: string, values: string[], quoteType: string]>([
        // The argument is quoted if its last character is the closing quote
        [String.raw`'a\'b', c`, ["a'b", 'c'], 'single'],
        [String.raw`"a\"b", c`, ['a"b', 'c'], 'double'],
        ['`a\\`b`, c', ['a`b', 'c'], 'backtick'],
        [String.raw`'a\\', c`, [String.raw`a\\`, 'c'], 'single'],
        [String.raw`'a\\\'b', c`, [String.raw`a\\'b`, 'c'], 'single'],
        // Otherwise the quotes are characters of the argument
        [String.raw`'a\\'b', c`, [String.raw`'a\\'b'`, 'c'], 'none'],
        ['\'a\'b\', c', ["'a'b'", 'c'], 'none'],
        [String.raw`'a\', c`, [String.raw`'a\'`, 'c'], 'none'],
        ["', c", ["'", 'c'], 'none'],
        ['a\\ , c', ['a\\', 'c'], 'none'],
        ["'a, c", ["'a", 'c'], 'none'],
        ['"a, "c"', ['"a', 'c'], 'none'],
    ])('reads the quotes of the arguments %s as uBlock Origin', (body, values, quoteType) => {
        const [, ...parameters] = uboParameters(`+js(a, ${body})`);

        expect(parameters.map((parameter) => parameter?.value)).toEqual(values);
        expect(parameters[0]?.quoteType).toBe(quoteType);
    });

    it.each(['b', "'b'", "'b", "'b'c"])('keeps the empty argument after %s and a comma', (argument) => {
        expect(uboParameters(`+js(a, ${argument},)`)).toEqual([expect.anything(), expect.anything(), null]);
    });

    it('keeps a trailing selector comma in raw body mode', () => {
        const ast = parseAst('example.com##.x,');
        if (ast.type !== CosmeticRuleType.ElementHidingRule) {
            throw new Error(`Expected an element-hiding rule, received ${ast.type}`);
        }
        expect(ast.body.selectorList).toMatchObject({ type: NodeType.Raw, value: '.x,' });
    });

    it.fails('[library-defect] rejects a trailing selector comma in parsed body mode — remove `known` if fixed', () => {
        const input = 'example.com##.x,';
        expect(() => parseAst(input, { bodies: { selectors: true } })).toThrowSyntaxError(input, {
            code: 'AdblockSyntaxError',
            at: ',',
        });
    });

    it('reads the remove pseudo-property', () => {
        const ast = parseAst('example.com#$#body { remove: true; debug: true; }');
        if (ast.type !== CosmeticRuleType.CssInjectionRule) {
            throw new Error(`Expected a CSS-injection rule, received ${ast.type}`);
        }
        expect(ast.body.remove).toBe(true);
    });

    it('retains raw declarations next to remove', () => {
        const ast = parseAst('example.com#$#body { remove: true; debug: true; }');
        if (ast.type !== CosmeticRuleType.CssInjectionRule) {
            throw new Error(`Expected a CSS-injection rule, received ${ast.type}`);
        }
        expect(ast.body.declarationList).toMatchObject({
            type: NodeType.Raw,
            value: 'remove: true; debug: true;',
            kind: ValueKind.CssDeclaration,
        });
    });

    it('retains debug next to remove during generation', () => {
        const input = 'example.com#$#body { remove: true; debug: true; }';
        expect(generateRule(parseAst(input))).toBe(input);
    });

    it('gives && higher precedence than || in preprocessor conditions', () => {
        const input = '!#if a || b && c';
        const ast = parseAst(input);
        if (ast.type !== CommentRuleType.PreProcessorCommentRule) {
            throw new Error(`Expected a preprocessor rule, received ${ast.type}`);
        }
        expect(ast.params).toMatchObject({
            type: NodeType.Operator,
            operator: '||',
            right: { type: NodeType.Operator, operator: '&&' },
        });
        expect(generateRule(ast)).toBe(input);
    });

    it('does not continue a rule after a trailing backslash', () => {
        const list = parseList('a \\\n  b');
        expect(list.children).toHaveLength(2);
        expect(fromAst(list.children[0]).pattern).toBe('a \\');
        expect(fromAst(list.children[1]).pattern).toBe('b');
    });

    it('trims a trailing carriage return in the rule API', () => {
        expect(fromAst(parseAst('||example.com^\r')).pattern).toBe('||example.com^');
    });

    it('removes a trailing carriage return during generation', () => {
        expect(generateRule(parseAst('||example.com^\r'))).toBe('||example.com^');
    });

    it('treats a final carriage return as a line terminator', () => {
        const list = parseList('||example.com^\r');
        expect(list.children).toHaveLength(1);
        expect(fromAst(list.children[0]).pattern).toBe('||example.com^');
    });

    it('keeps form feed inside one list rule', () => {
        expect(parseList('a.com##+js(nowoif)\fb.com##+js(nowoif)').children).toHaveLength(1);
    });

    it('keeps form feed inside one AST conversion', () => {
        const input = 'a.com##+js(nowoif)\fb.com##+js(nowoif)';
        const converted = FilterListConverter.convertToAdg(parseList(input));
        expect(converted.result.children).toHaveLength(1);
        expect(generateList(converted.result).split('\n')).toHaveLength(1);
    });

    it.fails('[library-defect] reports or converts a form-feed rule without mangling — remove `known` if fixed', () => {
        const input = 'a.com##+js(nowoif)\fb.com##+js(nowoif)';
        const result = RawFilterListConverter.convertToAdg(input);
        if (result.errors.length > 0) {
            expect(result.converted).toBe(input);
        } else {
            expect(result.converted).not.toContain('nowoif)\fb.com');
            expect(result.converted.split('\n')).toHaveLength(1);
        }
    });
});
