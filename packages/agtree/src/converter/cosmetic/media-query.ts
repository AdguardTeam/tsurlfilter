/**
 * @file Converter of the uBO `:matches-media()` operator.
 */

import { UboPseudoName } from '../../common/ubo-selector-common';
import { RuleConversionError } from '../../errors/rule-conversion-error';
import {
    CosmeticRuleSeparator,
    CosmeticRuleType,
    type CssInjectionRule,
    type ElementHidingRule,
    type Modifier,
    NodeType,
} from '../../nodes';
import { CLOSE_PARENTHESIS, EMPTY, OPEN_PARENTHESIS } from '../../utils/constants';

/**
 * Style of a hidden element.
 */
const HIDING_DECLARATION = 'display: none !important;';

/**
 * Start of a negated media query.
 */
const NEGATION = 'not ';

/**
 * Operator that cannot stand after a media type.
 */
const OR_OPERATOR = 'or';

/**
 * Matches the name of a media feature with an optional value.
 */
const FEATURE_REGEX = /^-?[a-z][a-z0-9-]*(?:\s*:[^:<>=]+)?$/i;

/**
 * Matches a media feature in the range syntax, e.g. `width >= 600px`.
 */
const RANGE_REGEX = /^[^:<>=]+(?:=|<=?|>=?|<=?[^:<>=]+<=?|>=?[^:<>=]+>=?)[^:<>=]+$/;

/**
 * Matches a `not` before a bracket.
 */
