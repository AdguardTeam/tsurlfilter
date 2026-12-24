/**
 * @file Pattern of an unescaped comma, shared by the value checks.
 */

/**
 * Matches a comma that is not directly after a backslash.
 */
export const UNESCAPED_COMMA = /(?:^|[^\\]),/;
