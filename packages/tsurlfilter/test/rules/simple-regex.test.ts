import {
    describe,
    expect,
    it,
    test,
} from 'vitest';

import { SimpleRegex } from '../../src/rules/simple-regex';

describe('SimpleRegex.patternToRegexp', () => {
    it('works if simple pattern is transformed properly', () => {
        const regex = SimpleRegex.patternToRegexp('||example.org^');
        const expected = `${SimpleRegex.REGEX_START_URL}example\\.org${SimpleRegex.REGEX_SEPARATOR}`;
        expect(regex).toEqual(expected);
    });

    it('works if pipes are transformed properly', () => {
        const regex = SimpleRegex.patternToRegexp('|https://example.org|');
        const expected = `${SimpleRegex.REGEX_START_STRING}https:\\/\\/example\\.org${SimpleRegex.REGEX_END_STRING}`;
        expect(regex).toEqual(expected);
    });

    it('works if separator and any characters are transformed properly', () => {
        const regex = SimpleRegex.patternToRegexp('|https://example.org/[*]^');
        // eslint-disable-next-line max-len
        const expected = `${SimpleRegex.REGEX_START_STRING}https:\\/\\/example\\.org\\/\\[${SimpleRegex.REGEX_ANY_CHARACTER}\\]${SimpleRegex.REGEX_SEPARATOR}`;
        expect(regex).toEqual(expected);
    });

    it('works if regex pattern is properly transformed', () => {
        const regex = SimpleRegex.patternToRegexp('/(example)+\\.org/');
        const expected = '(example)+\\.org';
        expect(regex).toEqual(expected);
    });

    it('treats a pattern with an escaped closing slash as a basic pattern', () => {
        const regexText = SimpleRegex.patternToRegexp(String.raw`/a\/`);
        const expected = String.raw`\/a\\\/`;
        expect(regexText).toEqual(expected);

        const regexp = new RegExp(regexText);
        expect(regexp.test(String.raw`/a\/`)).toBe(true);
    });

    it('keeps an escaped backslash before the closing slash as a regexp delimiter', () => {
        const regexText = SimpleRegex.patternToRegexp(String.raw`/a\\/`);
        expect(regexText).toEqual(String.raw`a\\`);

        const regexp = new RegExp(regexText);
        expect(regexp.test('a\\')).toBe(true);
    });

    it('treats bare delimiters as basic patterns', () => {
        expect(SimpleRegex.patternToRegexp('/')).toEqual('\\/');
        expect(SimpleRegex.patternToRegexp('//')).toEqual('\\/\\/');

        expect(new RegExp(SimpleRegex.patternToRegexp('/')).test('/')).toBe(true);
        expect(new RegExp(SimpleRegex.patternToRegexp('//')).test('//')).toBe(true);
    });

    it('works if detects "any character" patterns properly', () => {
        const regex = SimpleRegex.patternToRegexp('||');
        const expected = '.*';
        expect(regex).toEqual(expected);
    });
});

