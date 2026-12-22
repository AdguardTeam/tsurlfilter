import { describe, expect, it } from 'vitest';

import { type Case, ComplianceLayer, DialectConfiguration } from '../../cases/_schema';
import {
    caseConfigurations,
    caseTitle,
    type ComplianceTestApi,
    expectationFor,
    registerComplianceTest,
} from '../../helpers/compliance';
import { KnownIssue } from '../../known-issues';

const testCase = {
    id: 'cos-scriptlet-ubo-001',
    input: 'example.com##+js(set-constant, a, 1)',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        domains: ['example.com'],
        args: ['set-constant', 'a', '1'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(set-constant, a, 1)',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
    refs: [KnownIssue.LibraryDefect],
} satisfies Case;

describe('compliance runner support', () => {
    it('uses the documented title and regression marker', () => {
        expect(caseTitle(testCase, DialectConfiguration.Default)).toBe(
            '[cos-scriptlet-ubo-001] default "example.com##+js(set-constant, a, 1)" [regression]',
        );
    });

    it('derives all seven dialect configurations', () => {
        expect(caseConfigurations()).toEqual([
            'default',
            'adguard',
            'ubo',
            'abp',
            'adguard+ubo',
            'adguard+abp',
            'ubo+abp',
        ]);
    });

    it('uses the base expectation unless a dialect differs', () => {
        expect(expectationFor(testCase, DialectConfiguration.Ubo).facts).toEqual(testCase.facts);
        expect(expectationFor(testCase, DialectConfiguration.AdGuard)).toMatchObject({
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        });
        expect(expectationFor(testCase, DialectConfiguration.AdGuard).roundTrip).toBe('whitespace');
        expect(expectationFor(testCase, DialectConfiguration.AdGuard).roundTripOutput).toBe(
            testCase.roundTripOutput,
        );
    });

    it('resolves a facts override without retaining the base error', () => {
        const { facts, ...baseWithoutFacts } = testCase;
        const baseErrorCase = {
            ...baseWithoutFacts,
            error: { code: 'UnexpectedText', at: '+js' },
            dialects: {
                adguard: { facts },
            },
        } satisfies Case;

        const resolved = expectationFor(baseErrorCase, DialectConfiguration.AdGuard);
        expect(resolved.facts).toEqual(facts);
        expect(resolved.error).toBeUndefined();
    });

    it('resolves an error override without retaining the base facts', () => {
        const resolved = expectationFor(testCase, DialectConfiguration.AdGuard);

        expect(resolved.error).toEqual({ code: 'DialectNotAccepted', at: '+js' });
        expect(resolved.facts).toBeUndefined();
    });

    it('emits it.fails with a remove-known diagnostic for known cases', () => {
        let registered = '';
        const testApi = (() => {
            throw new Error('ordinary registration must not be used');
        }) as unknown as ComplianceTestApi;
        testApi.fails = (title) => {
            registered = title;
        };

        registerComplianceTest({
            testCase,
            layer: ComplianceLayer.Dialects,
            configuration: DialectConfiguration.AdGuard,
            run: () => {},
        }, testApi);

        expect(registered).toContain('remove `known`');
    });

    it('adds case context to a broken expectation', () => {
        let callback = (): void => {};
        const testApi = ((_title, run) => {
            callback = run;
        }) as ComplianceTestApi;
        testApi.fails = () => {
            throw new Error('not expected');
        };

        registerComplianceTest({
            testCase,
            layer: ComplianceLayer.Ast,
            configuration: DialectConfiguration.Default,
            run: (context) => {
                context.actual = { type: 'RawRule' };
                throw new Error('synthetic mismatch');
            },
        }, testApi);

        expect(callback).toThrow(/cos-scriptlet-ubo-001[\s\S]*layer: ast[\s\S]*RawRule[\s\S]*synthetic mismatch/);
        expect(callback).toThrow(/pnpm vitest run test\/compliance -t cos-scriptlet-ubo-001/);
    });
});
