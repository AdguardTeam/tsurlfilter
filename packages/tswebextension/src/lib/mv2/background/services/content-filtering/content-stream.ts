import { type WebRequest } from 'webextension-polyfill';

import TextEncoding from '@adguard/text-encoding';
import { RequestType } from '@adguard/tsurlfilter';

import { FilteringEventType, type FilteringLogInterface } from '../../../../common/filtering-log';
import { logger } from '../../../../common/utils/logger';
import { type RequestContext } from '../../request';

import {
    DEFAULT_CHARSET,
    LATIN_1,
    parseCharsetFromCss,
    parseCharsetFromHeader,
    parseCharsetFromHtml,
    SUPPORTED_CHARSETS,
    WIN_1252,
} from './charsets';
import { type ContentStringFilterInterface } from './content-string-filter';

/**
 * Maximum total response size (in bytes) for which we perform content
 * filtering. Responses larger than this are passed through unmodified.
 *
 * Buffering arbitrarily large responses leads to excessive memory consumption
 * and GC pressure in the extension process, since the whole response has to
 * be held in memory until the request finishes.
 *
 * This limit also protects against never-ending responses (e.g. Server-Sent
 * Events or other long-lived streaming endpoints): their `onstop` event may
 * never fire, so without the limit we would buffer and decode such streams
 * indefinitely while the page receives no data at all. Once the limit is
 * crossed, all buffered bytes are flushed to the page and the filter
 * disconnects, letting the stream flow directly to the page.
 *
 * The value is aligned with the 10 MB response size limit for `$replace`
 * rules in `ContentStringFilter.applyRules`.
 *
 * Original issue link: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3525.
 */
const MAX_CONTENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Unicode replacement character (U+FFFD) that appears when the decoder
 * encounters bytes that cannot be decoded using the current charset.
 * Its presence indicates that either the charset was incorrectly determined
 * or the original content contains invalid byte sequences for the specified
 * encoding.
 */
const REPLACEMENT_CHAR = '\uFFFD';

/**
 * Content Stream Filter class.
 *
 * Encapsulates response data stream filtering logic
 * https://mail.mozilla.org/pipermail/dev-addons/2017-April/002729.html.
 *
 * Performance note: decoding is done with the platform-native `TextDecoder`,
 * which supports all charsets from {@link SUPPORTED_CHARSETS}. The pure-JS
 * polyfill from `@adguard/text-encoding` decodes responses byte-by-byte and
 * produces an enormous amount of short-lived allocations (it was a source of
 * constant `OUT_OF_NURSERY` minor GCs and high memory usage in Firefox).
 * The polyfill is only used for encoding back to legacy charsets, which the
 * native `TextEncoder` does not support. The latest encoded result is reused
 * for validation and writing when the content has not changed.
 */
export class ContentStream {
    /**
     * Request context.
     *
     * This object is mutated during request processing.
     */
    private context: RequestContext;

    /**
     * Content filter.
     *
     * Modifies content with specified rules.
     */
    private contentStringFilter: ContentStringFilterInterface;

    /**
     * Web request filter.
     */
    private filter: WebRequest.StreamFilter;

    /**
     * Request charset.
     */
    private charset: string | undefined;

    /**
     * Content.
     */
    private content: string;

    /**
     * Decoder instance.
     *
     * Native `TextDecoder` is used for performance reasons, see class JSDoc.
     */
    private decoder: TextDecoder | undefined;

    /**
     * Encoder instance.
     *
     * Native `TextEncoder` for utf-8, polyfill encoder for legacy charsets.
     */
    private encoder: TextEncoder | TextEncoding.TextEncoder | undefined;

    /**
     * Filtering log.
     */
    private readonly filteringLog: FilteringLogInterface;

    /**
     * Buffer for raw response data chunks.
     *
     * Kept until the response finishes so that the original bytes can be
     * written back unmodified if decoding fails or filtering is aborted.
     * Total buffered size is bounded by {@link MAX_CONTENT_SIZE_BYTES}.
     */
    private rawChunks: ArrayBuffer[] = [];

    /**
     * Total size (in bytes) of raw chunks received so far.
     * Used to enforce {@link MAX_CONTENT_SIZE_BYTES} and disconnect early
     * for large responses.
     */
    private totalRawSize = 0;

    /**
     * Contains collection of accepted content types for stream filtering.
     */
    private readonly allowedContentTypes = [
        'text/',
        'application/json',
        'application/xml',
        'application/xhtml+xml',
        'application/javascript',
        'application/x-javascript',
    ];

