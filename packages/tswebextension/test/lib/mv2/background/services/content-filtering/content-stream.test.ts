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
import {
    DEFAULT_CHARSET,
    WIN_1251,
    WIN_1252,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/charsets';
import { ContentStream } from '../../../../../../src/lib/mv2/background/services/content-filtering/content-stream';
import {
    ContentStringFilter,
    type ContentStringFilterInterface,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/content-string-filter';
import { mockEngineApi } from '../../../../../helpers/mocks';
import { createCosmeticRule } from '../../../../../helpers/rule-creator';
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

    const testData = 'some data';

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
        const requestContext = { ...context, contentTypeHeader: `text/html; charset="${header}"; boundary=x` };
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

    it('ignores charset-like text inside a quoted content-type parameter', () => {
        const html = '<meta charset="windows-1251"><p>Привет</p><div class="ad">ad</div>';
        const requestContext = {
            ...context,
            contentTypeHeader: 'text/html; x="a; charset=utf-8"; charset=windows-1251',
        };
        const filter = new ContentStringFilter(
            requestContext,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const { mockFilter } = createStreamInstance(requestContext, filter);
        mockFilter.send(textEncoderWin1251.encode(html));
        const doc = new DOMParser().parseFromString(textDecoderWin1251.decode(mockFilter.receive()), 'text/html');
        expect(doc.querySelector('p')?.textContent).toBe('Привет');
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

    it('checks content stream with utf-8 encoding', () => {
        const { stream, mockFilter } = createStreamInstance();

        stream.setCharset(DEFAULT_CHARSET);

        mockFilter.send(textEncoderUtf8.encode(testData));

        stream.write(testData);

        const received = textDecoderUtf8.decode(mockFilter.receive());

        expect(received).toBe(testData);
    });

    it('checks content stream with win-1251 encoding', () => {
        const { stream, mockFilter } = createStreamInstance();

        stream.setCharset(WIN_1251);

        mockFilter.send(textEncoderWin1251.encode(testData));

        stream.write(testData);

        const received = textDecoderWin1251.decode(mockFilter.receive());

        expect(received).toBe(testData);
    });

    it('checks content stream with win-1252 encoding', () => {
        const { stream, mockFilter } = createStreamInstance();

        stream.setCharset(WIN_1252);

        mockFilter.send(textEncoderIso8859.encode(testData));

        stream.write(testData);

        const received = textDecoderIso8859.decode(mockFilter.receive());

        expect(received).not.toBeNull();
        expect(received).toBe(testData);
    });

    it('checks parsing charset from data - utf-8', () => {
        const data = 'Тест charset in data <meta charset="UTF-8">';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderUtf8.encode(data));

        stream.write(data);

        const received = textDecoderUtf8.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks parsing charset from data - utf-8 - http-equiv', () => {
        const data = 'Тест charset in data <meta content="text/html; charset=utf-8" http-equiv="content-type"/>';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderUtf8.encode(data));

        stream.write(data);

        const received = textDecoderUtf8.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks parsing charset from data - win-1251', () => {
        const data = 'Тест charset in data <meta charset="windows-1251">';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderWin1251.encode(data));

        stream.write(data);

        const received = textDecoderWin1251.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks parsing charset from data - iso-8859-1', () => {
        const data = 'Charset in data <meta charset="iso-8859-1">';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderIso8859.encode(data));

        stream.write(data);

        const received = textDecoderIso8859.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks parsing charset from data - win-1251', () => {
        const data = 'Тест charset in data <meta http-equiv="content-type" content="text/html; charset=windows-1251">';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderWin1251.encode(data));

        stream.write(data);

        const received = textDecoderWin1251.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks parsing charset from data - no charset in data', () => {
        const data = 'No charset in data';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderIso8859.encode(data));

        stream.write(data);

        const received = textDecoderIso8859.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks parsing charset from data - unsupported charset in data', () => {
        const data = 'unsupported charset in data <meta charset="koi8-r">';

        const { stream, mockFilter } = createStreamInstance();

        mockFilter.send(textEncoderUtf8.encode(data));

        stream.write(data);

        const received = textDecoderUtf8.decode(mockFilter.receive());

        expect(received).toBe(data);
    });

    it('checks content stream with empty content', () => {
        const { stream, mockFilter } = createStreamInstance();

        stream.setCharset(DEFAULT_CHARSET);

        mockFilter.send(textEncoderUtf8.encode(''));
        stream.write(testData);

        const received = textDecoderUtf8.decode(mockFilter.receive());

        expect(received).toBe(testData);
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

        stream.setCharset(DEFAULT_CHARSET);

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

        stream.setCharset(DEFAULT_CHARSET);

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

        stream.setCharset(DEFAULT_CHARSET);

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
        stream.setCharset(DEFAULT_CHARSET);

        const chunk = new Uint8Array([0x41, 0x42]).buffer; // "AB"
        const spyWrite = vi.spyOn(mockFilter, 'write');

        const streamAny = stream as any;
        streamAny.onResponseData({ data: chunk });
        streamAny.onResponseFinish();

        // Should have written the raw chunk, not re-encoded decoded content.
        expect(spyWrite).toHaveBeenCalledWith(chunk);
    });
});
