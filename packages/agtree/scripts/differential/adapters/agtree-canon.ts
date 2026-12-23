/* eslint-disable no-param-reassign */

import {
    type AnyRule,
    CommentRuleType,
    CosmeticRuleType,
    NetworkRuleType,
    parseDomainList,
    PIPE_MODIFIER_SEPARATOR,
    QuoteType,
    QuoteUtils,
    RuleCategory,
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
    CanonicalStyleAction,
    CanonicalSubtype,
    DomainModifierName,
} from '../canon';

/**
 * Body of a rule that removes a response header. The group is the header name.
 */
const RESPONSE_HEADER_BODY = /^responseheader\(([^()]*)\)$/u;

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
 * Domain fields needed for raw source extraction.
 */
export interface AstDomain extends LocatedNode {
    /**
     * Parsed domain value.
     */
    value: string;

    /**
     * Whether the domain is negated.
     */
    exception: boolean;
}

/**
 * Located text value on an AST node.
 */
interface AstValue extends LocatedNode {
    /**
     * Parsed text value.
     */
    value: string;
}

/**
 * Modifier fields needed for raw source extraction.
 */
interface AstModifier extends LocatedNode {
    /**
     * Modifier name and source offsets.
     */
    name: AstValue;

    /**
     * Modifier value and source offsets.
     */
    value?: AstValue;

    /**
     * Whether the modifier is negated.
     */
    exception?: boolean;
}

/**
 * Operations supplied by the AGTree version that owns the AST.
 */
export interface AstCanonicalizationTools {
    /**
     * Parses one raw domain-list value with source locations.
     */
    readonly parseDomains: (value: string) => AstDomain[] | string;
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
    quoteType?: QuoteType;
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
     * Quote characters for each released scriptlet quote type.
     */
    private static readonly QUOTE_CHARACTERS: Record<QuoteType, string> = {
        [QuoteType.None]: '',
        [QuoteType.Single]: "'",
        [QuoteType.Double]: '"',
        [QuoteType.Backtick]: '`',
    };

