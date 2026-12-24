/**
 * @file Validator for pipe-separated domains.
 */

import { parseDomainList } from '../../ast-utils/parsing';
import { type DomainList } from '../../nodes';
import { PIPE, WILDCARD } from '../../utils/constants';
import { DomainUtils } from '../../utils/domain';
import { type Platform } from '../platform';

import { isSupportedIpv6 } from './bracketed-ipv6';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates pipe_separated_denyallow_domains format.
 * Used for $denyallow modifier. Does not allow wildcards or negation.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. IPv6 addresses in brackets are valid for AdGuard and uBlock Origin.
 */
const validatePipeSeparatedDenyAllowDomains = (value: string, ctx: ValidationContext, platform?: Platform): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyDomainList);
        return;
    }

    let domainList: DomainList;
    try {
        domainList = parseDomainList(value, 0, PIPE);
    } catch (e: unknown) {
        if (e instanceof Error) {
            ctx.addError(ValueIssueId.DomainListParseError, { message: e.message });
        } else {
            ctx.addError(ValueIssueId.DomainListSyntaxError);
        }
        return;
    }

    const negatedItems: string[] = [];
    const invalidItems: string[] = [];

    for (let i = 0; i < domainList.children.length; i += 1) {
        const item = domainList.children[i];

        if (item.exception) {
            negatedItems.push(item.value);
            continue;
        }

        if (isSupportedIpv6(item.value, platform)) {
            continue;
        }

        if (item.value.includes(WILDCARD) || !DomainUtils.isValidDomainOrHostname(item.value)) {
            invalidItems.push(item.value);
        }
    }

    if (negatedItems.length > 0) {
        ctx.addError(ValueIssueId.NegatedDomainValues, { values: negatedItems });
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDomainListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated denyallow domains validator.
 */
export const PipeSeparatedDenyAllowDomainsValidator: Validator = {
    name: 'pipe_separated_denyallow_domains',
    validate: validatePipeSeparatedDenyAllowDomains,
};