describe('SimpleRegex.extractShortcut', () => {
    it('works if it is able to extract basic shortcuts', () => {
        let shortcut = SimpleRegex.extractShortcut('||example.org^');
        expect(shortcut).toEqual('example.org');

        shortcut = SimpleRegex.extractShortcut('|https://*examp');
        expect(shortcut).toEqual('https://');

        shortcut = SimpleRegex.extractShortcut('|https://*example.org/path');
        expect(shortcut).toEqual('example.org/path');
    });

    it('uses the basic path for a pattern with an escaped closing slash', () => {
        expect(SimpleRegex.extractShortcut(String.raw`/a\/`)).toEqual(String.raw`/a\/`);
    });

    it('uses the regexp path for a pattern with an escaped backslash before the closing slash', () => {
        expect(SimpleRegex.extractShortcut(String.raw`/a\\/`)).toEqual('a');
    });

    it('uses the basic path for bare delimiters', () => {
        expect(SimpleRegex.extractShortcut('/')).toEqual('/');
        expect(SimpleRegex.extractShortcut('//')).toEqual('//');

        // The regexp shortcut path still discards patterns that are too short.
        expect(SimpleRegex.extractRegexpShortcut('//')).toEqual('');
    });

    it('works if it is able to extract regex shortcuts', () => {
        let shortcut: string;

        shortcut = SimpleRegex.extractShortcut('/example/');
        expect(shortcut).toEqual('example');

        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/example/');
        expect(shortcut).toEqual('example');

        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/[a-z]+\\.example/');
        expect(shortcut).toEqual('.example');

        shortcut = SimpleRegex.extractShortcut('/(https:\\/\\/)142\\.91\\.159\\..{100,}/');
        expect(shortcut).toEqual('142.91.159.');

        shortcut = SimpleRegex.extractShortcut('/^https:\\/\\/sm\\.l/');
        expect(shortcut).toEqual('sm.l');

        shortcut = SimpleRegex.extractShortcut('/https://reg\\.com/');
        expect(shortcut).toEqual('reg.com');

        // dots are not escaped - they considered as any character here
        shortcut = SimpleRegex.extractShortcut(String.raw`/api.github.com\/\w{5}\/AdguardTeam/`);
        expect(shortcut).toEqual('/adguardteam');

        // dots are escaped - they considered as dots
        // named predefined character class
        shortcut = SimpleRegex.extractShortcut(String.raw`/api\.github\.com\/\w{5}\/AdguardTeam/`);
        expect(shortcut).toEqual('api.github.com/');

        // custom character class, but actually the same as \w
        shortcut = SimpleRegex.extractShortcut(String.raw`/api\.github\.com\/[A-Za-z0-9_]{5}\/AdguardTeam/`);
        expect(shortcut).toEqual('api.github.com/');

        shortcut = SimpleRegex.extractShortcut(String.raw`/[a-z0-9]{32,}\.js/`);
        expect(shortcut).toEqual('.js');

        shortcut = SimpleRegex.extractShortcut(String.raw`/[a-z0-9]{32,}.js/`);
        expect(shortcut).toEqual('js');

        // zero-length alternative regexp case
        // https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2240#issuecomment-1344807910
        shortcut = SimpleRegex.extractShortcut(
            // eslint-disable-next-line no-useless-escape
            '/^http(s|):\/\/([a-z0-9-\.]+|)+[a-z0-9-]+\.[a-z]+\/adManager\/(css|js)\/[A-z]+\.(css|js)$/',
        );
        expect(shortcut).toEqual('admanager');

        // ignore disjunctions
        // https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3105
        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/(example|test)\\.org/');
        expect(shortcut).toEqual('.org');

        shortcut = SimpleRegex.extractShortcut('/(regular|bold)\\.woff2$/');
        expect(shortcut).toEqual('.woff2');

        shortcut = SimpleRegex.extractShortcut('/(regular|bold).woff2$/');
        expect(shortcut).toEqual('woff2');

        // ignore named backreferences: \k<name>
        shortcut = SimpleRegex.extractShortcut('/\\k<example>/');
        expect(shortcut).toEqual('');

        // ignore named groups
        shortcut = SimpleRegex.extractShortcut('/(?<thisisaverylongname>example)\\.org/');
        // TODO: Improve extractor to output 'example.org' here
        // Currently we collect tokens from groups, but we do not check if the two tokens are connected
        expect(shortcut).toEqual('example');

        // ignore negative lookbehind
        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/(?<!thisisaverylongnegativelookbehind)example\\.org/');
        expect(shortcut).toEqual('example.org');

        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/(?<!thisisaverylongnegativelookbehind)example.org/');
        expect(shortcut).toEqual('example');

        // ignore negative lookahead
        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/example(?!thisisaverylongnegativeahead).org/');
        expect(shortcut).toEqual('example');

        // ignore \cX control characters
        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/example\\cX.org/');
        expect(shortcut).toEqual('example');

        // ignore \uXXXX unicode characters
        shortcut = SimpleRegex.extractShortcut('/\\u0041/');
        expect(shortcut).toEqual('');

        // ignore \xXX hex characters
        shortcut = SimpleRegex.extractShortcut('/\\x41/');
        expect(shortcut).toEqual('');

        // ignore \0 null character
        shortcut = SimpleRegex.extractShortcut('/^\\0/');
        expect(shortcut).toEqual('');

        // tricky case: 'aa' token collected from the first alternative, but the whole group should be ignored
        shortcut = SimpleRegex.extractShortcut('/(aa_bb|cc)d/');
        expect(shortcut).toEqual('d');

        // the whole root group should be ignored
        shortcut = SimpleRegex.extractShortcut('/aa_bb|cc|d/');
        expect(shortcut).toEqual('');

        // the whole root group should be ignored, including (?:d)
        shortcut = SimpleRegex.extractShortcut('/aa_bb|cc(?:d)/');
        expect(shortcut).toEqual('');

        // in this case, 'd' is a fixed token, can be used as a shortcut
        shortcut = SimpleRegex.extractShortcut('/(aa_bb|cc)(?:d)/');
        expect(shortcut).toEqual('d');
    });

    it('extracts shortcuts from edge-case regexp patterns', () => {
        let shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/[a-z]?example.org/');
        expect(shortcut).toEqual('example');

        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/(?<!test.)example.org/');
        expect(shortcut).toEqual('example');

        shortcut = SimpleRegex.extractShortcut('/^http:\\/\\/test.(?!example\\.)org/');
        expect(shortcut).toEqual('test');
    });
});

