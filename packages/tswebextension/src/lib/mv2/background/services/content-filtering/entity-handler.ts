/**
 * Handles HTML entities.
 * This is a workaround for the following issue:
 * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2249
 * website was broken because win-1251 charset doesn't support some entities, e.g., ❤,
 * which initially in the html string was &#10084 and after parsing became ❤.
 */
export class EntityHandler {
    /**
     * HTML character references are decoded by DOMParser.  Preserve all of
     * them through parsing because the response charset may not encode their
     * resulting Unicode code points.
     */
    private static readonly CHARACTER_REFERENCE = '(?:#[xX][A-Fa-f0-9]+|#[0-9]+|[A-Za-z][A-Za-z0-9]+)';

    /**
     * Escapes character references in an HTML string.
     *
     * @param html String to escape.
     *
     * @returns Escaped string.
     */
    static escapeEntities(html: string): string {
        return html.replace(new RegExp(`&(${EntityHandler.CHARACTER_REFERENCE});`, 'g'), '&amp;$1;');
    }

    /**
     * Reverts escaped character references back to their original form.
     *
     * @param html String to revert.
     *
     * @returns Reverted string.
     */
    static revertEntities(html: string): string {
        return html.replace(new RegExp(`&amp;(${EntityHandler.CHARACTER_REFERENCE});`, 'g'), '&$1;');
    }
}
