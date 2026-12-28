import { describe, expect, test } from 'vitest';

import {
    escapeLastSpace,
    formatCssDeclaration,
    isDebugDeclaration,
    isRemovalDeclaration,
    isUnquotedUrlStart,
    splitCssDeclaration,
    splitCssDeclarations,
    trimCssText,
} from '../../../src/shared/css-text';

/**
 * Returns the texts of the declarations.
 *
 * @param text Text of the declaration list.
 *
 * @returns Texts without comments.
 */
const split = (text: string): string[] => splitCssDeclarations(text).map((declaration) => declaration.text);

describe('trimCssText', () => {
    test.each([
        ['', ''],
        [' ', ''],
        ['.a', '.a'],
        [' \t\n\f\r.a \t\n\f\r', '.a'],
        ['.a > .b ', '.a > .b'],
        // An escaped space belongs to the name
        ['.a\\ ', '.a\\ '],
        ['.a\\  ', '.a\\ '],
        ['.a\\\\ ', '.a\\\\'],
        ['.a\\\\\\ ', '.a\\\\\\ '],
        [' \\ ', '\\ '],
        ['.a\\', '.a\\'],
        // Not whitespace in CSS
        ['\u00a0.a\u00a0 ', '\u00a0.a\u00a0'],
        ['\v.a\ufeff', '\v.a\ufeff'],
    ])('trims %j', (text, expected) => {
        expect(trimCssText(text)).toBe(expected);
    });
});

describe('escapeLastSpace', () => {
    test.each([
        ['', ''],
        ['.a', '.a'],
        ['.a\\', '.a\\'],
        ['.a\\ ', '.a\\20'],
        ['.a\\\t', '.a\\9'],
        ['.a b\\\\\\ ', '.a b\\\\\\20'],
        ['.a\\  ', '.a\\  '],
        // Not a part of a name
        ['.a ', '.a '],
        ['.a\\\\ ', '.a\\\\ '],
        [' ', ' '],
        // The parser removes these characters too, but they are not whitespace in CSS
        ['.a\u00a0', '.a\\a0'],
        ['.a\\\u00a0', '.a\\a0'],
        ['\u3000', '\\3000'],
        // Not at the end
        ['.a\\ b', '.a\\ b'],
        ['.a\u00a0b', '.a\u00a0b'],
    ])('writes the last character of %j', (text, expected) => {
        expect(escapeLastSpace(text)).toBe(expected);
    });
});

describe('splitCssDeclarations', () => {
    test.each([
        ['a: b; c: d', ['a: b', 'c: d']],
        ['a: b;', ['a: b', '']],
        // Strings
        ['a: ";"; c: d', ['a: ";"', 'c: d']],
        [String.raw`a: "\";"; c: d`, [String.raw`a: "\";"`, 'c: d']],
        [String.raw`a: ';\\'; c: d`, [String.raw`a: ';\\'`, 'c: d']],
        ['a: "/* b */"; c: d', ['a: "/* b */"', 'c: d']],
        ['a: "b; c: d', ['a: "b; c: d']],
        ['a: "b\n; c: d', ['a: "b', 'c: d']],
        ['a: "b\r; c: d', ['a: "b', 'c: d']],
        ['a: "b\f; c: d', ['a: "b', 'c: d']],
        // Escaped characters
        [String.raw`a: \;; c: d`, [String.raw`a: \;`, 'c: d']],
        [String.raw`a: \(; c: d`, [String.raw`a: \(`, 'c: d']],
        ['a: \\', ['a: \\']],
        // Brackets
        ['a: (;); c: d', ['a: (;)', 'c: d']],
        ['a: [;]; c: d', ['a: [;]', 'c: d']],
        ['a: {;}; c: d', ['a: {;}', 'c: d']],
        ['a: {{};}; c: d', ['a: {{};}', 'c: d']],
        ['a: ({); c: d', ['a: ({)', 'c: d']],
        ['a: {(});}; c: d', ['a: {(});}', 'c: d']],
        ['a: )(;); c: d', ['a: )(;)', 'c: d']],
        ['a: }{;}; c: d', ['a: }{;}', 'c: d']],
        // Comments
        ['a: b/*;*/; c: d', ['a: b', 'c: d']],
        ['a: 1/2; c: d', ['a: 1/2', 'c: d']],
        ['/* x */ a /* x */ : /* x */ b/**/c /* x */; d: e', ['a : b c', 'd: e']],
        ['a: (b /* ); */ ); c: d', ['a: (b )', 'c: d']],
        ['a: b /* ; c: d', ['a: b']],
        // An escaped space belongs to the value
        ['a: b\\ ; c: d', ['a: b\\ ', 'c: d']],
        ['a: b\\ /* x */c; d: e', ['a: b\\  c', 'd: e']],
        ['a: b\u00a0; c: d', ['a: b\u00a0', 'c: d']],
        // An unclosed comment in brackets is text
        ['a: (/* b); c: d', ['a: (/* b)', 'c: d']],
        ['a: (/* b) /* c; d: e', ['a: (/* b)']],
        // Unquoted URLs have no comments
        ['a: url(b/*c) url(d*/e); f: g', ['a: url(b/*c) url(d*/e)', 'f: g']],
        ['a: url(url(b)/*c) d*/; e: f', ['a: url(url(b)/*c) d*/', 'e: f']],
        ['a: (url(b/*c) /* ); */ ); d: e', ['a: (url(b/*c) )', 'd: e']],
        ['a: url("b" /* ); */ ); c: d', ['a: url("b" )', 'c: d']],
        ['a: url( \'b\' /* ); */ ); c: d', ['a: url( \'b\' )', 'c: d']],
        ['a: my-url(b /* ); */ ); c: d', ['a: my-url(b )', 'c: d']],
    ])('%j', (text, expected) => {
        expect(split(text)).toEqual(expected);
    });

    test('reports a comment only after the first colon of its declaration', () => {
        expect(splitCssDeclarations('/**/a/**/: b; c: d/**/e; f: g').map((x) => x.hasCommentInValue))
            .toEqual([false, true, false]);
        expect(splitCssDeclarations('a: b; /**/ c: d').map((x) => x.hasCommentInValue)).toEqual([false, false]);
        expect(splitCssDeclarations('a: b/**/').map((x) => x.hasCommentInValue)).toEqual([true]);
    });
});

