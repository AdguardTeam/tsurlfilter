/**
 * @file Compares the end of an AdGuard modifier list and the cosmetic separator with
 * the known ones. The rules are built from parts that contain classes, flags, slashes
 * and separators, so the expected positions are known.
 */

import { describe, expect, test } from 'vitest';

import { CosmeticRuleSeparatorUtils } from '../../../src/utils/cosmetic-rule-separator';

const { raw } = String;

/**
 * Values of modifiers by name.
 */
const VALUES: Readonly<Record<string, readonly string[]>> = {
    path: [
        '/p', '/p/', '/a[b]', '/[a]/', raw`/a\]b`, raw`/\[a\]/`, '/a[0-9]/', '/a[0-9]/i', raw`/[a-z]+\/x/`, '/a|b/',
        raw`/^\/$/`, '/a]b/', '/a/b[c]/d', 'x[1][2]', '/a[/]b/', '/a##b/', '/a[##]b/', '/a b', '/?a=/b',
    ],
    '~path': ['/p', '/a[0-9]/'],
    url: ['/[a]/', '||a.com/p', 'http://a.com/b[c]/', '|http://a.b/c/', raw`/a[0-9]\/b/`],
    domain: [
        'a.com', 'a.com|b.com', '/a[b]/', '/a]b/', '/a[b]/i', 'a.com|/[ab]+/', '~a.com', '[::1]', '/a##b/', '/a]b##c/',
        'a.com|~/[/]b/', '/[a]/|/[b]/',
    ],
    app: ['com.a', 'com.a|com.b', '/a[b]/', '/a]b/', '/a/', '/p', '/p/x'],
    header: ['x:/a]b/'],
    replace: ['/a/x]y/'],
    urlskip: ['?u /a]b/ +https'],
};

const DOMAINS = [
    '', 'a.com', 'a.com,b.com', '~a.com', '/x/', '/a[b]/', '/a[b]/i', '/a,b/', '~/a[/]b/', '[::1]', 'a.com,[::1]',
    'a.com,/a[b]+/', '/a##b/', raw`/ex\.(a|b)/`, '/a[##]b/', '/[a]##b/', '/a]b/', '/[a][b]/', '/a{1,2}/', 'a.com/p',
    '1.2.3.4', '~[::1]',
];

const SEPARATORS = ['##', '#%#', '$$', '#@#'];

const BODIES = [
    '.x', 'a[b="c"]', 'a[href="/x/"]', 'a[b="/c]"]', 'a[b="##"]', "x[0].split(/,/); $$('y')",
    "s.replace(/[a]/g, b[1]); '##'", "a.split('/')[0]; c='##'", "f(a[1], /]/ , '##')", '.x:contains(/a]b/i, "##")',
    'a[b="/,"] > c[d="/i##"]',
];

/**
 * A modifier as a pair of its name and its text.
 */
type Modifier = readonly [name: string, text: string];

const MODIFIERS = Object.entries(VALUES)
    .flatMap(([name, values]) => values.map((value): Modifier => [name, `${name}=${value}`]));

/**
 * Builds rules from every combination of the parts and finds the ones that are read
 * in another way.
 *
 * @param lists Texts of the modifier lists.
 * @param step Only every nth combination is checked.
 *
 * @returns Number of the checked rules, and the wrong ones.
 */
const findWrongRules = (lists: readonly string[], step: number): { count: number; wrong: string[] } => {
    const wrong: string[] = [];
    let count = 0;
    let index = 0;

    for (const list of lists) {
        for (const domains of DOMAINS) {
            for (const body of BODIES) {
                index += 1;
                if (index % step !== 0) {
                    continue;
                }

                count += 1;
                const separator = SEPARATORS[count % SEPARATORS.length];
                const listEnd = `[$${list}`.length;
                const start = listEnd + 1 + domains.length;
                const rule = `[$${list}]${domains}${separator}${body}`;
                const found = CosmeticRuleSeparatorUtils.find(rule);

                if (CosmeticRuleSeparatorUtils.findModifierListEnd(rule) !== listEnd
                    || found?.start !== start
                    || found.separator !== separator) {
                    wrong.push(rule);
                }
            }
        }
    }

    return { count, wrong };
};

describe('end of a modifier list', () => {
    test('is found for one modifier', () => {
        const { count, wrong } = findWrongRules(MODIFIERS.map(([, text]) => text), 1);

        expect(wrong).toEqual([]);
        expect(count).toBe(MODIFIERS.length * DOMAINS.length * BODIES.length);
    });

    test('is found for two modifiers', () => {
        const lists = MODIFIERS.flatMap(([firstName, first]) => MODIFIERS
            .filter(([name]) => name !== firstName)
            .map(([, second]) => `${first},${second}`));
        // A prime number, so that the sample contains every part
        const { count, wrong } = findWrongRules(lists, 13);

        expect(wrong).toEqual([]);
        expect(count).toBeGreaterThan(20_000);
    });
});
