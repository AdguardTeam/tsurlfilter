/**
 * @file Path in the domain of a cosmetic rule, e.g. `example.org/path##.ad`.
 */

import {
    CLOSE_SQUARE_BRACKET,
    ESCAPE_CHARACTER,
    OPEN_SQUARE_BRACKET,
    REGEX_MARKER,
    SLASH,
} from './constants';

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
     * Finds the start of the path in a domain.
     *
     * @param domain Domain of the rule, which can be a regular expression.
     *
     * @returns Index of the first `/`, or in a regular expression, of the first `\/` outside a character class. It is
     * `-1` if there is no path.
     */
    private static findStart(domain: string): number {
        if (!DomainPath.isRegex(domain)) {
            return domain.indexOf(SLASH);
        }

        const end = domain.length - REGEX_MARKER.length;
        let isInsideClass = false;

        for (let i = REGEX_MARKER.length; i < end; i += 1) {
            if (domain[i] === ESCAPE_CHARACTER) {
                if (!isInsideClass && i + 1 < end && domain[i + 1] === SLASH) {
                    return i;
                }
                // Skip the escaped character
                i += 1;
            } else if (domain[i] === OPEN_SQUARE_BRACKET) {
                isInsideClass = true;
            } else if (domain[i] === CLOSE_SQUARE_BRACKET) {
                isInsideClass = false;
            }
        }

        return -1;
    }

    /**
     * Divides a domain at the start of its path, e.g. `example.org/path` to `example.org` and `/path`.
     *
     * @param domain Domain of the rule, which can be a regular expression.
     *
     * @returns Parts of the domain.
     */
    public static split(domain: string): DomainPathParts {
        const start = DomainPath.findStart(domain);

        if (start === -1) {
            return { domain };
        }

        const marker = DomainPath.isRegex(domain) ? REGEX_MARKER : '';

        return { domain: domain.slice(0, start) + marker, path: marker + domain.slice(start) };
    }
}
