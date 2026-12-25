import { isDeepStrictEqual } from 'node:util';

import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import { CapacityOverflowError } from '../../src/errors/capacity-overflow-error';
import { RuleGenerator } from '../../src/generator/rule-generator';
import type { AnyNode, AnyRule } from '../../src/nodes';
import {
    CommentRuleType,
    CosmeticRuleType,
    ListItemNodeType,
    ListNodeType,
    NetworkRuleType,
    NodeType,
    RuleCategory,
} from '../../src/nodes';
import {
    cloneAgentCommentRule,
    cloneAppList,
    cloneConfigCommentRule,
    cloneCssAtRule,
    cloneCssBlock,
    cloneCssInjectionRuleBody,
    cloneCssRule,
    cloneDomainList,
    cloneElementHidingRuleBody,
    cloneExpression,
    cloneFilterList,
    cloneHintCommentRule,
    cloneHostRule,
    cloneHtmlFilteringRuleBody,
    cloneInvalidRule,
    cloneListItem,
    cloneMethodList,
    cloneModifier,
    cloneModifierList,
    cloneParameter,
    cloneParameterList,
    cloneRaw,
    cloneRule,
    cloneScriptletInjectionRuleBody,
    cloneSelectorList,
    cloneStealthOptionList,
    cloneUboSelector,
    cloneValue,
} from '../../src/utils/clone-nodes';
import { CosmeticRuleSeparatorUtils } from '../../src/utils/cosmetic-rule-separator';
import { SYNTAX_UNKNOWN } from '../../src/utils/syntax-flags';
import { walk } from '../../src/walker/walk';

import { NODE_SIGNATURES } from './node-signatures';

/**
 * Stable invariant identifiers used in reports and regression files.
 */
export enum InvariantId {
    ErrorClass = 'ERR-CLASS',
    ErrorRange = 'ERR-RANGE',
    PlainAst = 'AST-PLAIN',
    Signature = 'AST-SIG',
    Locations = 'AST-LOC',
    NoLocations = 'AST-NOLOC',
    LocationNeutral = 'AST-LOCEQ',
    Generate = 'GEN-OK',
    RoundTrip = 'RT-TEXT',
    Fixpoint = 'RT-FIX',
    AstRoundTrip = 'RT-AST',
    Walk = 'WALK',
    Clone = 'CLONE',
    Fresh = 'FRESH',
    Capacity = 'CAP',
    List = 'LIST',
    Padding = 'META-PAD',
    Component = 'COMPONENT',
    Specialized = 'SPECIALIZED',
    Grammar = 'GRAMMAR',
    CrossFamily = 'CROSS-FAMILY',
    RawSource = 'RAW-SOURCE',
    RawMissing = 'RAW-MISSING',
    RawGeneration = 'RAW-GENERATION',
}

/**
 * One deterministic invariant violation.
 */
export interface Violation {
    /**
     * Stable invariant identifier.
     */
    invariant: InvariantId;

    /**
     * Parsed node type, or `THROW` for a rejected input.
     */
    type: string;

    /**
     * Short diagnostic detail.
     */
    detail: string;

    /**
     * Stable signature with values normalized and structural discriminators retained.
     */
    signature: string;
}

/**
 * Result of checking one parse outcome.
 */
export interface InvariantResult {
    /**
     * Parsed rule, or `null` when parsing threw.
     */
    ast: AnyRule | null;

    /**
     * Error thrown by the parser, or `null` for an accepted input.
     */
    error: unknown;

    /**
     * Violations found in this outcome.
     */
    violations: Violation[];

    /**
     * Generated text, or `null` when generation did not finish.
     */
    generated: string | null;
}

/**
 * Options for checking one parsed rule.
 */
export interface RuleInvariantOptions {
    /**
     * Original source text.
     */
    source: string;

    /**
     * Whether source locations were requested.
     */
    locations: boolean;

    /**
     * Whether CSS and HTML body parsing was requested.
     */
    bodyParsing?: boolean;

    /**
     * Reparses generated text with the same options as the original parse.
     *
     * @param text Generated rule text.
     *
     * @returns Parsed rule.
     */
    reparse: (text: string) => AnyRule;
}

