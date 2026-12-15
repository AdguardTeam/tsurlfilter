/* eslint-disable no-param-reassign */

import {
    type AnyRule,
    CommentRuleType,
    CosmeticRuleType,
    NetworkRuleType,
    parseDomainList,
    PIPE_MODIFIER_SEPARATOR,
    RuleCategory,
    RuleGenerator,
    ValueKind,
} from '../../../src';
import {
    CanonicalClass,
    type CanonicalDomain,
    type CanonicalDomainList,
    CanonicalField,
    type CanonicalModifier,
    type CanonicalParameters,
    type CanonicalRecord,
    CanonicalRecords,
    CanonicalSentinel,
    CanonicalSubtype,
} from '../canon';

/**
 * Operations supplied by the AGTree version that owns the AST.
 */
export interface AstCanonicalizationTools {
    /**
     * Generates rule text from an AST.
     */
    readonly generate: (node: unknown) => string;

    /**
     * Parses one raw domain-list value.
     */
    readonly parseDomains: (value: string) => CanonicalDomain[] | string;
}

/**
 * Source offsets on an AST node.
 */
interface LocatedNode {
    /**
     * Source start offset.
     */
    start?: number;

    /**
     * Source end offset.
     */
    end?: number;
}

/**
 * Raw and parsed text stored by an AST node.
 */
interface TextNode {
    /**
     * Parsed node text.
     */
    value?: unknown;

    /**
     * Raw node text.
     */
    raw?: unknown;
}

/**
 * Scriptlet parameter fields used by the canonicalizer.
 */
interface ScriptletParameter extends LocatedNode {
    /**
     * Parsed parameter value.
     */
    value: string;

    /**
     * Source quote kind.
     */
    quoteType?: string;
}

/**
 * One scriptlet parameter list.
 */
interface ScriptletParameterList {
    /**
     * Ordered parameters and empty slots.
     */
    children: (ScriptletParameter | null)[];
}

/**
 * Converts current and released AGTree AST shapes to canonical records.
 */
export class AgTreeCanon {
    /**
     * Default operations for the current AGTree AST.
     */
    public static readonly currentTools: AstCanonicalizationTools = {
        generate: (node) => RuleGenerator.generate(node as AnyRule),
        parseDomains: (value) => {
            try {
                return parseDomainList(value, 0, PIPE_MODIFIER_SEPARATOR).children.map((domain) => [
                    domain.value,
                    domain.exception,
                ]);
            } catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
        },
    };

    /**
     * Converts a parsed AGTree rule to its canonical representation.
     *
     * @param node Parsed rule.
     * @param line Original input line.
     * @param tools Version-specific AST operations.
     *
     * @returns Canonical record.
     */
    public static toRecord(
        node: AnyRule,
        line: string,
        tools: AstCanonicalizationTools = AgTreeCanon.currentTools,
    ): CanonicalRecord {
        const record = CanonicalRecords.blank();
        record.accepted = node.category !== RuleCategory.Invalid;

        if (node.category === RuleCategory.Invalid) {
            record.cls = CanonicalSentinel.NotExposed;
            record.error = node.error.message;
            return record;
        }
        if (node.category === RuleCategory.Empty) {
            record.cls = CanonicalClass.Empty;
            return record;
        }
        if (node.category === RuleCategory.Raw) {
            record.cls = CanonicalClass.Ignored;
            return record;
        }
        if (node.category === RuleCategory.Comment) {
            AgTreeCanon.fillComment(record, node, line, tools);
            return record;
        }

        if ('exception' in node) {
            record.exception = node.exception;
        }
        if (node.category === RuleCategory.Network) {
            AgTreeCanon.fillNetwork(record, node, tools);
            return record;
        }
        if (node.category === RuleCategory.Cosmetic) {
            AgTreeCanon.fillCosmetic(record, node, line);
            return record;
        }

        record.cls = CanonicalClass.Unknown;
        return record;
    }

    /**
     * Creates a rejection record.
     *
     * @param error Parser error.
     * @param cls Class detected before the error, if available.
     *
     * @returns Canonical rejection record.
     */
    public static toErrorRecord(error: unknown, cls: CanonicalClass | CanonicalSentinel): CanonicalRecord {
        const record = CanonicalRecords.blank();
        record.cls = cls;
        record.accepted = false;
        record.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        record.unsupported = /not supported|unsupported/iu.test(record.error);
        return record;
    }

