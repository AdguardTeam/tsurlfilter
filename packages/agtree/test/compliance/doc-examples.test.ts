import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import { Platform } from '../../src/compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { CosmeticRuleType, NetworkRuleType } from '../../src/nodes';
import { modifierValidator } from '../../src/validator';
import { DialectConfiguration } from '../cases/_schema';
import fixtureJson from '../fixtures/doc-examples.json';
import { generateRule, parseAst } from '../helpers/parse';

const PLATFORM = {
    adg: Platform.AdgAny,
    ubo: Platform.UboAny,
    abp: Platform.AbpAny,
} as const;

const CONFIGURATION = {
    adg: DialectConfiguration.AdGuard,
    ubo: DialectConfiguration.Ubo,
    abp: DialectConfiguration.Abp,
} as const;

const exampleSchema = z.object({
    id: z.string().regex(/^[A-Z]+:[0-9a-f]{10}$/),
    source: z.enum(['KB', 'UBO', 'PCF', 'RES', 'SCR', 'TSCR', 'RED', 'SCT', 'ABP', 'ABPS', 'ABPO']),
    anchor: z.string().min(1),
    text: z.string().min(1),
    role: z.enum(['rule', 'template', 'non-rule', 'invalid-syntax', 'invalid-semantic', 'doc-error']),
    expect: z.object({
        parse: z.enum(['ok', 'error']),
        type: z.string().min(1).optional(),
        roundTrip: z.enum(['exact', 'whitespace', 'normalized', 'none']).optional(),
        roundTripOutput: z.string().optional(),
        validator: z.enum(['ok', 'error']).optional(),
    }).strict(),
    review: z.literal('reviewed'),
    reason: z.string().min(1),
    known: z.literal('AG-63802').optional(),
    manual: z.literal(true).optional(),
}).strict();

const fixture = z.object({
    format: z.literal('agtree-doc-examples/1'),
    sources: z.record(z.string(), z.object({
        url: z.string().url(),
        revision: z.string().min(1),
        dialect: z.enum(['adg', 'ubo', 'abp']),
        licence: z.string().min(1),
    }).strict()),
    examples: z.array(exampleSchema),
}).strict().parse(fixtureJson);

/**
 * Checks the source-product validator verdict for a parsed network rule.
 *
 * @param text Documentation example text.
 * @param dialect Source dialect.
 * @param expected Expected validator verdict.
 */
function expectValidator(text: string, dialect: 'adg' | 'ubo' | 'abp', expected: 'ok' | 'error'): void {
    const ast = parseAst(text, {}, CONFIGURATION[dialect]);
    let invalid: string[] = [];
    if (ast.type === NetworkRuleType.NetworkRule) {
        invalid = (ast.modifiers?.children ?? []).filter((modifier) => (
            !modifierValidator.validate([PLATFORM[dialect]], modifier, ast.exception).valid
        )).map((modifier) => modifier.name.value);
    } else if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
        invalid = ast.body.children.map((call) => call.children[0]?.value ?? '').filter((name) => (
            name && scriptletsCompatibilityTable.query(name, PLATFORM[dialect]) === null
        ));
    } else {
        throw new Error(`Validator expectation is not supported for ${ast.type}`);
    }
    if (expected === 'ok') {
        expect(invalid, text).toEqual([]);
    } else {
        expect(invalid.length, text).toBeGreaterThan(0);
    }
}

