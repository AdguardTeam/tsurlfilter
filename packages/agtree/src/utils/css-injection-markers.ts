/**
 * @file Reads the AdGuard pseudo-declarations of a CSS-injection rule.
 */

import { type CssInjectionRuleBody, NodeType } from '../nodes';

import { CSS_IMPORTANT, EMPTY } from './constants';
import { isRemovalDeclaration, splitCssDeclaration, splitCssDeclarations } from './css-text';

const DEBUG_PROPERTY = 'debug';
const TRUE_VALUE = 'true';
const GLOBAL_VALUE = 'global';

/**
 * Pseudo-declarations that control how AdGuard applies a CSS-injection rule.
 */
export interface CssInjectionMarkers {
    /**
     * Whether the rule removes the matched elements, i.e. it has
     * `remove: true` or the uBlock Origin `:remove()`.
     */
    remove: boolean;

    /**
     * Whether the rule has `debug: true` or `debug: global`.
     */
    debug: boolean;

    /**
     * Whether the rule has `debug: global`.
     */
    globalDebug: boolean;
}

/**
 * Reads the `remove` and `debug` markers of a CSS-injection rule body from its
 * declarations, parsed or not.
 *
 * @param body Body of the CSS-injection rule.
 *
 * @returns Markers of the body.
 */
export function getCssInjectionMarkers(body: CssInjectionRuleBody): CssInjectionMarkers {
    const { declarationList } = body;
    let remove = body.remove === true;
    let debug: string | undefined;

    if (declarationList) {
        const declarations = declarationList.type === NodeType.CssDeclarationList
            ? declarationList.children.flatMap(({ property, value, important }) => (
                splitCssDeclarations(`${property.value}:${value.value}${important ? CSS_IMPORTANT : EMPTY}`)
            ))
            : splitCssDeclarations(declarationList.value);

        for (const { text, hasCommentInValue } of declarations) {
            remove ||= isRemovalDeclaration(text);

            // Extended CSS compares the value with `true` and `global`, so any
            // other text in it counts, also a comment. The first declaration is
            // used.
            const [name, value] = splitCssDeclaration(text);
            if (name === DEBUG_PROPERTY) {
                debug ??= hasCommentInValue ? EMPTY : value;
            }
        }
    }

    return {
        remove,
        debug: debug === TRUE_VALUE || debug === GLOBAL_VALUE,
        globalDebug: debug === GLOBAL_VALUE,
    };
}
