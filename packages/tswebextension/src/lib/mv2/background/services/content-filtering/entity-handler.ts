import { LEGACY_HTML_CHARACTER_REFERENCE_NAMES } from '@adguard/agtree';

/**
 * Handles HTML entities.
 * This is a workaround for the following issue:
 * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2249
 * website was broken because win-1251 charset doesn't support some entities, e.g., ❤,
 * which initially in the html string was &#10084 and after parsing became ❤.
 */
export class EntityHandler {
    /**
     * HTML character references are decoded by DOMParser. Preserve all of
     * them through parsing because the response charset may not encode their
     * resulting Unicode code points.
     */
    private static readonly LEGACY_CHARACTER_REFERENCE = LEGACY_HTML_CHARACTER_REFERENCE_NAMES.join('|');

    /**
     * Named references require a trailing semicolon unless they are in the
     * legacy list. Numeric references are decoded with or without it.
     */
    private static readonly CHARACTER_REFERENCE_WITH_SEMICOLON = [
        '(?:#[xX][A-Fa-f0-9]+|#[0-9]+|[A-Za-z][A-Za-z0-9]+);',
    ].join('');

    private static readonly CHARACTER_REFERENCE_WITHOUT_SEMICOLON = [
        `(?:#[xX][A-Fa-f0-9]+|#[0-9]+|(?:${EntityHandler.LEGACY_CHARACTER_REFERENCE})(?![A-Za-z0-9]))`,
    ].join('');

    private static readonly CHARACTER_REFERENCE = [
        EntityHandler.CHARACTER_REFERENCE_WITH_SEMICOLON,
        EntityHandler.CHARACTER_REFERENCE_WITHOUT_SEMICOLON,
    ].join('|');

    private static readonly ESCAPABLE_CHARACTER_REFERENCE = new RegExp(
        `&(${EntityHandler.CHARACTER_REFERENCE})`,
        'g',
    );

    private static readonly REVERTIBLE_CHARACTER_REFERENCE = new RegExp(
        `&amp;(${EntityHandler.CHARACTER_REFERENCE})`,
        'g',
    );

    /**
     * Escapes character references in an HTML string.
     *
     * @param html String to escape.
     *
     * @returns Escaped string.
     */
    static escapeEntities(html: string): string {
        return html.replace(EntityHandler.ESCAPABLE_CHARACTER_REFERENCE, '&amp;$1');
    }

    /**
     * Reverts escaped character references back to their original form.
     *
     * @param html String to revert.
     *
     * @returns Reverted string.
     */
    static revertEntities(html: string): string {
        return html.replace(EntityHandler.REVERTIBLE_CHARACTER_REFERENCE, '&$1');
    }
}