/**
 * Options for checking an arbitrary component tree.
 */
export interface TreeInvariantOptions {
    /**
     * Complete source text used for location bounds.
     */
    source: string;

    /**
     * Whether source locations were requested.
     */
    locations: boolean;
}

const LIST_STRUCTURED_TYPES = new Set([
    'AgentCommentRule',
    'HintCommentRule',
    'MetadataCommentRule',
    'PreProcessorCommentRule',
]);

/**
 * Removes locations without changing the remaining key order.
 *
 * @param value AST value to serialize.
 *
 * @returns JSON text without location keys.
 */
export function withoutLocations(value: unknown): string {
    return JSON.stringify(value, (key, item) => (
        key === 'start' || key === 'end' ? undefined : item
    ));
}

/**
 * Detects active recursion while permitting shared acyclic objects.
 *
 * @param root Value to inspect.
 *
 * @returns Whether the object graph contains an active recursion cycle.
 */
function hasActiveCycle(root: unknown): boolean {
    const active = new WeakSet<object>();
    const complete = new WeakSet<object>();
    const visit = (value: unknown): boolean => {
        if (value === null || typeof value !== 'object') {
            return false;
        }
        if (active.has(value)) {
            return true;
        }
        if (complete.has(value)) {
            return false;
        }
        active.add(value);
        const children = Array.isArray(value) ? value : Object.values(value);
        for (const child of children) {
            if (visit(child)) {
                return true;
            }
        }
        active.delete(value);
        complete.add(value);
        return false;
    };
    return visit(root);
}

/**
 * Returns the first structural difference between two JSON-compatible values.
 *
 * @param expected Expected value.
 * @param actual Actual value.
 * @param path Current value path.
 *
 * @returns Difference description, or `null` for equal values.
 */
export function firstDifference(expected: unknown, actual: unknown, path = '$'): string | null {
    if (expected === actual) {
        return null;
    }
    if (typeof expected !== 'object' || typeof actual !== 'object' || expected === null || actual === null) {
        return `${path}: ${JSON.stringify(expected)} -> ${JSON.stringify(actual)}`;
    }
    const expectedKeys = Object.keys(expected);
    const actualKeys = Object.keys(actual);
    if (expectedKeys.join(',') !== actualKeys.join(',')) {
        return `${path}: keys ${expectedKeys.join(',')} -> ${actualKeys.join(',')}`;
    }
    for (const key of expectedKeys) {
        const difference = firstDifference(
            (expected as Record<string, unknown>)[key],
            (actual as Record<string, unknown>)[key],
            Array.isArray(expected) ? `${path}[${key}]` : `${path}.${key}`,
        );
        if (difference) {
            return difference;
        }
    }
    return null;
}

/**
 * Removes spaces and tabs only outside quoted strings.
 *
 * @param text Text to normalize.
 *
 * @returns Text without unquoted separator whitespace.
 */
function removeSeparatorWhitespace(text: string): string {
    let result = '';
    let quote = '';
    let escaped = false;
    for (const character of text) {
        if (escaped) {
            result += character;
            escaped = false;
            continue;
        }
        if (character === '\\') {
            result += character;
            escaped = true;
            continue;
        }
        if (quote) {
            result += character;
            if (character === quote) {
                quote = '';
            }
            continue;
        }
        if (character === "'" || character === '"' || character === '`') {
            quote = character;
            result += character;
            continue;
        }
        if (character !== ' ' && character !== '\t') {
            result += character;
        }
    }
    return result;
}

/**
 * Returns the semantic source region containing a contiguous edit.
 *
 * @param type Parsed node type.
 * @param expected Expected complete text.
 * @param prefix Length of the common prefix.
 * @param expectedChange Removed or replaced expected text.
 * @param actualChange Inserted or replacement actual text.
 *
 * @returns Stable semantic region.
 */
