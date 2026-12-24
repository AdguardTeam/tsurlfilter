/**
 * @file Validator for pipe-separated domains.
 */

import { parseDomainList } from '../../ast-utils/parsing';
import { type DomainList } from '../../nodes';
import { RegExpUtils } from '../../utils';
import { PIPE } from '../../utils/constants';
import { DomainUtils } from '../../utils/domain';
import { getErrorMessage } from '../../utils/error';
import { type Platform } from '../platform';

import { DomainChecks } from './domain-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates pipe_separated_domains format.
 * Used for $domain modifier.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. The AdGuard apps have their own syntax of regular expressions.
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
        ctx.addError(ValueIssueId.DomainListParseError, { message: getErrorMessage(e) });
        return;
    }

    const invalidItems: string[] = [];
    for (let i = 0; i < domainList.children.length; i += 1) {
        const item = domainList.children[i];

        if (RegExpUtils.isRegexPattern(item.value)) {
            if (!DomainChecks.isValidRegexp(item.value, platform)) {
                invalidItems.push(item.value);
            }
        } else if (
            !DomainUtils.isValidDomainOrHostname(item.value)
            && !DomainChecks.isBracketedIpv6(item.value)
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