    /**
     * Content stream constructor.
     *
     * @param context Request context.
     * @param contentStringFilter Content filter.
     * @param streamFilterCreator Stream filter creator.
     * @param filteringLog Filtering log.
     */
    constructor(
        context: RequestContext,
        contentStringFilter: ContentStringFilterInterface,
        streamFilterCreator: (id: string) => WebRequest.StreamFilter,
        filteringLog: FilteringLogInterface,
    ) {
        this.content = '';
        this.context = context;
        this.contentStringFilter = contentStringFilter;

        this.filteringLog = filteringLog;
        this.filter = streamFilterCreator(context.requestId);

        this.onResponseData = this.onResponseData.bind(this);
        this.onResponseFinish = this.onResponseFinish.bind(this);
        this.onResponseError = this.onResponseError.bind(this);
    }

    /**
     * Initializes encoders and filter.
     */
    public init(): void {
        this.initEncoders();
        this.initFilter();
    }

    /**
     * Initializes encoders.
     */
    private initEncoders(): void {
        let set = this.charset ? this.charset : DEFAULT_CHARSET;

        // Redefining it as TextDecoder does not understand the iso- name
        if (set === LATIN_1) {
            set = WIN_1252;
        }

        this.decoder = new TextDecoder(set);
        if (set === DEFAULT_CHARSET) {
            this.encoder = new TextEncoder();
        } else {
            // Only the polyfill supports encoding to legacy charsets.
            // It is slow, so encoded results are reused where possible.
            this.encoder = new TextEncoding.TextEncoder(set, { NONSTANDARD_allowLegacyEncoding: true });
        }
    }

    /**
     * Initializes filter.
     */
    private initFilter(): void {
        this.filter.ondata = this.onResponseData;
        this.filter.onstop = this.onResponseFinish;
        this.filter.onerror = this.onResponseError;
    }

    /**
     * We do not support stream filtering for some content types.
     *
     * @returns True if content type is supported.
     */
    private shouldProcessFiltering(): boolean {
        const { requestType, contentTypeHeader } = this.context;
        if (requestType === RequestType.Other || requestType === RequestType.XmlHttpRequest) {
            return !!contentTypeHeader && this.allowedContentTypes.some((contentType) => {
                return contentTypeHeader.indexOf(contentType) === 0;
            });
        }

        return true;
    }

    /**
     * Checks whether the response may be interpreted as HTML.
     *
     * @returns True for HTML documents or when no content type is known.
     */
    private mayHaveHtmlCharset(): boolean {
        const { requestType, contentTypeHeader } = this.context;
        const isDocument = requestType === RequestType.Document || requestType === RequestType.SubDocument;
        return isDocument && (!contentTypeHeader || /^text\/html(?:\s*;|\s*$)/i.test(contentTypeHeader));
    }

    /**
     * Handler for response data.
     *
     * @param event Stream filter event.
     */
    private onResponseData(event: WebRequest.StreamFilterEventData): void {
        const { data } = event;

        // Always buffer raw chunks: they are needed for a byte-exact fallback
        // when decoding fails, and to flush already received bytes if
        // filtering is aborted mid-stream. Total size is bounded by MAX_CONTENT_SIZE_BYTES.
        this.rawChunks.push(data);
        this.totalRawSize += data.byteLength;

        if (this.totalRawSize > MAX_CONTENT_SIZE_BYTES) {
            logger.debug(`[tsweb.ContentStream.onResponseData]: disconnecting request ${this.context.requestId} because response size exceeded the limit of ${MAX_CONTENT_SIZE_BYTES} bytes`);
            this.flushRawAndDisconnect();
            return;
        }

        if (!this.shouldProcessFiltering()) {
            this.flushRawAndDisconnect();
            return;
        }

        if (!this.charset) {
            try {
                // A parsed HTTP charset takes precedence over in-document declarations.
                let charset = parseCharsetFromHeader(this.context.contentTypeHeader);
                // Avoid buffering long-lived responses whose first chunk already
                // declares an unsupported encoding. Supported declarations are
                // still checked against the complete response on finish.
                if (!charset && this.mayHaveHtmlCharset()) {
                    const bytes = new Uint8Array(data);
                    const hasBom = (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF)
                        || (bytes[0] === 0xFF && bytes[1] === 0xFE)
                        || (bytes[0] === 0xFE && bytes[1] === 0xFF);
                    const detected = hasBom ? null : ContentStream.parseHtmlCharset(data);
                    if (detected && !SUPPORTED_CHARSETS.includes(detected)) {
                        this.flushRawAndDisconnect();
                        return;
                    }
                }
                /**
                 * If this.charset is undefined and requestType is Stylesheet, we try to detect charset from css
                 * directive.
                 */
                if (!charset && this.context.requestType === RequestType.Stylesheet) {
                    charset = ContentStream.parseCssCharset(data);
                }

                if (!charset) {
                    charset = DEFAULT_CHARSET;
                }

                if (charset && SUPPORTED_CHARSETS.includes(charset)) {
                    this.charset = charset;
                    this.initEncoders();
                    this.content += this.decoder!.decode(data, { stream: true });
                } else {
                    // Charset is not supported
                    this.flushRawAndDisconnect();
                }
            } catch (e) {
                logger.warn('[tsweb.ContentStream.onResponseData]: Error during charset detection/initial decode. Disconnecting.', e);
                this.flushRawAndDisconnect();
            }
        } else {
            try {
                this.content += this.decoder!.decode(data, { stream: true });
            } catch (decodingError) {
                logger.warn('[tsweb.ContentStream.onResponseData]: Error decoding subsequent chunk with charset. Disconnecting.', decodingError);
                this.flushRawAndDisconnect();
            }
        }
    }

