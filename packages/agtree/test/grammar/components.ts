import {
    AbpSnippetInjectionBodyGenerator,
} from '../../src/generator/cosmetic/scriptlet-body/abp-snippet-injection-body-generator';
import {
    AdgScriptletInjectionBodyGenerator,
} from '../../src/generator/cosmetic/scriptlet-body/adg-scriptlet-injection-body-generator';
import {
    UboScriptletInjectionBodyGenerator,
} from '../../src/generator/cosmetic/scriptlet-body/ubo-scriptlet-injection-body-generator';
import { SelectorListGenerator } from '../../src/generator/cosmetic/selector/selector-list-generator';
import { DeclarationListGenerator } from '../../src/generator/css/declaration-list-generator';
import { DomainListGenerator } from '../../src/generator/misc/domain-list-generator';
import { ListItemsGenerator } from '../../src/generator/misc/list-items-generator';
import { LogicalExpressionGenerator } from '../../src/generator/misc/logical-expression-generator';
import { ModifierGenerator } from '../../src/generator/misc/modifier-generator';
import { ModifierListGenerator } from '../../src/generator/misc/modifier-list-generator';
import { ParameterListGenerator } from '../../src/generator/misc/parameter-list-generator';
import {
    type AnyNode,
    type AnyRule,
    type AppList,
    CommentRuleType,
    CosmeticRuleType,
    type DomainList,
    type MethodList,
    type ModifierList,
    NodeType,
    type ParameterList,
    RuleCategory,
    type ScriptletInjectionRuleBody,
    type StealthOptionList,
} from '../../src/nodes';
import {
    ParameterComponentDialect,
    parseAppComponent,
    parseDeclarationComponent,
    parseDomainComponent,
    parseLogicalComponent,
    parseMethodComponent,
    parseModifierComponent,
    parseModifierListComponent,
    parseParameterComponent,
    parseScriptletComponent,
    parseSelectorComponent,
    parseStealthComponent,
} from '../helpers/parse';
import {
    firstDifference,
    InvariantChecker,
    InvariantId,
    type Violation,
    withoutLocations,
} from '../invariants/invariants';

import { type GrammarComponent, GrammarComponentKind, type GrammarModel } from './types';

/**
 * Component checks over exact generated source ranges.
 */
export class GrammarComponents {
    /**
     * Checks every generated component against its owning rule.
     *
     * @param model Rendered model.
     * @param ast General rule AST.
     * @param componentAst AST with body parsing enabled.
     *
     * @returns Component violations.
     */
    public static check(model: GrammarModel, ast: AnyRule, componentAst: AnyRule): Violation[] {
        const violations: Violation[] = [];
        for (const component of model.components) {
            const text = model.text.slice(component.start, component.end);
            const expected = GrammarComponents.expected(component, ast, componentAst);
            try {
                const actual = GrammarComponents.parse(component, text);
                if (expected && withoutLocations(actual) !== withoutLocations(expected)) {
                    const difference = firstDifference(expected, actual) ?? 'AST differs';
                    violations.push(InvariantChecker.violation(
                        InvariantId.Component,
                        ast.type,
                        `${component.kind}: ${difference}`,
                    ));
                }
                const generated = GrammarComponents.generate(component, actual);
                if (generated !== text) {
                    violations.push(InvariantChecker.violation(
                        InvariantId.Component,
                        ast.type,
                        `${component.kind}: ${JSON.stringify(text)} -> ${JSON.stringify(generated)}`,
                    ));
                }
                const domain = component.kind === GrammarComponentKind.Domain;
                violations.push(...InvariantChecker.checkTree(actual, {
                    source: domain ? model.text : text,
                    locations: domain,
                }));
                if (actual !== null && typeof actual === 'object' && 'type' in actual) {
                    const root = actual as AnyNode;
                    violations.push(...InvariantChecker.checkWalk(root), ...InvariantChecker.checkClone(root));
                }
            } catch (error) {
                violations.push(...InvariantChecker.checkError(error, text));
                violations.push(InvariantChecker.violation(
                    InvariantId.Component,
                    ast.type,
                    `${component.kind}: ${String(error)}`,
                ));
            }
        }
        return violations;
    }

    /**
     * Parses one component from its generated source slice.
     *
     * @param component Component range and dialect.
     * @param text Component source text.
     *
     * @returns Parsed component node.
     */
    private static parse(component: GrammarComponent, text: string): unknown {
        switch (component.kind) {
            case GrammarComponentKind.Domain:
                return parseDomainComponent(text, component.start, component.separator);
            case GrammarComponentKind.Modifier:
                return parseModifierComponent(text);
            case GrammarComponentKind.ModifierList:
                return parseModifierListComponent(text);
            case GrammarComponentKind.App:
                return parseAppComponent(text);
            case GrammarComponentKind.Method:
                return parseMethodComponent(text);
            case GrammarComponentKind.Stealth:
                return parseStealthComponent(text);
            case GrammarComponentKind.Scriptlet:
                return parseScriptletComponent(text, component.dialect!);
            case GrammarComponentKind.Parameters:
                return parseParameterComponent(text, component.dialect!);
            case GrammarComponentKind.Selector:
                return parseSelectorComponent(text);
            case GrammarComponentKind.Declarations:
                return parseDeclarationComponent(text);
            case GrammarComponentKind.Logical:
                return parseLogicalComponent(text);
            default: {
                const unhandled: never = component.kind;
                throw new Error(`Unknown component kind ${unhandled}`);
            }
        }
    }

