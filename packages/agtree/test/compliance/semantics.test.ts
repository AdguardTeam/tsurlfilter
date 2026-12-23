import { describe, expect, it } from 'vitest';

import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { Platform } from '../../src/compatibility-tables/platform';
import { redirectsCompatibilityTable } from '../../src/compatibility-tables/redirects';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { RawRuleConverter } from '../../src/converter/raw-rule';
import { CosmeticRuleType, NetworkRuleType } from '../../src/nodes';
import { modifierValidator } from '../../src/validator';
import { allCases } from '../cases';
import {
    type Case,
    ConversionTarget,
    DialectConfiguration,
    type ValidationExpectation,
    ValidationKind,
    ValidationVerdict,
} from '../cases/_schema';
import { parseAst } from '../helpers/parse';

/**
 * Infers the parser dialect configuration from a semantic platform.
 *
 * @param expectation Semantic expectation.
 *
 * @returns Parser dialect configuration.
 */
function configurationFor(expectation: ValidationExpectation): DialectConfiguration {
    if (expectation.platform.startsWith('Adg')) {
        return DialectConfiguration.AdGuard;
    }
    if (expectation.platform.startsWith('Ubo')) {
        return DialectConfiguration.Ubo;
    }
    return DialectConfiguration.Abp;
}

/**
 * Checks one compatibility-table or rule-level semantic expectation.
 *
 * @param testCase Parent behavior case.
 * @param expectation Semantic expectation.
 */
function checkValidation(testCase: Case, expectation: ValidationExpectation): void {
    const platform = Platform[expectation.platform];
    const supported = expectation.verdict !== ValidationVerdict.Error;
    if (expectation.kind === ValidationKind.Modifier) {
        expect(modifiersCompatibilityTable.query(expectation.name!, platform) !== null).toBe(supported);
        return;
    }
    if (expectation.kind === ValidationKind.Scriptlet) {
        expect(scriptletsCompatibilityTable.query(expectation.name!, platform) !== null).toBe(supported);
        return;
    }
    if (expectation.kind === ValidationKind.Redirect) {
        expect(redirectsCompatibilityTable.query(expectation.name!, platform) !== null).toBe(supported);
        return;
    }
    const ast = parseAst(testCase.input, testCase.options, configurationFor(expectation));
    const invalid: string[] = [];
    const warnings: string[] = [];
    const diagnostics: string[] = [];
    if (ast.type === NetworkRuleType.NetworkRule) {
        for (const modifier of ast.modifiers?.children ?? []) {
            const result = modifierValidator.validate([platform], modifier, ast.exception);
            if (!result.valid) {
                invalid.push(modifier.name.value);
            }
            if (result.warn) {
                warnings.push(modifier.name.value);
            }
            if (result.error || result.warn) {
                diagnostics.push(result.error ?? result.warn!);
            }
        }
    } else if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
        invalid.push(...ast.body.children.map((call) => call.children[0]?.value ?? '').filter((name) => (
            name && scriptletsCompatibilityTable.query(name, platform) === null
        )));
    } else {
        throw new Error(`No rule-level semantic check exists for ${ast.type}`);
    }
    expect(invalid).toEqual(supported ? [] : expect.arrayContaining([expect.any(String)]));
    if (expectation.verdict === ValidationVerdict.Warning) {
        expect(warnings).toEqual(expect.arrayContaining([expect.any(String)]));
    } else if (expectation.verdict === ValidationVerdict.Ok) {
        expect(warnings).toEqual([]);
    }
    if (expectation.message) {
        expect(diagnostics.join('\n')).toContain(expectation.message);
    }
}

describe('semantic and conversion compliance', () => {
    for (const testCase of allCases) {
        for (const expectation of testCase.validation ?? []) {
            const name = expectation.name ?? testCase.input;
            const title = `[${testCase.id}] ${expectation.kind} ${expectation.platform} ${name}`;
            const callback = (): void => checkValidation(testCase, expectation);
            if (expectation.known) {
                it.fails(`${title} — remove \`known\` if this passes`, callback);
            } else {
                it(title, callback);
            }
        }
        if (testCase.conversion) {
            const expectation = testCase.conversion;
            const title = `[${testCase.id}] convert ${expectation.target} ${JSON.stringify(testCase.input)}`;
            const callback = (): void => {
                expect(expectation.target).toBe(ConversionTarget.AdGuard);
                if (expectation.error) {
                    expect(() => RawRuleConverter.convertToAdg(testCase.input)).toThrow();
                    return;
                }
                const result = RawRuleConverter.convertToAdg(testCase.input);
                expect(result.result).toEqual(expectation.output);
                if (expectation.isConverted !== undefined) {
                    expect(result.isConverted).toBe(expectation.isConverted);
                }
                for (const output of result.result) {
                    expect(() => parseAst(output, testCase.options, DialectConfiguration.AdGuard)).not.toThrow();
                }
            };
            if (expectation.known) {
                it.fails(`${title} — remove \`known\` if this passes`, callback);
            } else {
                it(title, callback);
            }
        }
    }
});