    /**
     * Fills comment and preprocessor fields.
     *
     * @param record Canonical record.
     * @param node Comment rule.
     * @param line Original input line.
     * @param tools Version-specific AST operations.
     */
    private static fillComment(
        record: CanonicalRecord,
        node: Extract<AnyRule, { category: typeof RuleCategory.Comment }>,
        line: string,
        tools: AstCanonicalizationTools,
    ): void {
        record.cls = CanonicalClass.Comment;
        switch (node.type) {
            case CommentRuleType.MetadataCommentRule:
                record.subtype = CanonicalSubtype.Metadata;
                break;
            case CommentRuleType.HintCommentRule:
                record.subtype = CanonicalSubtype.Hint;
                break;
            case CommentRuleType.PreProcessorCommentRule: {
                record.subtype = CanonicalSubtype.Preparser;
                record[CanonicalField.PreDirective] = node.name.value;
                if (!node.params) {
                    record[CanonicalField.PreValue] = '';
                } else if (node.params.type === 'Value') {
                    record[CanonicalField.PreValue] = node.params.value.trim();
                } else {
                    const generated = tools.generate(node);
                    const directiveEnd = generated.indexOf(node.name.value) + node.name.value.length;
                    record[CanonicalField.PreValue] = generated.slice(directiveEnd).trim();
                }
                break;
            }
            default:
                record.subtype = CanonicalSubtype.Comment;
                break;
        }
        if (record[CanonicalField.PreValue] === CanonicalSentinel.NotApplicable && line.startsWith('!#')) {
            record[CanonicalField.PreValue] = CanonicalSentinel.NotExposed;
        }
    }

    /**
     * Fills network fields.
     *
     * @param record Canonical record.
     * @param node Network rule.
     * @param tools Version-specific AST operations.
     */
    private static fillNetwork(
        record: CanonicalRecord,
        node: Extract<AnyRule, { category: typeof RuleCategory.Network }>,
        tools: AstCanonicalizationTools,
    ): void {
        record.cls = CanonicalClass.Network;
        if (node.type === NetworkRuleType.HostRule) {
            record.subtype = CanonicalSubtype.Host;
            record[CanonicalField.NetPattern] = CanonicalSentinel.NotExposed;
            record[CanonicalField.NetIsRegex] = CanonicalSentinel.NotExposed;
            record[CanonicalField.NetAnchors] = CanonicalSentinel.NotExposed;
            return;
        }

        record.subtype = CanonicalSubtype.Network;
        record[CanonicalField.NetPattern] = node.pattern.value;
        record[CanonicalField.NetIsRegex] = 'kind' in node.pattern
            ? node.pattern.kind === ValueKind.Regex
            : node.pattern.value.length >= 2
                && node.pattern.value.startsWith('/')
                && node.pattern.value.endsWith('/');
        record[CanonicalField.NetAnchors] = CanonicalSentinel.NotExposed;
        record[CanonicalField.NetTypes] = CanonicalSentinel.NotExposed;
        const modifiers: CanonicalModifier[] = (node.modifiers?.children ?? []).map((modifier) => [
            modifier.name.value,
            modifier.exception === true,
            modifier.value ? modifier.value.value : null,
        ]);
        record[CanonicalField.NetModifiers] = modifiers;
        record[CanonicalField.NetDomainLists] = AgTreeCanon.domainLists(modifiers, tools);
    }

    /**
     * Converts domain modifiers without changing their raw order or spelling.
     *
     * @param modifiers Ordered modifiers.
     * @param tools Version-specific AST operations.
     *
     * @returns Ordered domain lists.
     */
    private static domainLists(
        modifiers: CanonicalModifier[],
        tools: AstCanonicalizationTools,
    ): CanonicalDomainList[] {
        const domainModifiers = new Set(['domain', 'from', 'to', 'denyallow']);
        return modifiers
            .filter(([name, , value]) => value !== null && domainModifiers.has(name.toLowerCase()))
            .map(([name, , value]) => [name, tools.parseDomains(value!)]);
    }

