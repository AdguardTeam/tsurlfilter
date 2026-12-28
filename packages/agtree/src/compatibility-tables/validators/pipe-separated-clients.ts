/**
 * @file Validator for pipe-separated clients of a DNS server.
 */

import { DOUBLE_QUOTE, NEGATION_MARKER, SINGLE_QUOTE } from '../../shared/constants';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Matches the items of the list. `\|` does not end an item.
 */
const ITEM = /(?:\\\||[^|])+/g;

/**
 * Checks whether an item has no client, e.g. `~` or `''`.
 *
 * @param item Item of the list.
 *
 * @returns `true` if nothing is left without the `~` and the quotes, `false` otherwise.
 */
const isEmptyClient = (item: string): boolean => {
    const client = item.startsWith(NEGATION_MARKER) ? item.slice(NEGATION_MARKER.length) : item;

    return client === '' || client === SINGLE_QUOTE + SINGLE_QUOTE || client === DOUBLE_QUOTE + DOUBLE_QUOTE;
};

/**
 * Validates pipe_separated_clients format.
 * Used for $client modifier. Allows negation. Any text can be the name of a client.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validatePipeSeparatedClients = (value: string, ctx: ValidationContext): void => {
    const items = value.match(ITEM);

    if (!items) {
        ctx.addError(ValueIssueId.EmptyDnsList);
        return;
    }

    const invalidItems = items.filter(isEmptyClient);

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDnsListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated clients validator.
 */
export const PipeSeparatedClientsValidator: Validator = {
    name: 'pipe_separated_clients',
    validate: validatePipeSeparatedClients,
};
