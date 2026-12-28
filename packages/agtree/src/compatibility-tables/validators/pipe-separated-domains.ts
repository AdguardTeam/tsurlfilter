/**
 * @file Validator for pipe-separated domains.
 */

import { type DomainList } from '../../nodes';
import { parseDomainList } from '../../parser/fragments';
import { ANY_TLD_SUFFIX, PIPE, WILDCARD } from '../../shared/constants';
import { DomainUtils } from '../../shared/domain';
import { getErrorMessage } from '../../shared/error';
import { RegExpUtils } from '../../shared/regexp';
import { APP_ESCAPED_CHARACTERS, RegExpSyntax } from '../../shared/regexp-syntax';
import { ProductCode } from '../../vocabulary/product-codes';
import { Platform, PlatformSpecific, PlatformType } from '../platform';
import { hasManifestV3 } from '../utils/manifest-v3';

import { DomainChecks } from './domain-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Matches an unescaped `/` or `|`. AdGuard apps end a regular expression of the list at such a `/`, and divide the list
 * at every such `|`.
 */
const UNESCAPED_DELIMITER = /(?:^|[^\\])[/|]/;

/**
 * Checks whether a platform is a content blocker for Safari.
 *
 * @param platform Platform to check.
 *
 * @returns `true` if the platform is for Safari, `false` otherwise, e.g. for `Platform.AdgCbAny`.
 */
const isSafari = (platform: Platform): boolean => (
    platform.specific === PlatformSpecific.Safari || platform.specific === PlatformSpecific.Ios
);

/**
 * Checks whether AdGuard apps can use a regular expression of the list.
 *
 * @param pattern Regular expression without the slashes around it.
 *
 * @returns `true` if the apps can use the regular expression, `false` otherwise.
 */
const isValidForApps = (pattern: string): boolean => (
    !UNESCAPED_DELIMITER.test(pattern)
    && RegExpSyntax.isValidForApps(RegExpSyntax.unescape(pattern, `${APP_ESCAPED_CHARACTERS}${PIPE}`))
);

/**
 * Checks whether a platform supports regular expressions in domain lists. Adblock Plus does not have them.
 *
 * @param platform Platform to check.
 *
 * @returns `true` if the platform supports them, `false` otherwise.
 */
const hasRegexps = (platform: Platform): boolean => {
    if (platform.product === ProductCode.Ubo) {
        return !hasManifestV3(platform);
    }

    return platform.product === ProductCode.Adg && (platform.type !== PlatformType.Cb || isSafari(platform));
};

/**
 * Checks a regular expression of the list.
 *
 * @param regexp Regular expression between slashes.
 * @param platform Platform to validate against.
 *
 * @returns `true` if the platform can use the regular expression, `false` otherwise.
 */
const isValidRegexp = (regexp: string, platform: Platform): boolean => {
    const pattern = regexp.slice(1, -1);

    // Only AdGuard has apps
    if (platform.type === PlatformType.Os) {
        return isValidForApps(pattern);
    }

    return hasRegexps(platform)
        && (platform.product !== ProductCode.Ubo || DomainChecks.isSingleRegexp(regexp))
        && (!platform.matches(Platform.AdgOsAny) || isValidForApps(pattern))
        && RegExpSyntax.isValid(RegExpSyntax.unescape(pattern, PIPE));
};

/**
 * Checks a domain of the list that is not a regular expression. The products ignore its letter case and accept
 * `example.*`, except for uBlock Origin with Manifest V3. Only the apps and the browser extension of AdGuard accept
 * `*`, and only its apps accept `*.example.org`.
 *
 * @param domain Domain.
 * @param platform Platform to validate against.
 *
 * @returns `true` if the platform accepts the domain, `false` otherwise.
 */
const isValidHost = (domain: string, platform: Platform): boolean => {
    if (domain === WILDCARD) {
        return platform.product === ProductCode.Adg && platform.type !== PlatformType.Cb;
    }

    if (
        domain.endsWith(ANY_TLD_SUFFIX)
        && platform.product === ProductCode.Ubo
        && hasManifestV3(platform)
    ) {
        return false;
    }

    // Only AdGuard has apps
    if (domain.startsWith(WILDCARD) && platform.type !== PlatformType.Os) {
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
 * @param platform Platform to validate against. By default, the value must be valid for all products. The limits of
 * content blockers and of Manifest V3 count only for their own platforms. With Manifest V3, AdGuard and Adblock Plus
 * apply some rules themselves, so `RuleValidator` checks their limits with the whole rule.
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
    const regexps: string[] = [];
    for (let i = 0; i < domainList.children.length; i += 1) {
        const { value: domain } = domainList.children[i];
        const isRegexp = RegExpUtils.isRegexPattern(domain);
        const isValid = isRegexp ? isValidRegexp : isValidHost;

        if (!isValid(domain, platform) || DomainChecks.isTooLong(domain, platform)) {
            invalidItems.push(domain);
        } else if (isRegexp) {
            regexps.push(domain);
        }
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDomainListValues, { values: invalidItems });
    } else if (regexps.length > 0 && isSafari(platform)) {
        ctx.addWarning(ValueIssueId.DomainRegexpInSafari, { values: regexps });
    }
};

/**
 * Pipe-separated domains validator.
 */
export const PipeSeparatedDomainsValidator: Validator = {
    name: 'pipe_separated_domains',
    validate: validatePipeSeparatedDomains,
};
