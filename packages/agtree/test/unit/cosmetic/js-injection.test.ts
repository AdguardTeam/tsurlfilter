import { describe, expect, it } from 'vitest';

import { CosmeticRuleType, NodeType, ValueKind } from '../../../src/nodes';
import { listSourceRanges, parseAst } from '../../helpers/parse';

describe('JavaScript injection rule', () => {
    it.each([
        ['example.com#%#let a = 2;', '#%#', 'let a = 2;'],
        ['example.com#@%#let a = 2;', '#@%#', 'let a = 2;'],
        [
            "example.com#%#AG_onLoad(function() { alert('hi'); });",
            '#%#',
            "AG_onLoad(function() { alert('hi'); });",
        ],
        ['#%#let x = 1;', '#%#', 'let x = 1;'],
        ['example.com,example.org#%#let x = 1;', '#%#', 'let x = 1;'],
        ['example.com#%# let a = 2;', '#%#', 'let a = 2;'],
        ['example.com#%#var x = 1;', '#%#', 'var x = 1;'],
        ['[$domain=example.com]example.org#%#let x = 1;', '#%#', 'let x = 1;'],
        ['example.com#%#alert(1)', '#%#', 'alert(1)'],
    ])('splits %s at the separator', (input, separator, body) => {
        expect(parseAst(input)).toMatchObject({
            type: CosmeticRuleType.JsInjectionRule,
            separator: { value: separator },
            body: { type: NodeType.Raw, value: body, kind: ValueKind.JavaScript },
        });
    });

    it('keeps the AdGuard modifier list', () => {
        expect(parseAst('[$domain=example.com]example.org#%#let x = 1;')).toMatchObject({
            modifiers: { children: [{ name: { value: 'domain' }, value: { value: 'example.com' } }] },
        });
    });

    it('locates the parts of a rule', () => {
        const input = 'example.com#%#let a = 2;';

        expect(listSourceRanges(input, parseAst(input, { locations: true }))).toEqual([
            ['JsInjectionRule', 'example.com#%#let a = 2;', 0, 24],
            ['DomainList', 'example.com', 0, 11],
            ['Domain', 'example.com', 0, 11],
            ['Value', '#%#', 11, 14],
            ['Raw', 'let a = 2;', 14, 24],
        ]);
    });
});
