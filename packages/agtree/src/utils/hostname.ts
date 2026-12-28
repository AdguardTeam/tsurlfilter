/**
 * @file Hostname checks of `/etc/hosts`-style rules.
 */

import isIp from 'is-ip';
import { getHostname } from 'tldts';

import { CHAR_DOT, CHAR_HYPHEN } from '../tokenizer/char-codes';

/**
 * Matches an IPv4 address, e.g. `127.0.0.1`.
 */
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/;

/**
 * Length of the longest hostname, without the dot at its end.
 */
export const MAX_HOSTNAME_LENGTH = 253;

const MAX_LABEL_LENGTH = 63;
const MIN_TOP_LEVEL_LABEL_LENGTH = 2;

/**
 * Checks whether a character is an ASCII letter.
 *
 * @param code Character code.
 *
 * @returns Whether the character is a letter.
 */
function isLetter(code: number): boolean {
    return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a);
}

/**
 * Checks whether a character is an ASCII digit.
 *
 * @param code Character code.
 *
 * @returns Whether the character is a digit.
 */
function isDigit(code: number): boolean {
    return code >= 0x30 && code <= 0x39;
}

/**
 * Checks whether a text is a hostname.
 *
 * A label has 1–63 letters, digits, or hyphens, and does not start or end with
 * a hyphen. The last label has at least two characters and starts and ends with
 * a letter, so `127.0.0.1` is not a hostname. The top-level domain does not have
 * to exist, because hosts files also contain names such as `localhost`.
 *
 * @param text Text to check.
 *
 * @returns Whether the text is a hostname.
 */
export function isHostname(text: string): boolean {
    if (text.length > MAX_HOSTNAME_LENGTH) {
        return false;
    }

    let labelStart = 0;
    for (let i = 0; i <= text.length; i += 1) {
        const code = i < text.length ? text.charCodeAt(i) : CHAR_DOT;

        if (code === CHAR_DOT) {
            const length = i - labelStart;
            if (
                length === 0
                || length > MAX_LABEL_LENGTH
                || text.charCodeAt(labelStart) === CHAR_HYPHEN
                || text.charCodeAt(i - 1) === CHAR_HYPHEN
            ) {
                return false;
            }
            if (i < text.length) {
                labelStart = i + 1;
            }
        } else if (!isLetter(code) && !isDigit(code) && code !== CHAR_HYPHEN) {
            return false;
        }
    }

    return text.length - labelStart >= MIN_TOP_LEVEL_LABEL_LENGTH
        && isLetter(text.charCodeAt(labelStart))
        && isLetter(text.charCodeAt(text.length - 1));
}

/**
 * Checks whether a text is an IP address.
 *
 * `is-ip` creates its regular expression for every call, so it runs only for
 * texts that can be an IPv6 address.
 *
 * @param text Text to check.
 *
 * @returns Whether the text is an IPv4 or an IPv6 address.
 */
export function isIpAddress(text: string): boolean {
    return IPV4_REGEX.test(text) || (text.includes(':') && isIp(text));
}

/**
 * Checks whether a text can follow an IP address in a hosts file.
 *
 * It is less strict than {@link isHostname}, because the IP address already
 * shows that the line is a host rule. For example, a name can have non-ASCII
 * letters and underscores.
 *
 * @param text Text to check.
 *
 * @returns Whether the text is a hostname.
 */
export function isHostnameAfterIp(text: string): boolean {
    // Most names pass this check, and it is much faster
    if (isHostname(text)) {
        return true;
    }

    // `getHostname` keeps the case of non-ASCII letters
    const hostname = text.toLowerCase();
    return getHostname(hostname) === hostname;
}
