/**
 * @file Reads the AdGuard pseudo-declarations of a CSS-injection rule.
 */

import { type CssInjectionRuleBody, NodeType } from '../nodes';

import { EMPTY, SEMICOLON } from './constants';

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
}

/**
 * Matches a CSS comment, a CSS string or the arguments of a function. A `;`
 * inside them does not end a declaration.
 */
const CSS_TEXT_REGEX = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\[\s\S]|[^'\\])*(?:'|$)|\([^()]*\)/g;

/**
 * Matches one `remove` or `debug` pseudo-declaration.
 */
const MARKER_REGEX = /^\s*(?:(remove)\s*:\s*true|(debug)\s*:\s*(?:true|global))\s*$/;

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
    const markers: CssInjectionMarkers = { remove: body.remove === true, debug: false };

    if (!declarationList) {
        return markers;
    }

    const declarations = declarationList.type === NodeType.CssDeclarationList
        ? declarationList.children.map(({ property, value }) => `${property.value}:${value.value}`)
        : declarationList.value.replace(CSS_TEXT_REGEX, EMPTY).split(SEMICOLON);

    for (const declaration of declarations) {
        const match = MARKER_REGEX.exec(declaration);
        if (match) {
            markers.remove ||= match[1] !== undefined;
            markers.debug ||= match[2] !== undefined;
        }
    }

    return markers;
}
