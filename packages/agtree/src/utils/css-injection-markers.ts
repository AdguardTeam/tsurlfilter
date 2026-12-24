/**
 * @file Reads the AdGuard pseudo-declarations of a CSS-injection rule.
 */

import { type CssInjectionRuleBody, NodeType } from '../nodes';

import { CSS_IMPORTANT, EMPTY, SEMICOLON } from './constants';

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
 * Matches a CSS string, the start of a CSS comment, a bracket or a `;`.
 */
const CSS_BOUNDARY_REGEX = /"(?:\\[^]|[^"\\])*(?:"|$)|'(?:\\[^]|[^'\\])*(?:'|$)|\/\*|[()[\];]/g;

/**
 * Matches one `remove` or `debug` pseudo-declaration. Extended CSS compares the
 * value with `true` and `global`, so any other text in it counts. AdGuard rules
 * can have an `!important` after `remove: true`.
 */
const MARKER_REGEX = /^\s*(?:(remove)\s*:\s*true(?:\s*!\s*important)?|debug\s*:\s*([^]*?))\s*$/;

/**
 * Splits the text of a declaration list in the same way as the parser: a `;` in
 * a string, in a comment or in brackets does not end a declaration.
 *
 * @param text Text of the declaration list.
 *
 * @returns Text of the declarations.
 */
function splitDeclarations(text: string): string[] {
    const declarations: string[] = [];
    const regex = new RegExp(CSS_BOUNDARY_REGEX);
    let start = 0;
    let depth = 0;

    for (let match = regex.exec(text); match; match = regex.exec(text)) {
        switch (match[0]) {
            case '(':
            case '[':
                depth += 1;
                break;
            case ')':
            case ']':
                depth -= 1;
                break;
            case '/*':
                // In brackets, it can be a part of an unquoted URL
                if (depth === 0) {
                    const commentEnd = text.indexOf('*/', regex.lastIndex);
                    regex.lastIndex = commentEnd === -1 ? text.length : commentEnd + 2;
                }
                break;
            case SEMICOLON:
                if (depth === 0) {
                    declarations.push(text.slice(start, match.index));
                    start = regex.lastIndex;
                }
                break;
            default:
        }
    }

    declarations.push(text.slice(start));
    return declarations;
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
            ? declarationList.children.map(({ property, value, important }) => (
                `${property.value}:${value.value}${important ? CSS_IMPORTANT : EMPTY}`
            ))
            : splitDeclarations(declarationList.value);

        for (const declaration of declarations) {
            const match = MARKER_REGEX.exec(declaration);
            if (match) {
                remove ||= match[1] !== undefined;
                // As in Extended CSS, the first declaration counts
                debug ??= match[2];
            }
        }
    }

    return { remove, debug: debug === 'true' || debug === 'global', globalDebug: debug === 'global' };
}
