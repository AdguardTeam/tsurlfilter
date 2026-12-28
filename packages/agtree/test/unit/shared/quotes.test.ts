import { describe, expect, test } from 'vitest';

import { QuoteType, QuoteUtils } from '../../../src/shared/quotes';

describe('Quote utils', () => {
    describe('escapeUnescapedOccurrences', () => {
        test.each([
            {
                actual: '',
                expected: '',
                char: 'a',
            },
            {
                actual: 'b',
                expected: 'b',
                char: 'a',
            },
            {
                actual: 'a',
                expected: '\\a',
                char: 'a',
            },
            {
                actual: '\\a',
                expected: '\\a',
                char: 'a',
            },
            {
                actual: 'a\\a',
                expected: '\\a\\a',
                char: 'a',
            },
        ])('should escape \'$char\' in \'$actual\' as \'$expected\'', ({ actual, expected, char }) => {
            expect(QuoteUtils.escapeUnescapedOccurrences(actual, char)).toBe(expected);
        });
    });

    describe('escapes with several backslashes', () => {
        test.each([
            [String.raw`a,b`, String.raw`a\,b`],
            [String.raw`a\\,b`, String.raw`a\\\,b`],
            [String.raw`\\,\\\\,`, String.raw`\\\,\\\\\,`],
        ])('escapes the commas of %s and unescapes them', (plain, escaped) => {
            expect(QuoteUtils.escapeUnescapedOccurrences(plain, ',')).toBe(escaped);
            expect(QuoteUtils.escapeUnescapedOccurrences(escaped, ',')).toBe(escaped);
            expect(QuoteUtils.unescapeSingleEscapedOccurrences(escaped, ',')).toBe(plain);
        });

        test('returns the string for an empty character', () => {
            expect(QuoteUtils.escapeUnescapedOccurrences('a', '')).toBe('a');
            expect(QuoteUtils.unescapeSingleEscapedOccurrences('a', '')).toBe('a');
        });
    });

    describe('unescapeSingleEscapedOccurrences', () => {
        test.each([
            {
                actual: '',
                expected: '',
                char: 'b',
            },
            {
                actual: 'aaa',
                expected: 'aaa',
                char: 'b',
            },
            {
                actual: 'aaa',
                expected: 'aaa',
                char: 'a',
            },
            {
                actual: '\\a',
                expected: 'a',
                char: 'a',
            },
            {
                actual: 'b\\ab\\\\a\\ac',
                expected: 'bab\\\\aac',
                char: 'a',
            },
            {
                actual: '\\\\a',
                expected: '\\\\a',
                char: 'a',
            },
            {
                actual: 'a\\aa',
                expected: 'aaa',
                char: 'a',
            },
        ])('should unescape \'$char\' in \'$actual\' as \'$expected\'', ({ actual, expected, char }) => {
            expect(QuoteUtils.unescapeSingleEscapedOccurrences(actual, char)).toBe(expected);
        });
    });

    describe('getStringQuoteType', () => {
        test.each([
            {
                actual: '',
                expected: QuoteType.None,
            },
            {
                actual: 'a',
                expected: QuoteType.None,
            },
            {
                actual: 'a\'',
                expected: QuoteType.None,
            },
            {
                actual: '\'a',
                expected: QuoteType.None,
            },
            {
                actual: 'a"',
                expected: QuoteType.None,
            },
            {
                actual: '"a',
                expected: QuoteType.None,
            },
            {
                actual: '"a\'',
                expected: QuoteType.None,
            },
            {
                actual: '\'a"',
                expected: QuoteType.None,
            },

            {
                actual: '\'a\'',
                expected: QuoteType.Single,
            },
            {
                actual: '"a"',
                expected: QuoteType.Double,
            },
            {
                actual: '\'a"b\'',
                expected: QuoteType.Single,
            },
            {
                actual: '"a\'b"',
                expected: QuoteType.Double,
            },
            {
                actual: '\'\\\'\'',
                expected: QuoteType.Single,
            },
            {
                actual: '"\\""',
                expected: QuoteType.Double,
            },

            // backtick quote
            {
                actual: '`a`',
                expected: QuoteType.Backtick,
            },
            {
                actual: '`a',
                expected: QuoteType.None,
            },
            {
                actual: 'a`',
                expected: QuoteType.None,
            },
            {
                actual: '`a\'',
                expected: QuoteType.None,
            },
            {
                actual: '\'a`',
                expected: QuoteType.None,
            },
            {
                actual: '`a"',
                expected: QuoteType.None,
            },
            {
                actual: '"a`',
                expected: QuoteType.None,
            },
            {
                actual: '`a\'',
                expected: QuoteType.None,
            },
            {
                actual: '\'a`',
                expected: QuoteType.None,
            },
            {
                actual: '`a"b`',
                expected: QuoteType.Backtick,
            },
            {
                actual: '`\\`\'`',
                expected: QuoteType.Backtick,
            },
            {
                actual: '`"\\`"`',
                expected: QuoteType.Backtick,
            },
        ])('should detect \'$actual\' quotes as \'$expected\'', ({ actual, expected }) => {
            expect(QuoteUtils.getStringQuoteType(actual)).toBe(expected);
        });
    });

    describe('setStringQuoteType', () => {
        test.each([
            // Trivial cases
            {
                actual: '',
                expected: '',
                quote: QuoteType.None,
            },
            {
                actual: ' ',
                expected: ' ',
                quote: QuoteType.None,
            },
            {
                actual: 'a',
                expected: 'a',
                quote: QuoteType.None,
            },

            {
                actual: '"a"',
                expected: 'a',
                quote: QuoteType.None,
            },
            {
                actual: '\'a\'',
                expected: 'a',
                quote: QuoteType.None,
            },
            {
                actual: '`a`',
                expected: 'a',
                quote: QuoteType.None,
            },
            {
                actual: '"a"b\\"c"',
                expected: 'a\\"b\\"c',
                quote: QuoteType.None,
            },

            {
                actual: '',
                expected: '\'\'',
                quote: QuoteType.Single,
            },
            {
                actual: ' ',
                expected: '\' \'',
                quote: QuoteType.Single,
            },
            {
                actual: 'a',
                expected: '\'a\'',
                quote: QuoteType.Single,
            },

            {
                actual: '',
                expected: '""',
                quote: QuoteType.Double,
            },
            {
                actual: ' ',
                expected: '" "',
                quote: QuoteType.Double,
            },
            {
                actual: 'a',
                expected: '"a"',
                quote: QuoteType.Double,
            },

            {
                actual: '',
                expected: '``',
                quote: QuoteType.Backtick,
            },
            {
                actual: ' ',
                expected: '` `',
                quote: QuoteType.Backtick,
            },
            {
                actual: 'a',
                expected: '`a`',
                quote: QuoteType.Backtick,
            },

            // Leave unchanged if already quoted as expected
            {
                actual: '\'\'',
                expected: '\'\'',
                quote: QuoteType.Single,
            },
            {
                actual: '\' \'',
                expected: '\' \'',
                quote: QuoteType.Single,
            },
            {
                actual: '\'a\'',
                expected: '\'a\'',
                quote: QuoteType.Single,
            },

            {
                actual: '""',
                expected: '""',
                quote: QuoteType.Double,
            },
            {
                actual: '" "',
                expected: '" "',
                quote: QuoteType.Double,
            },
            {
                actual: '"a"',
                expected: '"a"',
                quote: QuoteType.Double,
            },
            {
                actual: '`a`',
                expected: '"a"',
                quote: QuoteType.Double,
            },

            {
                actual: '``',
                expected: '``',
                quote: QuoteType.Backtick,
            },
            {
                actual: '` `',
                expected: '` `',
                quote: QuoteType.Backtick,
            },
            {
                actual: '`a`',
                expected: '`a`',
                quote: QuoteType.Backtick,
            },

            // Change quotes if needed
            {
                actual: '\'\'',
                expected: '""',
                quote: QuoteType.Double,
            },
            {
                actual: '\' \'',
                expected: '" "',
                quote: QuoteType.Double,
            },
            {
                actual: '`a`',
                expected: '"a"',
                quote: QuoteType.Double,
            },
            {
                actual: '\'a\'',
                expected: '"a"',
                quote: QuoteType.Double,
            },

            {
                actual: '""',
                expected: '\'\'',
                quote: QuoteType.Single,
            },
            {
                actual: '" "',
                expected: '\' \'',
                quote: QuoteType.Single,
            },
            {
                actual: '"a"',
                expected: '\'a\'',
                quote: QuoteType.Single,
            },
            {
                actual: '`a`',
                expected: '\'a\'',
                quote: QuoteType.Single,
            },

            {
                actual: '\'\'',
                expected: '``',
                quote: QuoteType.Backtick,
            },
            {
                actual: '\' \'',
                expected: '` `',
                quote: QuoteType.Backtick,
            },
            {
                actual: '"a"',
                expected: '`a`',
                quote: QuoteType.Backtick,
            },
            {
                actual: '\'a\'',
                expected: '`a`',
                quote: QuoteType.Backtick,
            },

            // Escape quotes if needed
            {
                actual: '"a\'b"',
                expected: '\'a\\\'b\'',
                quote: QuoteType.Single,
            },
            {
                actual: '\'a"b\'',
                expected: '"a\\"b"',
                quote: QuoteType.Double,
            },
            {
                actual: '"aa`bb\'cc"',
                expected: '`aa\\`bb\'cc`',
                quote: QuoteType.Backtick,
            },
        ])('should apply \'$quote\' quotes to \'$actual\' as \'$expected\'', ({ actual, expected, quote }) => {
            expect(QuoteUtils.setStringQuoteType(actual, quote)).toBe(expected);
        });
    });

    const commonRemoveQuotesCases = [
        {
            actual: '"test"',
            expected: 'test',
        },
        {
            actual: "'test'",
            expected: 'test',
        },
        {
            actual: '"test',
            expected: '"test',
        },
        {
            actual: "'test",
            expected: "'test",
        },
        {
            actual: 'test"',
            expected: 'test"',
        },
        {
            actual: "test'",
            expected: "test'",
        },
        {
            actual: '"test\'',
            expected: '"test\'',
        },
        {
            actual: '\'test"',
            expected: '\'test"',
        },
        {
            actual: 'test',
            expected: 'test',
        },
        {
            actual: '',
            expected: '',
        },

        // do not remove quotes from single char strings
        {
            actual: '"',
            expected: '"',
        },
        {
            actual: "'",
            expected: "'",
        },
    ];

    describe('removeQuotes', () => {
        test.each(
            commonRemoveQuotesCases,
        )('removeQuotes should return $expected for $actual', ({ actual, expected }) => {
            expect(QuoteUtils.removeQuotes(actual)).toBe(expected);
        });
    });

    describe('removeQuotesAndUnescape', () => {
        test.each([
            ...commonRemoveQuotesCases,
            {
                actual: String.raw`'a\'b'`,
                expected: "a'b",
            },
            {
                actual: String.raw`"a\"b"`,
                expected: 'a"b',
            },
        ])('removeQuotes should return $expected for $actual', ({ actual, expected }) => {
            expect(QuoteUtils.removeQuotesAndUnescape(actual)).toBe(expected);
        });
    });

    describe('quotes after several backslashes', () => {
        const QUOTES = [
            [QuoteType.Single, "'"],
            [QuoteType.Double, '"'],
            [QuoteType.Backtick, '`'],
        ] as const;

        // A quote after an even number of backslashes ends the text
        test.each(QUOTES.flatMap(([type, quote]) => [
            [type, `a${quote}b`, `${quote}a\\${quote}b${quote}`],
            [type, `a\\\\${quote}b`, `${quote}a\\\\\\${quote}b${quote}`],
            [type, `a\\\\\\\\${quote}b`, `${quote}a\\\\\\\\\\${quote}b${quote}`],
            [type, `${quote}a${quote}`, `${quote}\\${quote}a\\${quote}${quote}`],
            [type, 'a\\\\', `${quote}a\\\\${quote}`],
        ] as const))('%s: encloses %s and gives it back', (type, value, quoted) => {
            expect(QuoteUtils.quoteAndEscape(value, type)).toBe(quoted);
            expect(QuoteUtils.removeQuotesAndUnescape(quoted)).toBe(value);
        });

        test.each(QUOTES.flatMap(([, from]) => QUOTES.map(([type, to]) => [from, to, type] as const)))(
            'changes %s to %s and keeps the value',
            (from, to, type) => {
                for (const value of [`a${from}b`, `a\\\\${from}b`, `a${to}b`, `a\\\\${to}b`, 'a\\b', 'a\\\\']) {
                    const string = QuoteUtils.quoteAndEscape(value, QuoteUtils.getStringQuoteType(`${from}${from}`));
                    const changed = QuoteUtils.setStringQuoteType(string, type);

                    expect(changed.at(0)).toBe(to);
                    expect(changed.at(-1)).toBe(to);
                    expect(QuoteUtils.removeQuotesAndUnescape(changed)).toBe(value);
                }
            },
        );
    });

    describe('quoteAndJoinStrings', () => {
        test.each([
            {
                actual: [],
                expected: '',
            },
            {
                actual: ['a'],
                expected: "'a'",
            },
            {
                actual: ['a', 'b'],
                expected: "'a', 'b'",
            },
        ])('quoteAndJoinStrings should return $expected for $actual', ({ actual, expected }) => {
            expect(QuoteUtils.quoteAndJoinStrings(actual)).toBe(expected);
        });
    });

    describe('escapeAttributeDoubleQuotes', () => {
        test.each([
            // should escape - inside of attribute and string quotes - in middle
            {
                actual: '[attr="test""test"]',
                expected: '[attr="test\\"test"]',
            },
            {
                actual: String.raw`[a='x'][b="y""z"]`,
                expected: String.raw`[a='x'][b="y\"z"]`,
            },
            {
                actual: String.raw`[a='x(['][b="y""z"]`,
                expected: String.raw`[a='x(['][b="y\"z"]`,
            },
            {
                actual: String.raw`:contains(it's)[b="y""z"]`,
                expected: String.raw`:contains(it's)[b="y\"z"]`,
            },
            {
                actual: String.raw`:contains(об'єкт)[b="y""z"]`,
                expected: String.raw`:contains(об'єкт)[b="y\"z"]`,
            },
            {
                actual: String.raw`:contains(a 'b)[b="y""z"]`,
                expected: String.raw`:contains(a 'b)[b="y\"z"]`,
            },
            {
                actual: String.raw`:contains(a\\")[b="y""z"]`,
                expected: String.raw`:contains(a\\")[b="y\"z"]`,
            },
            {
                actual: String.raw`:contains('a)[b')[b="y""z"]`,
                expected: String.raw`:contains('a)[b')[b="y\"z"]`,
            },
            {
                actual: String.raw`:contains( 'a)[b')[b="y""z"]`,
                expected: String.raw`:contains( 'a)[b')[b="y\"z"]`,
            },
            {
                actual: String.raw`:contains('x\\')[b="y""z"]`,
                expected: String.raw`:contains('x\\')[b="y\"z"]`,
            },

            // should escape - inside of attribute and string quotes - at beginning
            {
                actual: '[attr="""test"]',
                expected: '[attr="\\"test"]',
            },

            // should escape - inside of attribute and string quotes - at end
            {
                actual: '[attr="test"""]',
                expected: '[attr="test\\""]',
            },

            // should escape - edge case - attribute pattern inside of the value
            {
                actual: '[attr="[attr=""test""]"]',
                expected: '[attr="[attr=\\"test\\"]"]',
            },

            // should escape - inside of a later attribute selector
            {
                actual: '[a="x"][b="a""b"]',
                expected: '[a="x"][b="a\\"b"]',
            },

            // should escape - triple-quoted value in a later attribute selector
            {
                actual: 'li[class="hasimage"][tag-content="""x"""][max-length="2000"]',
                expected: 'li[class="hasimage"][tag-content="\\"x\\""][max-length="2000"]',
            },

            // should not escape - inside of attribute but outside of string quotes - in middle
            {
                actual: '[attr=test""test]',
                expected: '[attr=test""test]',
            },

            // should not escape - inside of attribute but outside of string quotes - at beginning
            {
                actual: '[attr=""test]',
                expected: '[attr=""test]',
            },

            // should not escape - inside of attribute but outside of string quotes - at end
            {
                actual: '[attr=test""]',
                expected: '[attr=test""]',
            },

            // should not escape - inside of attribute but with single quotes - in middle
            {
                actual: '[attr=\'test""test\']',
                expected: '[attr=\'test""test\']',
            },

            // should not escape - inside of attribute but with single quotes - at beginning
            {
                actual: '[attr=\'""test\']',
                expected: '[attr=\'""test\']',
            },

            // should not escape - inside of attribute but with single quotes - at end
            {
                actual: '[attr=\'test""\']',
                expected: '[attr=\'test""\']',
            },

            // should not escape - edge case - attribute pattern inside of the value but with single quotes
            {
                actual: '[attr=\'[attr=""test""]\']',
                expected: '[attr=\'[attr=""test""]\']',
            },

            // should escape - after a parenthesis in the attribute of a pseudo-class
            {
                actual: ':not(a[attr=")"])[attr="test""test"]',
                expected: ':not(a[attr=")"])[attr="test\\"test"]',
            },

            // should not escape - outside of attribute - in middle
            {
                actual: ':pseudo("test""test")',
                expected: ':pseudo("test""test")',
            },

            // should not escape - outside of attribute - at beginning
            {
                actual: ':pseudo("""test")',
                expected: ':pseudo("""test")',
            },

            // should not escape - outside of attribute - at end
            {
                actual: ':pseudo("test""")',
                expected: ':pseudo("test""")',
            },

            // should not escape - edge case - attribute pattern inside of the value of pseudo-class
            {
                actual: ':pseudo("[attr=""test""]")',
                expected: ':pseudo("[attr=""test""]")',
            },
        ])('escapeAttributeDoubleQuotes should return $expected for $actual', ({ actual, expected }) => {
            expect(QuoteUtils.escapeAttributeDoubleQuotes(actual)).toBe(expected);
        });
    });

    describe('unescapeAttributeDoubleQuotes', () => {
        test.each([
            // should unescape - inside of attribute and string quotes - in middle
            {
                actual: '[attr="test\\"test"]',
                expected: '[attr="test""test"]',
            },

            // should unescape - inside of attribute and string quotes - at beginning
            {
                actual: '[attr="\\"test"]',
                expected: '[attr="""test"]',
            },

            // should unescape - inside of attribute and string quotes - at end
            {
                actual: '[attr="test\\""]',
                expected: '[attr="test"""]',
            },

            // should not unescape - the backslash is escaped
            {
                actual: '[attr="test\\\\"]',
                expected: '[attr="test\\\\"]',
            },
            {
                actual: '[attr="test\\\\\\"test"]',
                expected: '[attr="test\\\\""test"]',
            },

            // should unescape - edge case - attribute pattern inside of the value
            {
                actual: '[attr="[attr=\\"test\\"]"]',
                expected: '[attr="[attr=""test""]"]',
            },

            // should unescape - inside of a later attribute selector
            {
                actual: '[a="x"][b="a\\"b"]',
                expected: '[a="x"][b="a""b"]',
            },

            // should unescape - escaped-quoted value in a later attribute selector
            {
                actual: 'li[class="hasimage"][tag-content="\\"x\\""][max-length="2000"]',
                expected: 'li[class="hasimage"][tag-content="""x"""][max-length="2000"]',
            },

            // should not unescape - inside of attribute but outside of string quotes - in middle
            {
                actual: '[attr=test\\"test]',
                expected: '[attr=test\\"test]',
            },

            // should not unescape - inside of attribute but outside of string quotes - at beginning
            {
                actual: '[attr=\\"test]',
                expected: '[attr=\\"test]',
            },

            // should not unescape - inside of attribute but outside of string quotes - at end
            {
                actual: '[attr=test\\"]',
                expected: '[attr=test\\"]',
            },

            // should not unescape - inside of attribute but outside of string quotes - at both ends
            {
                actual: '[attr=\\"test\\"]',
                expected: '[attr=\\"test\\"]',
            },

            // should not unescape - inside of attribute but with single quotes - in middle
            {
                actual: '[attr=\'test\\"test\']',
                expected: '[attr=\'test\\"test\']',
            },

            // should not unescape - edge case - attribute pattern inside of the value but with single quotes
            {
                actual: '[attr=\'[attr=\\"test\\"]\']',
                expected: '[attr=\'[attr=\\"test\\"]\']',
            },

            // should not unescape - inside of attribute but with single quotes - at beginning
            {
                actual: '[attr=\'\\"test\']',
                expected: '[attr=\'\\"test\']',
            },

            // should not escape - inside of attribute but with single quotes - at end
            {
                actual: '[attr=\'test\\"\']',
                expected: '[attr=\'test\\"\']',
            },

            // should not unescape - outside of attribute - in middle
            {
                actual: ':pseudo("test\\"test")',
                expected: ':pseudo("test\\"test")',
            },

            // should not unescape - outside of attribute - at beginning
            {
                actual: ':pseudo("\\"test")',
                expected: ':pseudo("\\"test")',
            },

            // should not unescape - outside of attribute - at end
            {
                actual: ':pseudo("test\\"")',
                expected: ':pseudo("test\\"")',
            },

            // an escaped backslash does not escape the quote after it
            {
                actual: '[a="b\\\\"][c="\\"d"]',
                expected: '[a="b\\\\"][c="""d"]',
            },

            // other escapes stay as they are
            {
                actual: '[a="\\d \\"e"]',
                expected: '[a="\\d ""e"]',
            },

            // a quote inside of an argument is a plain character
            {
                actual: 'p:contains(it\'s) [a="b\\"c"]',
                expected: 'p:contains(it\'s) [a="b""c"]',
            },
            {
                actual: 'p:contains( "a)" ) [a="b\\"c"]',
                expected: 'p:contains( "a)" ) [a="b""c"]',
            },

            // should not escape - edge case - attribute pattern inside of the value of pseudo-class
            {
                actual: ':pseudo("[attr=\\"test\\"]")',
                expected: ':pseudo("[attr=\\"test\\"]")',
            },
        ])('unescapeAttributeDoubleQuotes should return $expected for $actual', ({ actual, expected }) => {
            expect(QuoteUtils.unescapeAttributeDoubleQuotes(actual)).toBe(expected);
        });
    });
});
