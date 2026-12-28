import {
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import {
    type AnyRule,
    CosmeticRuleType,
    NetworkRuleType,
    RuleCategory,
} from '../../src/nodes';
import type { ParseOptions } from '../../src/options/parse-options';
import {
    CosmeticRuleDataReader,
    CosmeticRuleSeparatorKind,
    NetworkRuleDataReader,
    RuleKind,
} from '../../src/parser';
import {
    hasProduct,
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_UBO,
} from '../../src/vocabulary/syntax-flags';
import { KnownIssues } from '../known-issues';
import { uniqueFixtureLines } from '../state/fixtures';

import knownViolations from './known-violations.json';

const known = KnownIssues.checkRecords(knownViolations);

const STRUCTURAL_OPTIONS: ParseOptions = {
    isLocIncluded: true,
    parseHtmlFilteringRuleBodies: true,
    parseCssSelectorList: true,
    parseCssDeclarationList: true,
    parseHostRules: true,
};
const MATERIALIZE_OPTIONS: ParseOptions = { ...STRUCTURAL_OPTIONS };

/**
 * Fresh AST rule with cosmetic fields.
 */
type CosmeticAstRule = Extract<AnyRule, {
    /**
     * Cosmetic rule category.
     */
    category: typeof RuleCategory.Cosmetic;
}>;

interface EquivalenceReport {
    /**
     * Inputs whose network reader fields differ from AST fields.
     */
    networkAccessors: string[];

    /**
     * Inputs whose quoted scriptlet reader parameters differ from AST values.
     */
    scriptletParameters: string[];

    /**
     * Inputs whose cosmetic modifier presence differs from the AST.
     */
    modifierPresence: string[];

    /**
     * Inputs whose complete cosmetic reader record differs from the AST.
     */
    cosmeticAccessors: string[];

    /**
     * Inputs whose materialized node differs from a fresh AST parse.
     */
    materializedAst: string[];

    /**
     * Reader fields whose values change during materialization.
     */
    materializedAccessors: string[];

    /**
     * Inputs whose structural and AST error verdicts differ.
     */
    errorVerdicts: string[];
}

/**
 * Compares two values through their plain JSON representation.
 *
 * @param left First value.
 * @param right Second value.
 *
 * @returns True when both values have the same representation.
 */
function equalJson(left: unknown, right: unknown): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Returns top-level reader fields whose values differ.
 *
 * @param before Reader values before materialization.
 * @param after Reader values after materialization.
 *
 * @returns Changed field names in stable order.
 */
function changedFields(before: unknown, after: unknown): string[] {
    const left = before as Record<string, unknown>;
    const right = after as Record<string, unknown>;
    return Object.keys(left).filter((key) => !equalJson(left[key], right[key]));
}

/**
 * Reads all public network fields before materialization.
 *
 * @param reader Network reader.
 *
 * @returns Comparable reader values.
 */
function readNetwork(reader: NetworkRuleDataReader): Record<string, unknown> {
    return {
        exception: reader.exception,
        pattern: reader.getPattern(),
        modifiers: Array.from({ length: reader.modifierCount }, (_, index) => ({
            name: reader.getModifierName(index),
            value: reader.getModifierValue(index),
            negated: reader.isModifierNegated(index),
        })),
    };
}

/**
 * Reads all public cosmetic fields before materialization.
 *
 * @param reader Cosmetic reader.
 *
 * @returns Comparable reader values.
 */
function readCosmetic(reader: CosmeticRuleDataReader): Record<string, unknown> {
    return {
        exception: reader.exception,
        separator: reader.getSeparator(),
        separatorKind: reader.separatorKind,
        domainCount: reader.domainCount,
        domains: reader.getDomains(),
        hasModifiers: reader.hasModifiers,
        isScriptlet: reader.isScriptlet,
        body: reader.getBody(),
        scriptletParameters: reader.isScriptlet ? reader.getScriptletParams() : [],
    };
}

/**
 * Maps an AST rule to the structural separator kind.
 *
 * @param rule Fresh cosmetic AST rule.
 *
 * @returns Expected separator kind.
 */
function expectedSeparatorKind(rule: CosmeticAstRule): CosmeticRuleSeparatorKind {
    if (rule.type === CosmeticRuleType.HtmlFilteringRule) {
        return hasProduct(rule.syntax, SYNTAX_UBO)
            ? CosmeticRuleSeparatorKind.UboHtmlFiltering
            : CosmeticRuleSeparatorKind.AdgHtmlFiltering;
    }
    if (rule.type === CosmeticRuleType.JsInjectionRule) {
        return CosmeticRuleSeparatorKind.AdgJs;
    }
    if (rule.type === CosmeticRuleType.ScriptletInjectionRule) {
        if (hasProduct(rule.syntax, SYNTAX_ABP)) {
            return CosmeticRuleSeparatorKind.AbpSnippet;
        }
        return hasProduct(rule.syntax, SYNTAX_ADG)
            ? CosmeticRuleSeparatorKind.AdgJs
            : CosmeticRuleSeparatorKind.ElementHiding;
    }
    if (rule.type === CosmeticRuleType.CssInjectionRule && hasProduct(rule.syntax, SYNTAX_ADG)) {
        return CosmeticRuleSeparatorKind.AdgCssInjection;
    }
    return CosmeticRuleSeparatorKind.ElementHiding;
}

/**
 * Builds the complete cosmetic record from a fresh AST.
 *
 * @param rule Fresh cosmetic AST rule.
 * @param input Original rule source.
 *
 * @returns Expected cosmetic reader values.
 */
function expectedCosmetic(rule: CosmeticAstRule, input: string): ReturnType<typeof readCosmetic> {
    const { body } = rule;
    if (typeof body.start !== 'number' || typeof body.end !== 'number') {
        throw new Error(`Missing body location for ${input}`);
    }
    return {
        exception: rule.exception,
        separator: rule.separator.value,
        separatorKind: expectedSeparatorKind(rule),
        domainCount: rule.domains.children.length,
        domains: rule.domains.children.map((domain) => ({
            value: domain.value,
            exception: domain.exception,
        })),
        hasModifiers: Boolean(rule.modifiers?.children.length),
        isScriptlet: rule.type === CosmeticRuleType.ScriptletInjectionRule,
        body: input.slice(body.start, body.end),
        scriptletParameters: rule.type === CosmeticRuleType.ScriptletInjectionRule
            ? rule.body.children.flatMap((call) => call.children.map((parameter) => parameter?.value ?? ''))
            : [],
    };
}

/**
 * Collects structural-reader and materialization differences in one fixture pass.
 *
 * @returns Equivalence differences grouped by contract.
 */
function collectEquivalence(): EquivalenceReport {
    const report: EquivalenceReport = {
        networkAccessors: [],
        scriptletParameters: [],
        modifierPresence: [],
        cosmeticAccessors: [],
        materializedAst: [],
        materializedAccessors: [],
        errorVerdicts: [],
    };
    for (const input of uniqueFixtureLines()) {
        const parser = new RuleParserPipeline();
        let structural: ReturnType<RuleParserPipeline['parseStructural']> | undefined;
        let structuralError: unknown;
        try {
            structural = parser.parseStructural(input, STRUCTURAL_OPTIONS);
        } catch (error) {
            structuralError = error;
        }
        let freshAst: AnyRule | undefined;
        let freshError: unknown;
        try {
            freshAst = new RuleParserPipeline().parse(input, MATERIALIZE_OPTIONS);
        } catch (error) {
            freshError = error;
        }
        if (structuralError !== undefined || freshError !== undefined) {
            if ((structuralError === undefined) !== (freshError === undefined)) {
                report.errorVerdicts.push(input);
            }
            continue;
        }
        if (!structural || !freshAst) {
            continue;
        }

        let networkBefore: ReturnType<typeof readNetwork> | undefined;
        let cosmeticBefore: ReturnType<typeof readCosmetic> | undefined;
        let networkReader: NetworkRuleDataReader | undefined;
        let cosmeticReader: CosmeticRuleDataReader | undefined;
        if (structural.kind === RuleKind.Network && freshAst.type === NetworkRuleType.NetworkRule) {
            networkReader = new NetworkRuleDataReader(structural.ctx);
            networkBefore = readNetwork(networkReader) as ReturnType<typeof readNetwork>;
            const expected = {
                exception: freshAst.exception,
                pattern: freshAst.pattern.value,
                modifiers: (freshAst.modifiers?.children ?? []).map((modifier) => ({
                    name: modifier.name.value,
                    value: modifier.value?.value ?? null,
                    negated: modifier.exception,
                })),
            };
            if (!equalJson(networkBefore, expected)) {
                report.networkAccessors.push(input);
            }
        } else if (structural.kind === RuleKind.Cosmetic && freshAst.category === RuleCategory.Cosmetic) {
            cosmeticReader = new CosmeticRuleDataReader(structural.ctx);
            cosmeticBefore = readCosmetic(cosmeticReader) as ReturnType<typeof readCosmetic>;
            if (!equalJson(cosmeticBefore, expectedCosmetic(freshAst, input))) {
                report.cosmeticAccessors.push(input);
            }
            if (cosmeticBefore.hasModifiers !== Boolean(freshAst.modifiers?.children.length)) {
                report.modifierPresence.push(input);
            }
            if (freshAst.type === CosmeticRuleType.ScriptletInjectionRule) {
                const expected = freshAst.body.children.flatMap((call) => (
                    call.children.map((parameter) => parameter?.value ?? '')
                ));
                if (!equalJson(cosmeticBefore.scriptletParameters, expected)) {
                    report.scriptletParameters.push(input);
                }
            }
        }

        let materialized: AnyRule | undefined;
        try {
            materialized = parser.parseFromCurrentCtx(
                input,
                structural.kind,
                MATERIALIZE_OPTIONS,
                structural.isHostCandidate,
            );
        } catch {
            report.materializedAst.push(input);
            continue;
        }
        if (!equalJson(materialized, freshAst)) {
            report.materializedAst.push(input);
        }
        try {
            if (networkReader && networkBefore) {
                const after = readNetwork(networkReader);
                for (const field of changedFields(networkBefore, after)) {
                    report.materializedAccessors.push(`${input}::${field}`);
                }
            } else if (cosmeticReader && cosmeticBefore) {
                const after = readCosmetic(cosmeticReader);
                for (const field of changedFields(cosmeticBefore, after)) {
                    report.materializedAccessors.push(`${input}::${field}`);
                }
            }
        } catch {
            report.materializedAccessors.push(`${input}::throw`);
        }
    }
    return report;
}

let report: EquivalenceReport;

beforeAll(() => {
    report = collectEquivalence();
}, 300_000);

describe('structural cursor and AST equivalence', () => {
    it('keeps network accessors equal to AST fields', () => {
        expect(report.networkAccessors).toEqual([]);
    });

    it('keeps scriptlet accessor parameters equal to AST values', () => {
        expect(
            report.scriptletParameters.length,
            `${known.scriptletParameters.issue}: ${known.scriptletParameters.invariant}`,
        ).toBe(known.scriptletParameters.count);
    });

    it('keeps cosmetic modifier presence equal to the AST', () => {
        expect(
            report.modifierPresence.length,
            `${known.modifierPresence.issue}: ${known.modifierPresence.invariant}`,
        ).toBe(known.modifierPresence.count);
    });

    it('keeps every cosmetic accessor equal to the fresh AST', () => {
        expect(
            report.cosmeticAccessors.length,
            `${known.cosmeticAccessors.issue}: ${known.cosmeticAccessors.invariant}`,
        ).toBe(known.cosmeticAccessors.count);
    });

    it('materializes the same node as a fresh AST parse', () => {
        expect(report.materializedAst).toEqual([]);
    });

    it('leaves structural accessors intact during materialization', () => {
        expect(
            report.materializedAccessors.length,
            `${known.materializedAccessors.issue}: ${known.materializedAccessors.invariant}`,
        ).toBe(known.materializedAccessors.count);
    });

    it('keeps structural and AST error verdicts equal', () => {
        expect(report.errorVerdicts).toEqual([]);
    });
});
