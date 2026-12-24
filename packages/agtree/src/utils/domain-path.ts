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
    public static findStart(domain: string): number {
        if (!DomainPath.isRegex(domain)) {
            return domain.indexOf(SLASH);
        }

        const end = domain.length - REGEX_MARKER.length;
        let isInsideClass = false;

        for (let i = REGEX_MARKER.length; i < end; i += 1) {
            if (domain[i] === OPEN_SQUARE_BRACKET) {
                isInsideClass = true;
            } else if (domain[i] === CLOSE_SQUARE_BRACKET) {
                isInsideClass = false;
            } else if (!isInsideClass && domain[i] === ESCAPE_CHARACTER && i + 1 < end && domain[i + 1] === SLASH) {
                return i;
            }
        }

        return -1;
    }
}
