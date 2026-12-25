/**
 * @file Validator for pipe-separated domains.
 */

import { parseDomainList } from '../../ast-utils/parsing';
import { type DomainList } from '../../nodes';
import { PIPE, WILDCARD } from '../../utils/constants';
import { DomainUtils } from '../../utils/domain';
import { getErrorMessage } from '../../utils/error';
import { Platform } from '../platform';

import { DomainChecks } from './domain-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates pipe_separated_denyallow_domains format.
 * Used for $denyallow modifier. Does not allow wildcards or negation.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. By default, the value must be valid for all products.
 */
const validatePipeSeparatedDenyAllowDomains = (
    value: string,
    ctx: ValidationContext,
    platform = Platform.Any,
): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyDomainList);
        return;
    }

    let domainList: DomainList;
    try {
        domainList = parseDomainList(value, 0, PIPE);
    } catch (e: unknown) {
        ctx.addError(ValueIssueId.DomainListParseError, { message: getErrorMessage(e) });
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

        if (DomainChecks.isBracketedIpv6(item.value)) {
            continue;
        }

        if (
            item.value.includes(WILDCARD)
            // The products ignore the letter case
            || !DomainUtils.isValidDomainOrHostname(item.value.toLowerCase())
            || DomainChecks.isTooLong(item.value, platform)
        ) {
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
