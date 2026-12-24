import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { TextEncoder } from '@adguard/text-encoding';
import { RequestType } from '@adguard/tsurlfilter';

import { defaultFilteringLog, FilteringEventType } from '../../../../../../src/lib/common/filtering-log';
import { logger } from '../../../../../../src/lib/common/utils/logger';
import {
    type RequestContext,
    RequestContextState,
} from '../../../../../../src/lib/mv2/background/request/request-context-storage';
import { WIN_1251, WIN_1252 } from '../../../../../../src/lib/mv2/background/services/content-filtering/charsets';
import { ContentStream } from '../../../../../../src/lib/mv2/background/services/content-filtering/content-stream';
import {
    ContentStringFilter,
    type ContentStringFilterInterface,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/content-string-filter';
import { mockEngineApi } from '../../../../../helpers/mocks';
import { createCosmeticRule, createNetworkRule } from '../../../../../helpers/rule-creator';
import { MockFilteringLog } from '../../../../common/mocks';

import { MockStreamFilter } from './mock-stream-filter';

vi.mock('../../../../../../src/lib/common/utils/logger');

describe('Content stream', () => {
    // Encoding to legacy charsets is only supported by the polyfill encoder.
    // Decoding is verified with the native TextDecoder, same as in ContentStream.
    const textEncoderUtf8 = new TextEncoder();
    const textDecoderUtf8 = new TextDecoder();

    const textEncoderWin1251 = new TextEncoder(WIN_1251, { NONSTANDARD_allowLegacyEncoding: true });
    const textDecoderWin1251 = new TextDecoder(WIN_1251);

    const textEncoderIso8859 = new TextEncoder(WIN_1252, { NONSTANDARD_allowLegacyEncoding: true });
    const textDecoderIso8859 = new TextDecoder(WIN_1252);

    const contentStringFilter: ContentStringFilterInterface = {
        applyRules: (content: string) => content,
    };

    const context = {
        state: RequestContextState.HeadersReceived,
        requestId: '1',
        requestUrl: 'https://example.org',
        referrerUrl: 'https://example.org',
        tabId: 0,
        frameId: 0,
        timestamp: 1643639355148,
        requestType: RequestType.Document,
        method: 'GET',
        statusCode: 200,
    } as RequestContext;

    // Helper function to create stream instance and mock filter
    const createStreamInstance = (
        requestContext: RequestContext = context,
        stringFilter: ContentStringFilterInterface = contentStringFilter,
    ): { stream: ContentStream; mockFilter: MockStreamFilter } => {
        const mockFilter = new MockStreamFilter();
        const stream = new ContentStream(
            requestContext,
            stringFilter,
            () => mockFilter,
            new MockFilteringLog(),
        );
        stream.init();
        return { stream, mockFilter };
    };

    it('provides an encoding check only for legacy charsets', () => {
        const applyRules = vi.fn((content: string) => content);
        const stringFilter: ContentStringFilterInterface = { applyRules };
        const utf8Data = '<html><body>&#128293;</body></html>';
        const win1251Data = '<meta charset="windows-1251"><body>&#128293;</body>';

        const utf8Stream = createStreamInstance({ ...context }, stringFilter);
        utf8Stream.mockFilter.send(textEncoderUtf8.encode(utf8Data));
        expect(applyRules).toHaveBeenLastCalledWith(utf8Data, undefined);

        const win1251Stream = createStreamInstance({ ...context }, stringFilter);
        win1251Stream.mockFilter.send(textEncoderWin1251.encode(win1251Data));
        expect(applyRules).toHaveBeenLastCalledWith(win1251Data, expect.any(Function));
    });

    it('filters real windows-1251 HTML while preserving Cyrillic and decoded references', () => {
        const html = '<!doctype html><html><head><meta charset="windows-1251"></head>'
            + '<body>Привет &#8288; &#128293; &#128293 &eacutex &ampcopy <p>&amp;copy;</p>'
            + '<script>window.getPropertyPriority=requestAnimationFrame;</script></body></html>';
        const htmlRules = [
            createCosmeticRule('$$script:contains(/\\.getPropertyPriority.*=requestAnimationFrame/)', 1),
        ];
        const filter = new ContentStringFilter(
            context,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance({ ...context }, filter);

        mockFilter.send(textEncoderWin1251.encode(html));

        const bytes = mockFilter.receive();
        const result = textDecoderWin1251.decode(bytes);
        const originalDoc = new DOMParser().parseFromString(html, 'text/html');
        const resultDoc = new DOMParser().parseFromString(result, 'text/html');
        originalDoc.querySelector('script')?.remove();
        expect(resultDoc.body.textContent).toBe(originalDoc.body.textContent);
        expect(resultDoc.querySelector('script')).toBeNull();
        expect(new TextDecoder('utf-8').decode(bytes)).not.toContain('Привет');
    });

    it.each([
        ['attributes before charset', '<meta id="encoding" charset="windows-1251">', false],
        ['split charset declaration', '<meta charset="windows-1251">', true],
    ])('preserves legacy references with %s', (_label, meta, split) => {
        const html = `<!doctype html><html><head><!-- Привет -->${meta}<script>ad</script></head>`
            + '<body><p title="&#x2764;">&#x2764; Привет</p></body></html>';
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$script', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        const input = textEncoderWin1251.encode(html);

        if (split) {
            const offset = textEncoderWin1251.encode(html.slice(0, html.indexOf('windows-1251') + 3)).length;
            mockFilter.ondata({ data: input.slice(0, offset) });
            mockFilter.ondata({ data: input.slice(offset) });
            mockFilter.onstop();
        } else {
            mockFilter.send(input);
        }

        const result = textDecoderWin1251.decode(mockFilter.receive());
        const doc = new DOMParser().parseFromString(result, 'text/html');
        expect(doc.querySelector('script')).toBeNull();
        expect(doc.querySelector('p')?.title).toBe('❤');
        expect(doc.querySelector('p')?.textContent).toBe('❤ Привет');
    });

    it.each([
        ['early declaration', '<meta charset=windows-1251>', WIN_1251],
        ['body without a declaration', '<body>', 'utf-8'],
    ])('scans only the prefix and decodes each chunk once for %s', (_label, head, encoding) => {
        const first = textEncoderUtf8.encode(head + 'x'.repeat(128 * 1024));
        const last = textEncoderUtf8.encode('<meta charset=koi8-r>');
        const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' });
        const decode = vi.spyOn(TextDecoder.prototype, 'decode');
        try {
            mockFilter.ondata({ data: first });
            expect(decode.mock.contexts.at(-1)).toMatchObject({ encoding });
            mockFilter.ondata({ data: last });
            mockFilter.onstop();
            expect(decode.mock.calls.map(([input]) => input?.byteLength))
                .toEqual([1024, first.byteLength, last.byteLength, undefined]);
        } finally {
            decode.mockRestore();
        }
    });

    it('finds a late head declaration across many small chunks and a large body', () => {
        const html = `<head><!--${'x'.repeat(9000)}--><meta charset=windows-1251><body>Привет`;
        const bytes = textEncoderWin1251.encode(html);
        const applyRules = vi.fn((value: string) => value);
        const { mockFilter } = createStreamInstance({ ...context }, { applyRules });
        for (let i = 0; i < bytes.length; i += 17) {
            mockFilter.ondata({ data: bytes.subarray(i, i + 17) });
        }
        const body = 'y'.repeat(128 * 1024);
        mockFilter.ondata({ data: textEncoderUtf8.encode(body) });
        mockFilter.onstop();
        expect(applyRules).toHaveBeenCalledWith(html + body, expect.any(Function));
    });

    it('detects a legacy charset declared later in the head', () => {
        const html = `<!doctype html><html><head><!--${'x'.repeat(1200)}-->`
            + '<meta charset="windows-1251"><script>ad</script></head>'
            + '<body><p title="&#x2764;">&#x2764;</p></body></html>';
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$script', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        mockFilter.send(textEncoderWin1251.encode(html));
        const doc = new DOMParser().parseFromString(textDecoderWin1251.decode(mockFilter.receive()), 'text/html');
        expect(doc.querySelector('script')).toBeNull();
        expect(doc.querySelector('p')?.title).toBe('❤');
        expect(doc.querySelector('p')?.textContent).toBe('❤');
    });

    it.each([
        ['ASCII single chunk', 'none', false, ''],
        ['Cyrillic single chunk', 'none', true, ''],
        ['split template tag', 'template', true, ''],
        ['split encoding label', 'charset', true, ''],
        ['conflicting later meta', 'charset', true, '<meta charset="utf-8">'],
    ])('preserves references for a template charset (%s)', (_label, split, cyrillic, followingMeta) => {
        const comment = cyrillic ? '<!-- Привет -->' : '';
        const suffix = cyrillic ? ' Привет' : '';
        const head = `<!doctype html><html><head>${comment}<template><meta charset="windows-1251"></template>`;
        const html = `${head}${followingMeta}<script>ad</script></head>`
            + `<body><p title="&#x2764;">&#x2764;${suffix}</p></body></html>`;
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$script', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        const input = textEncoderWin1251.encode(html);
        if (split === 'none') {
            mockFilter.send(input);
        } else {
            const marker = split === 'template' ? '<template>' : 'windows-1251';
            const offset = textEncoderWin1251.encode(html.slice(0, html.indexOf(marker) + 4)).length;
            mockFilter.ondata({ data: input.slice(0, offset).buffer });
            mockFilter.ondata({ data: input.slice(offset).buffer });
            mockFilter.onstop();
        }

        const result = textDecoderWin1251.decode(mockFilter.receive());
        const doc = new DOMParser().parseFromString(result, 'text/html');
        expect(doc.querySelector('script')).toBeNull();
        expect(doc.querySelector('p')?.title).toBe('❤');
        expect(doc.querySelector('p')?.textContent).toBe(`❤${suffix}`);
    });

    it('keeps an earlier UTF-8 template charset over a later legacy declaration', () => {
        const html = '<html><head><template><meta charset="utf-8"></template>'
            + '<meta charset="windows-1251"></head><body>Привет</body></html>';
        const applyRules = vi.fn((value: string, canEncode?: (value: string) => boolean) => {
            expect(value).toBe(html);
            expect(canEncode).toBeUndefined();
            return `${value} `;
        });
        const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' }, { applyRules });
        const input = textEncoderUtf8.encode(html);
        const offset = html.indexOf('utf-8') + 2;
        mockFilter.ondata({ data: input.slice(0, offset).buffer });
        mockFilter.ondata({ data: input.slice(offset).buffer });
        mockFilter.onstop();
        expect(applyRules).toHaveBeenCalledOnce();
        expect(textDecoderUtf8.decode(mockFilter.receive())).toBe(`${html} `);
    });

    it.each([false, true])('detects late head meta after double-escaped script (split: %s)', (split) => {
        const prefix = '<head><script><!--<script></script><template></template></script>';
        const html = `${prefix}${' '.repeat(1100 - prefix.length)}<meta charset="windows-1251"><p>Привет</p>`;
        const applyRules = vi.fn((value: string, canEncode?: (value: string) => boolean) => {
            expect(value).toBe(html);
            expect(canEncode).toEqual(expect.any(Function));
            return `${value} `;
        });
        const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' }, { applyRules });
        const input = textEncoderWin1251.encode(html);
        if (split) {
            const offset = prefix.indexOf('</script>') + 4;
            mockFilter.ondata({ data: input.slice(0, offset).buffer });
            mockFilter.ondata({ data: input.slice(offset).buffer });
            mockFilter.onstop();
        } else {
            mockFilter.send(input);
        }
        expect(applyRules).toHaveBeenCalledOnce();
        expect(textDecoderWin1251.decode(mockFilter.receive())).toBe(`${html} `);
    });

    it.each([
        ['windows-1251', false],
        ['windows-1251', true],
        ['koi8-r', false],
        ['koi8-r', true],
    ])('filters UTF-8 with a false %s meta in an end tag (split: %s)', (charset, split) => {
        const html = `<html><body><div></div data-x="><meta charset=${charset}>">`
            + '<p>Привет 🔥</p><div class="ad">ad</div></body></html>';
        const originalDoc = new DOMParser().parseFromString(html, 'text/html');
        expect(originalDoc.querySelector('meta')).toBeNull();
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const applyRules = vi.spyOn(filter, 'applyRules');
        const { mockFilter } = createStreamInstance(requestContext, filter);
        const input = textEncoderUtf8.encode(html);
        if (split) {
            const offset = html.indexOf('<meta') + 5;
            mockFilter.ondata({ data: input.slice(0, offset).buffer });
            mockFilter.ondata({ data: input.slice(offset).buffer });
            mockFilter.onstop();
        } else {
            mockFilter.send(input);
        }

        expect(applyRules).toHaveBeenCalledOnce();
        expect(applyRules).toHaveBeenCalledWith(html, undefined);
        const result = textDecoderUtf8.decode(mockFilter.receive());
        const doc = new DOMParser().parseFromString(result, 'text/html');
        expect(doc.querySelector('.ad')).toBeNull();
        expect(doc.querySelector('meta')).toBeNull();
        expect(doc.querySelector('p')?.textContent).toBe('Привет 🔥');
    });

    it.each([false, true])('filters using a late head charset after a style end tag (split: %s)', (split) => {
        const prefix = '<html><head><style>x{}</style data=">">';
        const html = `${prefix}${' '.repeat(1100 - prefix.length)}<meta charset=windows-1251>`
            + '</head><body><p>Привет</p><div class="ad">ad</div></body></html>';
        const originalDoc = new DOMParser().parseFromString(html, 'text/html');
        expect(originalDoc.head.querySelector('meta')?.getAttribute('charset')).toBe(WIN_1251);
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        const input = textEncoderWin1251.encode(html);
        if (split) {
            const offset = prefix.indexOf('data=') + 7;
            mockFilter.ondata({ data: input.slice(0, offset).buffer });
            mockFilter.ondata({ data: input.slice(offset).buffer });
            mockFilter.onstop();
        } else {
            mockFilter.send(input);
        }

        const doc = new DOMParser().parseFromString(textDecoderWin1251.decode(mockFilter.receive()), 'text/html');
        expect(doc.querySelector('.ad')).toBeNull();
        expect(doc.querySelector('p')?.textContent).toBe('Привет');
    });

    it.each([
        ['head', '<html><head><!-- Привет -->', 1024, true],
        ['body', '<html><body><!-- Привет -->', 1023, true],
        ['body', '<html><body><!-- Привет -->', 1024, false],
        ['inside template', '<html><head><!-- Привет --><template>', 1023, true],
        ['inside template', '<html><head><!-- Привет --><template>', 1024, false],
        ['after template', '<html><head><!-- Привет --><template></template>', 1023, true],
        ['after template', '<html><head><!-- Привет --><template></template>', 1024, false],
        ['after template', '<html><head><!-- Привет --><template></template>', 1100, false],
    ])('uses the byte offset for meta %s after %s at %i', (_label, prefix, offset, legacy) => {
        const prefixLength = textEncoderUtf8.encode(prefix).length;
        const html = `${prefix}${' '.repeat(offset - prefixLength)}<meta charset="windows-1251">`;
        const input = textEncoderUtf8.encode(html);
        expect(textEncoderUtf8.encode(html.slice(0, html.indexOf('<meta'))).length).toBe(offset);
        for (const split of [false, true]) {
            const applyRules = vi.fn((value: string, canEncode?: (value: string) => boolean) => {
                expect(typeof canEncode === 'function').toBe(legacy);
                return value;
            });
            const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' }, { applyRules });
            if (split) {
                mockFilter.ondata({ data: input.slice(0, offset + 10).buffer });
                mockFilter.ondata({ data: input.slice(offset + 10).buffer });
                mockFilter.onstop();
            } else {
                mockFilter.send(input);
            }
            expect(applyRules).toHaveBeenCalledOnce();
        }
    });

    it.each([
        ['text/plain', RequestType.Document],
        ['application/json', RequestType.Document],
        ['application/xml', RequestType.Document],
        ['application/xhtml+xml', RequestType.SubDocument],
        ['text/css', RequestType.Document],
    ])('does not treat meta-like text in %s as an HTML charset declaration', (contentTypeHeader, requestType) => {
        const data = '<meta id="x" charset="windows-1251"> Привет foo';
        const requestContext = { ...context, contentTypeHeader, requestType };
        const filter = new ContentStringFilter(
            requestContext,
            null,
            [createNetworkRule('||example.org^$replace=/foo/Пока/', 1)],
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);

        mockFilter.send(textEncoderUtf8.encode(data));

        expect(textDecoderUtf8.decode(mockFilter.receive())).toBe(data.replace('foo', 'Пока'));
    });

    it.each(['p', 'h1', 'main'])('does not use a late meta declaration after <%s>', (tag) => {
        const html = `<html><head><${tag}>${'x'.repeat(1100)}</${tag}><meta charset="windows-1251">`
            + '<script>ad</script><p>ASCII</p></body></html>';
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const applyRules = vi.fn((value: string, canEncode?: (value: string) => boolean) => {
            expect(canEncode).toBeUndefined();
            return value;
        });
        const { mockFilter } = createStreamInstance(requestContext, { applyRules });
        mockFilter.send(textEncoderUtf8.encode(html));
        expect(applyRules).toHaveBeenCalledOnce();
    });

    it('detects a body meta that starts before the byte limit', () => {
        const before = '<html><body><p>test</p>';
        const meta = '<meta charset="windows-1251">';
        const html = `${before}${' '.repeat(1023 - before.length)}${meta}`
            + '<script>ad</script><p title="&#x2764;">&#x2764;</p></body></html>';
        const requestContext = { ...context, contentTypeHeader: 'text/html' };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$script', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        mockFilter.send(textEncoderWin1251.encode(html));
        const doc = new DOMParser().parseFromString(textDecoderWin1251.decode(mockFilter.receive()), 'text/html');
        expect(doc.querySelector('script')).toBeNull();
        expect(doc.querySelector('p[title]')?.getAttribute('title')).toBe('❤');
        expect(doc.querySelector('p[title]')?.textContent).toBe('❤');
    });

    it('does not use a late meta after text closes the head', () => {
        const html = `${'Я'.repeat(400)}${' '.repeat(230)}<meta charset="windows-1251">`;
        const applyRules = vi.fn((value: string, canEncode?: (value: string) => boolean) => {
            expect(canEncode).toBeUndefined();
            return value;
        });
        const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' }, { applyRules });
        mockFilter.send(textEncoderUtf8.encode(html));
        expect(applyRules).toHaveBeenCalledOnce();
    });

    it('passes unsupported encodings through without waiting for the stream to end', () => {
        const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' });
        const disconnect = vi.spyOn(mockFilter, 'disconnect');
        const write = vi.spyOn(mockFilter, 'write');
        const chunk = textEncoderUtf8.encode('<html><head><meta charset="koi8-r">');

        mockFilter.ondata({ data: chunk });

        expect(write).toHaveBeenCalledWith(chunk);
        expect(disconnect).toHaveBeenCalledOnce();
    });

    it('does not treat an unfinished encoding label as a complete declaration', () => {
        const { mockFilter } = createStreamInstance({ ...context, contentTypeHeader: 'text/html' });
        const disconnect = vi.spyOn(mockFilter, 'disconnect');

        mockFilter.ondata({ data: textEncoderUtf8.encode('<meta charset=koi8-r') });

        expect(disconnect).not.toHaveBeenCalled();
    });

    it('preserves carriage returns in UTF-8 HTML text and attributes', () => {
        const html = '<!doctype html><title>a&#13;b</title><div class="ad">ad</div>'
            + '<p title="a&#13;b">a&#13;b 🔥</p><textarea>a&#13;b</textarea>'
            + '<template><span title="a&#13;b">a&#13;b</span></template>'
            + '<svg><text>a&#13;b</text></svg>';
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance({ ...context }, filter);

        mockFilter.send(textEncoderUtf8.encode(html));

        const result = textDecoderUtf8.decode(mockFilter.receive());
        const doc = new DOMParser().parseFromString(result, 'text/html');
        expect(doc.querySelector('.ad')).toBeNull();
        expect(doc.querySelector('title')?.textContent).toBe('a\rb');
        expect(doc.querySelector('p')?.title).toBe('a\rb');
        expect(doc.querySelector('p')?.textContent).toBe('a\rb 🔥');
        expect(doc.querySelector('textarea')?.textContent).toBe('a\rb');
        const templateSpan = doc.querySelector('template')?.content.querySelector('span');
        expect(templateSpan?.title).toBe('a\rb');
        expect(templateSpan?.textContent).toBe('a\rb');
        expect(doc.querySelector('svg text')?.textContent).toBe('a\rb');
    });

    it('reuses the validated encoding when HTML and replace rules leave the same output', () => {
        const html = '<meta charset="windows-1251"><p>Привет</p><div class="ad">ad</div>';
        const input = textEncoderWin1251.encode(html);
        const encode = vi.spyOn(TextEncoder.prototype, 'encode');
        try {
            const filter = new ContentStringFilter(
                context,
                [createCosmeticRule('$$.ad', 1)],
                [createNetworkRule('||example.org^$replace=/absent/replaced/', 1)],
                defaultFilteringLog,
                mockEngineApi,
            );
            const { mockFilter } = createStreamInstance({ ...context }, filter);
            mockFilter.send(input);
            const output = textDecoderWin1251.decode(mockFilter.receive());
            expect(output).toContain('Привет');
            expect(output).not.toContain('class="ad"');
            expect(encode.mock.calls.filter(([value]) => value === output)).toHaveLength(1);
        } finally {
            encode.mockRestore();
        }
    });

    it('does not encode unchanged legacy content after a non-matching replacement', () => {
        const input = textEncoderWin1251.encode('<meta charset="windows-1251"><p>Привет</p>');
        const encode = vi.spyOn(TextEncoder.prototype, 'encode');
        try {
            const filter = new ContentStringFilter(
                context,
                null,
                [createNetworkRule('||example.org^$replace=/absent/replaced/', 1)],
                defaultFilteringLog,
                mockEngineApi,
            );
            const { mockFilter } = createStreamInstance({ ...context }, filter);
            mockFilter.send(input);
            expect(mockFilter.receive()).toBe(input);
            expect(encode).not.toHaveBeenCalled();
        } finally {
            encode.mockRestore();
        }
    });

    it('does not encode legacy content when replacements cancel each other out', () => {
        const input = textEncoderWin1251.encode('<meta charset="windows-1251"><p>Привет</p>');
        const encode = vi.spyOn(TextEncoder.prototype, 'encode');
        try {
            const filter = new ContentStringFilter(
                context,
                null,
                [
                    createNetworkRule('||example.org^$replace=/Привет/🔥/', 1),
                    createNetworkRule('||example.org^$replace=/🔥/Привет/', 1),
                ],
                defaultFilteringLog,
                mockEngineApi,
            );
            const { mockFilter } = createStreamInstance({ ...context }, filter);
            mockFilter.send(input);
            expect(mockFilter.receive()).toBe(input);
            expect(encode).not.toHaveBeenCalled();
        } finally {
            encode.mockRestore();
        }
    });

    it('re-encodes replacement output when it differs from the HTML result', () => {
        const html = '<meta charset="windows-1251"><p>Привет</p><div class="ad">ad</div>';
        const input = textEncoderWin1251.encode(html);
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            [createNetworkRule('||example.org^$replace=/Привет/Пока/', 1)],
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance({ ...context }, filter);
        mockFilter.send(input);
        const output = textDecoderWin1251.decode(mockFilter.receive());
        expect(output).toContain('Пока');
        expect(output).not.toContain('Привет');
        expect(output).not.toContain('class="ad"');
    });

    it('keeps the validated HTML result when replacement output cannot be encoded', () => {
        const html = '<meta charset="windows-1251"><p>Привет</p><div class="ad">ad</div>';
        const input = textEncoderWin1251.encode(html);
        const encode = vi.spyOn(TextEncoder.prototype, 'encode');
        try {
            const filter = new ContentStringFilter(
                context,
                [createCosmeticRule('$$.ad', 1)],
                [createNetworkRule('||example.org^$replace=/Привет/🔥/', 1)],
                defaultFilteringLog,
                mockEngineApi,
            );
            const { mockFilter } = createStreamInstance({ ...context }, filter);
            mockFilter.send(input);
            const output = textDecoderWin1251.decode(mockFilter.receive());
            expect(output).toContain('Привет');
            expect(output).not.toContain('class="ad"');
            expect(encode.mock.calls.filter(([value]) => value === output)).toHaveLength(1);
        } finally {
            encode.mockRestore();
        }
    });

    it('filters windows-1251 HTML with character references in SVG script and style', () => {
        const html = '<meta charset="windows-1251"><div class="ad">ad</div>'
            + '<svg><script>&#128293;</script><style>&#128293;</style></svg>';
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance({ ...context }, filter);
        mockFilter.send(textEncoderWin1251.encode(html));
        const doc = new DOMParser().parseFromString(textDecoderWin1251.decode(mockFilter.receive()), 'text/html');
        expect(doc.querySelector('.ad')).toBeNull();
        expect(doc.querySelector('svg script')?.textContent).toBe('🔥');
        expect(doc.querySelector('svg style')?.textContent).toBe('🔥');
    });

    it.each(['<!--\0-->', '<script>\0</script>', '<style>\0</style>'])(
        'preserves the original windows-1251 bytes when HTML serialization is unsafe: %s',
        (block) => {
            const input = textEncoderWin1251.encode(`<meta charset="windows-1251"><div class="ad">ad</div>${block}`);
            const filter = new ContentStringFilter(
                context,
                [createCosmeticRule('$$.ad', 1)],
                null,
                defaultFilteringLog,
                mockEngineApi,
            );
            const { mockFilter } = createStreamInstance({ ...context }, filter);
            mockFilter.send(input);
            expect(mockFilter.receive()).toBe(input);
            expect(logger.warn).toHaveBeenCalled();
        },
    );

    it.each([
        ['windows-1251', 'utf-8', textEncoderWin1251, textDecoderWin1251],
        ['utf-8', 'windows-1251', textEncoderUtf8, textDecoderUtf8],
    ])('uses the header charset %s over conflicting meta %s', (header, meta, encoder, decoder) => {
        const html = `<meta charset="${meta}"><p>Привет &#128293;</p><div class="ad">ad</div>`;
        const requestContext = { ...context, contentTypeHeader: `text/html; charset="${header}"` };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        mockFilter.send(encoder.encode(html));
        const doc = new DOMParser().parseFromString(decoder.decode(mockFilter.receive()), 'text/html');
        expect(doc.querySelector('p')?.textContent).toBe('Привет 🔥');
        expect(doc.querySelector('.ad')).toBeNull();
    });

    it('passes unsupported header charsets through without applying rules', () => {
        const applyRules = vi.fn((value: string) => value);
        const input = textEncoderWin1251.encode('<meta charset="windows-1251"><p>Привет</p>');
        const { mockFilter } = createStreamInstance(
            { ...context, contentTypeHeader: 'text/html; charset=koi8-r' },
            { applyRules },
        );
        const disconnect = vi.spyOn(mockFilter, 'disconnect');
        mockFilter.ondata({ data: input });
        expect(mockFilter.receive()).toBe(input);
        expect(disconnect).toHaveBeenCalledOnce();
        expect(applyRules).not.toHaveBeenCalled();
    });

    it('uses the header charset before trailing parameters and conflicting meta', () => {
        const html = '<meta charset=utf-8><p>Привет</p>';
        const { mockFilter } = createStreamInstance(
            { ...context, contentTypeHeader: 'text/html; charset="windows-1251"; boundary=x' },
            { applyRules: (value) => value.replace('Привет', 'Пока') },
        );
        mockFilter.send(textEncoderWin1251.encode(html));
        expect(textDecoderWin1251.decode(mockFilter.receive())).toBe('<meta charset=utf-8><p>Пока</p>');
    });

    it('preserves a split UTF-8 BOM after filtering', () => {
        const requestContext = { ...context, contentTypeHeader: 'text/html; charset=utf-8' };
        const html = '<meta charset="windows-1251"><p>Привет</p><div class="ad">ad</div>';
        const input = textEncoderUtf8.encode(`\uFEFF${html}`);
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        const write = vi.spyOn(mockFilter, 'write');
        mockFilter.ondata({ data: input.slice(0, 1) });
        mockFilter.ondata({ data: input.slice(1) });
        mockFilter.onstop();
        expect(Array.from(write.mock.calls[0][0] as Uint8Array)).toEqual([0xEF, 0xBB, 0xBF]);
        expect(textDecoderUtf8.decode(write.mock.calls[1][0])).toContain('Привет');
        expect(textDecoderUtf8.decode(write.mock.calls[1][0])).not.toContain('class="ad"');
    });

    it('passes conflicting BOMs through without applying rules', () => {
        const applyRules = vi.fn((value: string) => value);
        const input = textEncoderUtf8.encode('\uFEFF<p>hello</p>');
        const { mockFilter } = createStreamInstance(
            { ...context, contentTypeHeader: 'text/html; charset=windows-1251' },
            { applyRules },
        );
        mockFilter.send(input);
        expect(mockFilter.receive()).toBe(input);
        expect(applyRules).not.toHaveBeenCalled();
    });

    it('does not start filtering for a conflicting BOM or undecodable input', () => {
        const invalidInputs = [
            {
                input: textEncoderUtf8.encode('\uFEFF<p>hello</p>'),
                contentTypeHeader: 'text/html; charset=windows-1251',
            },
            {
                input: Uint8Array.from([0xFF, 0xFE]),
                contentTypeHeader: 'text/html; charset=utf-8',
            },
            {
                input: Uint8Array.from([0xFF, 0xFE, 0x3C, 0x70]),
                contentTypeHeader: 'text/html; charset=windows-1251',
            },
        ];
        for (const { input, contentTypeHeader } of invalidInputs) {
            const filteringLog = new MockFilteringLog();
            const mockFilter = new MockStreamFilter();
            const applyRules = vi.fn((value: string) => value);
            const stream = new ContentStream(
                { ...context, contentTypeHeader },
                { applyRules },
                () => mockFilter,
                filteringLog,
            );
            stream.init();
            mockFilter.send(input);
            expect(mockFilter.receive()).toBe(input);
            expect(applyRules).not.toHaveBeenCalled();
            expect(filteringLog.publishEvent).not.toHaveBeenCalled();
        }
    });

    it('returns raw bytes if an unexpected encoding error occurs', () => {
        const requestContext = { ...context, contentTypeHeader: 'text/html; charset=windows-1251' };
        const input = textEncoderWin1251.encode('Привет');
        const filteringLog = new MockFilteringLog();
        const publish = vi.spyOn(filteringLog, 'publishEvent');
        const mockFilter = new MockStreamFilter();
        const stringFilter = { applyRules: (): string => 'é' };
        const stream = new ContentStream(requestContext, stringFilter, () => mockFilter, filteringLog);
        const disconnect = vi.spyOn(mockFilter, 'disconnect');
        stream.init();
        mockFilter.send(input);
        expect(mockFilter.receive()).toBe(input);
        expect(disconnect).toHaveBeenCalledOnce();
        expect(logger.warn).toHaveBeenCalled();
        expect(publish.mock.calls.map(([event]) => event.type)).toEqual([
            FilteringEventType.ContentFilteringStart,
            FilteringEventType.ContentFilteringFinish,
        ]);
    });

    it.each([
        ['utf-8 meta', 'Тест <meta charset="UTF-8">', textEncoderUtf8, textDecoderUtf8],
        [
            'utf-8 http-equiv', 'Тест <meta content="text/html; charset=utf-8" http-equiv="content-type"/>',
            textEncoderUtf8, textDecoderUtf8,
        ],
        ['windows-1251 meta', 'Тест <meta charset="windows-1251">', textEncoderWin1251, textDecoderWin1251],
        [
            'windows-1251 http-equiv',
            'Тест <meta http-equiv="content-type" content="text/html; charset=windows-1251">',
            textEncoderWin1251, textDecoderWin1251,
        ],
        ['iso-8859-1 meta', 'café <meta charset="iso-8859-1">', textEncoderIso8859, textDecoderIso8859],
        ['default charset', 'Тест without charset', textEncoderUtf8, textDecoderUtf8],
        ['empty content', '', textEncoderUtf8, textDecoderUtf8],
    ] as const)('filters and writes content with %s', (_label, data, encoder, decoder) => {
        const applyRules = vi.fn((value: string) => `${value}!`);
        const { mockFilter } = createStreamInstance({ ...context }, { applyRules });
        mockFilter.send(encoder.encode(data));
        expect(applyRules).toHaveBeenCalledOnce();
        expect(applyRules.mock.calls[0][0]).toBe(data);
        expect(decoder.decode(mockFilter.receive())).toBe(`${data}!`);
    });

    it('passes unsupported charset in data through without applying rules', () => {
        const applyRules = vi.fn((value: string) => `${value}!`);
        const input = textEncoderUtf8.encode('<meta charset="koi8-r">');
        const { mockFilter } = createStreamInstance({ ...context }, { applyRules });
        mockFilter.ondata({ data: input });
        expect(mockFilter.receive()).toBe(input);
        expect(applyRules).not.toHaveBeenCalled();
    });

    it('checks content stream with unsupported content type', () => {
        const mockFilter = new MockStreamFilter();

        const unsupportedRequestContext = {
            ...context,
            requestType: RequestType.XmlHttpRequest,
            contentTypeHeader: 'multipart/form-data; boundary=something',
        } as RequestContext;

        const stream = new ContentStream(
            unsupportedRequestContext,
            contentStringFilter,
            () => mockFilter,
            new MockFilteringLog(),
        );

        stream.init();

        const spyDisconnect = vi.spyOn(mockFilter, 'disconnect');
        const spyWrite = vi.spyOn(mockFilter, 'write');

        const data = textEncoderUtf8.encode('qwerty');
        mockFilter.send(data);

        expect(spyWrite).toBeCalledWith(data);
        expect(spyDisconnect).toBeCalledTimes(1);
    });

    it('should write raw chunks back if decoding results in replacement characters', () => {
        // Create invalid UTF-8 data, 0xFF and 0xFE are invalid UTF-8 bytes
        const invalidData = Uint8Array.from([0xFF, 0xFE]).buffer;

        const { stream, mockFilter } = createStreamInstance();

        const spyWrite = vi.spyOn(mockFilter, 'write');
        const spyDisconnect = vi.spyOn(mockFilter, 'disconnect');
        const spyClose = vi.spyOn(mockFilter, 'close');

        // Access private properties/methods for testing (using typecasting to get around privacy)
        const streamAny = stream as any;

        // Simulate onResponseData with invalid data
        // This should add the invalidData to rawChunks and try to decode it, resulting in \\uFFFD in content
        streamAny.onResponseData({ data: invalidData });

        // Verify the raw chunk was stored
        expect(streamAny.rawChunks).toHaveLength(1);
        expect(streamAny.rawChunks[0]).toBe(invalidData);
        // Verify that decoding the invalid data produced the actual replacement character
        expect(streamAny.content).toContain('\uFFFD');

        // Call onResponseFinish
        streamAny.onResponseFinish();

        // Verify that the original raw chunk (invalidData) was written back
        expect(spyWrite).toHaveBeenCalledWith(invalidData);
        expect(spyClose).toHaveBeenCalled();
        expect(spyDisconnect).not.toHaveBeenCalled(); // Should not disconnect, should write+close

        // Content and rawChunks should be cleared after fallback
        expect(streamAny.content).toBe('');
        expect(streamAny.rawChunks).toHaveLength(0);
    });

    it('flushes all received chunks and disconnects when response exceeds the size limit', () => {
        const { stream, mockFilter } = createStreamInstance();

        const spyWrite = vi.spyOn(mockFilter, 'write');
        const spyDisconnect = vi.spyOn(mockFilter, 'disconnect');

        const streamAny = stream as any;

        // 6 MB chunk, below the 10 MB limit: should be buffered, not flushed.
        const firstChunk = new Uint8Array(6 * 1024 * 1024).fill(0x61).buffer;
        streamAny.onResponseData({ data: firstChunk });

        expect(spyWrite).not.toHaveBeenCalled();
        expect(spyDisconnect).not.toHaveBeenCalled();

        // Another 6 MB chunk crosses the limit: everything received so far
        // must be flushed to the page before disconnecting.
        const secondChunk = new Uint8Array(6 * 1024 * 1024).fill(0x62).buffer;
        streamAny.onResponseData({ data: secondChunk });

        expect(spyWrite).toHaveBeenNthCalledWith(1, firstChunk);
        expect(spyWrite).toHaveBeenNthCalledWith(2, secondChunk);
        expect(spyDisconnect).toHaveBeenCalledTimes(1);

        // Buffers must be released after disconnect.
        expect(streamAny.rawChunks).toHaveLength(0);
        expect(streamAny.content).toBe('');
        expect(streamAny.totalRawSize).toBe(0);
    });

    it('does not crash if onstop is invoked with no decoder', () => {
        // Simulate a scenario where onstop fires but the decoder was never
        // set up (should cause flush+disconnect, not a TypeError).
        const mockFilter = new MockStreamFilter();
        const stream = new ContentStream(
            context,
            contentStringFilter,
            () => mockFilter,
            new MockFilteringLog(),
        );
        // Do NOT call init() — encoder & decoder stay undefined.

        const spyDisconnect = vi.spyOn(mockFilter, 'disconnect');
        const streamAny = stream as any;

        expect(() => streamAny.onResponseFinish()).not.toThrow();
        expect(spyDisconnect).toHaveBeenCalled();
    });

    it('passes non-200 responses through as raw bytes', () => {
        const non200Context = { ...context, statusCode: 404 } as RequestContext;
        const { stream, mockFilter } = createStreamInstance(non200Context);
        const chunk = new Uint8Array([0x41, 0x42]).buffer; // "AB"
        const spyWrite = vi.spyOn(mockFilter, 'write');

        const streamAny = stream as any;
        streamAny.onResponseData({ data: chunk });
        streamAny.onResponseFinish();

        // Should have written the raw chunk, not re-encoded decoded content.
        expect(spyWrite).toHaveBeenCalledWith(chunk);
    });
});
