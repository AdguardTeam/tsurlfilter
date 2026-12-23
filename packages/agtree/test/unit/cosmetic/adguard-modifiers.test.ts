import { describe, expect, it } from 'vitest';

import { CosmeticRuleType, NodeType, ValueKind } from '../../../src/nodes';
import { generateRule, parseAst } from '../../helpers/parse';

describe('AdGuard cosmetic modifier list', () => {
    it.each<[string, [name: string, value: string][], string, string]>([
        ['[$path=/page]example.com##.ads', [['path', '/page']], '##', '.ads'],
        ['  [$path=/page]example.com##.ads', [['path', '/page']], '##', '.ads'],
        ['[$domain=example.com]##.ads', [['domain', 'example.com']], '##', '.ads'],
        ['[$path=/page,domain=example.com]##.ads', [['path', '/page'], ['domain', 'example.com']], '##', '.ads'],
        [
            '[$domain=example.com,path=/[abc]/]##.selector',
            [['domain', 'example.com'], ['path', '/[abc]/']],
            '##',
            '.selector',
        ],
        ['[$path=/[/]/]##.ad', [['path', '/[/]/']], '##', '.ad'],
        ['[$path=/page]example.com,test.org##.ads', [['path', '/page']], '##', '.ads'],
        ['[$path=/page]example.com#@#.ads', [['path', '/page']], '#@#', '.ads'],
        ['[$path=/page]example.com#?#.ads', [['path', '/page']], '#?#', '.ads'],
        ['[$domain=/example[0-9]\\.(com|org)/]##.ad', [['domain', '/example[0-9]\\.(com|org)/']], '##', '.ad'],
        [
            '[$domain=/example\\d{1,}\\.(com|org)/]##.ad',
            [['domain', '/example\\d{1,}\\.(com|org)/']],
            '##',
            '.ad',
        ],
        [
            '[$domain=/example\\.(com|org)/,path=/page]##.ad',
            [['domain', '/example\\.(com|org)/'], ['path', '/page']],
            '##',
            '.ad',
        ],
        [
            '[$path=/^[a-z0-9]{5,}\\.(?=.*[a-z])(?=.*[0-9])[a-z0-9]{17,}\\.(cfd|sbs|shop)$/]##.ad',
            [['path', '/^[a-z0-9]{5,}\\.(?=.*[a-z])(?=.*[0-9])[a-z0-9]{17,}\\.(cfd|sbs|shop)$/']],
            '##',
            '.ad',
        ],
    ])('separates the modifiers of %s from the rule', (input, modifiers, separator, selector) => {
        const rule = parseAst(input);
        if (rule.type !== CosmeticRuleType.ElementHidingRule) {
            throw new Error(`Expected an element hiding rule, got ${rule.type}`);
        }

        expect(rule.modifiers?.children.map(({ name, value }) => [name.value, value?.value])).toEqual(modifiers);
        expect(rule.modifiers?.children.every(({ exception }) => exception === false)).toBe(true);
        expect(rule.separator.value).toBe(separator);
        expect(rule.body.selectorList).toMatchObject({ value: selector });
    });

    it('keeps a domain list value raw', () => {
        expect(parseAst('[$path=/page,domain=example.com]##.ads')).toMatchObject({
            modifiers: {
                children: [
                    { value: { type: NodeType.Value, value: '/page' } },
                    { value: { type: NodeType.Raw, value: 'example.com', kind: ValueKind.DomainList } },
                ],
            },
        });
    });

    it.each([
        ['[$path=/page example.com##.ads', 'Unclosed AdGuard modifier list: missing ]'],
        [
            '[$path=/page]##:matches-path(/other) .ads',
            'Cannot mix AdGuard modifier list [$...] with uBO pseudo-class modifiers',
        ],
        [
            '[$domain=example.com]##.ads:style(display: none)',
            'Cannot mix AdGuard modifier list [$...] with uBO pseudo-class modifiers',
        ],
    ])('rejects %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(message);
    });

    it.each([
        '[$path=/page]example.com#@$#abort-on-property-read foo',
        '[$domain=example.com]example.org##+js(foo)',
        '[$path=/x]example.com##+js(aopr, a)',
        '[$path=/x]example.com##^div',
        '[$path=/x,domain=a.com]example.com##^responseheader(foo)',
        'example.com##div:style(color: red)',
        '[$path=/a]b/]example.com##.x',
    ])('generates %s unchanged from its parsed body', (input) => {
        expect(generateRule(parseAst(input, { bodies: { html: true } }))).toBe(input);
    });
});
