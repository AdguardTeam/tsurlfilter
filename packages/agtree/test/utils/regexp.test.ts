import { describe, expect, test } from 'vitest';

import {
    ADBLOCK_URL_SEPARATOR_REGEX,
    ADBLOCK_URL_START_REGEX,
    ADBLOCK_WILDCARD_REGEX,
    REGEX_ANY_CHARACTERS,
    REGEX_END,
    REGEX_START,
    RegExpUtils,
} from '../../src/utils/regexp';

describe('RegExpUtils', () => {
    describe('isRegexPattern', () => {
        test.each([
            {
                actual: '',
                expected: false,
            },
            {
                actual: '  ',
                expected: false,
            },
            {
                actual: '/',
                expected: false,
            },
            {
                actual: ' //',
                expected: false,
            },
            {
                actual: '//',
                expected: false,
            },
            {
                actual: '/a/',
                expected: true,
            },
            {
                actual: '/a/ ',
                expected: true,
            },
            {
                actual: '  /a/   ',
                expected: true,
            },
            {
                actual: '/^regex$/',
                expected: true,
            },
            {
                // The closing slash is escaped, so this is not a RegExp
                // literal: the backslash escapes the slash
                actual: '/a\\/',
                expected: false,
            },
            {
                // The closing slash is not escaped: the two backslashes are
                // an escaped backslash
                actual: '/a\\\\/',
                expected: true,
            },
            {
                // The slash before the closing slash is not escaped
                actual: '/a/b/',
                expected: true,
            },
            {
                actual: '/ex[[ampl[[e.com///.*/banner/',
                expected: true,
            },
            {
                actual: String.raw`/^htt[[[ps?:\/\/.*(example1|example2)\.(com|org)\//`,
                expected: true,
            },
            {
                actual: String.raw`/\.example\.com/.*[a-zA-Z0-9]({4}/`,
                expected: true,
            },
        ])('isRegexPattern should return \'$expected\' for \'$actual\'', ({ actual, expected }) => {
            expect(RegExpUtils.isRegexPattern(actual)).toBe(expected);
        });
    });

    describe('parseCoreLibsRegexArgument', () => {
        test.each([
            // Not normal CoreLibs regular expressions: too short, no leading
            // slash, no closing slash, an uppercase flag, an empty pattern, or
            // the underflow class (only lowercase letters after the leading
            // slash). See isCoreLibsRegexArgument for the underflow class.
            { actual: '', expected: null },
            { actual: '/', expected: null },
            { actual: '//', expected: null },
            { actual: 'plain string', expected: null },
            { actual: ' /test/', expected: null },
            { actual: '/ads', expected: null },
            { actual: '/ab', expected: null },
            { actual: '/1ab', expected: null },
            // CoreLibs strips trailing lowercase letters only
            { actual: '/ads/I', expected: null },
            // The stripped flags leave an empty pattern, so the argument is
            // literal text
            { actual: '//x', expected: null },
            { actual: '//abc', expected: null },
            // Regular expressions
            { actual: '/test/', expected: { pattern: 'test', flags: '' } },
            { actual: '/a++/', expected: { pattern: 'a++', flags: '' } },
            { actual: '/[/]/', expected: { pattern: '[/]', flags: '' } },
            // CoreLibs takes the last slash as the delimiter and ignores
            // escapes and character classes, unlike a JavaScript literal
            // scanner
            {
                actual: String.raw`/a\/`,
                expected: { pattern: 'a\\', flags: '' },
            },
            {
                actual: '/a[b/',
                expected: { pattern: 'a[b', flags: '' },
            },
            // `///` is the regular expression `/`
            { actual: '///', expected: { pattern: '/', flags: '' } },
            // Every trailing lowercase letter is a flag, even if CoreLibs
            // does not honor it
            { actual: '/ads/i', expected: { pattern: 'ads', flags: 'i' } },
            { actual: '/a/bc', expected: { pattern: 'a', flags: 'bc' } },
            { actual: '/ads/', expected: { pattern: 'ads', flags: '' } },
            // Slashes inside the pattern are part of the pattern
            { actual: '/a/b/c/', expected: { pattern: 'a/b/c', flags: '' } },
            // Escapes are ignored, so the pattern keeps them
            {
                actual: String.raw`/a\\/`,
                expected: { pattern: String.raw`a\\`, flags: '' },
            },
            {
                actual: String.raw`/a[\\]b/`,
                expected: { pattern: String.raw`a[\\]b`, flags: '' },
            },
        ])('parseCoreLibsRegexArgument should parse \'$actual\'', ({ actual, expected }) => {
            expect(RegExpUtils.parseCoreLibsRegexArgument(actual)).toEqual(expected);
        });
    });

    describe('isCoreLibsRegexArgument', () => {
        test.each([
            // Not regular expressions for CoreLibs
            { actual: '', expected: false },
            { actual: '/', expected: false },
            // CoreLibs requires an argument longer than two characters, so
            // `/a` is literal text
            { actual: '/a', expected: false },
            { actual: '//', expected: false },
            { actual: 'plain string', expected: false },
            { actual: ' /test/', expected: false },
            // An uppercase flag is not stripped, and the last character is not
            // a slash
            { actual: '/ads/I', expected: false },
            // Not only lowercase letters after the leading slash: the last
            // character before the stripped flags is not a slash
            { actual: '/1ab', expected: false },
            // The stripped flags leave an empty pattern
            { actual: '//a', expected: false },
            { actual: '//abc', expected: false },
            // Normal CoreLibs regular expressions
            { actual: '/test/', expected: true },
            { actual: '/a++/', expected: true },
            { actual: '/ads/', expected: true },
            { actual: '/ads/i', expected: true },
            { actual: '/a/b/c/', expected: true },
            { actual: '///', expected: true },
            { actual: String.raw`/a\/`, expected: true },
            { actual: '/a[b/', expected: true },
            // The underflow class: `/` followed only by lowercase letters.
            // CoreLibs strips all of them and takes the regexp branch.
            { actual: '/ads', expected: true },
            { actual: '/ab', expected: true },
        ])('isCoreLibsRegexArgument should return \'$expected\' for \'$actual\'', ({ actual, expected }) => {
            expect(RegExpUtils.isCoreLibsRegexArgument(actual)).toBe(expected);
        });
    });

    describe('negateRegexPattern', () => {
        test.each([
            {
                actual: 'a',
                expected: '^((?!a).)*$',
            },
            {
                actual: ' a ',
                expected: '^((?!a).)*$',
            },
            {
                actual: '/^a$/',
                expected: '/^(?!.*(?:^a$))/',
            },
            {
                actual: '/^((?!a).)*$/',
                expected: '/^(?!.*(?:^((?!a).)*$))/',
            },
        ])('negateRegexPattern should return \'$expected\' for \'$actual\'', ({ actual, expected }) => {
            expect(RegExpUtils.negateRegexPattern(actual)).toBe(expected);
        });
    });

    describe('negated patterns', () => {
        const texts = ['', 'a', 'b', 'aa', 'ab', 'ba', 'aba', 'abab', 'a b', 'a '];

        test.each([
            'a', '^a', 'a$', '^a$', '^', '$', 'a|b', '^a|b$', 'b*', 'b*$', String.raw`(a)b\1`, '(?<c>a)b\\k<c>',
            '(?<!a)$', '(?<=b)', String.raw`a\b`, String.raw`\Ba`, String.raw`\b`, String.raw`\B`,
            '^((?!a).)*$', '[ab]{2}',
        ])('%s matches the other texts when it is negated', (pattern) => {
            const negated = new RegExp(RegExpUtils.negateRegexPattern(pattern));

            // An empty text has no character before its end
            for (const text of texts.filter((value) => value !== '' || pattern.includes('$'))) {
                expect([text, negated.test(text)]).toEqual([text, !new RegExp(pattern).test(text)]);
            }
        });

        test.each([
            'a', '^a$', '(a)', '(?:a|b)(?:c)', '[)]', '[(]$',
            String.raw`\)`, String.raw`\($`, '((?<c>a)b)$', String.raw`a\\`,
        ])('%s is the same after the negation is removed', (pattern) => {
            const negated = RegExpUtils.negateRegexPattern(pattern);

            expect(RegExpUtils.isNegatedRegexPattern(negated)).toBe(true);
            expect(RegExpUtils.removeNegationFromRegexPattern(negated)).toBe(pattern);
        });

        test.each([
            '^(?!.*(?:a|b)(?:c))',
            String.raw`^(?!.*(?:\/a\/)|(?:\/b\/))`,
            String.raw`^(?!.*(?:a))\/x(?!.*(?:b))`,
            '^((?!a).)*x((?!b).)*$',
            String.raw`^(?!.*(?:a\))`,
            '^(?!.*(?:[a))',
            '^((?!a',
            'a).)*$',
            '^((?!(a).)*$',
            '/^((?!a).)*$',
            '^((?!a).)*$/',
        ])('%s is not the negation of another pattern', (pattern) => {
            expect(RegExpUtils.isNegatedRegexPattern(pattern)).toBe(false);
            expect(RegExpUtils.removeNegationFromRegexPattern(pattern)).toBe(pattern);
        });
    });

    // Tests are taken from:
    // https://github.com/AdguardTeam/tsurlfilter/blob/9b26e0b4a0e30b87690bc60f7cf377d112c3085c/packages/tsurlfilter/test/rules/simple-regex.test.ts
    describe('patternToRegexp', () => {
        test.each([
            {
                actual: '||example.org^',
                expected: `${ADBLOCK_URL_START_REGEX}example\\.org${ADBLOCK_URL_SEPARATOR_REGEX}`,
            },
            {
                actual: '|https://example.org|',
                expected: `${REGEX_START}https:\\/\\/example\\.org${REGEX_END}`,
            },
            {
                actual: '|https://example.org/[*]^',
                // eslint-disable-next-line max-len
                expected: `${REGEX_START}https:\\/\\/example\\.org\\/\\[${ADBLOCK_WILDCARD_REGEX}\\]${ADBLOCK_URL_SEPARATOR_REGEX}`,
            },
            {
                actual: '/(example)+\\.org/',
                expected: '(example)+\\.org',
            },
            {
                // The closing slash is escaped, so this is a plain pattern,
                // not a RegExp literal
                actual: String.raw`/a\/`,
                expected: String.raw`\/a\\\/`,
            },
            {
                actual: '||',
                expected: REGEX_ANY_CHARACTERS,
            },
        ])('patternToRegexp should return \'$expected\' for \'$actual\'', ({ actual, expected }) => {
            expect(RegExpUtils.patternToRegexp(actual)).toBe(expected);
        });
    });
    describe('isNegatedRegexPattern', () => {
        test.each([
            {
                pattern: '/^((?!a).)*$/',
                expected: true,
            },
            {
                pattern: '/^((?!\\/page).)*$/',
                expected: true,
            },
            {
                pattern: '/ex[[ampl[[e.com///.*/banner/',
                expected: false,
            },
        ])('should return $expected for $pattern', ({ pattern, expected }) => {
            expect(RegExpUtils.isNegatedRegexPattern(pattern)).toBe(expected);
        });
    });
    describe('ensureSlashes', () => {
        test.each([
            {
                pattern: 'abc',
                expected: '/abc/',
            },
            {
                pattern: '  abc  ',
                expected: '/  abc  /',
            },
            {
                pattern: '/abc/',
                expected: '/abc/',
            },
            {
                pattern: '/abc',
                expected: '/abc/',
            },
            {
                pattern: 'abc/',
                expected: '/abc/',
            },
        ])('ensureSlashes should return "$expected" for pattern "$pattern"', ({ pattern, expected }) => {
            expect(RegExpUtils.ensureSlashes(pattern)).toBe(expected);
        });
    });
    describe('removeNegationFromRegexPattern', () => {
        test.each([
            {
                pattern: '/^((?!a).)*$/',
                expected: '/a/',
            },
            {
                pattern: '/^((?!\\/page).)*$/',
                expected: String.raw`/\/page/`,
            },
            {
                pattern: '/example.com/',
                expected: '/example.com/',
            },
            {
                pattern: ' /^((?!a).)*$/ ',
                expected: '/a/',
            },
        ])('should return "$expected" for domain pattern "$pattern"', ({ pattern, expected }) => {
            expect(RegExpUtils.removeNegationFromRegexPattern(pattern)).toBe(expected);
        });
    });

    describe('getLengthRegexp', () => {
        describe('should return correct length regex', () => {
            test.each([
                {
                    min: 1,
                    max: 2,
                    expected: '/^(?=.{1,2}$).*/s',
                },
                {
                    min: 9,
                    max: null,
                    expected: '/^(?=.{9,}$).*/s',
                },
                {
                    min: null,
                    max: 10,
                    expected: '/^(?=.{0,10}$).*/s',
                },
                {
                    min: null,
                    max: null,
                    expected: '/^(?=.{0,}$).*/s',
                },
                {
                    // boundary: both bounds still fit into the PCRE2 limit
                    min: 65535,
                    max: 65535,
                    expected: '/^(?=.{65535,65535}$).*/s',
                },
                {
                    // lower bound above the PCRE2 limit is split
                    min: 65536,
                    max: null,
                    expected: '/^(?=.{65535}.).*/s',
                },
                {
                    // upper bound above the PCRE2 limit is split
                    min: null,
                    max: 65536,
                    expected: '/^(?!.{65535}.{2}).*/s',
                },
                {
                    // both bounds above the PCRE2 limit are split
                    min: 20000,
                    max: 150000,
                    expected: '/^(?=.{20000})(?!(?:.{65535}){2}.{18931}).*/s',
                },
                {
                    min: 65536,
                    max: 150000,
                    expected: '/^(?=.{65535}.)(?!(?:.{65535}){2}.{18931}).*/s',
                },
                {
                    min: null,
                    max: 360000,
                    expected: '/^(?!(?:.{65535}){5}.{32326}).*/s',
                },
            ])('should return correct length regex for min: $min and max: $max', ({ min, max, expected }) => {
                expect(RegExpUtils.getLengthRegexp(min, max)).toBe(expected);
            });

            test.each([
                { min: 65536, max: null },
                { min: null, max: 65536 },
                { min: 20000, max: 150000 },
                { min: 65536, max: 150000 },
                { min: null, max: 360000 },
                { min: null, max: 4294836225 },
                { min: 9007199254740991, max: null },
            ])('should keep every quantifier within the PCRE2 limit for min: $min and max: $max', ({ min, max }) => {
                const regexp = RegExpUtils.getLengthRegexp(min, max);
                const quantifiers = [...regexp.matchAll(/\{(\d+)(?:,(\d*))?\}/g)];

                quantifiers.forEach((match) => {
                    expect(Number(match[1])).toBeLessThanOrEqual(65535);

                    if (match[2]) {
                        expect(Number(match[2])).toBeLessThanOrEqual(65535);
                    }
                });
            });
        });

        describe('regexp should match as expected', () => {
            test.each([
                // basic cases
                {
                    min: 1,
                    max: 2,
                    actual: '',
                    expected: false,
                },
                {
                    min: 1,
                    max: 2,
                    actual: 'a',
                    expected: true,
                },
                {
                    min: 1,
                    max: 2,
                    actual: 'a'.repeat(2),
                    expected: true,
                },
                {
                    min: 1,
                    max: 2,
                    actual: 'a'.repeat(3),
                    expected: false,
                },

                // max not specified
                {
                    min: 1,
                    max: null,
                    actual: '',
                    expected: false,
                },
                {
                    min: 1,
                    max: null,
                    actual: 'a',
                    expected: true,
                },
                {
                    min: 1,
                    max: null,
                    actual: 'a'.repeat(100),
                    expected: true,
                },

                // min not specified
                {
                    min: null,
                    max: 2,
                    actual: '',
                    expected: true,
                },
                {
                    min: null,
                    max: 2,
                    actual: 'a',
                    expected: true,
                },
                {
                    min: null,
                    max: 2,
                    actual: 'a'.repeat(3),
                    expected: false,
                },

                // both min and max not specified
                {
                    min: null,
                    max: null,
                    actual: '',
                    expected: true,
                },
                {
                    min: null,
                    max: null,
                    actual: 'a',
                    expected: true,
                },
                {
                    min: null,
                    max: null,
                    actual: 'a'.repeat(100),
                    expected: true,
                },

                // bounds above the PCRE2 quantifier limit are split
                {
                    min: 20000,
                    max: 150000,
                    actual: 'a'.repeat(19999),
                    expected: false,
                },
                {
                    min: 20000,
                    max: 150000,
                    actual: 'a'.repeat(20000),
                    expected: true,
                },
                {
                    min: 20000,
                    max: 150000,
                    actual: 'a'.repeat(150000),
                    expected: true,
                },
                {
                    min: 20000,
                    max: 150000,
                    actual: 'a'.repeat(150001),
                    expected: false,
                },
                {
                    min: 65536,
                    max: null,
                    actual: 'a'.repeat(65535),
                    expected: false,
                },
                {
                    min: 65536,
                    max: null,
                    actual: 'a'.repeat(65536),
                    expected: true,
                },
                {
                    min: null,
                    max: 65536,
                    actual: 'a'.repeat(65536),
                    expected: true,
                },
                {
                    min: null,
                    max: 65536,
                    actual: 'a'.repeat(65537),
                    expected: false,
                },
                {
                    min: 20000,
                    max: 360000,
                    actual: 'a'.repeat(360000),
                    expected: true,
                },
                {
                    min: 20000,
                    max: 360000,
                    actual: 'a'.repeat(360001),
                    expected: false,
                },

                // matching new lines
                {
                    min: 2,
                    max: 4,
                    actual: 'a\n',
                    expected: true,
                },
                {
                    min: 2,
                    max: 4,
                    actual: 'a\nb',
                    expected: true,
                },
                {
                    min: 2,
                    max: 4,
                    actual: 'a\nb\n',
                    expected: true,
                },
                {
                    min: 2,
                    max: 4,
                    actual: 'a\nb\nc',
                    expected: false,
                },
            ])('should return $expected for min: $min and max: $max', ({
                min,
                max,
                actual,
                expected,
            }) => {
                const regexp = RegExpUtils.getLengthRegexp(min, max);
                // remove leading and trailing slashes and 's' flag
                const withoutSlashes = regexp.substring(1, regexp.length - 2);

                expect(new RegExp(withoutSlashes, 's').test(actual)).toBe(expected);
            });
        });
    });

    describe('escapeRegexSpecials', () => {
        test('should escape RegExp specials and keep quotes by default', () => {
            expect(RegExpUtils.escapeRegexSpecials("$('http')")).toBe('\\$\\(\'http\'\\)');
            expect(RegExpUtils.escapeRegexSpecials('it\'s "x"')).toBe('it\'s "x"');
        });

        test('should keep the default behavior unchanged when escapeQuotes is false', () => {
            expect(RegExpUtils.escapeRegexSpecials('a\'"b', false))
                .toBe(RegExpUtils.escapeRegexSpecials('a\'"b'));
        });

        test('should escape quotes when escapeQuotes is true', () => {
            expect(RegExpUtils.escapeRegexSpecials("$('http')", true)).toBe('\\$\\(\\x27http\\x27\\)');
            expect(RegExpUtils.escapeRegexSpecials('a"b', true)).toBe('a\\x22b');
            expect(RegExpUtils.escapeRegexSpecials('a\'b', true)).toBe('a\\x27b');
            // The quotes are still escaped after a backslash
            expect(RegExpUtils.escapeRegexSpecials('a\\\'b', true)).toBe('a\\\\\\x27b');
        });
    });

    describe('globToRegExp', () => {
        test.each([
            {
                actual: '*example*text*',
                expected: '/^.*example.*text.*$/s',
            },
            {
                actual: '*example*$*.com',
                expected: '/^.*example.*\\$.*\\.com$/s',
            },
            {
                actual: '*[test]*{test}*',
                expected: '/^.*\\[test\\].*\\{test\\}.*$/s',
            },
        ])("should return '$expected' for glob '$actual'", ({ actual, expected }) => {
            expect(RegExpUtils.globToRegExp(actual)).toBe(expected);
        });
    });

    describe('globToUboRegExp', () => {
        test.each([
            {
                actual: '*example*text*',
                expected: '/^[\\s\\S]*example[\\s\\S]*text[\\s\\S]*$/',
            },
            {
                // The escaped literal dot stays as-is
                actual: '*example*$*.com',
                expected: '/^[\\s\\S]*example[\\s\\S]*\\$[\\s\\S]*\\.com$/',
            },
            {
                actual: '*[test]*{test}*',
                expected: '/^[\\s\\S]*\\[test\\][\\s\\S]*\\{test\\}[\\s\\S]*$/',
            },
            {
                // Without the `extended` option `?` is a literal question mark
                actual: '*a?b*',
                expected: '/^[\\s\\S]*a\\?b[\\s\\S]*$/',
            },
            {
                // Quotes are emitted as hex escapes, because uBlock parses the
                // `:has-text()` argument with CSS-tree before it reads the regexp
                actual: "*it's*",
                expected: '/^[\\s\\S]*it\\x27s[\\s\\S]*$/',
            },
            {
                actual: '*a"b*',
                expected: '/^[\\s\\S]*a\\x22b[\\s\\S]*$/',
            },
            {
                // A quote escaped by the rule author is kept as-is: CSS-tree
                // reads `\'` as an escaped quote, not a string delimiter
                actual: String.raw`*a\'b*`,
                expected: String.raw`/^[\s\S]*a\'b[\s\S]*$/`,
            },
        ])("should return '$expected' for glob '$actual'", ({ actual, expected }) => {
            expect(RegExpUtils.globToUboRegExp(actual)).toBe(expected);
        });

        test('should produce a regexp that matches quoted text', () => {
            const apostrophe = new RegExp(RegExpUtils.globToUboRegExp("*it's*").slice(1, -1));
            expect(apostrophe.test("prefix it's suffix")).toBe(true);

            const doubleQuote = new RegExp(RegExpUtils.globToUboRegExp('*a"b*').slice(1, -1));
            expect(doubleQuote.test('prefix a"b suffix')).toBe(true);

            const escapedApostrophe = new RegExp(
                RegExpUtils.globToUboRegExp(String.raw`*a\'b*`).slice(1, -1),
            );
            expect(escapedApostrophe.test("prefix a'b suffix")).toBe(true);
        });

        test('should not emit the `s` or `i` flag', () => {
            const regexpText = RegExpUtils.globToUboRegExp('*ads*');

            expect(regexpText.endsWith('/')).toBe(true);
            expect(regexpText.endsWith('/s')).toBe(false);
            expect(regexpText.endsWith('/i')).toBe(false);

            // The generated regexp is valid and matches across lines
            const source = regexpText.slice(1, -1);
            expect(new RegExp(source).test('line1\nads\nline2')).toBe(true);
        });
    });
});
