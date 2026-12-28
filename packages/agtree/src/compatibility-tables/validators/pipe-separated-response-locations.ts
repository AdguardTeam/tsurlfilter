/**
 * @file Validator for pipe-separated locations of the IP addresses in a DNS response.
 */

import { PIPE } from '../../shared/constants';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Matches a country, e.g. `US`, or `--` if it is not known. The letter case does not matter.
 */
const COUNTRY = /^~?(?:[a-z]{2}|--)$/i;

/**
 * Matches an autonomous system, e.g. `AS1234`, or `AS--` if it is not known.
 */
const AUTONOMOUS_SYSTEM = /^~?AS(?:--|(\d+))$/;

/**
 * Largest number of an autonomous system.
 */
const MAX_AUTONOMOUS_SYSTEM = 2 ** 32 - 1;

/**
 * Checks an item of the list.
 *
 * @param item Item to check.
 *
 * @returns `true` if the item is a location, `false` otherwise.
 */
const isLocation = (item: string): boolean => {
    const system = AUTONOMOUS_SYSTEM.exec(item);

    return COUNTRY.test(item) || (system !== null && Number(system[1] ?? 0) <= MAX_AUTONOMOUS_SYSTEM);
};

/**
 * Validates pipe_separated_response_locations format.
 * Used for $respgeo modifier. Allows negation.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validatePipeSeparatedResponseLocations = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyDnsList);
        return;
    }

    const invalidItems = value.split(PIPE).filter((item) => !isLocation(item));

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDnsListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated response locations validator.
 */
export const PipeSeparatedResponseLocationsValidator: Validator = {
    name: 'pipe_separated_response_locations',
    validate: validatePipeSeparatedResponseLocations,
};