describe('SimpleRegex.patternFromString', () => {
    it('works if it is able to creates basic regexp', () => {
        expect(SimpleRegex.patternFromString('/test/').source).toBe('test');
        expect(SimpleRegex.patternFromString('/test/gi').source).toBe('test');
    });
});

describe('SimpleRegex.fromLiteral', () => {
    test.each([
        { input: '/test/', output: /test/ },
        { input: '/test/gi', output: /test/i },
        { input: 'plain string', output: 'plain string' },
        { input: '/unclosed', output: '/unclosed' },
        { input: '/invalid/xyz', output: '/invalid/xyz' },
        { input: '/[a-z]+/i', output: /[a-z]+/i },
        { input: '/(unclosed/i', output: '/(unclosed/i' },
        { input: '/[/]/', output: /[/]/ },
        { input: '/a\\/b/', output: /a\/b/ },
        // A slash after an escaped backslash is not escaped, so the literal is
        // parsed and compiled
        { input: String.raw`/a\\/`, output: /a\\/ },
        // The `]` after an escaped backslash closes the character class
        { input: String.raw`/a[\\]b/`, output: /a[\\]b/ },
        // An escaped backslash before the delimiter, with flags after it
        { input: String.raw`/foo\\/i`, output: /foo\\/i },
        // An empty pattern is not treated as a regular expression literal
        { input: '//', output: '//' },
        // Valid PCRE2 but invalid JavaScript: the engine cannot compile it
        { input: '/a++/', output: '/a++/' },
        // The last slash is the delimiter, so the slash after the escaped
        // backslash stays in the pattern (AG-61628)
        // eslint-disable-next-line prefer-regex-literals
        { input: String.raw`/a\\/b/`, output: new RegExp(String.raw`a\\/b`) },
        {
            input: String.raw`/a\\/b/i`,
            // eslint-disable-next-line prefer-regex-literals
            output: new RegExp(String.raw`a\\/b`, 'i'),
        },
        // eslint-disable-next-line prefer-regex-literals
        { input: String.raw`/\\//`, output: new RegExp(String.raw`\\/`) },
        // An uppercase flag is not stripped, so the value stays a string
        { input: '/ads/I', output: '/ads/I' },
        // CoreLibs takes the last slash as the delimiter, so `///` is the
        // regexp `/`.
        { input: '///', output: /\// },
        // Same last-slash rule: the pattern is `/a`, not an empty string.
        { input: '//a/', output: /\/a/ },
        { input: '//abc/', output: /\/abc/ },
        // The split produces an invalid JavaScript pattern, so the value
        // stays a string
        { input: String.raw`/a\/`, output: String.raw`/a\/` },
        { input: String.raw`/foo\\/`, output: /foo\\/ },
        { input: String.raw`/[\\]/`, output: /[\\]/ },
        { input: String.raw`/[\\]/i`, output: /[\\]/i },
        { input: String.raw`/foo\/bar/`, output: /foo\/bar/ },
        // The last-slash split keeps the escaped slashes in the pattern, so
        // the expected RegExp spells them out.
        { input: String.raw`/https:\\/\\/ads/`, output: /https:\\\/\\\/ads/ },
    ])("returns '$output' for '$input'", ({ input, output }) => {
        const result = SimpleRegex.fromLiteral(input);
        if (typeof result === 'string') {
            expect(result).toBe(output);
        } else {
            expect(result).toEqual(output);
        }
    });

    test.each([
        { input: '/foo/g', expectedFlags: '' },
        { input: '/foo/y', expectedFlags: '' },
        { input: '/foo/gi', expectedFlags: 'i' },
        { input: '/foo/is', expectedFlags: 'is' },
        { input: '/foo/gims', expectedFlags: 'is' },
        { input: '/foo/mu', expectedFlags: 'u' },
        { input: '/foo/gu', expectedFlags: 'u' },
        { input: '/foo/v', expectedFlags: 'v' },
    ])("keeps only the 'i', 's', 'u', and 'v' flags for '$input'", ({ input, expectedFlags }) => {
        const result = SimpleRegex.fromLiteral(input);

        expect(result).toBeInstanceOf(RegExp);
        expect((result as RegExp).flags).toBe(expectedFlags);
    });

    it('keeps the `u` flag so that Unicode properties are parsed', () => {
        const result = SimpleRegex.fromLiteral('/\\p{L}+/u') as RegExp;

        expect(result.flags).toBe('u');
        expect(result.test('абв')).toBe(true);
    });

    it('does not advance lastIndex on repeated test() calls', () => {
        const result = SimpleRegex.fromLiteral('/foo/g') as RegExp;

        expect(result.test('foo')).toBe(true);
        expect(result.test('foo')).toBe(true);
        expect(result.test('foo')).toBe(true);
    });
});

describe('SimpleRegex.isHostWithPort', () => {
    it.each([
        { host: 'example.com:8080', expected: true },
        { host: '192.0.2.1:8080', expected: true },
        { host: '[2001:db8::1]:8080', expected: true },
        { host: '::1', expected: false },
        { host: '2001:db8::1', expected: false },
        { host: 'example.com', expected: false },
        { host: 'example.com.', expected: false },
        { host: 'example.com.:8080', expected: true },
        { host: 'bücher.de:8080', expected: true },
        { host: 'example.com:abc', expected: false },
        { host: 'example.com^Path:8080', expected: false },
    ])('returns $expected for "$host"', ({ host, expected }) => {
        expect(SimpleRegex.isHostWithPort(host)).toBe(expected);
    });
});

describe('SimpleRegex.parseHostWithPort', () => {
    it.each([
        { host: 'example.com:8080', expected: { host: 'example.com', port: '8080' } },
        { host: '192.0.2.1:8080', expected: { host: '192.0.2.1', port: '8080' } },
        { host: '[2001:db8::1]:8080', expected: { host: '[2001:db8::1]', port: '8080' } },
        { host: '*.example.com:8080', expected: { host: '*.example.com', port: '8080' } },
        { host: '::1', expected: null },
        { host: '2001:db8::1', expected: null },
        { host: 'example.com', expected: null },
        { host: 'example.com:', expected: null },
    ])('returns $expected for "$host"', ({ host, expected }) => {
        expect(SimpleRegex.parseHostWithPort(host)).toStrictEqual(expected);
    });
});

describe('SimpleRegex.isPlainHost', () => {
    it.each([
        { host: 'example.com', expected: true },
        { host: 'пример.рф', expected: true },
        { host: '[2001:db8::1]', expected: true },
        { host: '::1', expected: true },
        { host: '2001:db8::1', expected: true },
        { host: 'example.com:8080', expected: false },
        { host: `${'a:'.repeat(400)}g`, expected: false },
    ])('returns $expected for "$host"', ({ host, expected }) => {
        expect(SimpleRegex.isPlainHost(host)).toBe(expected);
    });
});

describe('SimpleRegex.escapeRegexSpecials', () => {
    it('escapes specials in strings', () => {
        expect(SimpleRegex.escapeRegexSpecials('*entries*')).toBe('\\*entries\\*');
        expect(SimpleRegex.escapeRegexSpecials('[test]')).toBe('\\[test\\]');
        expect(SimpleRegex.escapeRegexSpecials(
            '[*test*]',
            SimpleRegex.reModifierPatternSpecialCharacters,
        )).toBe('\\[*test*\\]');
    });
});

describe('SimpleRegex.unescapeRegexSpecials', () => {
    it('unescapes specials in strings', () => {
        expect(SimpleRegex.unescapeRegexSpecials('\\*entries\\*')).toBe('*entries*');
        expect(SimpleRegex.unescapeRegexSpecials('\\[test\\]')).toBe('[test]');
        expect(SimpleRegex.unescapeRegexSpecials(
            '\\[\\*test\\*\\]',
            SimpleRegex.reModifierPatternEscapedSpecialCharacters,
        )).toBe('[\\*test\\*]');
    });
});

describe('SimpleRegex.isRegexPattern', () => {
    it('checks if pattern is Regex', () => {
        expect(SimpleRegex.isRegexPattern('/path.html/')).toBe(true);
        expect(SimpleRegex.isRegexPattern('/path.html')).toBe(false);
        expect(SimpleRegex.isRegexPattern('path.html')).toBe(false);
        // The closing slash is escaped, so this is not a regexp literal
        expect(SimpleRegex.isRegexPattern('/a\\/')).toBe(false);
        // The two backslashes are an escaped backslash, so the closing slash
        // is a delimiter
        expect(SimpleRegex.isRegexPattern('/a\\\\/')).toBe(true);
        // The bare delimiters are not regexp literals
        expect(SimpleRegex.isRegexPattern('/')).toBe(false);
        expect(SimpleRegex.isRegexPattern('//')).toBe(false);
    });
});
