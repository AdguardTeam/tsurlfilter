import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { HTTPMethod, RequestType } from '@adguard/tsurlfilter';

import { defaultFilteringLog } from '../../../../../../src/lib/common/filtering-log';
import { ContentType } from '../../../../../../src/lib/common/request-type';
import { RequestContextState } from '../../../../../../src/lib/mv2/background/request/request-context-storage';
import {
    ContentStringFilter,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/content-string-filter';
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

    it('preserves character references for legacy-charset responses', () => {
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

        const modified = contentStringFilter.applyRules(legacyContent, true);

        expect(modified).toBe('<!DOCTYPE html>\r\n<html><head><meta charset="windows-1251"></head>'
            + '<body>&#8288; &#128293; &#128522; &larr; &rarr; &#128293 &copy</body></html>');
    });

    it('matches decoded references while preserving their source form for legacy responses', () => {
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

        const modified = contentStringFilter.applyRules(legacyContent, true);

        expect(modified).toBe('<html><head></head><body><p>&amp;copy;</p></body></html>');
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
