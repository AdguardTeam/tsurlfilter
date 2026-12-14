/**
 * @file Error thrown when a CSS injection declaration block is empty.
 */

import { AdblockSyntaxError } from './adblock-syntax-error';

/**
 * Error message used when a `#$#` body has braces but no declaration between
 * them. The rule dispatcher treats this as an ABP snippet (4.x behaviour)
 * instead of surfacing the error, because `{}` is common snippet argument
 * text.
 */
export const EMPTY_DECLARATION_LIST_MESSAGE = 'CSS injection declaration list is empty';

/**
 * Syntax error used to distinguish an empty CSS declaration block from other
 * CSS injection errors without inspecting the error message.
 */
export class EmptyDeclarationListError extends AdblockSyntaxError {
    /**
     * Constructs a new `EmptyDeclarationListError` instance.
     *
     * @param start Start offset of the error.
     * @param end End offset of the error.
     */
    constructor(start: number, end: number) {
        super(EMPTY_DECLARATION_LIST_MESSAGE, start, end);
    }
}
