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
        this.permittedValues = domainModifier.getMatchingPermittedDomains();
        this.restrictedValues = domainModifier.getMatchingRestrictedDomains();
    }
}
