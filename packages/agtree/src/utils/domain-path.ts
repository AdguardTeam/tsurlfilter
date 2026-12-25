/**
 * @file Path in the domain of a cosmetic rule, e.g. `example.org/path##.ad`.
 */

import {
    COMMA,
    DOLLAR_SIGN,
    ESCAPED_SLASH,
    REGEX_MARKER,
    SLASH,
} from './constants';
import { RegExpSyntax } from './regexp-syntax';

/**
 * Matches an unescaped `$` at the end of a regular expression, which starts with a slash.
 */
const END_ANCHOR = /[^\\](?:\\\\)*\$$/;

/**
 * Domain of a cosmetic rule, divided at the start of its path.
 */
export interface DomainPathParts {
    /**
     * Domain without the path. Both parts of a regular expression are regular expressions.
     */
    domain: string;

    /**
     * Path, if there is one.
     */
    path?: string;
}

/**
 * Reads the path in the domain of a cosmetic rule.
 */
export class DomainPath {
    /**
     * Checks whether a domain is a regular expression.
     *
     * @param domain Domain of the rule.
     *
     * @returns Whether the domain is between slashes.
     */
    public static isRegex(domain: string): boolean {
        return domain.length > 1 && domain.startsWith(REGEX_MARKER) && domain.endsWith(REGEX_MARKER);
    }

    /**
     * Divides a domain at the start of its path, e.g. `example.org/path` to `example.org` and `/path`.
     *
     * AdGuard apps and uBlock Origin divide a regular expression at the first `\/`, also in a group, in a character
     * class or after an escaped backslash. The parts are two regular expressions, and the end of the first one is the
     * end of the domain, e.g. `/example\.org\/path/` is `/example\.org$/` and `/\/path/`. The parts can be invalid
     * regular expressions. AdGuard apps find the path expression anywhere in the path, uBlock Origin only at its start.
     *
     * @param domain Domain of the rule, which can be a regular expression.
     *
     * @returns Parts of the domain.
     */
    public static split(domain: string): DomainPathParts {
        const isRegex = DomainPath.isRegex(domain);
        // The closing slash of a regular expression is not in its path, e.g. in `/a\\/`
        const start = isRegex
            ? domain.slice(0, -REGEX_MARKER.length).indexOf(ESCAPED_SLASH)
            : domain.indexOf(SLASH);

        if (start === -1) {
            return { domain };
        }

        const host = domain.slice(0, start);
        const path = domain.slice(start);

        if (!isRegex) {
            return { domain: host, path };
        }

        const end = END_ANCHOR.test(host) ? '' : DOLLAR_SIGN;

        return { domain: `${host}${end}${REGEX_MARKER}`, path: `${REGEX_MARKER}${path}` };
    }

    /**
     * Checks whether the same AdGuard product can use both parts of a regular expression with a path. No product can
     * use the parts of `/example\.org(\/|$)/`, because the first one has an unclosed group.
     *
     * @param domain Domain of the rule between slashes, in which the commas are escaped.
     *
     * @returns Whether both parts are valid regular expressions.
     */
    public static hasValidParts(domain: string): boolean {
        const patterns = Object.values(DomainPath.split(domain))
            .map((part) => RegExpSyntax.unescape(part.slice(REGEX_MARKER.length, -REGEX_MARKER.length), COMMA));

        return patterns.every((pattern) => RegExpSyntax.isValid(pattern))
            || patterns.every((pattern) => RegExpSyntax.isValidForApps(pattern));
    }
}
