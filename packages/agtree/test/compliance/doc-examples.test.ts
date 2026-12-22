import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import {
    DocDialect,
    ExampleCheck,
    ExampleRole,
    ParseVerdict,
    ReviewState,
    RoundTripMode,
    ValidatorVerdict,
} from '../../scripts/doc-example-types';
import { Platform } from '../../src/compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { type AnyRule, CosmeticRuleType, NetworkRuleType } from '../../src/nodes';
import { modifierValidator } from '../../src/validator';
import { DialectConfiguration } from '../cases/_schema';
import fixtureJson from '../fixtures/doc-examples.json';
import { generateRule, parseAst } from '../helpers/parse';
import { KnownIssue } from '../known-issues';

const PLATFORM = {
    [DocDialect.AdGuard]: Platform.AdgAny,
    [DocDialect.Ubo]: Platform.UboAny,
    [DocDialect.Abp]: Platform.AbpAny,
} as const;

const CONFIGURATION = {
    [DocDialect.AdGuard]: DialectConfiguration.AdGuard,
    [DocDialect.Ubo]: DialectConfiguration.Ubo,
    [DocDialect.Abp]: DialectConfiguration.Abp,
} as const;

const exampleSchema = z.object({
    id: z.string().regex(/^[A-Z]+:[0-9a-f]{10}$/),
    source: z.enum(['KB', 'UBO', 'PCF', 'RES', 'SCR', 'TSCR', 'RED', 'SCT', 'ABP', 'ABPS', 'ABPO']),
    anchor: z.string().min(1),
    text: z.string().min(1),
    role: z.nativeEnum(ExampleRole),
    expect: z.object({
        parse: z.nativeEnum(ParseVerdict),
        type: z.string().min(1).optional(),
        roundTrip: z.nativeEnum(RoundTripMode).optional(),
        roundTripOutput: z.string().optional(),
        validator: z.nativeEnum(ValidatorVerdict).optional(),
    }).strict(),
    review: z.nativeEnum(ReviewState),
    reason: z.string().min(1),
    known: z.record(z.nativeEnum(ExampleCheck), z.literal(KnownIssue.LibraryDefect)).optional(),
    manual: z.literal(true).optional(),
}).strict();

const fixture = z.object({
    format: z.literal('agtree-doc-examples/1'),
    sources: z.record(z.string(), z.object({
        url: z.string().url(),
        revision: z.string().min(1),
        dialect: z.nativeEnum(DocDialect),
        licence: z.string().min(1),
    }).strict()),
    examples: z.array(exampleSchema),
}).strict().parse(fixtureJson);

/**
 * Example stored in the fixture.
 */
type FixtureExample = z.infer<typeof exampleSchema>;

/**
 * Checks the source-product validator verdict for a parsed rule.
 *
 * @param ast Parsed rule.
 * @param dialect Source dialect.
 * @param expected Expected validator verdict.
 */
function expectValidator(ast: AnyRule, dialect: DocDialect, expected: ValidatorVerdict): void {
    let invalid: string[] = [];
    const warnings: string[] = [];
    if (ast.type === NetworkRuleType.NetworkRule) {
        for (const modifier of ast.modifiers?.children ?? []) {
            const result = modifierValidator.validate([PLATFORM[dialect]], modifier, ast.exception);
            if (!result.valid) {
                invalid.push(modifier.name.value);
            }
            if (result.warn) {
                warnings.push(result.warn);
            }
        }
    } else if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
        invalid = ast.body.children.map((call) => call.children[0]?.value ?? '').filter((name) => (
            name && scriptletsCompatibilityTable.query(name, PLATFORM[dialect]) === null
        ));
    } else {
        throw new Error(`Validator expectation is not supported for ${ast.type}`);
    }
    if (expected === ValidatorVerdict.Error) {
        expect(invalid).not.toEqual([]);
        return;
    }
    expect(invalid).toEqual([]);
    if (expected === ValidatorVerdict.Warning) {
        expect(warnings).not.toEqual([]);
    } else {
        expect(warnings).toEqual([]);
    }
}

/**
 * Builds one callback for every check that applies to an example.
 *
 * @param example Documentation example.
 *
 * @returns Callbacks by check.
 */