describe('isUnquotedUrlStart', () => {
    test.each([
        ['url(a)', true],
        ['URL(a)', true],
        [' url(a)', true],
        [',url(a)', true],
        ['url(', true],
        ['url(  a)', true],
        ['url("a")', false],
        ["url('a')", false],
        ['url( \t"a")', false],
        ['url(\u00a0"a")', true],
        ['curl(a)', false],
        ['1url(a)', false],
        ['_url(a)', false],
        ['-url(a)', false],
        ['\\url(a)', false],
        ['éurl(a)', false],
        ['ur(a)', false],
        ['uri(a)', false],
    ])('%j', (text, expected) => {
        expect(isUnquotedUrlStart(text, 0, text.indexOf('('), text.length)).toBe(expected);
    });

    test('does not read out of the bounds', () => {
        expect(isUnquotedUrlStart('url(a)', 1, 3, 6)).toBe(false);
        expect(isUnquotedUrlStart('curl(a)', 1, 4, 7)).toBe(true);
        expect(isUnquotedUrlStart('url( "a")', 0, 3, 5)).toBe(true);
    });
});

describe('declarations', () => {
    test.each([
        ['a:b', ['a', 'b']],
        [' a : b:c ', ['a', 'b:c']],
        [' a ', ['a']],
        ['a\\ : b\\ ', ['a\\ ', 'b\\ ']],
        ['a\\ ', ['a\\ ']],
        ['\u00a0a:\u00a0b ', ['\u00a0a', '\u00a0b']],
    ])('splitCssDeclaration: %j', (text, expected) => {
        expect(splitCssDeclaration(text)).toEqual(expected);
    });

    test.each([
        ['a', 'a'],
        ['a:b', 'a: b'],
        ['margin :0! Important', 'margin: 0 !important'],
        ['a: b !x', 'a: b !x'],
        ['a: "!" ! important', 'a: "!" !important'],
        ['a: important', 'a: important'],
        ['a: b\\ !important', 'a: b\\  !important'],
        ['a: b !\u00a0important', 'a: b !\u00a0important'],
    ])('formatCssDeclaration: %j', (text, expected) => {
        expect(formatCssDeclaration(text)).toBe(expected);
    });

    test.each([
        ['remove: true', true],
        ['remove:true!important', true],
        ['remove: true ! IMPORTANT', true],
        ['remove: true !x', false],
        ['remove: false', false],
        ['remove', false],
        ['removed: true', false],
    ])('isRemovalDeclaration: %j', (text, expected) => {
        expect(isRemovalDeclaration(text)).toBe(expected);
    });

    test('isDebugDeclaration', () => {
        expect(['debug: true', 'debug :global', 'debug', 'debugger: true'].map(isDebugDeclaration))
            .toEqual([true, true, true, false]);
    });
});
