import { describe, expect, test } from 'vitest';

import { TokenType } from '../../../src/tokenizer/token-types';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

import { readTokens, type Token } from './read-tokens';

const CAPACITY = 1024;

const LETTER_A: Token = [TokenType.Letter, 'a'];
const LETTER_B: Token = [TokenType.Letter, 'b'];

/**
 * Tokenizes a source and checks that all of it is consumed.
 *
 * @param source Source to tokenize.
 *
 * @returns Tokens in source order.
 */
const tokenize = (source: string): Token[] => {
    const tokenizer = new Tokenizer(CAPACITY);
    tokenizer.setSource(source);
    expect(tokenizer.offset).toBe(source.length);
    expect(tokenizer.eof()).toBe(true);
    return readTokens(tokenizer);
};

describe('Tokenizer', () => {
    describe('token types', () => {
        test('an empty source has no tokens', () => {
            expect(tokenize('')).toEqual([]);
        });

        test.each<[string, TokenType]>([
            ['=', TokenType.EqualsSign],
            ['/', TokenType.Slash],
            [',', TokenType.Comma],
            ['(', TokenType.OpenParen],
            [')', TokenType.CloseParen],
            ['{', TokenType.OpenBrace],
            ['}', TokenType.CloseBrace],
            ['[', TokenType.OpenSquare],
            [']', TokenType.CloseSquare],
            ['|', TokenType.Pipe],
            ['@', TokenType.AtSign],
            ['*', TokenType.Asterisk],
            ['\'', TokenType.Apostrophe],
            ['"', TokenType.Quote],
            ['!', TokenType.ExclamationMark],
            ['+', TokenType.PlusSign],
            ['&', TokenType.AndSign],
            ['~', TokenType.Tilde],
            ['^', TokenType.Caret],
            ['.', TokenType.Dot],
            [';', TokenType.Semicolon],
            [':', TokenType.Colon],
            ['#', TokenType.HashMark],
            ['$', TokenType.DollarSign],
            ['?', TokenType.QuestionMark],
            ['%', TokenType.Percent],
            ['<', TokenType.LessThan],
            ['>', TokenType.GreaterThan],
            ['`', TokenType.Backtick],
        ])('the character %s has its own token type', (character, type) => {
            expect(tokenize(character)).toEqual([[type, character]]);
        });

        test('adjacent punctuation characters are separate tokens', () => {
            const source = '=/,(){}[]|@*\'"!+&~^.;:#$?%';

            expect(tokenize(source)).toEqual([
                [TokenType.EqualsSign, '='],
                [TokenType.Slash, '/'],
                [TokenType.Comma, ','],
                [TokenType.OpenParen, '('],
                [TokenType.CloseParen, ')'],
                [TokenType.OpenBrace, '{'],
                [TokenType.CloseBrace, '}'],
                [TokenType.OpenSquare, '['],
                [TokenType.CloseSquare, ']'],
                [TokenType.Pipe, '|'],
                [TokenType.AtSign, '@'],
                [TokenType.Asterisk, '*'],
                [TokenType.Apostrophe, '\''],
                [TokenType.Quote, '"'],
                [TokenType.ExclamationMark, '!'],
                [TokenType.PlusSign, '+'],
                [TokenType.AndSign, '&'],
                [TokenType.Tilde, '~'],
                [TokenType.Caret, '^'],
                [TokenType.Dot, '.'],
                [TokenType.Semicolon, ';'],
                [TokenType.Colon, ':'],
                [TokenType.HashMark, '#'],
                [TokenType.DollarSign, '$'],
                [TokenType.QuestionMark, '?'],
                [TokenType.Percent, '%'],
            ]);
            expect(tokenize('<>`')).toEqual([
                [TokenType.LessThan, '<'],
                [TokenType.GreaterThan, '>'],
                [TokenType.Backtick, '`'],
            ]);
        });

        test('letters and digits form runs, and hyphens and underscores split them', () => {
            expect(tokenize('abc123 A_B-C test-123_xyz')).toEqual([
                [TokenType.Letter, 'abc'],
                [TokenType.Digit, '123'],
                [TokenType.Whitespace, ' '],
                [TokenType.Letter, 'A'],
                [TokenType.Underscore, '_'],
                [TokenType.Letter, 'B'],
                [TokenType.Hyphen, '-'],
                [TokenType.Letter, 'C'],
                [TokenType.Whitespace, ' '],
                [TokenType.Letter, 'test'],
                [TokenType.Hyphen, '-'],
                [TokenType.Digit, '123'],
                [TokenType.Underscore, '_'],
                [TokenType.Letter, 'xyz'],
            ]);
        });

        test('a long letter run is one token', () => {
            const source = 'a'.repeat(1000);

            expect(tokenize(source)).toEqual([[TokenType.Letter, source]]);
        });

        test('every non-ASCII code unit is a separate token', () => {
            expect(tokenize('test😀你好')).toEqual([
                [TokenType.Letter, 'test'],
                [TokenType.NonAscii, '\uD83D'],
                [TokenType.NonAscii, '\uDE00'],
                [TokenType.NonAscii, '你'],
                [TokenType.NonAscii, '好'],
            ]);
        });
    });

    describe('whitespace', () => {
        test('spaces and tabs form one token', () => {
            expect(tokenize('a \t  b')).toEqual([LETTER_A, [TokenType.Whitespace, ' \t  '], LETTER_B]);
            expect(tokenize('     \t\t   ')).toEqual([[TokenType.Whitespace, '     \t\t   ']]);
        });

        test('separates single-letter words', () => {
            const space: Token = [TokenType.Whitespace, ' '];

            expect(tokenize('a b c d e')).toEqual([
                LETTER_A,
                space,
                LETTER_B,
                space,
                [TokenType.Letter, 'c'],
                space,
                [TokenType.Letter, 'd'],
                space,
                [TokenType.Letter, 'e'],
            ]);
        });
    });

    describe('backslashes', () => {
        test.each<[string, string[]]>([
            [String.raw`\n\t\\\$`, [String.raw`\n`, String.raw`\t`, String.raw`\\`, String.raw`\$`]],
            [String.raw`\a\b\c\d`, [String.raw`\a`, String.raw`\b`, String.raw`\c`, String.raw`\d`]],
        ])('escape the next character in %s', (source, expected) => {
            expect(tokenize(source)).toEqual(expected.map((value) => [TokenType.Escaped, value]));
        });

        test('at the end of the source are symbols', () => {
            expect(tokenize('test\\')).toEqual([[TokenType.Letter, 'test'], [TokenType.Symbol, '\\']]);
        });

        test.each<[string, string]>([
            ['a line feed', '\n'],
            ['a CRLF pair', '\r\n'],
            ['a form feed', '\f'],
        ])('do not escape %s', (_, lineBreak) => {
            expect(tokenize(`a\\${lineBreak}b`)).toEqual([
                LETTER_A,
                [TokenType.Symbol, '\\'],
                [TokenType.LineBreak, lineBreak],
                LETTER_B,
            ]);
        });

        test('at the end of a comment do not join the next line', () => {
            expect(tokenize('! comment \\\n||example.com^')).toEqual([
                [TokenType.ExclamationMark, '!'],
                [TokenType.Whitespace, ' '],
                [TokenType.Letter, 'comment'],
                [TokenType.Whitespace, ' '],
                [TokenType.Symbol, '\\'],
                [TokenType.LineBreak, '\n'],
                [TokenType.Pipe, '|'],
                [TokenType.Pipe, '|'],
                [TokenType.Letter, 'example'],
                [TokenType.Dot, '.'],
                [TokenType.Letter, 'com'],
                [TokenType.Caret, '^'],
            ]);
        });
    });

    describe('line breaks', () => {
        test.each<[string, string, Token[]]>([
            ['a line feed', 'abc\ndef', [
                [TokenType.Letter, 'abc'],
                [TokenType.LineBreak, '\n'],
                [TokenType.Letter, 'def'],
            ]],
            ['a carriage return', 'test\rmore', [
                [TokenType.Letter, 'test'],
                [TokenType.LineBreak, '\r'],
                [TokenType.Letter, 'more'],
            ]],
            ['a CRLF pair', 'first\r\nsecond', [
                [TokenType.Letter, 'first'],
                [TokenType.LineBreak, '\r\n'],
                [TokenType.Letter, 'second'],
            ]],
            ['a form feed', 'abc\fdef', [
                [TokenType.Letter, 'abc'],
                [TokenType.LineBreak, '\f'],
                [TokenType.Letter, 'def'],
            ]],
        ])('%s is one token', (_, source, expected) => {
            expect(tokenize(source)).toEqual(expected);
        });

        test('a carriage return and a form feed are separate tokens', () => {
            expect(tokenize('a\r\fb')).toEqual([
                LETTER_A,
                [TokenType.LineBreak, '\r'],
                [TokenType.LineBreak, '\f'],
                LETTER_B,
            ]);
        });
    });

    describe('rule texts', () => {
        test.each<[string, Token[]]>([
            ['example.com', [
                [TokenType.Letter, 'example'],
                [TokenType.Dot, '.'],
                [TokenType.Letter, 'com'],
            ]],
            ['||example.org^$third-party,domain=test.com', [
                [TokenType.Pipe, '|'],
                [TokenType.Pipe, '|'],
                [TokenType.Letter, 'example'],
                [TokenType.Dot, '.'],
                [TokenType.Letter, 'org'],
                [TokenType.Caret, '^'],
                [TokenType.DollarSign, '$'],
                [TokenType.Letter, 'third'],
                [TokenType.Hyphen, '-'],
                [TokenType.Letter, 'party'],
                [TokenType.Comma, ','],
                [TokenType.Letter, 'domain'],
                [TokenType.EqualsSign, '='],
                [TokenType.Letter, 'test'],
                [TokenType.Dot, '.'],
                [TokenType.Letter, 'com'],
            ]],
            [String.raw`/ad[\s\S]*banner/i`, [
                [TokenType.Slash, '/'],
                [TokenType.Letter, 'ad'],
                [TokenType.OpenSquare, '['],
                [TokenType.Escaped, String.raw`\s`],
                [TokenType.Escaped, String.raw`\S`],
                [TokenType.CloseSquare, ']'],
                [TokenType.Asterisk, '*'],
                [TokenType.Letter, 'banner'],
                [TokenType.Slash, '/'],
                [TokenType.Letter, 'i'],
            ]],
            ['div[class*="ad"]', [
                [TokenType.Letter, 'div'],
                [TokenType.OpenSquare, '['],
                [TokenType.Letter, 'class'],
                [TokenType.Asterisk, '*'],
                [TokenType.EqualsSign, '='],
                [TokenType.Quote, '"'],
                [TokenType.Letter, 'ad'],
                [TokenType.Quote, '"'],
                [TokenType.CloseSquare, ']'],
            ]],
            ['@@||example.com^$document', [
                [TokenType.AtSign, '@'],
                [TokenType.AtSign, '@'],
                [TokenType.Pipe, '|'],
                [TokenType.Pipe, '|'],
                [TokenType.Letter, 'example'],
                [TokenType.Dot, '.'],
                [TokenType.Letter, 'com'],
                [TokenType.Caret, '^'],
                [TokenType.DollarSign, '$'],
                [TokenType.Letter, 'document'],
            ]],
            ['test-value_123.foo@bar+more', [
                [TokenType.Letter, 'test'],
                [TokenType.Hyphen, '-'],
                [TokenType.Letter, 'value'],
                [TokenType.Underscore, '_'],
                [TokenType.Digit, '123'],
                [TokenType.Dot, '.'],
                [TokenType.Letter, 'foo'],
                [TokenType.AtSign, '@'],
                [TokenType.Letter, 'bar'],
                [TokenType.PlusSign, '+'],
                [TokenType.Letter, 'more'],
            ]],
        ])('splits %s', (source, expected) => {
            expect(tokenize(source)).toEqual(expected);
        });
    });

    describe('start offset', () => {
        test('skips the source before the offset', () => {
            const tokenizer = new Tokenizer(CAPACITY);
            tokenizer.setSource('skip this|parse this', 10);

            expect(readTokens(tokenizer, 10)).toEqual([
                [TokenType.Letter, 'parse'],
                [TokenType.Whitespace, ' '],
                [TokenType.Letter, 'this'],
            ]);
        });

        test.each<[string, number]>([
            ['at the end of', 4],
            ['beyond', 100],
        ])('%s the source produces no tokens and stays unchanged', (_, offset) => {
            const tokenizer = new Tokenizer(CAPACITY);
            tokenizer.setSource('test', offset);

            expect(readTokens(tokenizer, offset)).toEqual([]);
            expect(tokenizer.offset).toBe(offset);
        });
    });

    describe('repeated runs', () => {
        test('tokenize() consumes a source assigned without setSource()', () => {
            const tokenizer = new Tokenizer(CAPACITY);
            tokenizer.source = 'line1\nline2\nline3';

            expect(tokenizer.eof()).toBe(false);
            tokenizer.tokenize();
            expect(tokenizer.eof()).toBe(true);
            expect(readTokens(tokenizer)).toEqual([
                [TokenType.Letter, 'line'],
                [TokenType.Digit, '1'],
                [TokenType.LineBreak, '\n'],
                [TokenType.Letter, 'line'],
                [TokenType.Digit, '2'],
                [TokenType.LineBreak, '\n'],
                [TokenType.Letter, 'line'],
                [TokenType.Digit, '3'],
            ]);
        });

        test.each<[string, Token[], string, Token[]]>([
            [
                'first|test',
                [[TokenType.Letter, 'first'], [TokenType.Pipe, '|'], [TokenType.Letter, 'test']],
                'abc',
                [[TokenType.Letter, 'abc']],
            ],
            [
                'example.com',
                [[TokenType.Letter, 'example'], [TokenType.Dot, '.'], [TokenType.Letter, 'com']],
                'test',
                [[TokenType.Letter, 'test']],
            ],
        ])('a new source replaces the tokens of %s', (firstSource, firstTokens, secondSource, secondTokens) => {
            const tokenizer = new Tokenizer(CAPACITY);

            tokenizer.setSource(firstSource);
            expect(readTokens(tokenizer)).toEqual(firstTokens);
            tokenizer.setSource(secondSource);
            expect(readTokens(tokenizer)).toEqual(secondTokens);
        });
    });
});
