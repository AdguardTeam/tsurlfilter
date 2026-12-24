/**
 * @file Validator for pipe-separated domains.
 */

import { parseDomainList } from '../../ast-utils/parsing';
import { type DomainList } from '../../nodes';
import { RegExpUtils } from '../../utils';
import { PIPE } from '../../utils/constants';
import { DomainUtils } from '../../utils/domain';
import { type Platform } from '../platform';

import { isSupportedIpv6 } from './bracketed-ipv6';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates pipe_separated_domains format.
 * Used for $domain modifier.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. IPv6 addresses in brackets are valid for AdGuard and uBlock Origin.
 */
const validatePipeSeparatedDomains = (value: string, ctx: ValidationContext, platform?: Platform): void => {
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

    const invalidItems: string[] = [];
    for (let i = 0; i < domainList.children.length; i += 1) {
        const item = domainList.children[i];

        if (RegExpUtils.isRegexPattern(item.value)) {
            try {
                // Strip the leading and trailing slashes before constructing the RegExp
                new RegExp(item.value.slice(1, -1));
            } catch {
                invalidItems.push(item.value);
            }
        } else if (
            !DomainUtils.isValidDomainOrHostname(item.value)
            && !isSupportedIpv6(item.value, platform)
        ) {
            invalidItems.push(item.value);
        }
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDomainListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated domains validator.
 */
export const PipeSeparatedDomainsValidator: Validator = {
    name: 'pipe_separated_domains',
    validate: validatePipeSeparatedDomains,
};
