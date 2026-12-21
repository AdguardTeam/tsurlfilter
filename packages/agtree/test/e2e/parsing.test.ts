import { describe, expect, it } from 'vitest';

import {
    compileFilterList,
    generateList,
    parseAst,
    parseInsideScan,
    parseList,
} from '../helpers/parse';

describe('end-to-end parsing', () => {
    it('generates a filter list from parsed rules', () => {
        const source = '! comment\n||example.com^';
        const list = parseList(source, { locations: true });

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
