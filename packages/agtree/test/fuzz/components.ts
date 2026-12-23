import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import { CapacityOverflowError } from '../../src/errors/capacity-overflow-error';
import { CosmeticRuleBodyGenerator } from '../../src/generator/cosmetic/cosmetic-rule-body-generator';
import { SelectorListGenerator } from '../../src/generator/cosmetic/selector/selector-list-generator';
import { DeclarationListGenerator } from '../../src/generator/css/declaration-list-generator';
import { DomainListGenerator } from '../../src/generator/misc/domain-list-generator';
import { ListItemsGenerator } from '../../src/generator/misc/list-items-generator';
import { LogicalExpressionGenerator } from '../../src/generator/misc/logical-expression-generator';
import { ModifierGenerator } from '../../src/generator/misc/modifier-generator';
import { ModifierListGenerator } from '../../src/generator/misc/modifier-list-generator';
import { ParameterListGenerator } from '../../src/generator/misc/parameter-list-generator';
import {
    type AnyCosmeticRule,
    type AnyNode,
    type AnyRule,
    type AppList,
    CommentRuleType,
    CosmeticRuleType,
    type CssDeclarationList,
    type MethodList,
    type Modifier,
    NetworkRuleType,
    NodeType,
    RuleCategory,
    type ScriptletInjectionRule,
    type SelectorList,
    type StealthOptionList,
    ValueKind,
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
    InvariantChecker,
    InvariantId,
    type Violation,
    withoutLocations,
} from '../invariants/invariants';

/**
 * Runs one component parser and records its verdict.
 */
type ComponentInvoke = (
    label: string,
    expected: unknown,
    source: string,
    call: () => unknown,
    componentLocations?: boolean,
    locationSource?: string,
) => unknown;

/**
 * Component and specialized-parser equivalence checks.
 */
export class ComponentOracles {
    /**
     * Comparison errors created by this oracle.
     */
    private static readonly mismatchErrors = new WeakSet<Error>();

    /**
     * Creates a marked comparison error.
     *
     * @param message Difference description.
     *
     * @returns Marked error.
     */
    private static mismatch(message: string): Error {
        const error = new Error(message);
        ComponentOracles.mismatchErrors.add(error);
        return error;
    }

