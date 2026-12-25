/**
 * @file Validator for pipe-separated domains.
 */

import { parseDomainList } from '../../ast-utils/parsing';
import { type DomainList } from '../../nodes';
import { RegExpUtils } from '../../utils';
import { PIPE, WILDCARD } from '../../utils/constants';
import { DomainUtils } from '../../utils/domain';
import { getErrorMessage } from '../../utils/error';
import { RegExpSyntax } from '../../utils/regexp-syntax';
import { Platform, PlatformType, ProductCode } from '../platform';

import { DomainChecks } from './domain-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Matches an unescaped `/` or `|`. AdGuard apps end a regular expression of the list at such a `/`, and divide the list
 * at every such `|`.
 */
const UNESCAPED_DELIMITER = /(?:^|[^\\])[/|]/;

/**
 * Checks whether AdGuard apps can use a regular expression of the list.
 *
 * @param pattern Regular expression without the slashes around it.
 *
 * @returns `true` if the apps can use the regular expression, `false` otherwise.
 */
const isValidForApps = (pattern: string): boolean => (
    !UNESCAPED_DELIMITER.test(pattern)
    && RegExpSyntax.isValidForApps(RegExpSyntax.unescapeDollarSigns(pattern))
);

/**
 * Checks a regular expression of the list. Adblock Plus does not have them.
 *
 * @param regexp Regular expression between slashes.
 * @param platform Platform to validate against.
 *
 * @returns `true` if every product of the platform can use the regular expression, `false` otherwise.
 */
const isValidRegexp = (regexp: string, platform: Platform): boolean => {
    const pattern = regexp.slice(1, -1);

    // Only AdGuard has apps
    if (platform.type === PlatformType.Os) {
        return isValidForApps(pattern);
    }

    if (platform.product === ProductCode.Ubo) {
        return DomainChecks.isSingleRegexp(regexp) && RegExpSyntax.isValid(pattern);
    }

    return platform.product === ProductCode.Adg
        && RegExpSyntax.isValid(pattern)
        && (!platform.matches(Platform.AdgOsAny) || isValidForApps(pattern));
};

/**
 * Checks a domain of the list that is not a regular expression. The products ignore its letter case. All of them accept
 * `example.*`, but only AdGuard apps and browser extensions accept `*`, and only AdGuard apps accept `*.example.org`.
 *
 * @param domain Domain.
 * @param platform Platform to validate against.
 *
 * @returns `true` if every product of the platform accepts the domain, `false` otherwise.
 */
const isValidHost = (domain: string, platform: Platform): boolean => {
    // Only AdGuard has apps
    const isApp = platform.type === PlatformType.Os;

    if (domain === WILDCARD) {
        return isApp || (platform.product === ProductCode.Adg && platform.type === PlatformType.Ext);
    }

    if (domain.startsWith(WILDCARD) && !isApp) {
        return false;
    }

    return DomainUtils.isValidDomainOrHostname(domain.toLowerCase()) || DomainChecks.isBracketedIpv6(domain);
};

/**
 * Validates pipe_separated_domains format.
 * Used for the $domain, $to and $top modifiers.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. By default, the value must be valid for all products.
 */
const validatePipeSeparatedDomains = (value: string, ctx: ValidationContext, platform = Platform.Any): void => {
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
        const isValid = RegExpUtils.isRegexPattern(item.value) ? isValidRegexp : isValidHost;

        if (!isValid(item.value, platform)) {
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
