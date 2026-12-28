/**
 * @file Validator for pipe-separated tags of the clients in AdGuard Home.
 */

import { NEGATION_MARKER, PIPE } from '../../shared/constants';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Tags of AdGuard Home. It loads a rule with another tag, but the rule has no effect.
 *
 * @see {@link https://adguard-dns.io/kb/general/dns-filtering-syntax/#ctag-modifier}
 */
const CLIENT_TAGS: ReadonlySet<string> = new Set([
    'device_audio',
    'device_camera',
    'device_gameconsole',
    'device_laptop',
    'device_nas',
    'device_other',
    'device_pc',
    'device_phone',
    'device_printer',
    'device_securityalarm',
    'device_tablet',
    'device_tv',
    'os_android',
    'os_ios',
    'os_linux',
    'os_macos',
    'os_other',
    'os_windows',
    'user_admin',
    'user_child',
    'user_regular',
]);

/**
 * Validates pipe_separated_client_tags format.
 * Used for $ctag modifier. Allows negation.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validatePipeSeparatedClientTags = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyDnsList);
        return;
    }

    const invalidItems = value.split(PIPE).filter((item) => (
        !CLIENT_TAGS.has(item.startsWith(NEGATION_MARKER) ? item.slice(NEGATION_MARKER.length) : item)
    ));

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDnsListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated client tags validator.
 */
export const PipeSeparatedClientTagsValidator: Validator = {
    name: 'pipe_separated_client_tags',
    validate: validatePipeSeparatedClientTags,
};