function textEditRegion(
    type: string,
    expected: string,
    prefix: number,
    expectedChange: string,
    actualChange: string,
): string {
    if (expectedChange.includes(';') || actualChange.includes(';')) {
        return 'semicolon';
    }
    if (type === 'NetworkRule' || type === 'HostRule') {
        const modifiers = expected.indexOf('$');
        if (modifiers < 0) {
            return 'network-pattern';
        }
        // Only a localized edit at the pattern boundary moves the separator: an
        // edit that removes the `$` itself or the pattern text abutting it. A
        // broader pattern edit that merely reaches the separator stays a
        // pattern edit.
        if (prefix <= modifiers) {
            const localized = prefix + 1 >= modifiers;
            const reachesSeparator = prefix + expectedChange.length >= modifiers;
            if (localized && reachesSeparator) {
                return 'modifier-separator';
            }
            return 'network-pattern';
        }
        const modifierStart = Math.max(expected.lastIndexOf(',', prefix - 1), modifiers) + 1;
        const assignment = expected.indexOf('=', modifierStart);
        return assignment >= 0 && prefix > assignment ? 'modifier-value' : 'modifier-name';
    }
    if (type === 'ScriptletInjectionRule') {
        return 'scriptlet-body';
    }
    if (type.endsWith('CommentRule')) {
        return 'comment-text';
    }
    if (type === 'CssInjectionRule' || type === 'ElementHidingRule'
        || type === 'HtmlFilteringRule' || type === 'JsInjectionRule') {
        const separator = CosmeticRuleSeparatorUtils.find(expected);
        if (!separator || prefix < separator.end) {
            return 'cosmetic-prefix';
        }
        if (type === 'ElementHidingRule') {
            return 'cosmetic-selector';
        }
        const block = expected.indexOf('{', separator.end);
        return block >= 0 && prefix <= block ? 'cosmetic-selector' : 'cosmetic-body';
    }
    return 'generic';
}

/**
 * Classifies a quoted text edit without retaining the edited values.
 *
 * @param detail Raw diagnostic detail.
 * @param type Parsed node type.
 *
 * @returns Stable edit class, or an empty string for other diagnostics.
 */
function textEditClass(detail: string, type: string): string {
    const match = /("(?:[^"\\]|\\.)*")\s*->\s*("(?:[^"\\]|\\.)*")/.exec(detail);
    if (!match) {
        return '';
    }
    let expected: string;
    let actual: string;
    try {
        expected = JSON.parse(match[1]) as string;
        actual = JSON.parse(match[2]) as string;
    } catch {
        return '';
    }
    if (expected === actual) {
        return 'unchanged';
    }
    if (removeSeparatorWhitespace(expected) === removeSeparatorWhitespace(actual)) {
        return 'whitespace';
    }
    if (expected.replace(/['"`]/g, '') === actual.replace(/['"`]/g, '')) {
        return 'quotes';
    }
    const sharedLength = Math.min(expected.length, actual.length);
    let prefix = 0;
    while (prefix < sharedLength && expected[prefix] === actual[prefix]) {
        prefix += 1;
    }
    let suffix = 0;
    while (suffix < sharedLength - prefix
        && expected[expected.length - suffix - 1] === actual[actual.length - suffix - 1]) {
        suffix += 1;
    }
    const expectedChange = expected.slice(prefix, expected.length - suffix);
    const actualChange = actual.slice(prefix, actual.length - suffix);
    let operation = 'substitution';
    if (expectedChange.length === 0) {
        operation = 'insertion';
    } else if (actualChange.length === 0) {
        operation = 'deletion';
    }
    let position = 'middle';
    if (prefix === 0 && suffix === 0) {
        position = 'whole';
    } else if (prefix === 0) {
        position = 'leading';
    } else if (suffix === 0) {
        position = 'trailing';
    }
    if (detail.slice(0, match.index).trim()) {
        return `${position}-${operation}`;
    }
    const region = textEditRegion(type, expected, prefix, expectedChange, actualChange);
    return `${position}-${operation}@${region}`;
}

/**
 * Normalizes values while retaining operation, path, and edit-class discriminators.
 *
 * @param detail Raw diagnostic detail.
 * @param type Parsed node type.
 *
 * @returns Stable diagnostic detail.
 */
function normalizeDetail(detail: string, type: string): string {
    const normalized = detail
        .replace(/"(?:[^"\\]|\\.)*"?/g, '"…"')
        .replace(/'(?:[^'\\]|\\.)*'?/g, "'…'")
        .replace(/\d+/g, 'N');
    const editClass = textEditClass(detail, type);
    return editClass ? `${normalized.slice(0, 140)} [${editClass}]` : normalized.slice(0, 160);
}

