import punycode from 'punycode/punycode.js';

import { WILDCARD } from '../common/constants';
import { SimpleRegex } from '../rules/simple-regex';

import { DomainModifier, PIPE_SEPARATOR } from './domain-modifier';
import { type IValueListModifier } from './value-list-modifier';

/**
 * `$to` modifier class.
 * Rules with $to modifier are limited to requests made to the specified domains and their subdomains.
 *
 * The value uses the `$domain` syntax: the pipe separator escape is resolved,
 * plain domains are lower-cased and converted to ASCII, and a regexp literal
 * keeps its case and is validated at parse time. Wildcards are not validated,
 * because `$to` accepts any wildcard position.
 *
 * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#to-modifier}
 */
export class ToModifier implements IValueListModifier<string> {
    /**
     * List of permitted domains or null.
     */
    readonly permittedValues: string[] | null;

    /**
     * List of restricted domains or null.
     */
    readonly restrictedValues: string[] | null;

    /**
     * Constructor.
     *
     * @param domainsStr String with domains separated by `|`.
     *
     * @throws An error if the value is empty or contains an invalid domain
     * or regular expression.
     */
    constructor(domainsStr: string) {
        if (!domainsStr) {
            throw new SyntaxError('$to modifier value cannot be empty');
        }

        const domainModifier = new DomainModifier(domainsStr, PIPE_SEPARATOR, false, false);

        this.permittedValues = ToModifier.toASCII(domainModifier.getPermittedDomains());
        this.restrictedValues = ToModifier.toASCII(domainModifier.getRestrictedDomains());
    }

    /**
     * Converts internationalized `$to` values to their ASCII form.
     *
     * A browser writes an internationalized host in a request URL in ASCII:
     * `https://example.рф/` arrives as `https://example.xn--p1ai/`, so the
     * request hostname never contains non-ASCII characters. A `$to` value
     * must be converted the same way, otherwise a rule such as
     * `$to=example.рф|~www.example.рф` never matches.
     *
     * A wildcard value is converted in parts: punycode cannot encode `*`, so
     * converting the whole value would move the wildcard into a label. A regexp
     * value is kept as written, because it is compiled, not compared as a
     * domain name.
     *
     * A value that cannot be converted cannot match an ASCII request hostname
     * either, so it is kept as written.
     *
     * @param domains Processed `$to` values.
     *
     * @returns The values in their ASCII form, or `null` if there are none.
     */
    private static toASCII(domains: string[] | null): string[] | null {
        return domains?.map((domain) => {
            if (SimpleRegex.isRegexPattern(domain)) {
                return domain;
            }

            try {
                return domain
                    .split(WILDCARD)
                    .map((part) => (part === '' ? part : punycode.toASCII(part)))
                    .join(WILDCARD);
            } catch {
                return domain;
            }
        }) ?? null;
    }
}