    /**
     * Handler for response error.
     */
    private onResponseError(): void {
        if (this.filter.error) {
            logger.info('[tsweb.ContentStream.onResponseError]: catched error: ', this.filter.error);
        }
    }

    /**
     * Handler for the end of response data.
     */
    private onResponseFinish(): void {
        if (!this.decoder) {
            this.flushRawAndDisconnect();
            return;
        }

        // For non-200 responses there is no point in applying content
        // filtering.  Flush the original raw bytes to avoid any risk of
        // the decode→re-encode round-trip altering the payload (the
        // polyfill encoder for legacy charsets is non-identical to the
        // server's original encoding).
        const { statusCode } = this.context;

        if (statusCode !== 200) {
            this.flushRawAndDisconnect();
            return;
        }

        // A BOM may make TextDecoder use a charset different from the selected
        // encoder. Do not filter such responses: even an ASCII-only result could
        // otherwise be written in the wrong encoding.
        const firstBytes = new Uint8Array(4);
        let byteCount = 0;
        for (const chunk of this.rawChunks) {
            const bytes = new Uint8Array(chunk);
            const count = Math.min(bytes.length, firstBytes.length - byteCount);
            firstBytes.set(bytes.subarray(0, count), byteCount);
            byteCount += count;
            if (byteCount === firstBytes.length) {
                break;
            }
        }
        const utf8Bom = byteCount >= 3 && firstBytes[0] === 0xEF && firstBytes[1] === 0xBB && firstBytes[2] === 0xBF;
        const utf16Bom = byteCount >= 2 && ((firstBytes[0] === 0xFF && firstBytes[1] === 0xFE)
            || (firstBytes[0] === 0xFE && firstBytes[1] === 0xFF));
        // A headerless HTML charset may be split across data events. Recheck
        // the buffered response before committing the UTF-8 fallback.
        if (!utf8Bom && !utf16Bom && !parseCharsetFromHeader(this.context.contentTypeHeader)
            && this.mayHaveHtmlCharset()) {
            const prefix = new Uint8Array(this.totalRawSize);
            let offset = 0;
            for (const chunk of this.rawChunks) {
                const bytes = new Uint8Array(chunk);
                const count = Math.min(bytes.length, prefix.length - offset);
                prefix.set(bytes.subarray(0, count), offset);
                offset += count;
                if (offset === prefix.length) {
                    break;
                }
            }
            const charset = ContentStream.parseHtmlCharset(prefix);
            if (charset && charset !== this.charset) {
                if (!SUPPORTED_CHARSETS.includes(charset)) {
                    this.flushRawAndDisconnect();
                    return;
                }
                try {
                    this.charset = charset;
                    this.initEncoders();
                    this.content = '';
                    for (const chunk of this.rawChunks) {
                        this.content += this.decoder!.decode(chunk, { stream: true });
                    }
                } catch (error) {
                    logger.warn('[tsweb.ContentStream.onResponseFinish]: Error decoding buffered content with detected charset. Disconnecting.', error);
                    this.flushRawAndDisconnect();
                    return;
                }
            }
        }

        this.content += this.decoder!.decode(); // finish stream

        // A replacement character signals invalid data for the chosen charset.
        if (this.content.includes(REPLACEMENT_CHAR)) {
            logger.debug(`[tsweb.ContentStream.onResponseFinish]: writing raw chunks for request ${this.context.requestId}`);
            for (const chunk of this.rawChunks) {
                this.filter.write(chunk);
            }
            this.filter.close();
            this.cleanup();
            return;
        }

        if (utf16Bom || (utf8Bom && this.charset !== DEFAULT_CHARSET)) {
            logger.warn(`[tsweb.ContentStream.onResponseFinish]: skipping request ${this.context.requestId} due to a conflicting byte order mark`);
            this.flushRawAndDisconnect();
            return;
        }

        this.filteringLog.publishEvent({
            type: FilteringEventType.ContentFilteringStart,
            data: {
                requestId: this.context.requestId,
            },
        });

        // Reuse a successful validation when the same result is checked again
        // or written, including after an intervening failed encoding attempt.
        let lastEncodedContent: string | undefined;
        let lastEncodedBytes: Uint8Array | undefined;
        const encodeContent = (value: string): Uint8Array => {
            if (lastEncodedBytes && value === lastEncodedContent) {
                return lastEncodedBytes;
            }
            const bytes = this.encoder!.encode(value);
            lastEncodedContent = value;
            lastEncodedBytes = bytes;
            return bytes;
        };
        const canEncode = this.charset && this.charset !== DEFAULT_CHARSET
            ? (value: string): boolean => {
                try {
                    encodeContent(value);
                    return true;
                } catch {
                    return false;
                }
            }
            : undefined;
        const filteredContent = this.contentStringFilter.applyRules(this.content, canEncode);

        if (filteredContent === this.content) {
            // Preserve the original bytes when nothing was applied, including
            // when unsafe HTML or replacement output was rejected.
            for (const chunk of this.rawChunks) {
                this.filter.write(chunk);
            }
        } else {
            let encoded: Uint8Array;
            try {
                encoded = encodeContent(filteredContent);
            } catch (error) {
                // Never leave a response empty when an encoder rejects transformed content.
                logger.warn(`[tsweb.ContentStream.onResponseFinish]: writing original response for request ${this.context.requestId} because encoding failed`, error);
                this.flushRawAndDisconnect();
                this.publishFilteringFinish();
                return;
            }
            // TextDecoder strips the UTF-8 BOM. Retain it when filtering so a
            // browser does not switch to a conflicting in-document charset.
            if (utf8Bom) {
                this.filter.write(firstBytes.slice(0, 3));
            }
            this.filter.write(encoded);
        }
        this.filter.close();
        this.cleanup();
        this.publishFilteringFinish();
    }

