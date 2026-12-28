/**
 * @file Validator for pipe-separated domains.
 */

import { type DomainList } from '../../nodes';
import { parseDomainList } from '../../parser/fragments';
import { NEGATION_MARKER, PIPE, WILDCARD } from '../../shared/constants';
import { DomainUtils } from '../../shared/domain';
import { getErrorMessage } from '../../shared/error';
import { Platform } from '../platform';

import { DnsChecks } from './dns-checks';
import { DomainChecks } from './domain-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Adds the issues of the items.
 *
 * @param ctx Validation context to collect issues into.
 * @param negatedItems Negated items, without their `~`.
 * @param invalidItems Invalid items.
 */
const addIssues = (ctx: ValidationContext, negatedItems: string[], invalidItems: string[]): void => {
    if (negatedItems.length > 0) {
        ctx.addError(ValueIssueId.NegatedDomainValues, { values: negatedItems });
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDomainListValues, { values: invalidItems });
    }
};

/**
 * Validates the domains for the DNS products.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform DNS product, or all of them.
 */
const validateForDns = (value: string, ctx: ValidationContext, platform: Platform): void => {
    const items = DnsChecks.splitList(value, platform);

    if (items.length === 0) {
        ctx.addError(ValueIssueId.EmptyDomainList);
        return;
    }

    addIssues(
        ctx,
        items.filter((item) => item.startsWith(NEGATION_MARKER)).map((item) => item.slice(NEGATION_MARKER.length)),
        items.filter((item) => !item.startsWith(NEGATION_MARKER) && !DnsChecks.isValidDomain(item, platform)),
    );
};

/**
 * Validates pipe_separated_denyallow_domains format.
 * Used for $denyallow modifier. Does not allow negation, and allows wildcards only for some DNS products.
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

    if (platform.isDns) {
        validateForDns(value, ctx, platform);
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

    addIssues(ctx, negatedItems, invalidItems);
};

/**
 * Pipe-separated denyallow domains validator.
 */
export const PipeSeparatedDenyAllowDomainsValidator: Validator = {
    name: 'pipe_separated_denyallow_domains',
    validate: validatePipeSeparatedDenyAllowDomains,
};
