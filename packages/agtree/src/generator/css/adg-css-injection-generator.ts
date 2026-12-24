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
} from '../../utils/constants';
import { isDebugDeclaration, isRemovalDeclaration, splitCssDeclarations } from '../../utils/css-text';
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
     * Writes the removal declaration in the only form that Extended CSS accepts,
     * and leaves the other declarations as they are. Extended CSS does not
     * remove the element with `remove: true !important`, and it rejects comments.
     * A comment in the value of `debug` stays, because `debug: true/**\/` does not
     * turn the debug mode on, and `debug: true` does.
     *
     * @param declarations Declaration list that contains the removal declaration.
     *
     * @returns Declaration list with `remove: true` and without the other comments.
     */
    private static normalizeRemoval(declarations: string): string {
        if (!declarations.includes('/*') && !declarations.includes(EXCLAMATION_MARK)) {
            return declarations;
        }

        return splitCssDeclarations(declarations)
            .map(({ text, source, hasCommentInValue }) => {
                if (hasCommentInValue && isDebugDeclaration(text)) {
                    return source;
                }
                if (!isRemovalDeclaration(text)) {
                    return text;
                }
                const start = text.slice(0, text.length - text.trimStart().length);
                return `${start}${AdgCssInjectionGenerator.REMOVE_DECLARATION}`;
            })
            .join(SEMICOLON)
            .trim();
    }
}
