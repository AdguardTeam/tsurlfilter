/**
 * @file Validator for pipe-separated userscript names.
 */

import { BACKSLASH, NEGATION_MARKER, PIPE } from '../../utils/constants';

import { type ValidationContext, type Validator } from './types';

/**
 * Quotes that can enclose a userscript name.
 */
const QUOTES: ReadonlySet<string> = new Set(['"', "'"]);

/**
 * Validates pipe_separated_extensions format.
 * Used for $extension modifier. A name is enclosed in quotes, or it is written
 * without quotes. Quotes, commas and pipes in a name are escaped.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validatePipeSeparatedExtensions = (value: string, ctx: ValidationContext): void => {
    const negations = new Set<boolean>();
    let position = 0;

    do {
        const negated = value[position] === NEGATION_MARKER;
        negations.add(negated);
        position += negated ? 1 : 0;

        const quote = QUOTES.has(value[position]) ? value[position] : null;
        position += quote ? 1 : 0;

        const nameStart = position;
        const terminator = quote ?? PIPE;

        while (position < value.length && value[position] !== terminator) {
            if (!quote && QUOTES.has(value[position])) {
                ctx.addError('INVALID_EXTENSION_NAME');
                return;
            }
            position += value[position] === BACKSLASH ? 2 : 1;
        }

        const isEmptyName = position === nameStart;

        if (quote) {
            // A quoted name needs its closing quote, and then a separator or the end
            const isClosed = position < value.length;
            position += 1;
            if (!isClosed || (position < value.length && value[position] !== PIPE)) {
                ctx.addError('INVALID_EXTENSION_NAME');
                return;
            }
        }

        if (isEmptyName || value.slice(nameStart, position).trim().length === 0) {
            ctx.addError('EMPTY_EXTENSION_NAME');
            return;
        }

        // Jump over the separator
        position += 1;
    } while (position <= value.length);

    if (negations.size > 1) {
        ctx.addError('MIXED_EXTENSION_NEGATIONS');
    }
};

/**
 * Pipe-separated userscript names validator.
 */
export const PipeSeparatedExtensionsValidator: Validator = {
    name: 'pipe_separated_extensions',
    validate: validatePipeSeparatedExtensions,
};
