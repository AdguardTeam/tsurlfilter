/**
 * @file Compatibility table for Extended CSS pseudo-classes.
 */

import { NodeType, type PseudoClassSelector, type Value } from '../nodes';
import { COLON, OPEN_PARENTHESIS } from '../shared/constants';
import { isString } from '../shared/type-guards';
import { ProductCode } from '../vocabulary/product-codes';

import { CompatibilityTableBase } from './base';
import { ExtendedCssPseudoClassParentheses } from './extended-css-pseudo-class-types';
import { extendedCssPseudoClassesCompatibilityTableData } from './extended-css-pseudo-classes-compatibility-table-data';
import { type Platform, PRODUCT_PLATFORMS } from './platform';
import { type ExtendedCssPseudoClassDataSchema } from './schemas';
import { type CompatibilityTable } from './types';
import { ValidationContext } from './validators/types';

/**
 * Message ids of the validation issues.
 */
enum PseudoClassIssueId {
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
 * Compiled regular expressions of the `argumentFormat` fields.
 */
const ARGUMENT_PATTERNS = new Map<string, RegExp>();

/**
 * Compatibility table for Extended CSS pseudo-classes.
 */
class ExtendedCssPseudoClassesCompatibilityTable extends CompatibilityTableBase<ExtendedCssPseudoClassDataSchema> {
    /**
     * Creates a new instance of the compatibility table for Extended CSS pseudo-classes.
     *
     * @param data Compatibility table data.
     */
    constructor(data: CompatibilityTable<ExtendedCssPseudoClassDataSchema>) {
        super(data, ExtendedCssPseudoClassesCompatibilityTable.normalizeCase);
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
     * Gets the platforms to look a name up on. The case of the name matters only in some products, so
     * `Platform.Any` needs a lookup for each product.
     *
     * @param platform Platform of the query.
     *
     * @returns Platforms that do not combine products.
     */
    private static splitByProduct(platform: Platform): readonly Platform[] {
        return platform.product === ProductCode.Any ? PRODUCT_PLATFORMS : [platform];
    }

    /** @inheritdoc */
    public supports(name: string, platform: Platform): boolean {
        return ExtendedCssPseudoClassesCompatibilityTable.splitByProduct(platform)
            .some((item) => super.supports(name, item));
    }

    /** @inheritdoc */
    public queryAll(name: string, platform: Platform): ExtendedCssPseudoClassDataSchema[] {
        return ExtendedCssPseudoClassesCompatibilityTable.splitByProduct(platform)
            .flatMap((item) => super.queryAll(name, item));
    }

    /** @inheritdoc */
    public translate(name: string, platform: Platform): ExtendedCssPseudoClassDataSchema | null {
        // Every name belongs to one of the products, so there is nothing to translate
        return platform.product === ProductCode.Any ? this.query(name, platform) : super.translate(name, platform);
    }

    /**
     * Parses a pseudo-class string.
     *
     * @param data Pseudo-class with or without the colon, e.g. `:upward(2)`.
     *
     * @returns Pseudo-class node with locations, or null if the string is not a pseudo-class.
     */
    private static parse(data: string): PseudoClassSelector | null {
        const match = PSEUDO_CLASS_PATTERN.exec(data);
        if (!match) {
            return null;
        }

        const [, name, argument] = match;
        const nameStart = data.startsWith(COLON) ? COLON.length : 0;
        const nameEnd = nameStart + name.length;
        const node: PseudoClassSelector = {
            type: NodeType.PseudoClassSelector,
            name: {
                type: NodeType.Value,
                value: name,
                start: nameStart,
                end: nameEnd,
            },
            start: 0,
            end: data.length,
        };

        if (argument !== undefined) {
            const argumentStart = nameEnd + OPEN_PARENTHESIS.length;
            node.argument = {
                type: NodeType.Value,
                value: argument,
                start: argumentStart,
                end: argumentStart + argument.length,
            };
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

        let node: PseudoClassSelector | null;

        if (isString(data)) {
            node = ExtendedCssPseudoClassesCompatibilityTable.parse(data);
            if (!node) {
                const { baseOffset } = ctx;
                ctx.addError(PseudoClassIssueId.InvalidSyntax, undefined, baseOffset, baseOffset + data.length);
                return;
            }
        } else {
            node = data;
        }

        const name = node.name.value;
        let result: ValidationContext | undefined;

        for (const item of ExtendedCssPseudoClassesCompatibilityTable.splitByProduct(platform)) {
            const entry = this.query(name, item);
            if (entry) {
                const entryCtx = new ValidationContext(ctx.baseOffset);
                ExtendedCssPseudoClassesCompatibilityTable.validateEntry(node, entry, entryCtx);
                if (entryCtx.valid) {
                    result = entryCtx;
                    break;
                }
                result ??= entryCtx;
            }
        }

        if (!result) {
            ctx.addErrorFromNode(PseudoClassIssueId.NotSupported, node.name, {
                pseudoClass: name,
                platform: platform.toHumanReadable(),
            });
            return;
        }

        ctx.addIssues(result);
    }

    /**
     * Gets the compiled form of an `argumentFormat`.
     *
     * @param format Regular expression as text.
     *
     * @returns Regular expression.
     */
    private static getArgumentPattern(format: string): RegExp {
        let pattern = ARGUMENT_PATTERNS.get(format);
        if (!pattern) {
            pattern = new RegExp(format);
            ARGUMENT_PATTERNS.set(format, pattern);
        }
        return pattern;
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
        entry: ExtendedCssPseudoClassDataSchema,
        ctx: ValidationContext,
    ): void {
        const pseudoClass = node.name.value;

        if (entry.removed) {
            ctx.addErrorFromNode(PseudoClassIssueId.Removed, node.name, {
                pseudoClass,
                message: entry.removalMessage,
            });
            return;
        }

        if (entry.deprecated) {
            ctx.addWarningFromNode(PseudoClassIssueId.Deprecated, node.name, {
                pseudoClass,
                message: entry.deprecationMessage,
            });
        }

        const { argument } = node;

        if (!argument) {
            if (entry.parentheses === ExtendedCssPseudoClassParentheses.Required) {
                ctx.addErrorFromNode(
                    entry.argumentType
                        ? PseudoClassIssueId.ArgumentRequired
                        : PseudoClassIssueId.ParenthesesRequired,
                    node.name,
                    { pseudoClass },
                );
            }
            return;
        }

        if (entry.parentheses === ExtendedCssPseudoClassParentheses.Forbidden) {
            ctx.addErrorFromNode(PseudoClassIssueId.ParenthesesNotAllowed, argument, { pseudoClass });
            return;
        }

        ExtendedCssPseudoClassesCompatibilityTable.validateArgument(pseudoClass, argument, entry, ctx);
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
        entry: ExtendedCssPseudoClassDataSchema,
        ctx: ValidationContext,
    ): void {
        const { value } = argument;

        if (!entry.argumentType) {
            if (value) {
                ctx.addErrorFromNode(PseudoClassIssueId.ArgumentNotAllowed, argument, { pseudoClass });
            }
            return;
        }

        if (!value.trim()) {
            if (value || entry.parentheses === ExtendedCssPseudoClassParentheses.Required) {
                ctx.addErrorFromNode(PseudoClassIssueId.ArgumentRequired, argument, { pseudoClass });
            }
            return;
        }

        if (
            entry.argumentFormat
            && !ExtendedCssPseudoClassesCompatibilityTable.getArgumentPattern(entry.argumentFormat).test(value)
        ) {
            ctx.addErrorFromNode(PseudoClassIssueId.InvalidArgument, argument, { pseudoClass, argument: value });
        }
    }
}

/**
 * Compatibility table instance for Extended CSS pseudo-classes.
 */
export const extendedCssPseudoClassesCompatibilityTable = new ExtendedCssPseudoClassesCompatibilityTable(
    extendedCssPseudoClassesCompatibilityTableData,
);
