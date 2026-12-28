import { describe, expect, test } from 'vitest';

import {
    formatCssDeclaration,
    isDebugDeclaration,
    isRemovalDeclaration,
    isUnquotedUrlStart,
    splitCssDeclaration,
    splitCssDeclarations,
} from '../../../src/shared/css-text';

/**
 * Returns the texts of the declarations.
 *
 * @param text Text of the declaration list.
 *
 * @returns Texts without comments.
 */
const split = (text: string): string[] => splitCssDeclarations(text).map((declaration) => declaration.text);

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
