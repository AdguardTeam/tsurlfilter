/**
 * @file Reads the AdGuard pseudo-declarations of a CSS-injection rule.
 */

import { splitCssDeclarations } from '../css/css-text';
import { type CssInjectionRuleBody, NodeType } from '../nodes';

import {
    COLON,
    CSS_IMPORTANT,
    EMPTY,
    EXCLAMATION_MARK,
} from './constants';

const REMOVE_PROPERTY = 'remove';
const DEBUG_PROPERTY = 'debug';
const TRUE_VALUE = 'true';
const GLOBAL_VALUE = 'global';
const IMPORTANT = 'important';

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
 * Splits a declaration into its name and value.
 *
 * @param declaration Text of the declaration, without comments.
 *
 * @returns Name and value without white space around them. The value is
 * undefined if the text has no `:`.
 */
function splitDeclaration(declaration: string): [name: string, value?: string] {
    const colon = declaration.indexOf(COLON);
    return colon === -1
        ? [declaration.trim()]
        : [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
}

/**
 * Checks whether a declaration is `remove: true`. AdGuard rules can have an
 * `!important` after it.
 *
 * @param declaration Text of the declaration, without comments.
 *
 * @returns Whether the declaration removes the element.
 */
export function isRemovalDeclaration(declaration: string): boolean {
    const [name, value] = splitDeclaration(declaration);
    if (name !== REMOVE_PROPERTY || value === undefined) {
        return false;
    }

    const mark = value.indexOf(EXCLAMATION_MARK);
    return mark === -1
        ? value === TRUE_VALUE
        : value.slice(0, mark).trimEnd() === TRUE_VALUE
            && value.slice(mark + 1).trimStart().toLowerCase() === IMPORTANT;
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
            const [name, value] = splitDeclaration(text);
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
