import { type CssInjectionRuleBody, NodeType } from '../../nodes';
import {
    CLOSE_CURLY_BRACKET,
    CSS_MEDIA_MARKER,
    CSS_NOT_PSEUDO,
    EMPTY,
    EXCLAMATION_MARK,
    OPEN_CURLY_BRACKET,
    SEMICOLON,
    SPACE,
} from '../../shared/constants';
import {
    formatCssDeclaration,
    isDebugDeclaration,
    isRemovalDeclaration,
    splitCssDeclarations,
} from '../../shared/css-text';
import { BaseGenerator } from '../base-generator';
import { SelectorListOrRawGenerator } from '../cosmetic/selector/selector-list-or-raw-generator';

import { DeclarationListGenerator } from './declaration-list-generator';

/**
 * AdGuard CSS injection generator.
 */
export class AdgCssInjectionGenerator extends BaseGenerator {
    /**
     * CSS declaration for removing elements.
     */
    private static REMOVE_DECLARATION = 'remove: true';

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
            result.push(AdgCssInjectionGenerator.REMOVE_DECLARATION, SEMICOLON);
        }

        result.push(SPACE, CLOSE_CURLY_BRACKET);

        if (node.mediaQueryList) {
            result.push(SPACE, CLOSE_CURLY_BRACKET);
        }

        return result.join(EMPTY);
    }

    /**
     * Writes the removal declaration in the only form that Extended CSS accepts.
     * Extended CSS does not remove the element with `remove: true !important`, and
     * it rejects comments. If one of these stands in the list, all declarations are
     * written as from a parsed list, so the next generation gives the same text.
     *
     * Only the first `debug` counts, and a comment in its value, e.g.
     * `debug: true/**\/`, turns it off. Then every `debug` is left out, because
     * without the comment the debug mode would be on.
     *
     * @param declarations Declaration list that contains the removal declaration.
     *
     * @returns Declaration list with `remove: true` and without the other comments.
     */
    private static normalizeRemoval(declarations: string): string {
        if (!declarations.includes('/*') && !declarations.includes(EXCLAMATION_MARK)) {
            return declarations;
        }

        const parts = splitCssDeclarations(declarations).map(({ text, hasCommentInValue }) => ({
            text,
            isDebug: isDebugDeclaration(text),
            hasCommentInValue,
        }));
        const isDebugOff = parts.find(({ isDebug }) => isDebug)?.hasCommentInValue;

        const result = parts
            .filter(({ text, isDebug }) => text !== EMPTY && !(isDebug && isDebugOff))
            .map(({ text }) => (
                isRemovalDeclaration(text)
                    ? AdgCssInjectionGenerator.REMOVE_DECLARATION
                    : formatCssDeclaration(text)
            ))
            .join(`${SEMICOLON}${SPACE}`);

        // The text after the last `;` is empty
        return parts[parts.length - 1].text === EMPTY ? `${result}${SEMICOLON}` : result;
    }
}