    /**
     * Generates one parsed component with its dialect generator.
     *
     * @param component Component range and dialect.
     * @param actual Parsed component node.
     *
     * @returns Generated component text.
     */
    private static generate(component: GrammarComponent, actual: unknown): string {
        switch (component.kind) {
            case GrammarComponentKind.Domain:
                return DomainListGenerator.generate(actual as DomainList);
            case GrammarComponentKind.Modifier:
                return ModifierGenerator.generate(actual as Parameters<typeof ModifierGenerator.generate>[0]);
            case GrammarComponentKind.ModifierList:
                return ModifierListGenerator.generate(actual as ModifierList);
            case GrammarComponentKind.App:
                return ListItemsGenerator.generate((actual as AppList).children, '|');
            case GrammarComponentKind.Method:
                return ListItemsGenerator.generate((actual as MethodList).children, '|');
            case GrammarComponentKind.Stealth:
                return ListItemsGenerator.generate((actual as StealthOptionList).children, '|');
            case GrammarComponentKind.Scriptlet:
                if (component.dialect === ParameterComponentDialect.Adg) {
                    return AdgScriptletInjectionBodyGenerator.generate(actual as ScriptletInjectionRuleBody);
                }
                if (component.dialect === ParameterComponentDialect.Abp) {
                    return AbpSnippetInjectionBodyGenerator.generate(actual as ScriptletInjectionRuleBody);
                }
                return UboScriptletInjectionBodyGenerator.generate(actual as ScriptletInjectionRuleBody);
            case GrammarComponentKind.Parameters:
                return ParameterListGenerator.generate(
                    actual as ParameterList,
                    component.dialect === ParameterComponentDialect.Abp ? ' ' : ',',
                );
            case GrammarComponentKind.Selector:
                return SelectorListGenerator.generate(actual as Parameters<typeof SelectorListGenerator.generate>[0]);
            case GrammarComponentKind.Declarations:
                return DeclarationListGenerator.generate(
                    actual as Parameters<typeof DeclarationListGenerator.generate>[0],
                );
            case GrammarComponentKind.Logical:
                return LogicalExpressionGenerator.generate(
                    actual as Parameters<typeof LogicalExpressionGenerator.generate>[0],
                );
            default: {
                const unhandled: never = component.kind;
                throw new Error(`Unknown component kind ${unhandled}`);
            }
        }
    }

    /**
     * Selects the expected component node from the owning rule.
     *
     * @param component Component range and kind.
     * @param ast General rule AST.
     * @param componentAst AST with body parsing enabled.
     *
     * @returns Expected node, or `null` for generated-text equivalence.
     */
    private static expected(component: GrammarComponent, ast: AnyRule, componentAst: AnyRule): unknown {
        if (component.kind === GrammarComponentKind.Domain && ast.category === RuleCategory.Cosmetic) {
            return ast.domains;
        }
        if (component.kind === GrammarComponentKind.ModifierList && 'modifiers' in ast) {
            return ast.modifiers;
        }
        if (component.kind === GrammarComponentKind.Modifier && 'modifiers' in ast) {
            return ast.modifiers?.children[component.index ?? 0];
        }
        if (component.kind === GrammarComponentKind.Scriptlet && ast.type === CosmeticRuleType.ScriptletInjectionRule) {
            return ast.body;
        }
        if (component.kind === GrammarComponentKind.Parameters) {
            return GrammarComponents.expectedParameters(component, ast);
        }
        if (component.kind === GrammarComponentKind.Selector || component.kind === GrammarComponentKind.Declarations) {
            return GrammarComponents.expectedBodyComponent(component, componentAst);
        }
        if (component.kind === GrammarComponentKind.Logical && ast.type === CommentRuleType.PreProcessorCommentRule) {
            return ast.params;
        }
        return null;
    }

    /**
     * Selects an expected scriptlet, hint, or directive parameter list.
     *
     * @param component Component range and index.
     * @param ast Owning rule AST.
     *
     * @returns Expected parameter list, or `null`.
     */
    private static expectedParameters(component: GrammarComponent, ast: AnyRule): ParameterList | null {
        if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
            return ast.body.children[component.index ?? 0] ?? null;
        }
        if (ast.type === CommentRuleType.HintCommentRule) {
            return ast.children.find((hint) => hint.params)?.params ?? null;
        }
        if (ast.type === CommentRuleType.PreProcessorCommentRule && ast.params?.type === NodeType.ParameterList) {
            return ast.params;
        }
        return null;
    }

    /**
     * Selects an expected selector or declaration list.
     *
     * @param component Component kind.
     * @param ast AST with body parsing enabled.
     *
     * @returns Expected body component, or `null` for a Raw value.
     */
    private static expectedBodyComponent(component: GrammarComponent, ast: AnyRule): unknown {
        if (ast.category !== RuleCategory.Cosmetic || !('body' in ast) || !ast.body || !('selectorList' in ast.body)) {
            return null;
        }
        if (component.kind === GrammarComponentKind.Selector && ast.body.selectorList.type === NodeType.SelectorList) {
            return ast.body.selectorList;
        }
        if (component.kind === GrammarComponentKind.Declarations && 'declarationList' in ast.body
            && ast.body.declarationList?.type === NodeType.CssDeclarationList) {
            return ast.body.declarationList;
        }
        return null;
    }
}