    /**
     * Checks public components against their owning rule AST.
     *
     * @param input Complete mutant text.
     * @param ast Parsed rule.
     * @param locations Whether locations were requested.
     *
     * @returns Component violations.
     */
    public static check(input: string, ast: AnyRule, locations: boolean): Violation[] {
        const violations: Violation[] = [];
        const compare = (label: string, expected: unknown, actual: unknown): void => {
            if (withoutLocations(expected) !== withoutLocations(actual)) {
                violations.push(InvariantChecker.violation(InvariantId.Component, ast.type, `${label}: AST differs`));
            }
        };
        const invoke = (
            label: string,
            expected: unknown,
            source: string,
            call: () => unknown,
            componentLocations = locations,
            locationSource = source,
        ): unknown => {
            const validationSource = componentLocations ? locationSource : source;
            try {
                const actual = call();
                if (expected !== null) {
                    compare(label, expected, actual);
                }
                violations.push(...InvariantChecker.checkTree(actual, {
                    source: validationSource,
                    locations: componentLocations,
                }));
                if (actual !== null && typeof actual === 'object' && 'type' in actual) {
                    const root = actual as AnyNode;
                    violations.push(...InvariantChecker.checkWalk(root), ...InvariantChecker.checkClone(root));
                }
                return actual;
            } catch (error) {
                if (!ComponentOracles.mismatchErrors.has(error as Error)) {
                    violations.push(...InvariantChecker.checkError(error, validationSource));
                }
                const expectedError = error instanceof AdblockSyntaxError || error instanceof CapacityOverflowError;
                if (expected !== null || !expectedError) {
                    violations.push(InvariantChecker.violation(
                        InvariantId.Component,
                        ast.type,
                        `${label}: ${String(error)}`,
                    ));
                }
                return null;
            }
        };
        if (ast.category === RuleCategory.Network && ast.type === NetworkRuleType.NetworkRule) {
            if (ast.modifiers) {
                const text = ModifierListGenerator.generate(ast.modifiers);
                invoke('modifier list', ast.modifiers, text, () => parseModifierListComponent(text, locations));
            }
            for (const [index, modifier] of (ast.modifiers?.children ?? []).entries()) {
                ComponentOracles.checkModifier(input, modifier, index, locations, invoke);
            }
        } else if (ast.category === RuleCategory.Cosmetic) {
            const { domains } = ast;
            const text = locations && domains.start !== undefined && domains.end !== undefined
                ? input.slice(domains.start, domains.end)
                : DomainListGenerator.generate(domains);
            invoke(
                'domains',
                domains,
                text,
                () => parseDomainComponent(text, locations ? domains.start : 0, ','),
                true,
                locations ? input : text,
            );
            ComponentOracles.checkCosmeticBody(ast, locations, invoke);
            if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
                ComponentOracles.checkScriptlet(ast, locations, invoke);
            }
            if (ast.modifiers) {
                const modifierText = ModifierListGenerator.generate(ast.modifiers);
                invoke(
                    'modifier list',
                    ast.modifiers,
                    modifierText,
                    () => parseModifierListComponent(modifierText, locations),
                );
            }
            for (const [index, modifier] of (ast.modifiers?.children ?? []).entries()) {
                ComponentOracles.checkModifier(input, modifier, index, locations, invoke);
            }
        } else if (ast.category === RuleCategory.Comment && ast.type === CommentRuleType.PreProcessorCommentRule
            && ast.name.value === 'if' && ast.params
            && ast.params.type !== NodeType.Value && ast.params.type !== NodeType.ParameterList) {
            const expression = ast.params;
            const text = LogicalExpressionGenerator.generate(expression);
            invoke('if condition', expression, text, () => parseLogicalComponent(text, locations));
        }
        return violations;
    }

    /**
     * Checks one modifier and its typed value components.
     *
     * @param input Complete rule text.
     * @param modifier Modifier node.
     * @param index Modifier index.
     * @param locations Whether locations were requested.
     * @param invoke Component invocation wrapper.
     */
    private static checkModifier(
        input: string,
        modifier: Modifier,
        index: number,
        locations: boolean,
        invoke: ComponentInvoke,
    ): void {
        const text = locations && modifier.start !== undefined && modifier.end !== undefined
            ? input.slice(modifier.start, modifier.end)
            : ModifierGenerator.generate(modifier);
        invoke(`modifier ${index}`, modifier, text, () => parseModifierComponent(text, locations));
        if (!modifier.value) {
            return;
        }
        const { value } = modifier.value;
        const start = locations ? modifier.value.start : 0;
        if (modifier.value.kind === ValueKind.DomainList) {
            invoke(`modifier ${index} domain value`, null, value, () => {
                const actual = parseDomainComponent(value, start);
                if (DomainListGenerator.generate(actual) !== value) {
                    throw ComponentOracles.mismatch(`modifier ${index} domain value generated text differs`);
                }
                return actual;
            }, true, locations ? input : value);
        } else if (modifier.name.value === 'app') {
            invoke(`modifier ${index} app value`, null, value, () => {
                const actual: AppList = parseAppComponent(value, locations);
                if (ListItemsGenerator.generate(actual.children, '|') !== value) {
                    throw ComponentOracles.mismatch(`modifier ${index} app value generated text differs`);
                }
                return actual;
            });
        } else if (modifier.name.value === 'method') {
            invoke(`modifier ${index} method value`, null, value, () => {
                const actual: MethodList = parseMethodComponent(value, locations);
                if (ListItemsGenerator.generate(actual.children, '|') !== value) {
                    throw ComponentOracles.mismatch(`modifier ${index} method value generated text differs`);
                }
                return actual;
            });
        } else if (modifier.name.value === 'stealth') {
            invoke(`modifier ${index} stealth value`, null, value, () => {
                const actual: StealthOptionList = parseStealthComponent(value, locations);
                if (ListItemsGenerator.generate(actual.children, '|') !== value) {
                    throw ComponentOracles.mismatch(`modifier ${index} stealth value generated text differs`);
                }
                return actual;
            });
        }
    }

    /**
     * Checks scriptlet bodies and parameter lists in every dialect.
     *
     * @param ast Scriptlet rule.
     * @param locations Whether locations were requested.
     * @param invoke Component invocation wrapper.
     */
    private static checkScriptlet(
        ast: ScriptletInjectionRule,
        locations: boolean,
        invoke: ComponentInvoke,
    ): void {
        let dialect = ParameterComponentDialect.Ubo;
        if (ast.separator.value.includes('%')) {
            dialect = ParameterComponentDialect.Adg;
        } else if (ast.separator.value.includes('$')) {
            dialect = ParameterComponentDialect.Abp;
        }
        let bodyText: string;
        try {
            bodyText = CosmeticRuleBodyGenerator.generate(ast);
        } catch {
            return;
        }
        invoke(
            'scriptlet body',
            ast.body,
            bodyText,
            () => parseScriptletComponent(bodyText, dialect),
            false,
        );
        const separator = dialect === ParameterComponentDialect.Abp ? ' ' : ',';
        for (const [index, parameters] of ast.body.children.entries()) {
            const text = ParameterListGenerator.generate(parameters, separator);
            invoke(
                `scriptlet parameters ${index}`,
                parameters,
                text,
                () => parseParameterComponent(text, dialect, locations),
            );
        }
    }

    /**
     * Checks selector and declaration components in a cosmetic body.
     *
     * @param ast Cosmetic rule.
     * @param locations Whether locations were requested.
     * @param invoke Component invocation wrapper.
     */
    private static checkCosmeticBody(
        ast: AnyCosmeticRule,
        locations: boolean,
        invoke: ComponentInvoke,
    ): void {
        if (!('body' in ast) || !ast.body || !('selectorList' in ast.body)) {
            return;
        }
        const selector = ast.body.selectorList;
        if (selector.type === NodeType.SelectorList) {
            const text = SelectorListGenerator.generate(selector);
            invoke('selector list', selector, `${text}{display:none;}`, () => parseSelectorComponent(text, locations));
        } else if (selector.type === NodeType.Raw && selector.value) {
            const text = selector.value;
            invoke('raw selector list', null, `${text}{display:none;}`, () => {
                const actual: SelectorList = parseSelectorComponent(text, locations);
                const generated = SelectorListGenerator.generate(actual);
                if (generated.replace(/[ \t]+/g, '') !== text.replace(/[ \t]+/g, '')) {
                    throw ComponentOracles.mismatch('raw selector list generated text differs');
                }
                return actual;
            });
        }
        if (!('declarationList' in ast.body) || !ast.body.declarationList) {
            return;
        }
        const declarations = ast.body.declarationList;
        if (declarations.type === NodeType.CssDeclarationList) {
            const text = DeclarationListGenerator.generate(declarations);
            invoke('declaration list', declarations, `x{${text}}`, () => parseDeclarationComponent(text, locations));
        } else if (declarations.type === NodeType.Raw && declarations.value) {
            const text = declarations.value;
            invoke('raw declaration list', null, `x{${text}}`, () => {
                const actual: CssDeclarationList = parseDeclarationComponent(text, locations);
                if (DeclarationListGenerator.generate(actual) !== text) {
                    throw ComponentOracles.mismatch('raw declaration list generated text differs');
                }
                return actual;
            });
        }
    }
}
