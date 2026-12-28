/**
 * @file Cosmetic rule modifier converter from uBO to ADG.
 */

import { createModifierNode } from '../../../ast-utils/modifiers';
import { RuleConversionError } from '../../../errors/rule-conversion-error';
import { type Modifier, type ModifierList } from '../../../nodes';
import { clone } from '../../../shared/clone';
import {
    ADG_PATH_MODIFIER,
    CLOSE_SQUARE_BRACKET,
    COMMA,
    EMPTY,
    ESCAPE_CHARACTER,
    ESCAPED_SLASH,
    OPEN_SQUARE_BRACKET,
    REGEX_MARKER,
    SLASH,
    UBO_MATCHES_PATH_OPERATOR,
} from '../../../shared/constants';
import { MultiValueMap } from '../../../shared/multi-value-map';
import { REGEX_START, RegExpUtils, SPECIAL_REGEX_SYMBOLS } from '../../../shared/regexp';
import { RegExpSyntax } from '../../../shared/regexp-syntax';
import { StringUtils } from '../../../shared/string';
import { UboPseudoName } from '../../../vocabulary/ubo-selector-common';
import { type ConversionResult, createConversionResult } from '../../base-interfaces/conversion-result';
import { UboTextArgument } from '../ubo-text-argument';

/**
 * Names of the uBO operators. Any other name in a modifier list is the name of an
 * AdGuard modifier.
 */
const UBO_OPERATORS: ReadonlySet<string> = new Set(Object.values(UboPseudoName));

/**
 * Special characters in modifier regexps that should be escaped.
 */
const SPECIAL_MODIFIER_REGEX_CHARS = new Set([
    OPEN_SQUARE_BRACKET,
    CLOSE_SQUARE_BRACKET,
    COMMA,
    ESCAPE_CHARACTER,
]);

/**
 * Matches a plain path that AdGuard would not read as a plain text. In the apps,
 * `//` applies to every path.
 */
const UNSAFE_PLAIN_PATH_REGEX = /[[\],\\*^|]|^\s|\s$|^\/\/$|^$/;

/**
 * Matches the flags that uBO accepts after a regexp.
 */
const UBO_REGEXP_FLAGS_REGEX = /^[imu]*$/;

/**
 * Helper class for converting cosmetic rule modifiers from uBO to ADG.
 */
export class AdgCosmeticRuleModifierConverter {
    /**
     * Converts a uBO cosmetic rule modifier list to ADG, if possible. AdGuard
     * modifiers stay in the list, e.g. the ones of
     * `[$path=/x]example.com##^script:contains(x)`.
     *
     * @see {@link https://github.com/gorhill/uBlock/wiki/Procedural-cosmetic-filters#cosmetic-filter-operators}
     *
     * @param modifierList Cosmetic rule modifier list node to convert.
     *
     * @returns An object which follows the {@link ConversionResult} interface. Its `result` property contains
     * the converted node, and its `isConverted` flag indicates whether the original node was converted.
     * If the node was not converted, the result will contain the original node with the same object reference.
     *
     * @throws If the modifier list cannot be converted.
     */
    public static convertFromUbo(modifierList: ModifierList): ConversionResult<ModifierList> {
        const conversionMap = new MultiValueMap<number, Modifier>();

        modifierList.children.forEach((modifier, index) => {
            // :matches-path
            if (modifier.name.value === UBO_MATCHES_PATH_OPERATOR) {
                if (!modifier.value) {
                    throw new RuleConversionError(`'${UBO_MATCHES_PATH_OPERATOR}' operator requires a value`);
                }

                // Convert uBO's `:matches-path(...)` operator to ADG's `$path=...` modifier
                conversionMap.add(
                    index,
                    createModifierNode(
                        ADG_PATH_MODIFIER,
                        AdgCosmeticRuleModifierConverter.convertPath(modifier.value.value, modifier.exception),
                    ),
                );
            } else if (UBO_OPERATORS.has(modifier.name.value)) {
                throw new RuleConversionError(
                    `uBO operator ':${modifier.name.value}()' has no AdGuard equivalent`,
                );
            }
        });

        // Check if we have any converted modifiers
        if (conversionMap.size) {
            const modifierListClone = clone(modifierList);

            // Replace the original modifiers with the converted ones
            modifierListClone.children = modifierListClone.children.map((modifier, index) => {
                const convertedModifier = conversionMap.get(index);

                return convertedModifier ?? modifier;
            }).flat();

            return createConversionResult(modifierListClone, true);
        }

        // Otherwise, just return the original modifier list
        return createConversionResult(modifierList, false);
    }