function checksFor(example: FixtureExample): Partial<Record<ExampleCheck, () => void>> {
    const { text, expect: expected } = example;
    const { dialect } = fixture.sources[example.source];
    const parse = (): AnyRule => parseAst(text, {}, CONFIGURATION[dialect]);
    if (expected.parse === ParseVerdict.Error) {
        return { [ExampleCheck.Parse]: () => expect(parse).toThrow() };
    }
    const checks: Partial<Record<ExampleCheck, () => void>> = {
        [ExampleCheck.Parse]: () => expect(parse).not.toThrow(),
        [ExampleCheck.Type]: () => expect(parse().type).toBe(expected.type),
    };
    if (expected.roundTrip && expected.roundTrip !== RoundTripMode.None) {
        const output = expected.roundTrip === RoundTripMode.Exact ? text : expected.roundTripOutput;
        checks[ExampleCheck.RoundTrip] = () => expect(generateRule(parse())).toBe(output);
    }
    const { validator } = expected;
    if (validator) {
        checks[ExampleCheck.Validator] = () => expectValidator(parse(), dialect, validator);
    }
    return checks;
}

describe('documentation examples', () => {
    it('has unique, fully reviewed rows and counts every role', () => {
        expect(new Set(fixture.examples.map((example) => example.id)).size).toBe(fixture.examples.length);
        expect(
            fixture.examples.filter((example) => example.review !== ReviewState.Reviewed).map((example) => example.id),
            'Review these examples and add them to scripts/doc-example-reviewed-roles.json',
        ).toEqual([]);
        expect(Object.keys(fixture.sources).sort()).toEqual([
            'ABP', 'ABPO', 'ABPS', 'KB', 'PCF', 'RED', 'RES', 'SCR', 'SCT', 'TSCR', 'UBO',
        ]);
        expect(new Set(fixture.examples.map((example) => example.role))).toEqual(new Set(Object.values(ExampleRole)));
    });

    it.each([
        'KB:3c63424744',
        'KB:60899d3b21',
        'KB:ffa75845ca',
    ])('treats %s as a complete CSS injection rule', (id) => {
        const example = fixture.examples.find((candidate) => candidate.id === id);
        expect(example).toMatchObject({
            role: ExampleRole.Rule,
            expect: { parse: ParseVerdict.Ok, type: 'CssInjectionRule' },
        });
    });

    it('does not assign NetworkRule to KB selector bodies', () => {
        const selectorBodies = fixture.examples.filter((example) => (
            example.source === 'KB'
            && /^(?:extended-css-|remove-pseudos|html-filtering)/.test(example.anchor)
        ));
        expect(selectorBodies.filter((example) => (
            example.role === ExampleRole.Rule && example.expect.type === 'NetworkRule'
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
            expect(example.expect.roundTrip).toBe(RoundTripMode.Exact);
            expect(example.known).toEqual({ [ExampleCheck.RoundTrip]: KnownIssue.LibraryDefect });
        }
    });

    it('expects a validator error for every semantically invalid rule', () => {
        const invalid = fixture.examples.filter((example) => example.role === ExampleRole.InvalidSemantic);
        expect(invalid.filter((example) => example.expect.validator !== ValidatorVerdict.Error)).toEqual([]);
    });

    it('marks only checks that exist', () => {
        for (const example of fixture.examples) {
            const checks = Object.keys(checksFor(example));
            expect(checks, example.id).toEqual(expect.arrayContaining(Object.keys(example.known ?? {})));
        }
    });

    for (const example of fixture.examples) {
        if (example.role === ExampleRole.Template || example.role === ExampleRole.NonRule) {
            continue;
        }
        const title = `[${example.id}] ${example.source}#${example.anchor} ${JSON.stringify(example.text)}`;
        const checks = checksFor(example);
        const known = (Object.keys(checks) as ExampleCheck[]).filter((check) => example.known?.[check]);
        it(title, () => {
            for (const [check, run] of Object.entries(checks)) {
                if (!known.includes(check as ExampleCheck)) {
                    run();
                }
            }
        });
        for (const check of known) {
            it.fails(`${title} ${check} — remove \`known\` if this passes`, checks[check]!);
        }
    }
});
