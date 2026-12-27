/**
 * @file Compatibility table for CSS pseudo-classes.
 */

import { NodeType, type PseudoClassSelector, type Value } from '../nodes';
import { isString } from '../utils/type-guards';

import { CompatibilityTableBase } from './base';
import { CssPseudoClassParentheses } from './css-pseudo-class-types';
import { cssPseudoClassesCompatibilityTableData } from './css-pseudo-classes-compatibility-table-data';
import { Platform, ProductCode } from './platform';
import { type CssPseudoClassDataSchema } from './schemas';
import { type CompatibilityTable } from './types';
import { ValidationContext } from './validators/types';

/**
 * Message ids of the validation issues.
 */
enum CssPseudoClassIssueId {
    ArgumentNotAllowed = 'PSEUDO_CLASS_ARGUMENT_NOT_ALLOWED',
    ArgumentRequired = 'PSEUDO_CLASS_ARGUMENT_REQUIRED',
    Deprecated = 'PSEUDO_CLASS_DEPRECATED',
    InvalidArgument = 'PSEUDO_CLASS_INVALID_ARGUMENT',
    InvalidSyntax = 'PSEUDO_CLASS_INVALID_SYNTAX',
    NotSupported = 'PSEUDO_CLASS_NOT_SUPPORTED',
    ParenthesesNotAllowed = 'PSEUDO_CLASS_PARENTHESES_NOT_ALLOWED',
    ParenthesesRequired = 'PSEUDO_CLASS_PARENTHESES_REQUIRED',
    Removed = 'PSEUDO_CLASS_REMOVED',
}

/**
 * Parts of a pseudo-class string: name and argument.
 */
const PSEUDO_CLASS_PATTERN = /^:?(-?[a-z][\w-]*)(?:\(([\s\S]*)\))?$/i;

/**
 * Compatibility table for CSS pseudo-classes.
 */
class CssPseudoClassesCompatibilityTable extends CompatibilityTableBase<CssPseudoClassDataSchema> {
    /**
     * Creates a new instance of the compatibility table for CSS pseudo-classes.
     *
     * @param data Compatibility table data.
     */
    constructor(data: CompatibilityTable<CssPseudoClassDataSchema>) {
        super(data, CssPseudoClassesCompatibilityTable.normalizeCase);
    }

    /**
     * Converts the name to lowercase for AdGuard, the only product that ignores the case of names.
     *
     * @param name Pseudo-class name.
     * @param platform Platform of the lookup.
     *
     * @returns Name to look up.
     */
    private static normalizeCase(name: string, platform?: Platform): string {
        return platform?.product === ProductCode.Adg ? name.toLowerCase() : name;
    }

    /**
     * Parses a pseudo-class string.
     *
     * @param data Pseudo-class with or without the colon, e.g. `:upward(2)`.
     *
     * @returns Pseudo-class node or null if the string is not a pseudo-class.
     */
    private static parse(data: string): PseudoClassSelector | null {
        const match = PSEUDO_CLASS_PATTERN.exec(data);
        if (!match) {
            return null;
        }

        const [, name, argument] = match;
        const node: PseudoClassSelector = {
            type: NodeType.PseudoClassSelector,
            name: { type: NodeType.Value, value: name },
        };

        if (argument !== undefined) {
            node.argument = { type: NodeType.Value, value: argument };
        }

        return node;
    }