    /**
     * Default operations for the current AGTree AST.
     */
    public static readonly currentTools: AstCanonicalizationTools = {
        parseDomains: (value) => {
            try {
                return parseDomainList(value, 0, PIPE_MODIFIER_SEPARATOR).children;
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
            AgTreeCanon.fillComment(record, node, line);
            return record;
        }

        if ('exception' in node) {
            record.exception = node.exception;
        }
        if (node.category === RuleCategory.Network) {
            AgTreeCanon.fillNetwork(record, node, line, tools);
            return record;
        }
        if (node.category === RuleCategory.Cosmetic) {
            AgTreeCanon.fillCosmetic(record, node, line, tools);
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
     */
    private static fillComment(
        record: CanonicalRecord,
        node: Extract<AnyRule, { category: typeof RuleCategory.Comment }>,
        line: string,
    ): void {
        record.cls = CanonicalClass.Comment;
        switch (node.type) {
            case CommentRuleType.MetadataCommentRule:
                record.subtype = CanonicalSubtype.Metadata;
                break;
            case CommentRuleType.HintCommentRule:
                record.subtype = CanonicalSubtype.Hint;
                break;
            case CommentRuleType.PreProcessorCommentRule:
                record.subtype = CanonicalSubtype.Preparser;
                record[CanonicalField.PreDirective] = node.name.value;
                if (typeof node.name.end === 'number' && typeof node.end === 'number') {
                    const raw = line.slice(node.name.end, node.end);
                    record[CanonicalField.PreValue] = raw.startsWith(' ') || raw.startsWith('\t')
                        ? raw.slice(1)
                        : raw;
                } else {
                    record[CanonicalField.PreValue] = CanonicalSentinel.NotExposed;
                }
                break;
            default:
                record.subtype = CanonicalSubtype.Comment;
                break;
        }
    }

    /**
     * Fills network fields.
     *
     * @param record Canonical record.
     * @param node Network rule.
     * @param line Original input line.
     * @param tools Version-specific AST operations.
     */
    private static fillNetwork(
        record: CanonicalRecord,
        node: Extract<AnyRule, { category: typeof RuleCategory.Network }>,
        line: string,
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
            : AgTreeCanon.isRegexPattern(node.pattern.value);
        record[CanonicalField.NetAnchors] = CanonicalSentinel.NotExposed;
        record[CanonicalField.NetTypes] = CanonicalSentinel.NotExposed;
        const modifiers = AgTreeCanon.rawModifiers(
            node.modifiers?.children ?? [],
            line,
            typeof node.end === 'number' ? node.end : null,
        );
        record[CanonicalField.NetModifiers] = modifiers;
        record[CanonicalField.NetDomainLists] = modifiers === CanonicalSentinel.NotExposed
            ? CanonicalSentinel.NotExposed
            : AgTreeCanon.domainLists(modifiers, tools);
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
    ): CanonicalDomainList[] | CanonicalSentinel.NotExposed {
        const domainModifiers = new Set<string>(Object.values(DomainModifierName));
        const output: CanonicalDomainList[] = [];
        for (const [name, , value] of modifiers) {
            if (value === null || !domainModifiers.has(name.toLowerCase())) {
                continue;
            }
            const parsed = tools.parseDomains(value);
            if (typeof parsed === 'string') {
                output.push([name, parsed]);
                continue;
            }
            const items = AgTreeCanon.rawDomainItems(value, PIPE_MODIFIER_SEPARATOR, parsed);
            if (items === null) {
                return CanonicalSentinel.NotExposed;
            }
            output.push([name, items]);
        }
        return output;
    }

    /**
     * Fills cosmetic fields.
     *
     * @param record Canonical record.
     * @param node Cosmetic rule.
     * @param line Original input line.
     * @param tools Version-specific AST operations.
     */
    private static fillCosmetic(
        record: CanonicalRecord,
        node: Extract<AnyRule, { category: typeof RuleCategory.Cosmetic }>,
        line: string,
        tools: AstCanonicalizationTools,
    ): void {
        record.cls = CanonicalClass.Cosmetic;
        record[CanonicalField.CosDomains] = AgTreeCanon.cosmeticDomains(node, line);
        record[CanonicalField.CosSeparator] = node.separator.value;

        if (node.modifiers) {
            const modifierBoundary = AgTreeCanon.cosmeticModifierBoundary(node, line);
            const modifiers = AgTreeCanon.rawModifiers(node.modifiers.children, line, modifierBoundary);
            record[CanonicalField.NetModifiers] = modifiers;
            record[CanonicalField.NetDomainLists] = modifiers === CanonicalSentinel.NotExposed
                ? CanonicalSentinel.NotExposed
                : AgTreeCanon.domainLists(modifiers, tools);
        }

        switch (node.type) {
            case CosmeticRuleType.ElementHidingRule:
                record.subtype = CanonicalSubtype.Elemhide;
                record[CanonicalField.CosBody] = AgTreeCanon.sliceNode(node.body, line)
                    ?? CanonicalSentinel.NotExposed;
                break;
            case CosmeticRuleType.CssInjectionRule: {
                record.subtype = CanonicalSubtype.Css;
                record[CanonicalField.CosBody] = AgTreeCanon.sliceNode(node.body, line)
                    ?? CanonicalSentinel.NotExposed;
                const selector = AgTreeCanon.nodeValue(node.body.selectorList);
                if (node.body.mediaQueryList || selector === CanonicalSentinel.NotExposed) {
                    record[CanonicalField.CosStyle] = CanonicalSentinel.NotExposed;
                } else if (node.body.remove) {
                    record[CanonicalField.CosStyle] = [selector, CanonicalStyleAction.Remove, ''];
                } else {
                    const declarations = node.body.declarationList
                        ? AgTreeCanon.nodeValue(node.body.declarationList)
                        : CanonicalSentinel.NotExposed;
                    record[CanonicalField.CosStyle] = declarations === CanonicalSentinel.NotExposed
                        ? CanonicalSentinel.NotExposed
                        : [selector, CanonicalStyleAction.Style, declarations];
                }
                break;
            }
            case CosmeticRuleType.ScriptletInjectionRule:
                record.subtype = CanonicalSubtype.Scriptlet;
                AgTreeCanon.fillScriptlet(record, node.body.children, line);
                break;
            case CosmeticRuleType.HtmlFilteringRule: {
                const body = AgTreeCanon.sliceNode(node.body, line);
                // AGTree has no own rule type for `##^responseheader(name)`.
                const header = body?.match(RESPONSE_HEADER_BODY)?.[1];
                if (header !== undefined) {
                    record.subtype = CanonicalSubtype.ResponseHeader;
                    record[CanonicalField.RhHeader] = header;
                    break;
                }
                record.subtype = CanonicalSubtype.Html;
                record[CanonicalField.HtmlBody] = body ?? CanonicalSentinel.NotExposed;
                break;
            }
            case CosmeticRuleType.JsInjectionRule:
                record.subtype = CanonicalSubtype.Js;
                record[CanonicalField.CosBody] = AgTreeCanon.sliceNode(node.body, line)
                    ?? CanonicalSentinel.NotExposed;
                break;
            default:
                record.subtype = CanonicalSentinel.NotExposed;
                break;
        }
    }

    /**
     * Extracts raw modifier names, values, and negation flags.
     *
     * @param modifiers Ordered AST modifiers.
     * @param line Original input line.
     * @param lastBoundary End of the last modifier value.
     *
     * @returns Ordered canonical modifiers.
     */
    private static rawModifiers(
        modifiers: AstModifier[],
        line: string,
        lastBoundary: number | null,
    ): CanonicalModifier[] | CanonicalSentinel.NotExposed {
        const output: CanonicalModifier[] = [];
        for (let index = 0; index < modifiers.length; index += 1) {
            const modifier = modifiers[index];
            let value: string | CanonicalSentinel.NotExposed | null = null;
            if (modifier.value) {
                value = AgTreeCanon.rawModifierValue(modifiers, index, line, lastBoundary);
                if (value === CanonicalSentinel.NotExposed) {
                    return CanonicalSentinel.NotExposed;
                }
            }
            output.push([modifier.name.value, modifier.exception === true, value]);
        }
        return output;
    }

    /**
     * Reads one modifier value between its assignment and its source boundary.
     *
     * @param modifiers Ordered AST modifiers.
     * @param index Modifier index.
     * @param line Original input line.
     * @param lastBoundary End of the last modifier value.
     *
     * @returns Raw modifier value or not-exposed.
     */
    private static rawModifierValue(
        modifiers: AstModifier[],
        index: number,
        line: string,
        lastBoundary: number | null,
    ): string | CanonicalSentinel.NotExposed {
        const modifier = modifiers[index];
        const nameEnd = modifier.name.end;
        if (typeof nameEnd !== 'number') {
            return CanonicalSentinel.NotExposed;
        }
        const next = modifiers[index + 1];
        const nextStart = next?.name.start ?? next?.start;
        const searchEnd = modifier.end
            ?? (typeof nextStart === 'number' ? nextStart : line.length);
        const afterName = line.slice(nameEnd, searchEnd);
        const openParenOffset = afterName.indexOf('(');
        const assignmentOffset = afterName.indexOf('=');
        if (openParenOffset >= 0 && (assignmentOffset < 0 || openParenOffset < assignmentOffset)) {
            const openParen = nameEnd + openParenOffset;
            if (typeof modifier.end !== 'number' || modifier.end <= openParen + 1) {
                return CanonicalSentinel.NotExposed;
            }
            const closeParen = AgTreeCanon.parenthesizedValueEnd(line, modifier.value, openParen, modifier.end);
            if (closeParen < 0) {
                return CanonicalSentinel.NotExposed;
            }
            return line.slice(openParen + 1, closeParen);
        }
        if (assignmentOffset < 0) {
            return CanonicalSentinel.NotExposed;
        }
        const start = nameEnd + assignmentOffset + 1;
        let end: number | null = lastBoundary;
        if (next) {
            end = typeof nextStart === 'number' ? line.lastIndexOf(',', nextStart) : null;
        }
        if (end === null || end < start) {
            return CanonicalSentinel.NotExposed;
        }
        return line.slice(start, end);
    }

    /**
     * Finds the closing parenthesis of a parenthesized modifier value.
     *
     * Negated uBO modifiers end at the outer `:not(...)` wrapper, so the
     * modifier's own value location is used to anchor the inner closing
     * parenthesis. When value locations are unavailable, a balanced scan
     * skips escaped characters, character classes, and nested parentheses.
     *
     * @param line Original input line.
     * @param value Parsed modifier value, if located.
     * @param openParen Offset of the modifier value's opening parenthesis.
     * @param searchEnd End of the modifier source range.
     *
     * @returns Offset of the value's closing parenthesis, or -1.
     */
    private static parenthesizedValueEnd(
        line: string,
        value: AstValue | undefined,
        openParen: number,
        searchEnd: number,
    ): number {
        const valueEnd = value?.end;
        if (typeof valueEnd === 'number' && valueEnd > openParen && valueEnd <= searchEnd) {
            let closeParen = valueEnd;
            while (closeParen < searchEnd && /\s/u.test(line[closeParen])) {
                closeParen += 1;
            }
            if (line[closeParen] === ')') {
                return closeParen;
            }
        }

        let depth = 0;
        let inClass = false;
        for (let index = openParen + 1; index < searchEnd; index += 1) {
            const character = line[index];
            if (character === '\\') {
                index += 1;
            } else if (inClass) {
                if (character === ']') {
                    inClass = false;
                }
            } else if (character === '[') {
                inClass = true;
            } else if (character === '(') {
                depth += 1;
            } else if (character === ')') {
                if (depth === 0) {
                    return index;
                }
                depth -= 1;
            }
        }
        return -1;
    }

    /**
     * Checks whether a cosmetic rule starts with a bracketed modifier list.
     *
     * @param node Cosmetic rule.
     *
     * @returns Whether modifiers precede the rule's domains.
     */
    private static hasPrefixModifiers(
        node: Extract<AnyRule, { category: typeof RuleCategory.Cosmetic }>,
    ): boolean {
        const modifierStart = node.modifiers?.start;
        const anchor = node.domains.children[0]?.start ?? node.domains.start ?? node.separator.start;
        return typeof modifierStart === 'number'
            && typeof anchor === 'number'
            && modifierStart < anchor;
    }

    /**
     * Finds the closing bracket of a cosmetic modifier list.
     *
     * @param node Cosmetic rule.
     * @param line Original input line.
     *
     * @returns Closing bracket offset or null.
     */
    private static cosmeticModifierBoundary(
        node: Extract<AnyRule, { category: typeof RuleCategory.Cosmetic }>,
        line: string,
    ): number | null {
        if (!AgTreeCanon.hasPrefixModifiers(node)) {
            return null;
        }
        const anchor = node.domains.start ?? node.separator.start;
        if (typeof anchor !== 'number') {
            return null;
        }
        const boundary = line.lastIndexOf(']', anchor);
        return boundary < 0 ? null : boundary;
    }

    /**
     * Extracts cosmetic domains from their original source list.
     *
     * @param node Cosmetic rule.
     * @param line Original input line.
     *
     * @returns Raw domains or not-exposed.
     */
    private static cosmeticDomains(
        node: Extract<AnyRule, { category: typeof RuleCategory.Cosmetic }>,
        line: string,
    ): CanonicalDomain[] | CanonicalSentinel {
        const listEnd = node.separator.start;
        if (typeof node.start !== 'number' || typeof listEnd !== 'number') {
            return CanonicalSentinel.NotExposed;
        }
        let listStart = node.start;
        if (node.modifiers && AgTreeCanon.hasPrefixModifiers(node)) {
            const firstDomainStart = node.domains.children[0]?.start ?? listEnd;
            const modifierBoundary = line.lastIndexOf(']', firstDomainStart);
            if (modifierBoundary < 0) {
                return CanonicalSentinel.NotExposed;
            }
            listStart = modifierBoundary + 1;
        }
        const raw = line.slice(listStart, listEnd);
        const domains = node.domains.children.map((domain) => ({
            ...domain,
            start: typeof domain.start === 'number' ? domain.start - listStart : undefined,
            end: typeof domain.end === 'number' ? domain.end - listStart : undefined,
        }));
        return AgTreeCanon.rawDomainItems(raw, node.domains.separator, domains)
            ?? CanonicalSentinel.NotExposed;
    }

    /**
     * Reads raw domain items and removes only their negation markers.
     *
     * @param raw Raw domain-list text.
     * @param separator Domain-list separator.
     * @param domains Parsed domains with source offsets.
     *
     * @returns Raw domains or null when source spans are unavailable.
     */
    private static rawDomainItems(
        raw: string,
        separator: string,
        domains: AstDomain[],
    ): CanonicalDomain[] | null {
        if (domains.some((domain) => typeof domain.start !== 'number' || typeof domain.end !== 'number')) {
            return null;
        }
        const separators: number[] = [];
        for (let index = 1; index < domains.length; index += 1) {
            const position = raw.indexOf(separator, domains[index - 1].end!);
            if (position < 0 || position >= domains[index].start!) {
                return null;
            }
            separators.push(position);
        }

        const output: CanonicalDomain[] = [];
        for (let index = 0; index < domains.length; index += 1) {
            const domain = domains[index];
            const start = index === 0 ? 0 : separators[index - 1] + 1;
            const end = index === separators.length ? raw.length : separators[index];
            let text = raw.slice(start, end);
            if (domain.exception) {
                const negation = raw.lastIndexOf('~', domain.start!);
                if (negation < start || negation >= domain.start!) {
                    return null;
                }
                const offset = negation - start;
                text = text.slice(0, offset) + text.slice(offset + 1);
            }
            output.push([text, domain.exception]);
        }
        return output;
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
        let rawLists: (string | null)[][] | null = [];
        for (const list of lists) {
            const rawParameters: (string | null)[] = [];
            for (const parameter of list.children) {
                if (parameter === null) {
                    rawParameters.push(null);
                    continue;
                }
                const raw = AgTreeCanon.sliceNode(parameter, line);
                if (raw === null) {
                    rawLists = null;
                    break;
                }
                rawParameters.push(raw);
            }
            if (rawLists === null) {
                break;
            }
            rawLists.push(rawParameters);
        }
        const argsLists = lists.map((list) => list.children.map((parameter) => {
            if (parameter === null) {
                return null;
            }
            return parameter.quoteType === undefined
                ? QuoteUtils.removeQuotesAndUnescape(parameter.value)
                : parameter.value;
        }));
        const quotesLists = lists.map((list) => list.children.map((parameter) => (
            parameter === null ? '' : AgTreeCanon.quote(parameter)
        )));
        const multiple = lists.length > 1;
        record[CanonicalField.ScrArgsRaw] = rawLists === null
            ? CanonicalSentinel.NotExposed
            : (multiple ? rawLists : rawLists[0] ?? []) as CanonicalParameters;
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
     * @returns Node text or not-exposed when only child nodes are present.
     */
    private static nodeValue(node: TextNode): string | CanonicalSentinel.NotExposed {
        if (typeof node.raw === 'string') {
            return node.raw;
        }
        if (typeof node.value === 'string') {
            return node.value;
        }
        return CanonicalSentinel.NotExposed;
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
            return AgTreeCanon.QUOTE_CHARACTERS[parameter.quoteType] ?? '';
        }
        return AgTreeCanon.QUOTE_CHARACTERS[QuoteUtils.getStringQuoteType(parameter.value)];
    }

    /**
     * Mirrors the parser's regex-literal classification for released patterns.
     *
     * @param value Network pattern.
     *
     * @returns Whether the pattern is a regex literal.
     */
    private static isRegexPattern(value: string): boolean {
        if (value.length < 2 || value[0] !== '/') {
            return false;
        }
        let closing = value.length - 1;
        while (closing > 0 && AgTreeCanon.isAsciiLetter(value[closing])) {
            closing -= 1;
        }
        if (closing === 0 || value[closing] !== '/' || AgTreeCanon.isEscaped(value, closing)) {
            return false;
        }
        for (let index = 1; index < closing; index += 1) {
            if (value[index] === '/' && !AgTreeCanon.isEscaped(value, index)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Checks whether a character is an ASCII letter.
     *
     * @param character Single character.
     *
     * @returns Whether the character is an ASCII letter.
     */
    private static isAsciiLetter(character: string): boolean {
        return (character >= 'a' && character <= 'z')
            || (character >= 'A' && character <= 'Z');
    }

    /**
     * Checks whether a character is escaped by a preceding backslash.
     *
     * @param value Input text.
     * @param index Character offset.
     *
     * @returns Whether the character is escaped.
     */
    private static isEscaped(value: string, index: number): boolean {
        let backslashes = 0;
        for (let scan = index - 1; scan >= 0 && value[scan] === '\\'; scan -= 1) {
            backslashes += 1;
        }
        return backslashes % 2 === 1;
    }
}