/**
 * Returns the comparison form permitted for a rule family.
 *
 * @param text Rule text.
 * @param type Parsed rule type.
 * @param bodyParsing Whether CSS and HTML body parsing is active.
 *
 * @returns Canonical round-trip comparison text.
 */
function canonicalText(text: string, type: string, bodyParsing: boolean): string {
    const trimmed = text.trim();
    if (type === 'ScriptletInjectionRule' || (bodyParsing && type === 'CssInjectionRule')) {
        const separator = CosmeticRuleSeparatorUtils.find(trimmed);
        if (!separator) {
            return trimmed;
        }
        const prefix = trimmed.slice(0, separator.end);
        const body = trimmed.slice(separator.end);
        return prefix + removeSeparatorWhitespace(body).replace(/!important/gi, '!important');
    }
    if (LIST_STRUCTURED_TYPES.has(type)) {
        return removeSeparatorWhitespace(trimmed).replace(/!important/gi, '!important');
    }
    return trimmed;
}

/**
 * Shared invariant checker for rules, fragments, errors, and parse outcomes.
 */
export class InvariantChecker {
    /**
     * Creates one violation with a deterministic signature.
     *
     * @param invariant Invariant identifier.
     * @param type Parsed node type.
     * @param detail Diagnostic detail.
     *
     * @returns Violation record.
     */
    public static violation(invariant: InvariantId, type: string, detail: string): Violation {
        const normalized = normalizeDetail(detail, type);
        return {
            invariant,
            type,
            detail,
            signature: `${invariant} | ${type} | ${normalized}`,
        };
    }

    /**
     * Checks the documented parser error classes and syntax ranges.
     *
     * @param error Thrown value.
     * @param source Source text.
     * @param start Allowed range start.
     * @param end Allowed range end.
     *
     * @returns Error violations.
     */
    public static checkError(error: unknown, source: string, start = 0, end = source.length): Violation[] {
        const type = 'THROW';
        if (!(error instanceof AdblockSyntaxError) && !(error instanceof CapacityOverflowError)) {
            const name = error instanceof Error ? error.constructor.name : typeof error;
            const message = error instanceof Error ? error.message : String(error);
            return [InvariantChecker.violation(InvariantId.ErrorClass, type, `${name}: ${message}`)];
        }
        if (!(error instanceof AdblockSyntaxError)) {
            return [];
        }
        const valid = Number.isInteger(error.start)
            && Number.isInteger(error.end)
            && error.start >= start
            && error.start <= error.end
            && error.end <= end;
        if (!valid) {
            return [
                InvariantChecker.violation(
                    InvariantId.ErrorRange,
                    type,
                    `[${error.start}, ${error.end}] outside [${start}, ${end}] for ${JSON.stringify(source)}`,
                ),
            ];
        }
        return [];
    }

