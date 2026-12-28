/**
 * @file Validator for pipe-separated types of DNS records.
 */

import { NEGATION_MARKER } from '../../shared/constants';
import { Platform } from '../platform';

import { DnsChecks } from './dns-checks';
import { DnsRecordTypes } from './dns-record-types';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates pipe_separated_dns_types format.
 * Used for $dnstype modifier. Allows negation, also together with types that are not negated.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform DNS product, or all of them.
 */
const validatePipeSeparatedDnsTypes = (
    value: string,
    ctx: ValidationContext,
    platform: Platform = Platform.AdgDnsAny,
): void => {
    const isApps = DnsChecks.isApps(platform);
    const includesApps = platform.matches(Platform.AdgDnsApps);
    const items = DnsChecks.splitList(value, platform);

    if (value === '' || items.length === 0) {
        ctx.addError(ValueIssueId.EmptyDnsList);
        return;
    }

    const invalidItems: string[] = [];
    const repeatedItems: string[] = [];
    // The apps compare a type with all types of the other kind, but only with the last type of its own kind
    const included = { types: new Set<string>(), last: '' };
    const excluded = { types: new Set<string>(), last: '' };

    for (const item of items) {
        const isExcluded = item.startsWith(NEGATION_MARKER);
        const name = isExcluded ? item.slice(NEGATION_MARKER.length) : item;
        const appType = DnsRecordTypes.findAppType(name) ?? '';
        const [own, other] = isExcluded ? [excluded, included] : [included, excluded];

        if ((!isApps && !DnsRecordTypes.isServerType(name)) || (includesApps && appType === '')) {
            invalidItems.push(item);
        } else if (other.types.has(appType) || own.last === appType) {
            repeatedItems.push(item);
        }

        own.last = appType;
        own.types.add(appType);
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDnsListValues, { values: invalidItems });
    }

    if (repeatedItems.length > 0 && includesApps) {
        ctx.addError(ValueIssueId.RepeatedDnsTypes, { values: repeatedItems });
    }
};

/**
 * Pipe-separated types of DNS records validator.
 */
export const PipeSeparatedDnsTypesValidator: Validator = {
    name: 'pipe_separated_dns_types',
    validate: validatePipeSeparatedDnsTypes,
};