    /**
     * Converts the argument of `:matches-path()` to the value of `$path`.
     *
     * As in uBO, the argument is a regexp or a plain text. AdGuard reads some
     * characters of a plain path as a pattern, and it removes the escapes that the
     * modifier list needs only from regexps. So a text with such a character is
     * written as a regexp.
     *
     * @param argument Argument of the operator.
     * @param isNegated Whether the operator is negated.
     *
     * @returns Value of the modifier.
     *
     * @throws If uBO does not accept the argument, or AdGuard has no equivalent.
     */
    private static convertPath(argument: string, isNegated = false): string {
        const path = AdgCosmeticRuleModifierConverter.encodePath(UboTextArgument.unquote(argument));

        if (path === null) {
            throw new RuleConversionError(`Invalid argument of ':${UBO_MATCHES_PATH_OPERATOR}()': '${argument}'`);
        }

        const pattern = AdgCosmeticRuleModifierConverter.getRegexpPattern(path);

        if (pattern !== null) {
            return AdgCosmeticRuleModifierConverter.createRegexpValue(
                AdgCosmeticRuleModifierConverter.escapePattern(pattern),
                isNegated,
            );
        }

        if (!isNegated && !UNSAFE_PLAIN_PATH_REGEX.test(path)) {
            return path;
        }

        // An empty text is a part of every path
        const parts = path === EMPTY
            ? [REGEX_START]
            : path.split(SLASH).map((part) => AdgCosmeticRuleModifierConverter.escapePattern(
                StringUtils.escapeCharacters(part, SPECIAL_REGEX_SYMBOLS),
            ));

        // The modifier list does not need another escape in `\\/`
        return AdgCosmeticRuleModifierConverter.createRegexpValue(parts.join(ESCAPED_SLASH), isNegated);
    }

    /**
     * Escapes a pattern for the modifier list.
     *
     * @param pattern Pattern of a regexp.
     *
     * @returns Pattern with the escapes that the modifier list needs.
     */
    private static escapePattern(pattern: string): string {
        return StringUtils.escapeCharacters(RegExpSyntax.encodeBrackets(pattern), SPECIAL_MODIFIER_REGEX_CHARS);
    }

    /**
     * Creates the text of a regexp. The pattern itself can start or end with a slash.
     *
     * @param pattern Pattern with the escapes that the modifier list needs.
     * @param isNegated Whether the regexp should be negated.
     *
     * @returns Text of the regexp.
     */
    private static createRegexpValue(pattern: string, isNegated: boolean): string {
        const regexp = REGEX_MARKER + pattern + REGEX_MARKER;
        return isNegated ? RegExpUtils.negateRegexPattern(regexp) : regexp;
    }

    /**
     * Encodes the characters that a URL cannot contain, as uBO does.
     *
     * @param path Path, or `null`.
     *
     * @returns Encoded path, or `null` if there is no path or it is not valid.
     */
    private static encodePath(path: string | null): string | null {
        try {
            return path && path.replace(/\P{ASCII}+/gu, (text) => encodeURIComponent(text));
        } catch {
            return null;
        }
    }

    /**
     * Gets the pattern of a regexp argument. The path of a URL has no line breaks,
     * so the `m` flag changes nothing, and AdGuard always ignores the case.
     *
     * @param path Argument of `:matches-path()`.
     *
     * @returns Pattern, or `null` if uBO reads the argument as a plain text.
     *
     * @throws If the regexp is not valid, or it has a flag that AdGuard does not
     * support.
     */
    private static getRegexpPattern(path: string): string | null {
        const end = path.lastIndexOf(REGEX_MARKER);
        const flags = path.slice(end + 1);

        if (!path.startsWith(REGEX_MARKER) || end < 2 || !UBO_REGEXP_FLAGS_REGEX.test(flags)) {
            return null;
        }

        const pattern = path.slice(1, end);

        try {
            RegExp(pattern, flags);
        } catch {
            throw new RuleConversionError(`Invalid regular expression: '${path}'`);
        }

        if (flags.includes('u')) {
            throw new RuleConversionError(`The flags of the regular expression '${path}' have no AdGuard equivalent`);
        }

        return pattern;
    }
}
