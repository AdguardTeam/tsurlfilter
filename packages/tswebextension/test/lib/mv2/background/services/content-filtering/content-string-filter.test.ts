import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { TextEncoder as LegacyTextEncoder } from '@adguard/text-encoding';
import { HTTPMethod, RequestType } from '@adguard/tsurlfilter';

import { defaultFilteringLog, FilteringEventType } from '../../../../../../src/lib/common/filtering-log';
import { ContentType } from '../../../../../../src/lib/common/request-type';
import { logger } from '../../../../../../src/lib/common/utils/logger';
import { RequestContextState } from '../../../../../../src/lib/mv2/background/request/request-context-storage';
import {
    ContentStringFilter,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/content-string-filter';
import { documentParser } from '../../../../../../src/lib/mv2/background/services/content-filtering/doc-parser';
import { mockEngineApi } from '../../../../../helpers/mocks';
import { createCosmeticRule, createNetworkRule } from '../../../../../helpers/rule-creator';

vi.mock('../../../../../../src/lib/common/utils/logger');

describe('Content string filter', () => {
    const context = {
        eventId: '1',
        state: RequestContextState.HeadersReceived,
        requestId: '1',
        requestUrl: 'https://example.org',
        referrerUrl: 'https://example.org',
        tabId: 0,
        frameId: 0,
        timestamp: 1643639355148,
        requestType: RequestType.Document,
        method: HTTPMethod.GET,
        status: 200,
        requestFrameId: 0,
        contentType: ContentType.Document,
        thirdParty: false,
    };

    const content = '<html><head></head><body><h1>test</h1><span>test</span></body></html>';
    const encoder = new LegacyTextEncoder('windows-1251', { NONSTANDARD_allowLegacyEncoding: true });
    const canEncode = (value: string): boolean => {
        try {
            encoder.encode(value);
            return true;
        } catch {
            return false;
        }
    };

    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('applies html rules to content', () => {
        const htmlRules = [
            createCosmeticRule('$$h1', 1),
            createCosmeticRule('example.org$$span', 1),
        ];

        const contentStringFilter = new ContentStringFilter(
            context,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(content);

        expect(modified).toBe('<html><head></head><body></body></html>');
    });

    it('applies html rules to content', () => {
        const htmlRules = [createCosmeticRule('$$:contains(test)', 1)];

        const contentStringFilter = new ContentStringFilter(
            context,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(content);

        expect(modified).toBe('');
    });

    it('does not throw when a rule removes the document before subsequent rules', () => {
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$html', 1), createCosmeticRule('$$body > div', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        expect(filter.applyRules('<html><body><div>test</div></body></html>', canEncode)).toBe('');
    });

    it('preserves decoded character values for legacy-charset responses', () => {
        const legacyContent = '<!doctype html><html><head><meta charset="windows-1251"></head>'
            + '<body>&#8288; &#128293; &#128522; &larr; &rarr; &#128293 &copy'
            + '<script>window.getPropertyPriority=requestAnimationFrame;</script></body></html>';
        const htmlRules = [
            createCosmeticRule('$$script:contains(/\\.getPropertyPriority.*=requestAnimationFrame/)', 1),
        ];

        const contentStringFilter = new ContentStringFilter(
            context,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(legacyContent, canEncode);

        const parse = (value: string): Document => new DOMParser().parseFromString(value, 'text/html');
        expect(parse(modified).body.textContent).toBe(parse(legacyContent).body.textContent
            ?.replace('window.getPropertyPriority=requestAnimationFrame;', ''));
        expect(canEncode(modified)).toBe(true);
    });

    it('matches decoded references and raw text for legacy responses', () => {
        const legacyContent = '<html><body><p class="one&#32;two">class match</p>'
            + '<p>&copy;</p><p>&amp;copy;</p><script>const source = "&lt;";</script></body></html>';
        const htmlRules = [
            createCosmeticRule('$$.two', 1),
            createCosmeticRule('$$p:contains(©)', 1),
            createCosmeticRule('$$script:contains(/&lt;/)', 1),
        ];
        const contentStringFilter = new ContentStringFilter(
            context,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(legacyContent, canEncode);

        expect(modified).toBe('<html><head></head><body><p>&amp;copy;</p></body></html>');
    });

    it('removes nested and same-tag matches from one parsed document', () => {
        const publish = vi.spyOn(defaultFilteringLog, 'publishEvent');
        const input = '<html><head>&#32;<title>t</title></head><body>'
            + '<div class="ad"><div class="ad">nested</div></div><div class="ad">two</div><p>after</p></body></html>';
        const rules = [createCosmeticRule('$$div.ad', 1)];
        const filter = new ContentStringFilter(context, rules, null, defaultFilteringLog, mockEngineApi);
        const parseSpy = vi.spyOn(documentParser, 'parse');
        const output = filter.applyRules(input, canEncode);
        const doc = new DOMParser().parseFromString(output, 'text/html');
        expect(parseSpy).toHaveBeenCalledTimes(1);
        expect(doc.head.querySelector('title')?.textContent).toBe('t');
        expect(doc.querySelectorAll('.ad')).toHaveLength(0);
        expect(doc.body.querySelector('p')?.textContent).toBe('after');
        expect(publish.mock.calls.filter(([event]) => event.type === FilteringEventType.ApplyCosmeticRule))
            .toHaveLength(2);
    });

    it('preserves carriage returns decoded from character references', () => {
        const input = '<div class="ad"></div><p title="a&#13;b">a&#13;b</p>';
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const result = filter.applyRules(input, canEncode);
        const parsed = new DOMParser().parseFromString(result, 'text/html');
        expect(parsed.querySelector('.ad')).toBeNull();
        expect(parsed.querySelector('p')?.textContent).toBe('a\rb');
        expect(parsed.querySelector('p')?.title).toBe('a\rb');
    });

    it('preserves legacy references inside nested template contents', () => {
        const input = '<div class="ad"></div><template><p>é &#128293; &#13;</p>'
            + '<template><span title="é">é</span></template></template>';
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const result = filter.applyRules(input, canEncode);
        const doc = new DOMParser().parseFromString(result, 'text/html');
        const template = doc.querySelector('template')!;
        expect(doc.querySelector('.ad')).toBeNull();
        expect(template.content.querySelector('p')?.textContent).toBe('é 🔥 \r');
        const nested = template.content.querySelector('template')!;
        expect(nested.content.querySelector('span')?.title).toBe('é');
        expect(nested.content.querySelector('span')?.textContent).toBe('é');
        expect(canEncode(result)).toBe(true);
    });

    it.each([
        ['direct text', '&#233; &#128293; &amp;'],
        ['nested element', '<p title="&#233; &#128293;">&#233; &#128293; &amp;</p>'],
    ])('preserves legacy character references in noscript %s', (_name, body) => {
        const input = `<div class="ad">ad</div><noscript>${body}</noscript><p>after</p>`;
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            null,
            defaultFilteringLog,
            mockEngineApi,
        );
        const result = filter.applyRules(input, canEncode);
        const doc = new DOMParser().parseFromString(result, 'text/html');
        expect(doc.querySelector('.ad')).toBeNull();
        expect(doc.querySelector('noscript')?.textContent).toBe('é 🔥 &');
        if (body.startsWith('<p')) {
            expect(doc.querySelector('noscript p')?.getAttribute('title')).toBe('é 🔥');
        }
        expect(doc.body.lastElementChild?.textContent).toBe('after');
        expect(canEncode(result)).toBe(true);
    });

    it('round-trips legacy references in text and attributes', () => {
        const input = '<html><body><div class="ad"></div>'
            + '<p title="&eacutex &ampcopy &#128293;">&eacutex &szligx &ampcopy &copyx &notin &#128293 &amp;copy;</p>'
            + '<textarea>&eacute; &#128293;</textarea></body></html>';
        const rules = [createCosmeticRule('$$.ad', 1)];
        const filter = new ContentStringFilter(context, rules, null, defaultFilteringLog, mockEngineApi);
        const original = new DOMParser().parseFromString(input, 'text/html');
        const result = filter.applyRules(input, canEncode);
        const parsed = new DOMParser().parseFromString(result, 'text/html');
        expect(canEncode(result)).toBe(true);
        expect(parsed.querySelector('.ad')).toBeNull();
        expect(parsed.querySelector('p')?.textContent).toBe(original.querySelector('p')?.textContent);
        expect(parsed.querySelector('p')?.title).toBe(original.querySelector('p')?.title);
        expect(parsed.querySelector('textarea')?.value).toBe(original.querySelector('textarea')?.value);
    });

    it('does not alter representable raw text or comments while escaping normal text', () => {
        const input = '<div class="ad">ad</div><p>&#128293;</p>'
            + '<script>const s = "&amp; Привет";</script><style>/* &amp; Привет */</style><!-- &amp; Привет -->';
        const rules = [createCosmeticRule('$$.ad', 1)];
        const filter = new ContentStringFilter(context, rules, null, defaultFilteringLog, mockEngineApi);
        const original = new DOMParser().parseFromString(input, 'text/html');
        const result = filter.applyRules(input, canEncode);
        const parsed = new DOMParser().parseFromString(result, 'text/html');
        expect(canEncode(result)).toBe(true);
        expect(parsed.querySelector('.ad')).toBeNull();
        expect(parsed.querySelector('p')?.textContent).toBe('🔥');
        expect(parsed.querySelector('script')?.textContent).toBe(original.querySelector('script')?.textContent);
        expect(parsed.querySelector('style')?.textContent).toBe(original.querySelector('style')?.textContent);
        expect(result).toContain('<!-- &amp; Привет -->');
    });

    it('does not parse twice or serialize when no selector matches', () => {
        const input = '<p>&eacutex</p>';
        const rules = [createCosmeticRule('$$.ad', 1)];
        const filter = new ContentStringFilter(context, rules, null, defaultFilteringLog, mockEngineApi);
        const parseSpy = vi.spyOn(documentParser, 'parse');
        expect(filter.applyRules(input, canEncode)).toBe(input);
        expect(parseSpy).toHaveBeenCalledTimes(1);
    });

    it.each(['<script>é &amp;</script>', '<style>é &amp;</style>', '<!--é-->'])(
        'skips unsafe HTML serialization but still applies safe replacement: %s',
        (block) => {
            const input = `<div class="ad">ad</div>${block}<p>foo</p>`;
            const publish = vi.spyOn(defaultFilteringLog, 'publishEvent');
            const filter = new ContentStringFilter(
                context,
                [createCosmeticRule('$$.ad', 1)],
                [createNetworkRule('||example.org^$replace=/é/e/', 1)],
                defaultFilteringLog,
                mockEngineApi,
            );
            expect(filter.applyRules(input, canEncode)).toBe(input.replace('é', 'e'));
            expect(publish.mock.calls.map(([event]) => event.type)).toEqual([FilteringEventType.ReplaceRuleApply]);
            expect(logger.warn).toHaveBeenCalled();
        },
    );

    it('does not report or apply an unencodable replacement', () => {
        const publish = vi.spyOn(defaultFilteringLog, 'publishEvent');
        const filter = new ContentStringFilter(
            context,
            null,
            [createNetworkRule('||example.org^$replace=/foo/é/', 1)],
            defaultFilteringLog,
            mockEngineApi,
        );
        expect(filter.applyRules('foo', canEncode)).toBe('foo');
        expect(publish).not.toHaveBeenCalled();
    });

    it('applies replacement rules to serialized HTML with encodable character references', () => {
        const input = '<div class="ad">ad</div><p>&#128293;</p>';
        const filter = new ContentStringFilter(
            context,
            [createCosmeticRule('$$.ad', 1)],
            [createNetworkRule('||example.org^$replace=/🔥/replaced/', 1)],
            defaultFilteringLog,
            mockEngineApi,
        );
        const result = filter.applyRules(input, canEncode);
        const doc = new DOMParser().parseFromString(result, 'text/html');
        expect(doc.querySelector('.ad')).toBeNull();
        expect(result).toContain('&#128293;');
        expect(result).not.toContain('replaced');
        expect(doc.querySelector('p')?.textContent).toBe('🔥');
    });

    it('applies replace rules to content', () => {
        const replaceRules = [
            createNetworkRule('||example.org^$replace=/test/a/', 1),
            createNetworkRule('||example.org^$replace=/test/b/', 1),
        ];

        const contentStringFilter = new ContentStringFilter(
            context,
            null,
            replaceRules,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(content);

        expect(modified).toBe('<html><head></head><body><h1>a</h1><span>a</span></body></html>');
    });

    it('does not apply html rules to non-html content types', () => {
        const jsContext = {
            ...context,
            contentTypeHeader: 'application/javascript',
        };

        const jsContent = 'var banner = "test";';

        const htmlRules = [
            createCosmeticRule('$$script[tag-content="banner"]', 1),
        ];

        const contentStringFilter = new ContentStringFilter(
            jsContext,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(jsContent);

        expect(modified).toBe(jsContent);
    });

    it('applies html rules when content type is text/html', () => {
        const htmlContext = {
            ...context,
            contentTypeHeader: 'text/html; charset=utf-8',
        };

        const htmlRules = [
            createCosmeticRule('$$h1', 1),
        ];

        const contentStringFilter = new ContentStringFilter(
            htmlContext,
            htmlRules,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(content);

        expect(modified).toBe('<html><head></head><body><span>test</span></body></html>');
    });

    it('returns original content, if rules does not exist', () => {
        const contentStringFilter = new ContentStringFilter(
            context,
            null,
            null,
            defaultFilteringLog,
            mockEngineApi,
        );

        const modified = contentStringFilter.applyRules(content);

        expect(modified).toBe(content);
    });
});