    /**
     * Checks plain data, signatures, and source locations in one traversal.
     *
     * @param root Root AST value.
     * @param options Tree check options.
     *
     * @returns Tree violations, at most one per invariant.
     */
    public static checkTree(root: unknown, options: TreeInvariantOptions): Violation[] {
        const found = new Map<InvariantId, Violation>();
        const rootType = root !== null && typeof root === 'object' && !Array.isArray(root)
            && typeof (root as Record<string, unknown>).type === 'string'
            ? String((root as Record<string, unknown>).type)
            : 'Unknown';
        const add = (invariant: InvariantId, detail: string): void => {
            if (!found.has(invariant)) {
                found.set(invariant, InvariantChecker.violation(invariant, rootType, detail));
            }
        };
        if (root === null || typeof root !== 'object' || Array.isArray(root)) {
            add(InvariantId.PlainAst, '$: expected a plain object root');
            return [...found.values()];
        }
        const checkLocation = (
            object: Record<string, unknown>,
            parent: Record<string, unknown> | null,
            path: string,
        ): void => {
            if (typeof object.type !== 'string') {
                return;
            }
            const type = String(object.type);
            const hasStart = Object.hasOwn(object, 'start');
            const hasEnd = Object.hasOwn(object, 'end');
            if (!options.locations) {
                if (hasStart || hasEnd) {
                    add(InvariantId.NoLocations, `${path} (${type}): unexpected location`);
                }
                return;
            }
            if (!hasStart || !hasEnd) {
                add(InvariantId.Locations, `${path} (${type}): missing location`);
                return;
            }
            const start = Number(object.start);
            const end = Number(object.end);
            const valid = Number.isInteger(object.start)
                && Number.isInteger(object.end)
                && start >= 0
                && start <= end
                && end <= options.source.length;
            if (!valid) {
                add(InvariantId.Locations, `${path} (${type}): [${start}, ${end}]`);
            } else if (parent && Number.isInteger(parent.start) && Number.isInteger(parent.end)) {
                if (start < Number(parent.start) || end > Number(parent.end)) {
                    add(InvariantId.Locations, `${path} (${type}): outside ${String(parent.type)}`);
                }
            }
        };
        const active = new WeakSet<object>();
        const complete = new WeakSet<object>();
        const visit = (value: unknown, parent: Record<string, unknown> | null, path: string): void => {
            if (value === null || typeof value !== 'object') {
                return;
            }
            if (active.has(value)) {
                add(InvariantId.PlainAst, `${path}: active recursion cycle`);
                return;
            }
            if (!Array.isArray(value)) {
                checkLocation(value as Record<string, unknown>, parent, path);
            }
            if (complete.has(value)) {
                return;
            }
            active.add(value);
            if (Array.isArray(value)) {
                let previousEnd = -1;
                for (let index = 0; index < value.length; index += 1) {
                    if (!(index in value)) {
                        add(InvariantId.PlainAst, `${path}[${index}]: hole`);
                        continue;
                    }
                    const child = value[index] as unknown;
                    if (child === null || child === undefined) {
                        add(InvariantId.PlainAst, `${path}[${index}]: ${String(child)}`);
                        continue;
                    }
                    if (options.locations && typeof child === 'object' && child !== null) {
                        const typed = child as Record<string, unknown>;
                        if (typeof typed.type === 'string' && Number.isInteger(typed.start)) {
                            const childStart = Number(typed.start);
                            const childEnd = Number(typed.end);
                            if (childStart < previousEnd) {
                                add(InvariantId.Locations, `${path}[${index}]: overlapping sibling at ${childStart}`);
                            }
                            previousEnd = childEnd;
                        }
                    }
                    visit(child, parent, `${path}[${index}]`);
                }
                active.delete(value);
                complete.add(value);
                return;
            }
            const object = value as Record<string, unknown>;
            const prototype = Object.getPrototypeOf(object) as object | null;
            if (prototype !== Object.prototype) {
                add(InvariantId.PlainAst, `${path}: non-plain prototype`);
            }
            const keys = Object.keys(object);
            const typed = typeof object.type === 'string';
            if (typed) {
                const type = String(object.type);
                const signature = keys.filter((key) => key !== 'start' && key !== 'end' && key !== 'raws');
                const declared = NODE_SIGNATURES[type];
                if (!declared?.some((candidate) => candidate.join(',') === signature.join(','))) {
                    add(InvariantId.Signature, `${path} (${type}): ${signature.join(',')}`);
                }
            }
            for (const key of keys) {
                const child = object[key];
                if (child === undefined) {
                    add(InvariantId.PlainAst, `${path}.${key}: undefined`);
                    continue;
                }
                if (typeof child === 'function' || typeof child === 'symbol' || typeof child === 'bigint') {
                    add(InvariantId.PlainAst, `${path}.${key}: ${typeof child}`);
                    continue;
                }
                if (typeof child === 'number' && !Number.isFinite(child)) {
                    add(InvariantId.PlainAst, `${path}.${key}: ${child}`);
                    continue;
                }
                visit(child, typed ? object : parent, `${path}.${key}`);
            }
            active.delete(value);
            complete.add(value);
        };
        visit(root, null, '$');
        try {
            const json = JSON.stringify(root);
            if (!isDeepStrictEqual(JSON.parse(json), root)) {
                add(InvariantId.PlainAst, 'JSON round trip differs');
            }
        } catch (error) {
            add(InvariantId.PlainAst, `JSON round trip throws ${String(error)}`);
        }
        return [...found.values()];
    }

