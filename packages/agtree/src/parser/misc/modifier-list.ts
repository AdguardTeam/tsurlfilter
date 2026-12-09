/* eslint-disable no-param-reassign */
import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { type ModifierList } from '../../nodes';
import { MODIFIERS_SEPARATOR } from '../../utils/constants';
import { StringUtils } from '../../utils/string';
import { BaseParser } from '../base-parser';
import { defaultParserOptions } from '../options';

import { ModifierParser } from './modifier-parser';

/**
 * Modifier whose value is arbitrary text, not a regular expression.
 */
const REASON_MODIFIER = 'reason';

/**
 * `ModifierListParser` is responsible for parsing modifier lists. Please note that the name is not
 * uniform, "modifiers" are also known as "options".
 *
 * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#basic-rules-modifiers}
 * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#non-basic-rules-modifiers}
 * @see {@link https://help.eyeo.com/adblockplus/how-to-write-filters#options}
 */
export class ModifierListParser extends BaseParser {
    /**
     * Parses the cosmetic rule modifiers, eg. `third-party,domain=example.com|~example.org`.
     *
     * _Note:_ you should remove `$` separator before passing the raw modifiers to this function,
     *  or it will be parsed in the first modifier.
     *
     * @param raw Raw input to parse.
     * @param options Global parser options.
     * @param baseOffset Starting offset of the input. Node locations are calculated relative to this offset.
     *
     * @returns Parsed modifiers interface.
     */
    public static parse(raw: string, options = defaultParserOptions, baseOffset = 0): ModifierList {
        const result: ModifierList = {
            type: 'ModifierList',
            children: [],
        };

        if (options.isLocIncluded) {
            result.start = baseOffset;
            result.end = baseOffset + raw.length;
        }

        let offset = StringUtils.skipWS(raw);

        let separatorIndex = -1;

        // Split modifiers by unescaped commas
        while (offset < raw.length) {
            // Skip whitespace before the modifier
            offset = StringUtils.skipWS(raw, offset);

            const modifierStart = offset;

            // Check if this modifier has a regexp pattern
            // Look for the `=` sign to find where the modifier value starts
            const equalsIndex = raw.indexOf('=', offset);
            let useSimpleSearch = false;
            let useQuotedSearch = false;
            let quotedValueStart = -1;
            let modifierName = '';

            if (equalsIndex !== -1 && equalsIndex < raw.length - 1) {
                modifierName = raw.slice(modifierStart, equalsIndex).trim().toLowerCase();

                // Skip whitespace after the assignment operator to detect the
                // value type correctly, e.g. `$reason= "..."`.
                const valueStart = StringUtils.skipWS(raw, equalsIndex + 1);

                // Check if value starts with a quote
                if (raw[valueStart] === '"' || raw[valueStart] === "'") {
                    useQuotedSearch = true;
                    quotedValueStart = valueStart;
                } else if (modifierName === REASON_MODIFIER) {
                    // A reason is arbitrary text, not a regexp, so the
                    // regexp-aware search below does not apply. Otherwise a
                    // reason that starts with `/` could take the following
                    // modifiers into the value, e.g.
                    // `$reason=/foo/\\,domain=example.org`.
                    useSimpleSearch = true;
                } else if (raw[valueStart] === '/' && raw[valueStart + 1] !== '/') {
                    // Look for a closing / for the regex pattern
                    // Search through the rest of the string for an unescaped /
                    let firstClosingSlashIndex = -1;
                    for (let i = valueStart + 1; i < raw.length; i += 1) {
                        if (raw[i] === '/' && raw[i - 1] !== '\\') {
                            firstClosingSlashIndex = i;
                            break;
                        }
                    }

                    if (firstClosingSlashIndex === -1) {
                        // No closing slash found anywhere - incomplete regex pattern
                        // Use simple search to allow it to work when it's the last modifier
                        useSimpleSearch = true;
                    } else {
                        // Found a closing slash - check if there are MORE slashes after it
                        // If yes, this might be a complex pattern like replace=/pattern/replacement/flags
                        // and we should use simple search to avoid breaking it
                        let hasMoreSlashes = false;
                        for (let i = firstClosingSlashIndex + 1; i < raw.length; i += 1) {
                            if (raw[i] === '/' && raw[i - 1] !== '\\') {
                                hasMoreSlashes = true;
                                break;
                            }
                        }

                        // Use simple search if there are more slashes (complex pattern)
                        if (hasMoreSlashes) {
                            useSimpleSearch = true;
                        }
                    }
                } else {
                    // Value doesn't start with `/`, so it's not a regexp pattern.
                    // Use simple search to avoid treating slashes in values
                    // as regex markers, e.g. `redirect=googlesyndication.com/adsbygoogle.js`.
                    useSimpleSearch = true;
                }
            }

            // Find the index of the first unescaped comma
            let nextSeparator;
            if (useQuotedSearch) {
                // A quoted value must be closed. Otherwise the parser would
                // put the rest of the modifier list into the value, e.g.
                // `$reason="oops,domain=example.org` would lose `$domain`.
                const closingQuoteIndex = StringUtils.findNextUnescapedCharacterWithEscapeCount(
                    raw,
                    raw[quotedValueStart],
                    quotedValueStart + 1,
                );

                if (closingQuoteIndex === -1) {
                    throw new AdblockSyntaxError(
                        'Unclosed quoted value in modifier list',
                        baseOffset + quotedValueStart,
                        baseOffset + raw.length,
                    );
                }

                // `$reason` is the only modifier whose quoted value is the
                // whole value. Other modifiers may continue after a quoted
                // part, e.g. `$extension='AdGuard Assistant'|'AdGuard Popup
                // Blocker'`. For `$reason`, only a separator or the end of the
                // list may follow. Otherwise an unescaped quote inside the
                // value would hide the following modifiers, e.g.
                // `$reason="He said "hi",domain=example.org`.
                if (modifierName === REASON_MODIFIER) {
                    const afterQuoteIndex = StringUtils.skipWS(raw, closingQuoteIndex + 1);

                    if (afterQuoteIndex < raw.length && raw[afterQuoteIndex] !== MODIFIERS_SEPARATOR) {
                        throw new AdblockSyntaxError(
                            'Unexpected characters after quoted value in modifier list',
                            baseOffset + closingQuoteIndex + 1,
                            baseOffset + raw.length,
                        );
                    }
                }

                // A value that starts with a quote may contain commas, e.g.
                // `$reason="Comma, is part of the message"`.
                nextSeparator = StringUtils.findNextUnquotedUnescapedCharacter(
                    raw,
                    MODIFIERS_SEPARATOR,
                    offset,
                );
            } else if (useSimpleSearch) {
                // Use simple search for value-less modifiers, incomplete regex
                // patterns and arbitrary text values such as `$reason`. Count
                // the escape run so a value that ends with an escaped
                // backslash, e.g. `$reason=Path\\`, does not take the following
                // modifiers into the value.
                nextSeparator = StringUtils.findNextUnescapedCharacterWithEscapeCount(
                    raw,
                    MODIFIERS_SEPARATOR,
                    offset,
                );
            } else {
                // Use regex-aware search to handle complete regex patterns
                nextSeparator = StringUtils.findUnescapedNonStringNonRegexChar(
                    raw,
                    MODIFIERS_SEPARATOR,
                    offset,
                );
            }

            separatorIndex = nextSeparator;

            const modifierEnd = separatorIndex === -1
                ? raw.length
                : StringUtils.skipWSBack(raw, separatorIndex - 1) + 1;

            // Parse the modifier
            const modifier = ModifierParser.parse(
                raw.slice(modifierStart, modifierEnd),
                options,
                baseOffset + modifierStart,
            );

            result.children.push(modifier);

            // Increment the offset to the next modifier (or the end of the string)
            offset = separatorIndex === -1 ? raw.length : separatorIndex + 1;
        }

        // Check if there are any modifiers after the last separator
        if (separatorIndex !== -1) {
            const modifierStart = StringUtils.skipWS(raw, separatorIndex + 1);

            result.children.push(
                ModifierParser.parse(
                    raw.slice(modifierStart, raw.length),
                    options,
                    baseOffset + modifierStart,
                ),
            );
        }

        return result;
    }
}
