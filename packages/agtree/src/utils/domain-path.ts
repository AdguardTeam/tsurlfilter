/**
 * @file Path in the domain of a cosmetic rule, e.g. `example.org/path##.ad`.
 */

import {
    DOLLAR_SIGN,
    ESCAPE_CHARACTER,
    REGEX_MARKER,
    SLASH,
} from './constants';

/**
 * Start of the path in a regular expression.
 */
const ESCAPED_SLASH = ESCAPE_CHARACTER + SLASH;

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
     * AdGuard apps and uBlock Origin divide a regular expression at the first `\/`, also in a group or in a character
     * class. The parts are two regular expressions, and the end of the first one is the end of the domain, e.g.
     * `/example\.org\/path/` is `/example\.org$/` and `/\/path/`. The parts can be invalid regular expressions. AdGuard
     * apps find the path expression anywhere in the path, uBlock Origin only at its start.
     *
     * @param domain Domain of the rule, which can be a regular expression.
     *
     * @returns Parts of the domain.
     */
    public static split(domain: string): DomainPathParts {
        const isRegex = DomainPath.isRegex(domain);
        const start = domain.indexOf(isRegex ? ESCAPED_SLASH : SLASH);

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
}