    /**
     * Checks that the walker visits each typed object exactly once.
     *
     * @param root AST root.
     *
     * @returns Walker violations.
     */
    public static checkWalk(root: AnyNode): Violation[] {
        if (hasActiveCycle(root)) {
            return [InvariantChecker.violation(InvariantId.Walk, root.type, 'active recursion cycle')];
        }
        const expected = new Set<object>();
        const collected = new Set<object>();
        const collect = (value: unknown): void => {
            if (!value || typeof value !== 'object' || collected.has(value)) {
                return;
            }
            collected.add(value);
            if (Array.isArray(value)) {
                value.forEach(collect);
                return;
            }
            const object = value as Record<string, unknown>;
            if (typeof object.type === 'string') {
                expected.add(object);
            }
            Object.values(object).forEach(collect);
        };
        collect(root);
        const seen = new Set<object>();
        try {
            walk(root, {
                enter: (node) => {
                    seen.add(node);
                },
            });
        } catch (error) {
            return [InvariantChecker.violation(InvariantId.Walk, root.type, `throws ${String(error)}`)];
        }
        if (expected.size !== seen.size || [...expected].some((node) => !seen.has(node))) {
            return [
                InvariantChecker.violation(
                    InvariantId.Walk,
                    root.type,
                    `expected ${expected.size} typed objects, received ${seen.size}`,
                ),
            ];
        }
        return [];
    }