const NOT_REGEX = /\s*not\s+(?=\()/iy;

/**
 * Matches an operator between two brackets.
 */
const OPERATOR_REGEX = /\s*(and|or)\s+(?=\()/iy;

/**
 * Matches the end of a pair of brackets.
 */
const BRACKET_END_REGEX = /\s*\)/y;

/**
 * Matches the start of a condition in brackets.
 */
const NESTED_START_REGEX = /\s*(?:not\s+)?\(/iy;

/**
 * Matches a media type with an optional condition after it.
 */
const TYPE_REGEX = /^(?!(?:and|layer|not|only|or)\b)[a-z][a-z-]*(?:\s+and\s+(?=[(n])(.+))?$/i;

/**
 * Matches a character that no media condition needs.
 */
const UNSAFE_CHARACTER_REGEX = /["'\\{};,[\]]|\/\*/;

/**
 * Converts the uBO `:matches-media()` operator. Element hiding rules with it
 * become CSS injection rules, because AdGuard has media queries only there.
 */
export class MediaQueryConverter {
    /**
     * Converts an element hiding rule that has a `:matches-media()` operator.
     *
     * @param rule Element hiding rule in uBO syntax.
     *
     * @returns CSS injection rule in uBO syntax, or `null` if the rule has no
     * `:matches-media()` operator.
     *
     * @throws If the operator has no AdGuard equivalent.
     */
    public static convert(rule: ElementHidingRule): CssInjectionRule | null {
        const operator = rule.modifiers?.children.find(MediaQueryConverter.isMediaOperator);
        if (!operator) {
            return null;
        }

        if (!operator.value?.value) {
            throw new RuleConversionError(`':${UboPseudoName.MatchesMedia}()' needs a media query`);
        }

        const modifiers = rule.modifiers!.children.filter((modifier) => modifier !== operator);

        const result: CssInjectionRule = {
            category: rule.category,
            type: CosmeticRuleType.CssInjectionRule,
            syntax: rule.syntax,
            exception: rule.exception,
            domains: rule.domains,
            separator: {
                type: NodeType.Value,
                value: rule.exception
                    ? CosmeticRuleSeparator.ElementHidingException
                    : CosmeticRuleSeparator.ElementHiding,
            },
            body: {
                type: NodeType.CssInjectionRuleBody,
                mediaQueryList: { type: NodeType.Value, value: operator.value.value },
                selectorList: rule.body.selectorList,
                declarationList: { type: NodeType.Raw, value: HIDING_DECLARATION },
            },
        };

        if (operator.exception) {
            result.body.mediaQueryNegated = true;
        }

        if (modifiers.length > 0) {
            result.modifiers = { type: NodeType.ModifierList, children: modifiers };
        }

        return result;
    }

    /**
     * Negates a media query. In CSS, `not` can stand before a media type, and then
     * it negates the whole query, e.g. `not screen and (hover)`. Without a media
     * type, it can stand only before one condition in brackets, which needs a
     * browser with Media Queries 4.
     *
     * If a browser does not know a media feature, both the condition and its
     * negation are false, so the converted rule does not apply there.
     *
     * @param query Media query list.
     *
     * @returns Media query that matches if the given one does not.
     *
     * @throws If the query is a list, or it starts with `only`, or with `not` and
     * a media type.
     */
    public static negate(query: string): string {
        const condition = query.trim();

        if (!UNSAFE_CHARACTER_REGEX.test(condition)) {
            if (MediaQueryConverter.hasMediaType(condition)) {
                return `${NEGATION}${condition}`;
            }

            const operators = MediaQueryConverter.readCondition(condition);
            if (operators !== null) {
                return operators === EMPTY ? `${NEGATION}${condition}` : `${NEGATION}(${condition})`;
            }
        }

        throw new RuleConversionError(`Negated media query '${query}' has no AdGuard equivalent`);
    }

    /**
     * Checks whether a query is a media type, or a media type and a condition, e.g.
     * `screen and (hover)`. The condition cannot have an `or` outside of brackets.
     *
     * @param text Text without white space at its ends.
     *
     * @returns Whether the text is such a query.
     */
    private static hasMediaType(text: string): boolean {
        const match = TYPE_REGEX.exec(text);
        if (!match) {
            return false;
        }

        const operator = match[1] === undefined ? EMPTY : MediaQueryConverter.readCondition(match[1]);
        return operator !== null && operator !== OR_OPERATOR;
    }

    /**
     * Reads a media condition, i.e. one part in brackets, `not` with such a part,
     * or such parts with only `and` or only `or` between them. A part is a media
     * feature or another condition.
     *
     * @param text Text without white space at its ends.
     *
     * @returns Operator that is not in brackets, an empty string if the condition
     * is one part, or `null` if the text is not a media condition.
     */
    private static readCondition(text: string): string | null {
        // Operators of the open conditions
        const operators: string[] = [];
        let offset = 0;

        const read = (regex: RegExp): RegExpExecArray | null => {
            // eslint-disable-next-line no-param-reassign
            regex.lastIndex = offset;
            const match = regex.exec(text);
            offset += match?.[0].length ?? 0;
            return match;
        };

        operators.push(read(NOT_REGEX) ? NEGATION : EMPTY);

        for (;;) {
            // The offset is before the `(` of a part
            if (text[offset] !== OPEN_PARENTHESIS) {
                return null;
            }
            offset += 1;

            NESTED_START_REGEX.lastIndex = offset;
            if (NESTED_START_REGEX.test(text)) {
                operators.push(read(NOT_REGEX) ? NEGATION : EMPTY);
                offset = text.indexOf(OPEN_PARENTHESIS, offset);
                continue;
            }

            const end = MediaQueryConverter.findBracketEnd(text, offset);
            const feature = text.slice(offset, end).trim();
            if (end === -1 || !(FEATURE_REGEX.test(feature) || RANGE_REGEX.test(feature))) {
                return null;
            }
            offset = end + 1;

            // After a part, the conditions around it can end too
            while (operators.length > 1 && read(BRACKET_END_REGEX)) {
                operators.pop();
            }

            const last = operators.length - 1;
            if (offset === text.length) {
                return last === 0 ? operators[0] : null;
            }

            const operator = read(OPERATOR_REGEX)?.[1].toLowerCase();
            if (operator === undefined || (operators[last] !== EMPTY && operators[last] !== operator)) {
                return null;
            }
            operators[last] = operator;
        }
    }

    /**
     * Finds the `)` that closes a bracket.
     *
     * @param text Text.
     * @param start Offset after the `(`.
     *
     * @returns Offset of the `)`, or `-1` if there is none.
     */
    private static findBracketEnd(text: string, start: number): number {
        let depth = 1;
        for (let i = start; i < text.length; i += 1) {
            if (text[i] === OPEN_PARENTHESIS) {
                depth += 1;
            } else if (text[i] === CLOSE_PARENTHESIS) {
                depth -= 1;
                if (depth === 0) {
                    return i;
                }
            }
        }

        return -1;
    }

    /**
     * Checks whether a modifier is the `:matches-media()` operator.
     *
     * @param modifier Modifier.
     *
     * @returns Whether the modifier is a `:matches-media()` operator.
     */
    private static isMediaOperator(modifier: Modifier): boolean {
        return modifier.name.value === UboPseudoName.MatchesMedia;
    }
}
