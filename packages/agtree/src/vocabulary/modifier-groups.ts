/**
 * @file Groups of network rule modifiers that the compatibility tables do not have, by their main names.
 */

import {
    ADG_DOMAINS_MODIFIER,
    CSP_MODIFIER,
    DENYALLOW_MODIFIER,
    NETWORK_MODIFIER,
    TO_MODIFIER,
} from '../shared/constants';

/**
 * Modifiers whose conflicts with a request type, e.g. `script`, include the negated type, e.g. `~script`.
 */
export const MODIFIERS_WITHOUT_TYPES: ReadonlySet<string> = new Set([
    'cname',
    CSP_MODIFIER,
    'mp4',
    NETWORK_MODIFIER,
    'permissions',
]);

/**
 * Modifiers that can be in a rule of AdGuard apps only once. The browser extension of AdGuard uses the last one, but it
 * does not load a rule with two different `$domain` lists.
 */
export const SINGLE_USE_MODIFIERS: ReadonlySet<string> = new Set([
    ADG_DOMAINS_MODIFIER,
    TO_MODIFIER,
    DENYALLOW_MODIFIER,
]);