    /**
     * Publishes the end of a started filtering operation.
     */
    private publishFilteringFinish(): void {
        this.filteringLog.publishEvent({
            type: FilteringEventType.ContentFilteringFinish,
            data: {
                requestId: this.context.requestId,
            },
        });
    }

    /**
     * Flushes all buffered raw chunks to the stream and disconnects the
     * filter, so the page receives its content unmodified and all further
     * data bypasses the extension entirely.
     */
    private flushRawAndDisconnect(): void {
        for (const chunk of this.rawChunks) {
            this.filter.write(chunk);
        }
        this.filter.disconnect();
        this.cleanup();
    }

    /**
     * Releases all buffered data.
     */
    private cleanup(): void {
        this.rawChunks = [];
        this.content = '';
        this.totalRawSize = 0;
    }

    /**
     * Parses charset from html.
     * Single-byte decoding preserves byte offsets for the 1024-byte meta charset
     * limit; page content is decoded separately.
     *
     * @param data Data to parse.
     *
     * @returns Parsed charset or null.
     */
    private static parseHtmlCharset(data: BufferSource): string | null {
        const decoded = new TextDecoder('iso-8859-1').decode(data);
        return parseCharsetFromHtml(decoded, 1024);
    }

    /**
     * Parses charset from css.
     *
     * @param data Data to parse.
     *
     * @returns Parsed charset or null.
     */
    private static parseCssCharset(data: BufferSource): string | null {
        const decoded = new TextDecoder('utf-8').decode(data).toLowerCase();
        return parseCharsetFromCss(decoded);
    }
}
