import { describe, expect, it } from 'vitest';

import {
    BOM,
    findLineEnd,
    firstLineStart,
    LF,
    skipLineBreak,
} from '../../../src/utils';

describe('findLineEnd', () => {
    it.each<[string, string, number, number]>([
        ['a LF', 'ab\ncd', 0, 2],
        ['a CR', 'ab\rcd', 0, 2],
        ['the CR of a CRLF', 'ab\r\ncd', 0, 2],
        ['a line break at the offset', 'ab\ncd', 2, 2],
        ['a line break after the offset', 'a\nb\nc', 2, 3],
        ['no line break at a form feed', 'a\fb\nc', 0, 3],
        ['the end of the text', 'ab\ncd', 3, 5],
        ['the end of the text from the end', 'ab', 2, 2],
        ['the end of an empty text', '', 0, 0],
    ])('finds %s', (_, text, from, expected) => {
        expect(findLineEnd(text, from)).toBe(expected);
    });
});

describe('firstLineStart', () => {
    it.each<[string, string, number]>([
        ['an empty text', '', 0],
        ['a text without a byte order mark', 'a', 0],
        ['a text with a byte order mark', `${BOM}a`, 1],
        ['a text with two byte order marks', `${BOM}${BOM}a`, 1],
        ['a byte order mark after the start', `a${BOM}`, 0],
        ['a line feed before a byte order mark', `${LF}${BOM}a`, 0],
    ])('gets the start of the first line of %s', (_, text, expected) => {
        expect(firstLineStart(text)).toBe(expected);
    });
});

describe('skipLineBreak', () => {
    it.each<[string, string, number, number]>([
        ['a LF', 'a\nb', 1, 2],
        ['a CR', 'a\rb', 1, 2],
        ['a CRLF', 'a\r\nb', 1, 3],
        ['only the LF of a LFCR', 'a\n\rb', 1, 2],
        ['a CR at the end of the text', 'a\r', 1, 2],
        ['no form feed', 'a\fb', 1, 1],
        ['nothing at the end of the text', 'a', 1, 1],
    ])('skips %s', (_, text, at, expected) => {
        expect(skipLineBreak(text, at)).toBe(expected);
    });
});
