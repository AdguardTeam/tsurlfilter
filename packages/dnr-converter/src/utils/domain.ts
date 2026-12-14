import { DomainUtils } from '@adguard/agtree';

import { DOT, MASK_ANY_CHARACTER } from '../constants';

/**
 * Wildcard top-level-domain suffix, e.g. `.*` in `example.*`.
 */
export const WILDCARD_TLD = `${DOT}${MASK_ANY_CHARACTER}`;

/**
 * Checks whether a domain uses wildcard top-level-domain syntax.
 *
 * Chrome DNR has no domain wildcard: `example.*` has no declarative form
 * either. The converter approximates it by expanding the value into a fixed
 * list of popular top-level domains (see `POPULAR_TLDS`). A wildcard in any
 * other position has no approximation at all, and neither has a wildcard
 * whose prefix is not a hostname, e.g. `.example.*`, which would expand into
 * the invalid DNR domain `.example.com`.
 *
 * @param domain Domain to check.
 *
 * @returns `true` when the domain ends with `.*`, its prefix is a valid
 * hostname, and no other wildcard appears.
 */
export function isWildcardTldDomain(domain: string): boolean {
    if (!domain.endsWith(WILDCARD_TLD)) {
        return false;
    }

    const prefix = domain.slice(0, -WILDCARD_TLD.length).toLowerCase();

    return prefix.length > 0
        && !prefix.includes(MASK_ANY_CHARACTER)
        && DomainUtils.isValidDomainOrHostname(prefix);
}