    /**
     * Fills cosmetic fields.
     *
     * @param record Canonical record.
     * @param node Cosmetic rule.
     * @param line Original input line.
     */
    private static fillCosmetic(
        record: CanonicalRecord,
        node: Extract<AnyRule, { category: typeof RuleCategory.Cosmetic }>,
        line: string,
    ): void {
        record.cls = CanonicalClass.Cosmetic;
        record[CanonicalField.CosDomains] = (node.domains?.children ?? []).map((domain) => [
            domain.value,
            domain.exception,
        ]);
        record[CanonicalField.CosSeparator] = node.separator.value;

        switch (node.type) {
            case CosmeticRuleType.ElementHidingRule:
                record.subtype = CanonicalSubtype.Elemhide;
                record[CanonicalField.CosBody] = AgTreeCanon.sliceNode(node.body, line)
                    ?? AgTreeCanon.nodeValue(node.body.selectorList);
                break;
            case CosmeticRuleType.CssInjectionRule: {
                record.subtype = CanonicalSubtype.Css;
                record[CanonicalField.CosBody] = AgTreeCanon.sliceNode(node.body, line) ?? '';
                const selector = AgTreeCanon.nodeValue(node.body.selectorList);
                if (node.body.mediaQueryList) {
                    record[CanonicalField.CosStyle] = CanonicalSentinel.NotExposed;
                } else if (node.body.remove) {
                    record[CanonicalField.CosStyle] = [selector, 'remove', ''];
                } else {
                    const declarations = node.body.declarationList
                        ? AgTreeCanon.nodeValue(node.body.declarationList)
                        : CanonicalSentinel.NotExposed;
                    record[CanonicalField.CosStyle] = declarations === CanonicalSentinel.NotExposed
                        ? CanonicalSentinel.NotExposed
                        : [selector, 'style', declarations];
                }
                break;
            }
            case CosmeticRuleType.ScriptletInjectionRule:
                record.subtype = CanonicalSubtype.Scriptlet;
                AgTreeCanon.fillScriptlet(record, node.body.children, line);
                break;
            case CosmeticRuleType.HtmlFilteringRule:
                record.subtype = CanonicalSubtype.Html;
                record[CanonicalField.HtmlBody] = AgTreeCanon.nodeValue(node.body);
                break;
            case CosmeticRuleType.JsInjectionRule:
                record.subtype = CanonicalSubtype.Js;
                record[CanonicalField.CosBody] = AgTreeCanon.nodeValue(node.body);
                break;
            default:
                record.subtype = CanonicalSentinel.NotExposed;
                break;
        }
    }

    /**
     * Fills scriptlet arguments and their source spelling.
     *
     * @param record Canonical record.
     * @param lists Scriptlet parameter lists.
     * @param line Original input line.
     */
    private static fillScriptlet(
        record: CanonicalRecord,
        lists: ScriptletParameterList[],
        line: string,
    ): void {
        const rawLists = lists.map((list) => list.children.map((parameter) => {
            if (parameter === null) {
                return null;
            }
            return AgTreeCanon.sliceNode(parameter, line) ?? parameter.value;
        }));
        const argsLists = lists.map((list) => list.children.map((parameter) => {
            if (parameter === null) {
                return null;
            }
            return parameter.quoteType === undefined
                ? AgTreeCanon.unquote(parameter.value)
                : parameter.value;
        }));
        const quotesLists = lists.map((list) => list.children.map((parameter) => (
            parameter === null ? '' : AgTreeCanon.quote(parameter)
        )));
        const multiple = lists.length > 1;
        record[CanonicalField.ScrArgsRaw] = (multiple ? rawLists : rawLists[0] ?? []) as CanonicalParameters;
        record[CanonicalField.ScrArgs] = (multiple ? argsLists : argsLists[0] ?? []) as CanonicalParameters;
        record[CanonicalField.ScrQuotes] = (multiple ? quotesLists : quotesLists[0] ?? []) as CanonicalParameters;
        record[CanonicalField.ScrName] = argsLists[0]?.[0] ?? '';
    }

    /**
     * Gets a node's raw source slice when locations are available.
     *
     * @param node AST node.
     * @param line Original input line.
     *
     * @returns Raw source text or null.
     */
    private static sliceNode(node: LocatedNode, line: string): string | null {
        return typeof node.start === 'number' && typeof node.end === 'number'
            ? line.slice(node.start, node.end)
            : null;
    }

    /**
     * Reads a raw or value node.
     *
     * @param node AST value.
     *
     * @returns Node text.
     */
    private static nodeValue(node: TextNode): string {
        if (typeof node.raw === 'string') {
            return node.raw;
        }
        return typeof node.value === 'string' ? node.value : '';
    }

    /**
     * Gets the source quote character for a released or current parameter.
     *
     * @param parameter Scriptlet parameter.
     *
     * @returns Quote character or an empty string.
     */
    private static quote(parameter: ScriptletParameter): string {
        if (parameter.quoteType !== undefined) {
            return {
                none: '', single: "'", double: '"', backtick: '`',
            }[parameter.quoteType] ?? '';
        }
        const first = parameter.value[0];
        const last = parameter.value[parameter.value.length - 1];
        return (first === '"' || first === "'" || first === '`') && last === first ? first : '';
    }

    /**
     * Removes one pair of outer quotes from a released parameter value.
     *
     * @param value Parameter value.
     *
     * @returns Unquoted value.
     */
    private static unquote(value: string): string {
        const quote = AgTreeCanon.quote({ value });
        return quote && value.length >= 2 ? value.slice(1, -1) : value;
    }
}