    /**
     * Validates a pseudo-class against the compatibility table. It does not check the position in the selector,
     * nor the selectors in the argument.
     *
     * For `Platform.Any`, it is enough that the pseudo-class is valid in one product.
     *
     * @param data Pseudo-class node, or string with or without the colon, e.g. `:upward(2)`.
     * @param ctx Validation context to collect issues into.
     * @param platform Platform to validate against.
     */
    public validate(data: string | PseudoClassSelector, ctx: ValidationContext, platform?: Platform): void {
        if (platform === undefined) {
            throw new Error('Platform is required for pseudo-class validation');
        }

        const node = isString(data) ? CssPseudoClassesCompatibilityTable.parse(data) : data;
        if (!node) {
            ctx.addError(CssPseudoClassIssueId.InvalidSyntax);
            return;
        }

        const name = node.name.value;
        // The case of the name matters only in some products, so each product needs its own lookup
        const platforms = platform.product === ProductCode.Any
            ? [Platform.AdgAny, Platform.UboAny, Platform.AbpAny]
            : [platform];
        const entries = platforms.flatMap((item) => this.query(name, item) ?? []);

        if (entries.length === 0) {
            ctx.addErrorFromNode(CssPseudoClassIssueId.NotSupported, node.name, {
                pseudoClass: name,
                platform: platform.toHumanReadable(),
            });
            return;
        }

        const results = entries.map((entry) => {
            const entryCtx = new ValidationContext(ctx.baseOffset);
            CssPseudoClassesCompatibilityTable.validateEntry(node, entry, entryCtx);
            return entryCtx;
        });
        const result = results.find(({ valid }) => valid) ?? results[0];

        for (const issue of result.issues ?? []) {
            if (issue.type === 'error') {
                ctx.addError(issue.messageId, issue.data, issue.start, issue.end);
            } else {
                ctx.addWarning(issue.messageId, issue.data, issue.start, issue.end);
            }
        }
    }

    /**
     * Validates a pseudo-class against the data of one platform.
     *
     * @param node Pseudo-class node.
     * @param entry Compatibility data of the pseudo-class.
     * @param ctx Validation context to collect issues into.
     */
    private static validateEntry(
        node: PseudoClassSelector,
        entry: CssPseudoClassDataSchema,
        ctx: ValidationContext,
    ): void {
        const pseudoClass = node.name.value;

        if (entry.removed) {
            ctx.addErrorFromNode(CssPseudoClassIssueId.Removed, node.name, {
                pseudoClass,
                message: entry.removalMessage,
            });
            return;
        }

        if (entry.deprecated) {
            ctx.addWarningFromNode(CssPseudoClassIssueId.Deprecated, node.name, {
                pseudoClass,
                message: entry.deprecationMessage,
            });
        }

        const { argument } = node;

        if (!argument) {
            if (entry.parentheses === CssPseudoClassParentheses.Required) {
                ctx.addErrorFromNode(
                    entry.argumentType
                        ? CssPseudoClassIssueId.ArgumentRequired
                        : CssPseudoClassIssueId.ParenthesesRequired,
                    node.name,
                    { pseudoClass },
                );
            }
            return;
        }

        if (entry.parentheses === CssPseudoClassParentheses.Forbidden) {
            ctx.addErrorFromNode(CssPseudoClassIssueId.ParenthesesNotAllowed, argument, { pseudoClass });
            return;
        }

        CssPseudoClassesCompatibilityTable.validateArgument(pseudoClass, argument, entry, ctx);
    }

    /**
     * Validates the text between the parentheses.
     *
     * @param pseudoClass Name of the pseudo-class.
     * @param argument Argument node, its value can be empty.
     * @param entry Compatibility data of the pseudo-class.
     * @param ctx Validation context to collect issues into.
     */
    private static validateArgument(
        pseudoClass: string,
        argument: Value,
        entry: CssPseudoClassDataSchema,
        ctx: ValidationContext,
    ): void {
        const { value } = argument;

        if (!entry.argumentType) {
            if (value) {
                ctx.addErrorFromNode(CssPseudoClassIssueId.ArgumentNotAllowed, argument, { pseudoClass });
            }
            return;
        }

        if (!value.trim()) {
            if (value || entry.parentheses === CssPseudoClassParentheses.Required) {
                ctx.addErrorFromNode(CssPseudoClassIssueId.ArgumentRequired, argument, { pseudoClass });
            }
            return;
        }

        if (entry.argumentFormat && !new RegExp(entry.argumentFormat).test(value)) {
            ctx.addErrorFromNode(CssPseudoClassIssueId.InvalidArgument, argument, { pseudoClass, argument: value });
        }
    }
}

/**
 * Compatibility table instance for CSS pseudo-classes.
 */
export const cssPseudoClassesCompatibilityTable = new CssPseudoClassesCompatibilityTable(
    cssPseudoClassesCompatibilityTableData,
);
