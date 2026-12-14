import { describe, expect, it } from 'vitest';

import {
    compileFilterList,
    generateList,
    parseAst,
    parseInsideScan,
    parseList,
} from '../helpers/parse';

describe('end-to-end parsing', () => {
    it.fails('[AG-63806] list generation is byte-equal with raws — remove `known` if this passes', () => {
        const source = '! comment\r\n||example.com^\r\n';
        const list = parseList(source, { raws: true, locations: true });

        expect(list.children.every((rule) => 'raws' in rule)).toBe(true);
        expect(generateList(list)).toBe(source);
    });

    it('compiles rules in a scanner loop', () => {
        expect(compileFilterList('||example.com^\nexample.org##.ad\n! comment')).toEqual([
            '||example.com^',
            '.ad',
            '! comment',
        ]);
    });

    it('supports one-shot parsing from a scanner callback', () => {
        const result = parseInsideScan('||example.com^\nexample.org##.ad', 'example.net##+js(set-constant, a, 1)');

        expect(result.compiled).toEqual(['||example.com^', '.ad']);
        expect(result.oneShot).toEqual([
            'ScriptletInjectionRule',
            'ScriptletInjectionRule',
        ]);
        expect(parseAst('||example.net^').type).toBe('NetworkRule');
    });
});
