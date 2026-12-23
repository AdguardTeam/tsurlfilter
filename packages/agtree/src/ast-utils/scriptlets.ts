/**
 * @file Utility functions for working with scriptlet nodes.
 */

import { NodeType, type ParameterList } from '../nodes';
import { EMPTY, ESCAPE_CHARACTER, SINGLE_QUOTE } from '../utils/constants';
import { QUOTE_SET, QuoteType } from '../utils/quotes';
import { isNull, isUndefined } from '../utils/type-guards';

/**
 * Function to transform a parameter of the scriptlet node.
 *
 * @param param Parameter to transform or null if the parameter is not present.
 *
 * @returns Transformed parameter or null if the parameter should be removed.
 */
type ParamTransformer = (param: string | null) => string | null;

/**
 * Get name of the scriptlet from the scriptlet node.
 *
 * @param scriptletNode Scriptlet node to get name of.
 *
 * @returns Name of the scriptlet.
 *
 * @throws If the scriptlet is empty.
 */
export function getScriptletName(scriptletNode: ParameterList): string {
    if (scriptletNode.children.length === 0) {
        throw new Error('Empty scriptlet');
    }

    return scriptletNode.children[0]?.value ?? EMPTY;
}

/**
 * Transform the nth argument of the scriptlet node.
 *
 * @param scriptletNode Scriptlet node to transform argument of.
 * @param index Index of the argument to transform (index 0 is the scriptlet name).
 * @param transform Function to transform the argument.
 */
export function transformNthScriptletArgument(
    scriptletNode: ParameterList,
    index: number,
    transform: ParamTransformer,
): void {
    const child = scriptletNode.children[index];

    if (!isUndefined(child)) {
        const transformed = transform(child?.value ?? null);

        if (isNull(transformed)) {
            // eslint-disable-next-line no-param-reassign
            scriptletNode.children[index] = null;
            return;
        }

        if (isNull(child)) {
            // eslint-disable-next-line no-param-reassign
            scriptletNode.children[index] = {
                type: NodeType.Parameter,
                value: transformed,
                quoteType: QuoteType.None,
            };

            return;
        }

        child.value = transformed;
    }
}

/**
 * Transform all arguments of the scriptlet node.
 *
 * @param scriptletNode Scriptlet node to transform arguments of.
 * @param transform Function to transform the arguments.
 */
export function transformAllScriptletArguments(
    scriptletNode: ParameterList,
    transform: ParamTransformer,
): void {
    for (let i = 0; i < scriptletNode.children.length; i += 1) {
        transformNthScriptletArgument(scriptletNode, i, transform);
    }
}

/**
 * Set name of the scriptlet.
 * Modifies input `scriptletNode` if needed.
 *
 * @param scriptletNode Scriptlet node to set name of.
 * @param name Name to set.
 */
export function setScriptletName(scriptletNode: ParameterList, name: string): void {
    transformNthScriptletArgument(scriptletNode, 0, () => name);
}

/**
 * Tests whether a raw parameter has a matching quote escaped by an odd number
 * of backslashes.
 *
 * @param value Raw parameter value.
 *
 * @returns Whether the parameter has an escaped closing quote.
 */
function hasEscapedClosingQuote(value: string): boolean {
    const quote = value[0];
    if (!QUOTE_SET.has(quote)) {
        return false;
    }

    let escaped = false;
    for (let i = 1; i < value.length; i += 1) {
        if (value[i] === quote) {
            return escaped;
        }

        if (escaped) {
            escaped = false;
        } else if (value[i] === ESCAPE_CHARACTER) {
            escaped = true;
        }
    }

    return false;
}

/**
 * Tests whether a parameter is a raw text that starts with the given quote and
 * has an escaped closing quote, e.g. `'\\'`. The same quote cannot enclose it.
 *
 * @param child Parameter, or `null` for an empty one.
 * @param quote Quote character.
 *
 * @returns Whether the parameter needs another quote.
 */
function needsOtherQuote(child: ParameterList['children'][number], quote: string): boolean {
    return !isNull(child)
        && child.quoteType === QuoteType.None
        && child.value[0] === quote
        && hasEscapedClosingQuote(child.value);
}

/**
 * Set quote type of the scriptlet parameters. All parameters get double quotes
 * instead of single quotes when a parameter cannot be in single quotes.
 *
 * @param scriptletNode Scriptlet node to set quote type of.
 * @param preferredQuoteType Preferred quote type.
 */
export function setScriptletQuoteType(scriptletNode: ParameterList, preferredQuoteType: QuoteType): void {
    const quoteType = preferredQuoteType === QuoteType.Single
        && scriptletNode.children.some((child) => needsOtherQuote(child, SINGLE_QUOTE))
        ? QuoteType.Double
        : preferredQuoteType;

    for (let i = 0; i < scriptletNode.children.length; i += 1) {
        const child = scriptletNode.children[i];

        // `null` represents an empty parameter. Materialize it as an explicit
        // empty-valued parameter so it is still quoted on output (e.g. `''`).
        if (isNull(child)) {
            // eslint-disable-next-line no-param-reassign
            scriptletNode.children[i] = {
                type: NodeType.Parameter,
                value: EMPTY,
                quoteType,
            };

            continue;
        }

        // `Parameter.value` is already the clean, unquoted value — only record
        // the desired quote type. The generator performs the escaping/wrapping.
        child.quoteType = quoteType;
    }
}
