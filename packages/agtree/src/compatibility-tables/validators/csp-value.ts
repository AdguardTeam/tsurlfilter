/**
 * @file Validator for CSP value.
 */

import { SEMICOLON, SPACE } from '../../shared/constants';
import { QuoteUtils } from '../../shared/quotes';
import { ProductCode } from '../../vocabulary/product-codes';
import { type Platform, PlatformType } from '../platform';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Allowed CSP directives for $csp modifier.
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy#directives}
 */
const ALLOWED_CSP_DIRECTIVES = new Set([
    'base-uri',
    'child-src',
    'connect-src',
    'default-src',
    'fenced-frame-src',
    'font-src',
    'form-action',
    'frame-ancestors',
    'frame-src',
    'img-src',
    'manifest-src',
    'media-src',
    'navigate-to',
    'object-src',
    'plugin-types',
    'prefetch-src',
    'referrer',
    'require-trusted-types-for',
    'sandbox',
    'script-src',
    'script-src-attr',
    'script-src-elem',
    'style-src',
    'style-src-attr',
    'style-src-elem',
    'trusted-types',
    'upgrade-insecure-requests',
    'worker-src',
]);

/**
 * Directives that send reports to an address. The products drop a rule that contains one of them, because it would
 * tell the address which pages the user visits.
 */
const FORBIDDEN_CSP_DIRECTIVES = new Set(['report-to', 'report-uri']);

/**
 * Matches a report directive after a comma, which separates policies.
 */
const REPORT_DIRECTIVE_AFTER_COMMA = /,\s*(report-(?:to|uri))\b/i;

/**
 * Validates csp_value format.
 * Used for $csp modifier.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. AdGuard and uBlock Origin accept directives without a value. Only
 * AdGuard apps accept a report directive after a comma.
 */
const validateCspValue = (value: string, ctx: ValidationContext, platform?: Platform): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyCspValue);
        return;
    }

    const isValueOptional = platform?.product === ProductCode.Adg || platform?.product === ProductCode.Ubo;

    // Only AdGuard has apps
    const isApp = platform?.type === PlatformType.Os;
    const reportDirective = isApp ? undefined : REPORT_DIRECTIVE_AFTER_COMMA.exec(value)?.[1];

    if (reportDirective) {
        ctx.addError(ValueIssueId.ForbiddenCspDirective, { directive: reportDirective });
        return;
    }

    // Manually iterate through the value to find directives separated by semicolons
    let currentPos = 0;
    let foundDirective = false;
    const invalidDirectives: string[] = [];

    while (currentPos < value.length) {
        // Find the next semicolon or end of string
        let semicolonPos = value.indexOf(SEMICOLON, currentPos);
        if (semicolonPos === -1) {
            semicolonPos = value.length;
        }

        // Extract the directive
        const policyDirective = value.slice(currentPos, semicolonPos).trim();

        if (policyDirective) {
            foundDirective = true;

            // Find the first space to separate directive name from value
            const spacePos = policyDirective.indexOf(SPACE);
            const directive = spacePos === -1 ? policyDirective : policyDirective.slice(0, spacePos);
            const directiveValue = spacePos === -1 ? '' : policyDirective.slice(spacePos + 1).trim();
            // The letter case of a directive name does not matter
            const name = directive.toLowerCase();

            if (FORBIDDEN_CSP_DIRECTIVES.has(name)) {
                ctx.addError(ValueIssueId.ForbiddenCspDirective, { directive });
                return;
            }

            // Check if directive is quoted
            if (!ALLOWED_CSP_DIRECTIVES.has(name)) {
                const unquotedDirective = QuoteUtils.removeQuotes(directive);
                if (ALLOWED_CSP_DIRECTIVES.has(unquotedDirective.toLowerCase())) {
                    ctx.addError(ValueIssueId.CspDirectiveQuoted, { directive: unquotedDirective });
                    return;
                }
                invalidDirectives.push(directive);
            } else if (!directiveValue && !isValueOptional) {
                // Directive must have a value
                ctx.addError(ValueIssueId.CspDirectiveNoValue, { directive });
                return;
            }
        } else if (foundDirective) {
            // Empty segment between semicolons after a valid directive
            ctx.addError(ValueIssueId.EmptyCspDirective);
            return;
        }

        // Move to the next directive (after semicolon)
        currentPos = semicolonPos + 1;
    }

    if (invalidDirectives.length > 0) {
        ctx.addError(ValueIssueId.InvalidCspDirectives, { directives: invalidDirectives });
        return;
    }

    if (!foundDirective) {
        ctx.addError(ValueIssueId.NoCspDirectives);
    }
};

/**
 * CSP value validator.
 */
export const CspValueValidator: Validator = {
    name: 'csp_value',
    validate: validateCspValue,
};