describe('documentation examples', () => {
    it('has unique, fully reviewed rows and counts every role', () => {
        expect(new Set(fixture.examples.map((example) => example.id)).size).toBe(fixture.examples.length);
        expect(fixture.examples.every((example) => example.review === 'reviewed')).toBe(true);
        expect(Object.keys(fixture.sources).sort()).toEqual([
            'ABP', 'ABPO', 'ABPS', 'KB', 'PCF', 'RED', 'RES', 'SCR', 'SCT', 'TSCR', 'UBO',
        ]);
        const roles = new Set(fixture.examples.map((example) => example.role));
        expect(roles).toEqual(new Set([
            'rule', 'template', 'non-rule', 'invalid-syntax', 'invalid-semantic', 'doc-error',
        ]));
    });

    it.each([
        'KB:3c63424744',
        'KB:60899d3b21',
        'KB:ffa75845ca',
    ])('treats %s as a complete CSS injection rule', (id) => {
        const example = fixture.examples.find((candidate) => candidate.id === id);
        expect(example).toMatchObject({
            role: 'rule',
            expect: { parse: 'ok', type: 'CssInjectionRule' },
        });
    });

    it('does not assign NetworkRule to KB selector bodies', () => {
        const selectorBodies = fixture.examples.filter((example) => (
            example.source === 'KB'
            && /^(?:extended-css-|remove-pseudos|html-filtering)/.test(example.anchor)
        ));
        expect(selectorBodies.filter((example) => (
            example.role === 'rule' && example.expect.type === 'NetworkRule'
        ))).toEqual([]);
    });

    it('recovers the real trusted-cookie domain example after the reviewed desync', () => {
        const texts = fixture.examples.filter((example) => example.source === 'TSCR').map((example) => example.text);
        const cookieDomain = "example.org#%#//scriptlet('trusted-set-cookie', 'cmpconsent', 'decline', '', 'none',"
            + " 'example.org')";
        expect(texts).toContain(cookieDomain);
        expect(texts).not.toContain('1. Set cookie with domain');
        expect(texts).not.toContain('* * *');
    });

    it('excludes unapproved third-party non-rule samples', () => {
        const excluded = [
            'ABP:76df256924',
            'ABPO:0e7eb6648c',
            'ABPO:10ebb7dfde',
            'ABPO:5a5e7ca6c5',
            'ABPO:60ba4b2daa',
            'ABPO:c2b7df6201',
            'ABPO:f923c2b277',
            'RES:2bc2962f9b',
            'RES:92ce2849de',
            'RES:956dff70a6',
        ];
        expect(fixture.examples.filter((example) => excluded.includes(example.id))).toEqual([]);
    });

    it('suppresses only validator checks for arbitrary ABPS race snippet names', () => {
        const examples = fixture.examples.filter((example) => [
            'ABPS:cee26bb388',
            'ABPS:d02fb88b41',
        ].includes(example.id));
        expect(examples).toHaveLength(2);
        for (const example of examples) {
            expect(example.expect.validator).toBeUndefined();
            expect(example.expect.roundTrip).toBe('exact');
            expect(example.known).toBe('AG-63802');
        }
    });

    for (const example of fixture.examples) {
        if (!['rule', 'invalid-syntax', 'invalid-semantic'].includes(example.role)) {
            continue;
        }
        const title = `[${example.id}] ${example.source}#${example.anchor} ${JSON.stringify(example.text)}`;
        const callback = (): void => {
            const source = fixture.sources[example.source];
            if (example.role === 'invalid-syntax') {
                expect(() => parseAst(example.text, {}, CONFIGURATION[source.dialect]), example.text).toThrow();
                return;
            }
            const ast = parseAst(example.text, {}, CONFIGURATION[source.dialect]);
            expect(ast.type, example.text).toBe(example.expect.type);
            if (example.expect.roundTrip === 'exact') {
                expect(generateRule(ast), example.text).toBe(example.text);
            } else if (example.expect.roundTrip === 'whitespace' || example.expect.roundTrip === 'normalized') {
                expect(generateRule(ast), example.text).toBe(example.expect.roundTripOutput);
            }
            if (example.expect.validator) {
                expectValidator(example.text, source.dialect, example.expect.validator);
            }
            if (example.role === 'invalid-semantic') {
                expect(example.expect.validator, example.text).toBe('error');
            }
        };
        if (example.known) {
            it.fails(`${title} — remove \`known\` if this passes`, callback);
        } else {
            it(title, callback);
        }
    }
});
