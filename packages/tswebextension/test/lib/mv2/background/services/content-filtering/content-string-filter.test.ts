import {
    afterEach,
    describe,
    expect,
    it,
    type MockInstance,
    vi,
} from 'vitest';

import { HTTPMethod, RequestType } from '@adguard/tsurlfilter';

import { defaultFilteringLog, FilteringEventType, FilteringLog } from '../../../../../../src/lib/common/filtering-log';
import { ContentType } from '../../../../../../src/lib/common/request-type';
import { RequestContextState } from '../../../../../../src/lib/mv2/background/request/request-context-storage';
import {
    ContentStringFilter,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/content-string-filter';
import { mockEngineApi } from '../../../../../helpers/mocks';
import { createCosmeticRule, createNetworkRule } from '../../../../../helpers/rule-creator';

import { mockNoscriptText } from './noscript-fragment-mock';

vi.mock('../../../../../../src/lib/common/utils/logger');
vi.unmock('nanoid/non-secure');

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

    afterEach(() => {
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

    describe('HTML filtering and deletion events', () => {
        const input = '<body><div class="ad">target</div><noscript><p>Fallback</p></noscript></body>';
        const ad = createCosmeticRule('$$div[class="ad"]', 1, 1);
        const replace = createNetworkRule('||example.org^$replace=/target/replaced/', 1, 3);

        const createFilter = (
            contentTypeHeader?: string,
            htmlRules = [ad],
            replaceRules: typeof replace[] = [],
        ): { filter: ContentStringFilter; publishEvent: MockInstance<FilteringLog['publishEvent']> } => {
            const log = new FilteringLog();
            const publishEvent = vi.spyOn(log, 'publishEvent');
            const filter = new ContentStringFilter(
                { ...context, contentTypeHeader },
                htmlRules,
                replaceRules,
                log,
                mockEngineApi,
            );
            return { filter, publishEvent };
        };

        it('runs replace rules without HTML rules', () => {
            const { filter, publishEvent } = createFilter('text/html', [], [replace]);
            expect(filter.applyRules(input)).toBe(input.replace('target', 'replaced'));
            expect(publishEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
                type: FilteringEventType.ReplaceRuleApply,
            }));
        });

        it('preserves HTML filtering without a noscript hint', () => {
            const { filter, publishEvent } = createFilter('text/html; charset=utf-8');
            expect(filter.applyRules('<div class="ad">target</div><p>Text</p>'))
                .toBe('<html><head></head><body><p>Text</p></body></html>');
            expect(publishEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
                data: expect.objectContaining({ element: 'target', contentRule: true, ruleIndex: 1 }),
            }));
        });

        it('skips noscript HTML filtering for XHTML and still applies replace rules', () => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter('application/xhtml+xml; charset=utf-8', [ad], [replace]);
            expect(filter.applyRules(input)).toBe(input.replace('target', 'replaced'));
            expect(publishEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
                type: FilteringEventType.ReplaceRuleApply,
            }));
        });

        it('applies HTML rules to XHTML without a noscript hint', () => {
            const { filter, publishEvent } = createFilter('application/xhtml+xml');
            expect(filter.applyRules('<div class="ad">target</div>')).toBe('<html><head></head><body></body></html>');
            expect(publishEvent).toHaveBeenCalledOnce();
        });

        it.each(['<!-- <noscript> -->', '<script><![CDATA["<noscript>"]]></script>'])(
            'filters XHTML with a literal noscript hint in %s',
            (literal) => {
                const { filter, publishEvent } = createFilter('application/xhtml+xml');
                const html = `<html xmlns="http://www.w3.org/1999/xhtml"><head>${literal}</head>`
                    + '<body><div class="ad">target</div></body></html>';
                expect(filter.applyRules(html)).toBe(html.replace('<div class="ad">target</div>', ''));
                expect(publishEvent).toHaveBeenCalledOnce();
            },
        );

        it('applies HTML rules with no content type', () => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter();
            expect(filter.applyRules(input)).toBe('<html><head></head><body><noscript><p>Fallback</p></noscript>'
                + '</body></html>');
            expect(publishEvent).toHaveBeenCalledOnce();
        });

        it('keeps the input when noscript text parsing is unsupported', async () => {
            // Load a fresh parser so the unsupported mode cannot affect other cases.
            vi.resetModules();
            const { ContentStringFilter: Filter } = await import(
                '../../../../../../src/lib/mv2/background/services/content-filtering/content-string-filter'
            );
            const log = new FilteringLog();
            const publishEvent = vi.spyOn(log, 'publishEvent');
            const filter = new Filter(context, [ad], null, log, mockEngineApi);
            mockNoscriptText().mockImplementationOnce(() => {});
            const mixedCase = input.replace('<noscript>', '<NoScript>');
            expect(filter.applyRules(mixedCase)).toBe(mixedCase);
            expect(filter.applyRules(input)).toBe(input);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it.each(['&amp;#x2764;', '&#x2764; &amp;#x2764;'])('preserves %s in text and attributes', (value) => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter('text/html');
            const kept = `<p title="${value}">${value}</p><noscript>${value}</noscript>`;
            const html = `<html><head></head><body><div class="ad">target</div>${kept}</body></html>`;
            expect(filter.applyRules(html)).toBe(html.replace('<div class="ad">target</div>', ''));
            expect(publishEvent).toHaveBeenCalledOnce();
        });

        it('keeps protected references visible to attribute selectors and the filtering log', () => {
            mockNoscriptText();
            const rule = createCosmeticRule('$$div[title="&#x2764;"]');
            const { filter, publishEvent } = createFilter('text/html', [rule]);
            const html = '<body><div title="&#x2764;">&#x2764;</div><noscript>fallback</noscript></body>';
            expect(filter.applyRules(html))
                .toBe('<html><head></head><body><noscript>fallback</noscript></body></html>');
            expect(publishEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
                data: expect.objectContaining({ element: '&amp;#x2764;' }),
            }));
        });

        it.each(['', '&#x2764;'])('rejects a serializer rewrite of literal entity text next to "%s"', (neighbor) => {
            mockNoscriptText();
            const serialize = Object.getOwnPropertyDescriptor(Element.prototype, 'outerHTML')!.get!;
            vi.spyOn(Element.prototype, 'outerHTML', 'get').mockImplementation(function rewrite(this: Element) {
                return serialize.call(this).replace('&amp;#x2764;', '&#x2764;');
            });
            const { filter, publishEvent } = createFilter('text/html');
            const html = input.replace('<body>', `<body><p>&amp;#x2764;${neighbor}</p>`);
            expect(filter.applyRules(html)).toBe(html);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it('preserves comments outside the root without a doctype', () => {
            mockNoscriptText();
            const html = `<!--&#x2764;--><html><head></head>${input}</html><!--&amp;#x2764;-->`;
            const { filter, publishEvent } = createFilter();
            expect(filter.applyRules(html)).toBe(html.replace('<div class="ad">target</div>', ''));
            expect(publishEvent).toHaveBeenCalledOnce();
        });

        it('removes the body even though the browser will recreate an empty one', () => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter('text/html', [createCosmeticRule('$$body')]);
            expect(filter.applyRules(`<!DOCTYPE html>${input}`)).toBe('<!DOCTYPE html>\r\n<html><head></head></html>');
            expect(publishEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
                type: FilteringEventType.ApplyCosmeticRule,
            }));
        });

        it('preserves only document siblings when removing the root', () => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter('text/html', [createCosmeticRule('$$:contains(target)')]);
            expect(filter.applyRules(input)).toBe('');
            expect(filter.applyRules(`<!--before--><!DOCTYPE html>${input}</html><!--after-->`))
                .toBe('<!--before--><!DOCTYPE html>\r\n<!--after-->');
            expect(publishEvent).toHaveBeenCalledTimes(2);
        });

        it('keeps fallback attributes off the document element', () => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter('text/html');
            const html = input.replace('<p>Fallback</p>', '<html data-bogus="1">');
            expect(filter.applyRules(html)).toBe('<html><head></head><body>'
                + '<noscript><html data-bogus="1"></noscript></body></html>');
            expect(publishEvent).toHaveBeenCalledOnce();
        });

        it('keeps the input if a later html tag could contribute page attributes', () => {
            mockNoscriptText();
            const { filter, publishEvent } = createFilter('text/html');
            const html = input.replace('<p>Fallback</p>', '<html data-bogus="1">')
                .replace('</noscript>', '</noscript><html lang="en">');
            expect(filter.applyRules(html)).toBe(html);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it('does not ignore attributes on a recreated body', () => {
            mockNoscriptText();
            const serialize = Object.getOwnPropertyDescriptor(Element.prototype, 'outerHTML')!.get!;
            vi.spyOn(Element.prototype, 'outerHTML', 'get').mockImplementation(function rewrite(this: Element) {
                return serialize.call(this).replace('</html>', '<body class="changed"></body></html>');
            });
            const { filter, publishEvent } = createFilter('text/html', [createCosmeticRule('$$body')]);
            expect(filter.applyRules(input)).toBe(input);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it('keeps the input when marker restoration is ambiguous', () => {
            mockNoscriptText();
            const html = input.replace('<body>', '<body id="main">');
            const serialize = Object.getOwnPropertyDescriptor(Element.prototype, 'outerHTML')!.get!;
            // A duplicate attribute disappears during parsing, so tree equality alone
            // would accept the result even if the same marker were restored twice.
            let duplicate = false;
            vi.spyOn(Element.prototype, 'outerHTML', 'get').mockImplementation(function serializeBody(this: Element) {
                const value = duplicate ? this.querySelector('noscript')!.textContent : 'ignored';
                return serialize.call(this).replace('id="main"', () => `id="main" id="${value}"`);
            });
            const { filter, publishEvent } = createFilter();
            expect(filter.applyRules(html)).not.toContain('target');
            expect(publishEvent).toHaveBeenCalledOnce();

            duplicate = true;
            publishEvent.mockClear();
            expect(filter.applyRules(html)).toBe(html);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it('returns the original string without events on a native parse exception or no match', () => {
            const setter = mockNoscriptText();
            const { filter, publishEvent } = createFilter();
            const untouched = '<noscript>unchanged</noscript>';
            expect(filter.applyRules(untouched)).toBe(untouched);
            setter.mockImplementationOnce(() => {
                throw new Error('Native fragment parsing failed');
            });
            expect(filter.applyRules(input)).toBe(input);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it('publishes accepted deletions in rule order before replace events', () => {
            mockNoscriptText();
            const html = '<div class="ad">first</div><h1>Title</h1><div class="ad">second</div>'
                + '<noscript>target</noscript>';
            const { filter, publishEvent } = createFilter('text/html', [
                ad, ad, createCosmeticRule('$$h1', 2, 2),
            ], [replace]);
            const result = filter.applyRules(html);
            expect(result).toBe('<html><head></head><body><noscript>replaced</noscript></body></html>');
            const events = publishEvent.mock.calls.map(([event]) => event);
            expect(events.map((event) => event.type)).toEqual([
                FilteringEventType.ApplyCosmeticRule,
                FilteringEventType.ApplyCosmeticRule,
                FilteringEventType.ApplyCosmeticRule,
                FilteringEventType.ReplaceRuleApply,
            ]);
            const deletions = events.filter((event) => event.type === FilteringEventType.ApplyCosmeticRule);
            expect(deletions.map((event) => event.data.filterId)).toEqual([1, 1, 2]);
            expect(deletions.map((event) => event.data.ruleIndex)).toEqual([1, 1, 2]);
            expect(deletions.map((event) => event.data.element)).toEqual(['first', 'second', 'Title']);
            expect(new Set(deletions.map((event) => event.data.eventId)).size).toBe(3);
            expect(filter.applyRules(html)).toBe(result);
            expect(publishEvent).toHaveBeenCalledTimes(8);
        });
    });
});