    /**
     * Clones any node with its existing cloner, using a one-node wrapper for
     * the nodes whose cloner is only reachable through a parent.
     *
     * The wrapper replaces nothing: the cloned subtree is projected back out,
     * so the comparison still covers only the given root and its descendants.
     * The switch is exhaustive, so a new node discriminator cannot silently
     * fall through to the rule cloner and report a false clone violation.
     *
     * @param root AST root.
     *
     * @returns Cloned AST root.
     *
     * @throws If the node discriminator is not a known AST node type.
     */
    private static cloneAnyNode(root: AnyNode): AnyNode {
        switch (root.type) {
            case NodeType.FilterList:
                return cloneFilterList(root);
            case ListNodeType.AppList:
                return cloneAppList(root);
            case ListNodeType.MethodList:
                return cloneMethodList(root);
            case ListNodeType.StealthOptionList:
                return cloneStealthOptionList(root);
            case ListNodeType.DomainList:
                return cloneDomainList(root);
            case NodeType.Modifier:
                return cloneModifier(root);
            case NodeType.ModifierList:
                return cloneModifierList(root);
            case NodeType.Parameter:
                return cloneParameter(root);
            case NodeType.ParameterList:
                return cloneParameterList(root);
            case ListItemNodeType.App:
            case ListItemNodeType.Domain:
            case ListItemNodeType.Method:
            case ListItemNodeType.StealthOption:
                return cloneListItem(root);
            case NodeType.ComplexSelector:
                return cloneSelectorList({
                    type: NodeType.SelectorList,
                    children: [root],
                }).children[0];
            case NodeType.TypeSelector:
            case NodeType.ClassSelector:
            case NodeType.IdSelector:
            case NodeType.AttributeSelector:
            case NodeType.PseudoClassSelector:
            case NodeType.SelectorCombinator:
                return cloneSelectorList({
                    type: NodeType.SelectorList,
                    children: [{ type: NodeType.ComplexSelector, children: [root] }],
                }).children[0].children[0];
            case NodeType.SelectorList:
                return cloneSelectorList(root);
            case NodeType.CssDeclarationList:
                return cloneCssBlock({
                    type: NodeType.CssBlock,
                    declarationList: root,
                }).declarationList;
            case NodeType.CssDeclaration:
                return cloneCssBlock({
                    type: NodeType.CssBlock,
                    declarationList: {
                        type: NodeType.CssDeclarationList, children: [root], trailingSemicolon: false,
                    },
                }).declarationList.children[0];
            case NodeType.CssBlock:
                return cloneCssBlock(root);
            case NodeType.CssRule:
                return cloneCssRule(root);
            case NodeType.CssAtRulePrelude: {
                const clone = cloneCssAtRule({
                    type: NodeType.CssAtRule,
                    name: { type: NodeType.Value, value: 'media' },
                    prelude: root,
                    block: null,
                });
                if (clone.prelude === null) {
                    throw new Error('At-rule cloner dropped the prelude');
                }
                return clone.prelude;
            }
            case NodeType.CssAtRule:
                return cloneCssAtRule(root);
            case NodeType.CssInjectionRuleBody:
                return cloneCssInjectionRuleBody(root);
            case NodeType.ElementHidingRuleBody:
                return cloneElementHidingRuleBody(root);
            case NodeType.HtmlFilteringRuleBody:
                return cloneHtmlFilteringRuleBody(root);
            case NodeType.ScriptletInjectionRuleBody:
                return cloneScriptletInjectionRuleBody(root);
            case NodeType.UboSelector:
                return cloneUboSelector(root);
            case NodeType.HostnameList:
                return cloneHostRule({
                    type: NetworkRuleType.HostRule,
                    category: RuleCategory.Network,
                    syntax: SYNTAX_UNKNOWN,
                    ip: { type: NodeType.Value, value: '0.0.0.0' },
                    hostnames: root,
                }).hostnames;
            case NodeType.Agent:
                return cloneAgentCommentRule({
                    type: CommentRuleType.AgentCommentRule,
                    category: RuleCategory.Comment,
                    syntax: SYNTAX_UNKNOWN,
                    children: [root],
                }).children[0];
            case NodeType.Hint:
                return cloneHintCommentRule({
                    type: CommentRuleType.HintCommentRule,
                    category: RuleCategory.Comment,
                    syntax: SYNTAX_UNKNOWN,
                    children: [root],
                }).children[0];
            case NodeType.ConfigNode: {
                const clone = cloneConfigCommentRule({
                    type: CommentRuleType.ConfigCommentRule,
                    category: RuleCategory.Comment,
                    syntax: SYNTAX_UNKNOWN,
                    marker: { type: NodeType.Value, value: '!' },
                    command: { type: NodeType.Value, value: 'include' },
                    params: root,
                });
                if (clone.params === undefined || clone.params.type !== NodeType.ConfigNode) {
                    throw new Error('Config cloner dropped the config node');
                }
                return clone.params;
            }
            case NodeType.InvalidRuleError:
                return cloneInvalidRule({
                    type: NodeType.InvalidRule,
                    category: RuleCategory.Invalid,
                    syntax: SYNTAX_UNKNOWN,
                    raw: '',
                    error: root,
                }).error;
            case NodeType.Variable:
            case NodeType.Operator:
            case NodeType.Parenthesis:
                return cloneExpression(root);
            case NodeType.Value:
                return cloneValue(root);
            case NodeType.Raw:
                return cloneRaw(root);
            case NodeType.EmptyRule:
            case NodeType.RawRule:
            case NodeType.InvalidRule:
            case CommentRuleType.CommentRule:
            case CommentRuleType.MetadataCommentRule:
            case CommentRuleType.ConfigCommentRule:
            case CommentRuleType.PreProcessorCommentRule:
            case CommentRuleType.AgentCommentRule:
            case CommentRuleType.HintCommentRule:
            case CosmeticRuleType.ElementHidingRule:
            case CosmeticRuleType.CssInjectionRule:
            case CosmeticRuleType.ScriptletInjectionRule:
            case CosmeticRuleType.HtmlFilteringRule:
            case CosmeticRuleType.JsInjectionRule:
            case NetworkRuleType.NetworkRule:
            case NetworkRuleType.HostRule:
                return cloneRule(root);
            default: {
                const unknown: never = root;
                throw new Error(`Unknown node type: ${(unknown as AnyNode).type}`);
            }
        }
    }

