import { describe, expect, test } from 'vitest';

import {
    DEFAULT_CHARSET,
    parseCharsetFromCss,
    parseCharsetFromHeader,
    parseCharsetFromHtml,
    WIN_1251,
    WIN_1252,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/charsets';

describe('Content filtering - charsets', () => {
    test('checks parsing charset from header', () => {
        expect(parseCharsetFromHeader('text/html; charset=utf-8')).toBe(DEFAULT_CHARSET);
        expect(parseCharsetFromHeader('text/html; charset=windows-1251')).toBe(WIN_1251);
        expect(parseCharsetFromHeader('text/html; charset="windows-1251"')).toBe(WIN_1251);
        expect(parseCharsetFromHeader('text/html; CHARSET = "Windows-1251"; foo=bar')).toBe(WIN_1251);
        expect(parseCharsetFromHeader('text/html; xcharset=utf-8')).toBeNull();
        expect(parseCharsetFromHeader('text/html; x="a; charset=utf-8"; charset=windows-1251')).toBe(WIN_1251);
        expect(parseCharsetFromHeader('text/html; x="a; charset=utf-8"')).toBeNull();
        expect(parseCharsetFromHeader('text/html; x="a\\"; charset=utf-8"; charset=windows-1251')).toBe(WIN_1251);
        expect(parseCharsetFromHeader('text/html; charset="utf-8";')).toBe(DEFAULT_CHARSET);
        expect(parseCharsetFromHeader('text/html; charset=windows-1251; boundary=x')).toBe(WIN_1251);
        expect(parseCharsetFromHeader('')).toBeNull();
        expect(parseCharsetFromHeader('smth else')).toBeNull();
    });

    /**
     * <meta charset="utf-8" />
     * <meta charset=utf-8 />
     * <meta charset=utf-8>
     * <meta http-equiv="Content-type" content="text/html; charset=utf-8" />
     * <meta content="text/html; charset=utf-8" http-equiv="Content-type" />.
     */
    describe('checks parsing charset from html tag', () => {
        const table: [string, string | null][] = [
            ['test <meta charset="utf-8" /> test', DEFAULT_CHARSET],
            ['test <meta charset="utf-8"/> test', DEFAULT_CHARSET],
            ['test <meta charset="utf-8" > test', DEFAULT_CHARSET],
            ['test <meta charset="utf-8"> test', DEFAULT_CHARSET],
            ['test <meta charset=utf-8> test', DEFAULT_CHARSET],
            ['test <META CHARSET=utf-8> test', DEFAULT_CHARSET],
            ['test <META CHARSET=UTF-8> test', DEFAULT_CHARSET],
            ['<meta http-equiv="content-type" content="text/html; charset=utf-8" />', DEFAULT_CHARSET],
            ['<meta http-equiv="Content-type" content="text/html; charset=utf-8" />', DEFAULT_CHARSET],
            ['<META HTTP-EQUIV="CONTENT-TYPE" content="text/html; charset=utf-8" />', DEFAULT_CHARSET],
            ['<META HTTP-EQUIV="CONTENT-TYPE" content="text/html;charset=utf-8" />', DEFAULT_CHARSET],
            ['<META HTTP-EQUIV=\'CONTENT-TYPE\' content="text/html;charset=utf-8" />', DEFAULT_CHARSET],
            ['<meta content="text/html; charset=utf-8" http-equiv="content-type" />', DEFAULT_CHARSET],
            ['<meta id="encoding" charset="windows-1251">', WIN_1251],
            ['<meta charset="windows-1251" id="encoding">', WIN_1251],
            ['<meta data-x=">" charset="windows-1251">', WIN_1251],
            ['<meta content="text/html; charset=windows-1251" id="x" http-equiv="content-type">', WIN_1251],
            ['<!-- <meta charset="utf-8"> --><meta charset="windows-1251">', WIN_1251],
            ['<meta data-charset="utf-8" charset="windows-1251">', WIN_1251],
            ['<meta charset="windows-1251" charset="utf-8">', WIN_1251],
            ['<meta name="description" content="charset=utf-8">', null],
            ['<meta id="encoding"charset="windows-1251">', WIN_1251],
            ['<meta/charset="windows-1251">', WIN_1251],
            ['<!--><meta charset="windows-1251">', WIN_1251],
            ['<!---><meta charset="windows-1251">', WIN_1251],
            ['<?<meta charset="windows-1251">', null],
            ['<meta charset=windows-1251=x>', null],
            ['<meta charset=windows-1251"x">', null],
            ['<meta http-equiv="content-type" content="text/html charset=windows-1251">', WIN_1251],
            ['<meta http-equiv="content-type" content="text/html; charset=\'windows-1251">', null],
            ['<meta charset="" http-equiv="content-type" content="text/html; charset=windows-1251">', null],
            ['<script>"<meta charset=windows-1251>"</script>', null],
            ['<title>&lt;meta charset=windows-1251&gt;</title>', null],
            ['<meta charset="   "><meta charset="windows-1251">', WIN_1251],
            ['<meta charset="bogus"><meta charset="windows-1251">', WIN_1251],
            ['<meta charset="cp1251">', WIN_1251],
            ['<meta charset="utf8">', DEFAULT_CHARSET],
            ['<meta charset="X-User-Defined">', WIN_1252],
            ['<meta http-equiv="content-type" content="text/html; charset=x-user-defined">', WIN_1252],
            ['<head><noscript><meta charset=windows-1251></noscript></head>', null],
            ['<head><template><meta charset=windows-1251></template></head>', WIN_1251],
            ['<head><template><meta charset=windows-1251></template><meta charset=utf-8>', WIN_1251],
            ['<head><template><meta charset=utf-8></template><meta charset=windows-1251>', DEFAULT_CHARSET],
            ['<head><template><template><meta charset=windows-1251></template></template>', WIN_1251],
            ['<head><template><meta charset=windows-1251></head>', WIN_1251],
            ['<head><template></template><meta charset=windows-1251', null],
            ['<head><meta charset=utf-8><template><meta charset=windows-1251>', DEFAULT_CHARSET],
        ];

        test.each(table)('parseCharsetFromHtml(\'%s\')', (html, expected) => {
            expect(parseCharsetFromHtml(html)).toBe(expected);
        });

        test.each([
            ['double quote', '<body><div></div data-x="><meta charset=windows-1251>">', null],
            ['single quote', "<body><div></div data-x='><meta charset=windows-1251>'>", null],
            ['following meta', '<body><div></div data-x="><meta charset=windows-1251>"><meta charset=utf-8>',
                DEFAULT_CHARSET],
            ['unfinished value', '<body><div></div data-x="><meta charset=windows-1251>', null],
            ['unfinished tag', '<body><div></div data-x="ok" <meta charset=windows-1251', null],
        ])('ignores meta-like text in an end tag (%s)', (_label, html, expected) => {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            expect(doc.querySelector('meta')?.getAttribute('charset') ?? null).toBe(expected);
            expect(parseCharsetFromHtml(html, 1024)).toBe(expected);
        });

        test('finds a declaration after a comment ending in --!>', () => {
            const html = '<!-- comment --!><meta charset="windows-1251">';
            const doc = new DOMParser().parseFromString(html, 'text/html');
            expect(doc.querySelector('meta')?.getAttribute('charset')).toBe(WIN_1251);
            expect(parseCharsetFromHtml(html, 1024)).toBe(WIN_1251);
        });

        test('treats a non-letter end-tag opener as a bogus comment', () => {
            const html = '<head></1 data-x="><meta charset=windows-1251>">';
            const doc = new DOMParser().parseFromString(html, 'text/html');
            expect(doc.querySelector('meta')?.getAttribute('charset')).toBe('windows-1251');
            expect(parseCharsetFromHtml(html, 1024)).toBe(WIN_1251);
        });

        test.each([
            ['DOCTYPE', '<!DOCTYPE html PUBLIC "><meta charset=windows-1251>">'],
            ['bogus declaration', '<!notdoctype html PUBLIC "><meta charset=windows-1251>">'],
        ])('finds a real meta after %s ends inside quotes', (_label, html) => {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            expect(doc.querySelector('meta')?.getAttribute('charset')).toBe('windows-1251');
            expect(parseCharsetFromHtml(html, 1024)).toBe(WIN_1251);
        });

        test('does not close the head for an end tag inside an attribute', () => {
            const prefix = '<head></other data="></head>">';
            const html = `${prefix}${' '.repeat(1100 - prefix.length)}<meta charset=windows-1251>`;
            const doc = new DOMParser().parseFromString(html, 'text/html');
            expect(doc.head.querySelector('meta')?.getAttribute('charset')).toBe('windows-1251');
            expect(parseCharsetFromHtml(html, 1024)).toBe(WIN_1251);
        });

        test.each(['"', "'"])('keeps a late meta in the head after a style end tag with %s', (quote) => {
            const prefix = `<head><style>x{}</style data=${quote}>${quote}>`;
            const html = `${prefix}${' '.repeat(1100 - prefix.length)}<meta charset=windows-1251>`;
            const doc = new DOMParser().parseFromString(html, 'text/html');
            expect(doc.head.querySelector('meta')?.getAttribute('charset')).toBe('windows-1251');
            expect(parseCharsetFromHtml(html, 1024)).toBe(WIN_1251);
        });

        test.each([
            ['head', '<head>', 1023, WIN_1251],
            ['head', '<head>', 1024, WIN_1251],
            ['body', '<head></head><body>', 1023, WIN_1251],
            ['body', '<head></head><body>', 1024, null],
            ['inside template', '<head><template>', 1023, WIN_1251],
            ['inside template', '<head><template>', 1024, null],
            ['after template', '<head><template></template>', 1023, WIN_1251],
            ['after template', '<head><template></template>', 1024, null],
            ['after template', '<head><template></template>', 900, WIN_1251],
            ['after template', '<head><template></template>', 1100, null],
            ['after template in a comment', '<head><!-- <template> -->', 1100, WIN_1251],
            ['after template in a script', '<head><script>"<template>"</script>', 1100, WIN_1251],
        ])('applies the offset limit to meta %s after %s at %i', (_context, prefix, offset, expected) => {
            const html = `${prefix}${' '.repeat(offset - prefix.length)}<meta charset=windows-1251>`;
            expect(html.indexOf('<meta')).toBe(offset);
            expect(parseCharsetFromHtml(html, 1024)).toBe(expected);
        });

        test.each([
            ['double escaped', '<script><!--<script></script><template></template></script>'],
            ['case and whitespace', '<script><!--<ScRiPt ></sCrIpT ><template></template></script>'],
            ['slash delimiter', '<script><!--<script/></script/><template></template></script>'],
            ['invalid double-escape end', '<script><!--<script></scriptx><template></template></script></script>'],
            ['escaped dash exit', '<script><!--<script>--></script><script><template></template></script>'],
            ['end tag with quoted greater-than', '<script></script data=">"><script><template></template></script>'],
        ])('ignores a false template in %s script before a late head meta', (_label, script) => {
            const prefix = `<head>${script}`;
            const html = `${prefix}${' '.repeat(1100 - prefix.length)}<meta charset="windows-1251">`;
            expect(html.indexOf('<meta')).toBe(1100);
            expect(parseCharsetFromHtml(html, 1024)).toBe(WIN_1251);
        });

        test.each([
            ['normal close', '<script>text</script><meta charset=windows-1251>', WIN_1251],
            ['escaped close', '<script><!--</script><meta charset=windows-1251>', WIN_1251],
            ['double escaped close', '<script><!--<script></script><meta charset=windows-1251>', null],
            ['invalid start name', '<script><!--<scriptx></script><meta charset=windows-1251>', WIN_1251],
            ['incomplete escape start', '<script><!-<script></script><meta charset=windows-1251>', WIN_1251],
            ['invalid closing tag', '<script></scriptx><meta charset=utf-8></script><meta charset=windows-1251>',
                WIN_1251],
            ['false meta', '<script><!--<script></script><meta charset=utf-8></script><meta charset=windows-1251>',
                WIN_1251],
            ['comment dash exit', '<script><!--><script></script><meta charset=windows-1251>', WIN_1251],
            ['double escaped dash exit', '<script><!--<script>--></script><meta charset=windows-1251>', WIN_1251],
            ['unclosed script', '<script><!--<script></script><template><meta charset=windows-1251>', null],
            ['real template', '<script><!--<script></script></script><template><meta charset=windows-1251>', WIN_1251],
        ])('handles %s script state', (_label, html, expected) => {
            expect(parseCharsetFromHtml(html, 1024)).toBe(expected);
        });

        test('applies the cutoff after a real template following a double-escaped script', () => {
            const prefix = '<head><script><!--<script></script><template></template></script><template></template>';
            const html = `${prefix}${' '.repeat(1100 - prefix.length)}<meta charset=windows-1251>`;
            expect(parseCharsetFromHtml(html, 1024)).toBeNull();
        });

        test.each([
            ['equals and quote as name', '</script =">', WIN_1251],
            ['slash before equals and quote', '</script /= ">', WIN_1251],
            ['single quote as name', "</script ='>", WIN_1251],
            ['equals as name and quoted value', '</script == ">', null],
            ['equals and letter as name with quoted value', '</script =a=">', null],
            ['normal attribute with unclosed value', '</script a= ">', null],
            ['slash and attribute with unclosed value', '</script /a= ">', null],
            ['quoted greater-than in value', '</script a=">"><!--', null],
        ])('handles %s on script end tag', (_label, close, expected) => {
            const html = `<head><script>x${close}<meta charset=windows-1251>`;
            expect(parseCharsetFromHtml(html, 1024)).toBe(expected);
        });

        test.each([
            ['<meta =" charset=windows-1251>', WIN_1251],
            ['<meta =" charset="windows-1251">', WIN_1251],
            ['<meta ="charset=windows-1251><meta charset=utf-8>', DEFAULT_CHARSET],
            ['<meta /= " charset=windows-1251>', WIN_1251],
            ['<meta ==" charset=windows-1251>', null],
            ['<meta /a= " charset=windows-1251>', null],
            ['<meta charset="windows-1251" =" charset=utf-8>', WIN_1251],
            ['<meta charset="" =" charset=windows-1251><meta charset=utf-8>', DEFAULT_CHARSET],
        ])('handles attribute-name equals in %s', (html, expected) => {
            expect(parseCharsetFromHtml(html, 1024)).toBe(expected);
        });
    });

    test('checks parsing charset from css', () => {
        expect(parseCharsetFromCss('@charset "utf-8";')).toBe(DEFAULT_CHARSET);
        expect(parseCharsetFromCss('@charset "windows-1251";')).toBe(WIN_1251);
    });
});
