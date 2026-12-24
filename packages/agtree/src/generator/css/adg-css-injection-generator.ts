import { type CssInjectionRuleBody, NodeType } from '../../nodes';
import {
    CLOSE_CURLY_BRACKET,
    CSS_MEDIA_MARKER,
    CSS_NOT_PSEUDO,
    EMPTY,
    OPEN_CURLY_BRACKET,
    SEMICOLON,
    SPACE,
} from '../../utils/constants';
import { BaseGenerator } from '../base-generator';
import { SelectorListOrRawGenerator } from '../cosmetic/selector/selector-list-or-raw-generator';

import { DeclarationListGenerator } from './declaration-list-generator';

/**
 * A CSS string or an unquoted URL.
 */
const CSS_TEXT = String.raw`"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|[uU][rR][lL]\((?!\s*["'])(?:\\[^]|[^)\\])*(?:\)|$)`;

/**
 * A CSS comment, or a text that can contain the same characters.
 */
const COMMENT_OR_TEXT = new RegExp(String.raw`/\*[^]*?(?:\*/|$)|${CSS_TEXT}`, 'g');

/**
 * A removal declaration with the text before it, or a text that can contain the
 * same characters.
 */
const REMOVAL_OR_TEXT = new RegExp(
    String.raw`((?:^|;)\s*)remove\s*:\s*true(?:\s*!\s*[A-Za-z]+)?(?=\s*(?:;|$))|${CSS_TEXT}`,
    'g',
);

/**
 * AdGuard CSS injection generator.
 */
export class AdgCssInjectionGenerator extends BaseGenerator {
    /**
     * CSS declaration for removing elements.
     */
    private static REMOVE_DECLARATION = 'remove: true;';

    /**
     * Serializes an AdGuard CSS injection node into a raw string.
     *
     * @param node Node to serialize.
     *
     * @returns Raw string.
     */
    public static generate(node: CssInjectionRuleBody): string {
        const result: string[] = [];

        if (node.mediaQueryList) {
            if (node.mediaQueryNegated) {
                result.push(
                    CSS_MEDIA_MARKER,
                    SPACE,
                    CSS_NOT_PSEUDO,
                    SPACE,
                    node.mediaQueryList.value,
                    SPACE,
                    OPEN_CURLY_BRACKET,
                    SPACE,
                );
            } else {
                result.push(CSS_MEDIA_MARKER, SPACE, node.mediaQueryList.value, SPACE, OPEN_CURLY_BRACKET, SPACE);
            }
        }

        result.push(SelectorListOrRawGenerator.generate(node.selectorList), SPACE, OPEN_CURLY_BRACKET, SPACE);

        if (node.declarationList) {
            const declarations = node.declarationList.type === NodeType.Raw
                ? node.declarationList.value
                : DeclarationListGenerator.generate(node.declarationList);
            result.push(node.remove
                ? AdgCssInjectionGenerator.normalizeRemoval(declarations)
                : declarations);
        } else if (node.remove) {
            // A rule converted from the uBO `:remove()` has no block.
            result.push(AdgCssInjectionGenerator.REMOVE_DECLARATION);
        }

        result.push(SPACE, CLOSE_CURLY_BRACKET);

        if (node.mediaQueryList) {
            result.push(SPACE, CLOSE_CURLY_BRACKET);
        }

        return result.join(EMPTY);
    }

    /**
     * Writes the removal declaration in the only form that Extended CSS accepts,
     * and leaves the other declarations as they are. Extended CSS does not
     * remove the element with `remove: true !important`, and it rejects comments.
     *
     * @param declarations Declaration list that contains the removal declaration.
     *
     * @returns Declaration list without comments and with `remove: true`.
     */
    private static normalizeRemoval(declarations: string): string {
        if (!declarations.includes('/*') && !declarations.includes('!')) {
            return declarations;
        }

        // The strings and unquoted URLs are matched to skip the text in them
        return AdgCssInjectionGenerator.removeComments(declarations)
            .replace(REMOVAL_OR_TEXT, (match, start?: string) => (
                start === undefined ? match : `${start}remove: true`
            ))
            .trim();
    }

    /**
     * Removes the comments of a declaration list. The white space around a
     * comment before or after a `;` is not a part of a declaration, so it goes
     * too.
     *
     * @param declarations Declaration list.
     *
     * @returns Declaration list without comments.
     */
    private static removeComments(declarations: string): string {
        const parts: string[] = [];
        let start = 0;

        for (const { 0: text, index } of declarations.matchAll(COMMENT_OR_TEXT)) {
            if (text.startsWith('/*')) {
                parts.push(declarations.slice(start, index));
                start = index + text.length;
            }
        }

        return parts.reduceRight((after, before) => {
            const rest = after.trimStart();
            if (rest === EMPTY || rest.startsWith(SEMICOLON)) {
                return before.trimEnd() + rest;
            }
            return before.trimEnd().endsWith(SEMICOLON) ? `${before.trimEnd()}${SPACE}${rest}` : before + after;
        }, declarations.slice(start));
    }
}