    /**
     * Checks clone equality, key order, and object independence for any AST
     * root, including standalone nodes that are not rules or lists.
     *
     * @param root AST root.
     *
     * @returns Clone violations.
     */
    public static checkClone(root: AnyNode): Violation[] {
        if (hasActiveCycle(root)) {
            return [InvariantChecker.violation(InvariantId.Clone, root.type, 'active recursion cycle')];
        }
        try {
            const clone = InvariantChecker.cloneAnyNode(root);
            const shared = new Set<object>();
            const collect = (value: unknown): void => {
                if (!value || typeof value !== 'object' || shared.has(value)) {
                    return;
                }
                shared.add(value);
                if (Array.isArray(value)) {
                    value.forEach(collect);
                } else {
                    Object.values(value).forEach(collect);
                }
            };
            collect(clone);
            let sharesObject = false;
            const inspect = (value: unknown): void => {
                if (!value || typeof value !== 'object' || sharesObject) {
                    return;
                }
                if (shared.has(value)) {
                    sharesObject = true;
                    return;
                }
                if (Array.isArray(value)) {
                    value.forEach(inspect);
                } else {
                    Object.values(value).forEach(inspect);
                }
            };
            inspect(root);
            if (sharesObject || JSON.stringify(root) !== JSON.stringify(clone) || !isDeepStrictEqual(root, clone)) {
                return [
                    InvariantChecker.violation(
                        InvariantId.Clone,
                        root.type,
                        firstDifference(root, clone) ?? 'clone shares an object',
                    ),
                ];
            }
            return [];
        } catch (error) {
            return [InvariantChecker.violation(InvariantId.Clone, root.type, `throws ${String(error)}`)];
        }
    }

    /**
     * Checks all invariants of one accepted rule.
     *
     * @param ast Parsed rule.
     * @param options Rule check options.
     *
     * @returns Rule violations and generated text.
     */
    public static checkRule(ast: AnyRule, options: RuleInvariantOptions): InvariantResult {
        const violations = InvariantChecker.checkTree(ast, {
            source: options.source,
            locations: options.locations,
        });
        const add = (invariant: InvariantId, detail: string): void => {
            if (!violations.some((violation) => violation.invariant === invariant)) {
                violations.push(InvariantChecker.violation(invariant, ast.type, detail));
            }
        };
        violations.push(...InvariantChecker.checkWalk(ast), ...InvariantChecker.checkClone(ast));
        let generated: string | null = null;
        try {
            generated = RuleGenerator.generate(ast);
        } catch (error) {
            add(InvariantId.Generate, `throws ${String(error)}`);
        }
        if (generated !== null) {
            const expected = canonicalText(options.source, ast.type, options.bodyParsing ?? false);
            const actual = canonicalText(generated, ast.type, options.bodyParsing ?? false);
            if (expected !== actual) {
                add(InvariantId.RoundTrip, `${JSON.stringify(options.source)} -> ${JSON.stringify(generated)}`);
            }
            try {
                const reparsed = options.reparse(generated);
                const second = RuleGenerator.generate(reparsed);
                if (second !== generated) {
                    add(InvariantId.Fixpoint, `${JSON.stringify(generated)} -> ${JSON.stringify(second)}`);
                }
                if (withoutLocations(reparsed) !== withoutLocations(ast)) {
                    add(
                        InvariantId.AstRoundTrip,
                        firstDifference(ast, reparsed) ?? `${ast.type} -> ${reparsed.type}`,
                    );
                }
            } catch (error) {
                add(InvariantId.Fixpoint, `generated text fails: ${String(error)}`);
            }
        }
        return {
            ast,
            error: null,
            violations,
            generated,
        };
    }

    /**
     * Checks location-neutral equivalence between two accepted ASTs.
     *
     * @param plain AST parsed without locations.
     * @param located AST parsed with locations.
     *
     * @returns Location-neutrality violations.
     */
    public static checkLocationNeutrality(plain: AnyRule, located: AnyRule): Violation[] {
        if (JSON.stringify(plain) === withoutLocations(located)) {
            return [];
        }
        return [
            InvariantChecker.violation(
                InvariantId.LocationNeutral,
                plain.type,
                firstDifference(plain, located) ?? 'AST differs beyond locations',
            ),
        ];
    }
}
