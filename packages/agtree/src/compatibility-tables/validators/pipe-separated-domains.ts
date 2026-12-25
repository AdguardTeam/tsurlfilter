/**
 * @file Validator for pipe-separated domains.
 */

import { parseDomainList } from '../../ast-utils/parsing';
import { type DomainList } from '../../nodes';
import { RegExpUtils } from '../../utils';
import { PIPE, WILDCARD } from '../../utils/constants';
import { DomainUtils } from '../../utils/domain';
import { getErrorMessage } from '../../utils/error';
import { APP_ESCAPED_CHARACTERS, RegExpSyntax } from '../../utils/regexp-syntax';
import {
    Platform,
    PlatformSpecific,
    PlatformType,
    ProductCode,
} from '../platform';

import { DomainChecks } from './domain-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Matches an unescaped `/` or `|`. AdGuard apps end a regular expression of the list at such a `/`, and divide the list
 * at every such `|`.
 */
const UNESCAPED_DELIMITER = /(?:^|[^\\])[/|]/;

/**
 * Browsers whose extensions have Manifest V3.
 */
const MV3_BROWSERS: ReadonlySet<PlatformSpecific | undefined> = new Set([
    PlatformSpecific.ChromeMv3,
    PlatformSpecific.OperaMv3,
    PlatformSpecific.EdgeMv3,
    PlatformSpecific.FirefoxMv3,
]);

/**
 * Checks whether the browser itself applies the network rules of a platform, as with Manifest V3 and in content
 * blockers. Such rules support neither regular expressions nor `*` in domain lists.
 *
 * @param platform Platform to check.
 *
 * @returns `true` if the platform has only such rules, `false` otherwise, e.g. for `Platform.AdgAny`.
 */
const hasDeclarativeRules = (platform: Platform): boolean => (
    platform.type === PlatformType.Cb || MV3_BROWSERS.has(platform.specific)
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
 * Checks a regular expression of the list. Adblock Plus does not have them.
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

    const isSupported = platform.product === ProductCode.Ubo
        ? DomainChecks.isSingleRegexp(regexp)
        : platform.product === ProductCode.Adg && (!platform.matches(Platform.AdgOsAny) || isValidForApps(pattern));

    return isSupported
        && !hasDeclarativeRules(platform)
        && RegExpSyntax.isValid(RegExpSyntax.unescape(pattern, PIPE));
};

/**
 * Checks a domain of the list that is not a regular expression. The products ignore its letter case and accept
 * `example.*`, but only AdGuard accepts `*`, and only its apps accept `*.example.org`.
 *
 * @param domain Domain.
 * @param platform Platform to validate against.
 *
 * @returns `true` if the platform accepts the domain, `false` otherwise.
 */
const isValidHost = (domain: string, platform: Platform): boolean => {
    if (domain === WILDCARD) {
        return platform.product === ProductCode.Adg && !hasDeclarativeRules(platform);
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
 * content blockers and of Manifest V3 count only for their own platforms.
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
