import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { RawRuleConverter } from '@adguard/agtree';
import { TextEncoder as LegacyTextEncoder } from '@adguard/text-encoding';
import { HTTPMethod, RequestType } from '@adguard/tsurlfilter';

import { type ApplyCosmeticRuleEvent, FilteringEventType, FilteringLog } from '../../src/lib/common/filtering-log';
import { ContentType } from '../../src/lib/common/request-type';
import { type RequestContext, RequestContextState } from '../../src/lib/mv2/background/request/request-context-storage';
import {
    DEFAULT_CHARSET,
    parseCharsetFromHtml,
    WIN_1251,
    WIN_1252,
} from '../../src/lib/mv2/background/services/content-filtering/charsets';
import { ContentStream } from '../../src/lib/mv2/background/services/content-filtering/content-stream';
import { ContentStringFilter } from '../../src/lib/mv2/background/services/content-filtering/content-string-filter';
import { createCosmeticRule } from '../helpers/rule-creator';
import { MockStreamFilter } from '../lib/mv2/background/services/content-filtering/mock-stream-filter';

import fixtures from './fixtures/content-filtering-noscript.json';

// The test page has no extension runtime for the URL utility's polyfill.
vi.mock('webextension-polyfill', () => ({ default: {} }));

const UNCHANGED_FIXTURES = new Set(['scriptNoMatch', 'scriptInNS']);
const EXPECTED_IMAGE_COUNTS: Record<string, number> = { jira: 0, responsive: 1 };
const openFrames: HTMLIFrameElement[] = [];

afterEach(() => {
    openFrames.splice(0).forEach((frame) => {
        frame.remove();
        URL.revokeObjectURL(frame.src);
    });
});

const createContext = (contentTypeHeader: string): RequestContext => ({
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
    contentType: ContentType.Document,
    statusCode: 200,
    requestFrameId: 0,
    thirdParty: false,
    contentTypeHeader,
});

const createFilter = (context: RequestContext, ruleTexts: string[]): {
    filter: ContentStringFilter;
    log: FilteringLog;
    events: ApplyCosmeticRuleEvent[];
} => {
    const log = new FilteringLog();
    const events: ApplyCosmeticRuleEvent[] = [];
    log.addEventListener(FilteringEventType.ApplyCosmeticRule, (event) => {
        events.push(event);
    });
    const filter = new ContentStringFilter(
        context,
        ruleTexts.map((text, index) => createCosmeticRule(text, 1, index)),
        null,
        log,
        {
            retrieveRuleText: (_, index): string => ruleTexts[index],
            retrieveOriginalRuleText: (): null => null,
        },
    );
    return { filter, log, events };
};

const applyRules = (
    html: string,
    ruleTexts: string[],
): { result: string; events: ApplyCosmeticRuleEvent[] } => {
    const { filter, events } = createFilter(createContext('text/html; charset=utf-8'), ruleTexts);
    return { result: filter.applyRules(html), events };
};

// A Blob navigation uses Firefox's normal document parser with scripting enabled.
const loadHtml = async (html: BlobPart, charset: string | null = DEFAULT_CHARSET): Promise<Document> => {
    const frame = document.createElement('iframe');
    openFrames.push(frame);
    const loaded = new Promise<void>((resolve) => {
        frame.addEventListener('load', () => resolve(), { once: true });
    });
    const type = charset ? `text/html;charset=${charset}` : 'text/html';
    frame.src = URL.createObjectURL(new Blob([html], { type }));
    document.body.append(frame);
    await loaded;
    expect(frame.contentDocument?.URL).toBe(frame.src);
    return frame.contentDocument!;
};

const getNoscriptTexts = (doc: Document): string[] => Array.from(doc.querySelectorAll('noscript'))
    .map((element) => element.textContent ?? '');

const expectSameTree = (actual: Document | DocumentFragment, control: Document | DocumentFragment): void => {
    actual.normalize();
    control.normalize();
    expect(actual.isEqualNode(control)).toBe(true);
    const templates = actual.querySelectorAll('template');
    control.querySelectorAll('template').forEach((template, index) => {
        expectSameTree(templates[index].content, template.content);
    });
};

describe('HTML charset detection in Firefox with scripting enabled', () => {
    const meta = '<meta charset=windows-1251>';
    const late = ' '.repeat(1100) + meta;

    it.each([
        ['whitespace in head', `<head>${late}`, WIN_1251],
        ['text in head', `<head>text${late}`, null],
        ['closed head', `<head></head>${late}`, null],
        ['body', `<body>${late}`, null],
        ['body element', `<div>${late}`, null],
        ['template', `<template>${late}`, null],
        ['head noscript', `<head><noscript>${meta}</noscript></head>`, null],
        ['body noscript', `<body><noscript>${meta}</noscript></body>`, null],
        ['comment', `<!-- comment --!>${meta}`, WIN_1251],
        ['legacy label', `<meta charset=x-user-defined>${meta}`, WIN_1252],
    ])('matches the browser for %s', async (_label, html, expected) => {
        const doc = await loadHtml(html, null);
        expect(parseCharsetFromHtml(html, 1024)).toBe(expected);
        if (expected) {
            expect(doc.characterSet).toBe(expected);
        } else {
            expect(doc.characterSet).not.toBe(WIN_1251);
        }
    });
});

describe('HTML filtering with noscript content in Firefox', () => {
    it.each(fixtures.map((fixture) => [fixture.name, fixture] as const))(
        'filters %s without changing the remaining page',
        async (name, fixture) => {
            const { result, events } = applyRules(fixture.html, [`$$${fixture.selector}`]);
            const control = await loadHtml(fixture.html);
            const filtered = await loadHtml(result);
            const targets = fixture.selector.startsWith('script:')
                ? Array.from(control.scripts).filter((script) => script.textContent?.includes('promo_code_42'))
                : Array.from(control.querySelectorAll('div[class="ad"]'));

            if (UNCHANGED_FIXTURES.has(name)) {
                expect(result).toBe(fixture.html);
                expect(events).toHaveLength(0);
                expect(targets).toHaveLength(0);
            } else {
                expect(targets).toHaveLength(name === 'cards' ? 2 : 1);
                expect(events).toHaveLength(targets.length);
                targets.forEach((element) => element.remove());
            }

            expect(filtered.compatMode).toBe(control.compatMode);
            expect(getNoscriptTexts(filtered)).toEqual(getNoscriptTexts(control));
            expectSameTree(filtered, control);
            if (name in EXPECTED_IMAGE_COUNTS) {
                expect(filtered.images).toHaveLength(EXPECTED_IMAGE_COUNTS[name]);
            }
            if (name === 'jira') {
                expect(events[0].data.element).toBe('target');
            }
        },
    );

    it('keeps repeated comments around the doctype and root when removing the last noscript', async () => {
        const html = '<!--same--><!DOCTYPE html><!--before--><!--same--><html><!--same-->'
            + '<head></head><body><noscript class="ad">target</noscript></body>'
            + '<!--same--></html><!--same--><!--&amp;#x2764;-->';
        const { result, events } = applyRules(html, ['$$noscript[class="ad"]']);
        const control = await loadHtml(html);
        control.querySelector('noscript')!.remove();

        expect(events).toHaveLength(1);
        expectSameTree(await loadHtml(result), control);
    });

    it('removes a noscript element or its ancestor without restoring removed text', async () => {
        const html = '<!DOCTYPE html><html><body>'
            + '<div class="ad"><noscript><p>Inside ancestor</p></noscript></div>'
            + '<noscript class="ad"><p>Removed block</p></noscript>'
            + '<noscript><p>Kept block</p></noscript>'
            + '</body></html>';

        const { result, events } = applyRules(html, ['$$div[class="ad"]', '$$noscript[class="ad"]']);

        expect(events).toHaveLength(2);

        const doc = await loadHtml(result);

        expect(doc.querySelectorAll('.ad')).toHaveLength(0);
        expect(doc.querySelectorAll('noscript')).toHaveLength(1);
        expect(doc.body.textContent).toContain('Kept block');
        expect(doc.body.textContent).not.toContain('Inside ancestor');
        expect(doc.body.textContent).not.toContain('Removed block');
    });

    it.each(['html', 'head', 'body', ':contains(target)'])('applies $$%s to the document', async (selector) => {
        const html = '<html lang="en"><head><title>Title</title></head>'
            + '<body><noscript>Fallback</noscript><p>target</p></body></html>';
        const { result, events } = applyRules(html, [`$$${selector}`]);
        expect(events).toHaveLength(1);
        if (selector === 'html' || selector === ':contains(target)') {
            expect(result).toBe('');
            return;
        }

        const doc = await loadHtml(result);
        expect(doc.documentElement.lang).toBe('en');
        expect(doc.title).toBe(selector === 'head' ? '' : 'Title');
        expect(doc.body.textContent).toBe(selector === 'body' ? '' : 'Fallbacktarget');
    });

    it('keeps only the real root attributes when fallback text includes an html tag', async () => {
        const html = '<!doctype html><html lang="en"><body><noscript><HTML data-bogus="1"></noscript>'
            + '<div class="ad">target</div></body></html>';
        const { result, events } = applyRules(html, ['$$html[data-bogus="1"]', '$$div[class="ad"]']);
        expect(events).toHaveLength(1);
        expect(events[0].data.element).toBe('target');
        const control = await loadHtml(html);
        control.querySelector('.ad')!.remove();
        expectSameTree(await loadHtml(result), control);
    });

    it('preserves repeated and empty noscript text', async () => {
        const html = '<!DOCTYPE html><html><body><div class="ad">target</div>'
            + '<noscript>same</noscript><noscript>same</noscript><noscript></noscript>'
            + '<noscript><p>Markup</p></noscript></body></html>';

        const { result, events } = applyRules(html, ['$$div[class="ad"]']);

        expect(events).toHaveLength(1);

        const doc = await loadHtml(result);

        expect(getNoscriptTexts(doc)).toEqual(['same', 'same', '', '<p>Markup</p>']);
    });

    it('preserves literal noscript text inside a template after a successful removal', async () => {
        const html = '<!DOCTYPE html><html><body><div class="ad">target</div>'
            + '<template><noscript>&#x2764; &amp;#x2764;</noscript></template></body></html>';

        const { result, events } = applyRules(html, ['$$div[class="ad"]']);

        expect(events).toHaveLength(1);

        const doc = await loadHtml(result);
        const template = doc.querySelector('template');

        expect(doc.querySelector('.ad')).toBeNull();
        expect(template).not.toBeNull();
        expect(template!.content.querySelector('noscript')!.textContent).toBe('&#x2764; &amp;#x2764;');
    });

    it('preserves literal references alongside numeric references outside noscript', async () => {
        const text = '&amp;#x2764; &#x2764;';
        const html = '<body><div class="ad">target</div><noscript>fallback</noscript>'
            + `<p title="${text}">${text}</p><template><span>${text}</span></template></body>`;
        const { result, events } = applyRules(html, ['$$div[class="ad"]']);
        const doc = await loadHtml(result);
        expect(events).toHaveLength(1);
        expect(doc.querySelector('.ad')).toBeNull();
        expect(doc.querySelector('p')?.textContent).toBe('&#x2764; ❤');
        expect(doc.querySelector('p')?.title).toBe('&#x2764; ❤');
        expect(doc.querySelector('template')?.content.textContent).toBe('&#x2764; ❤');
    });

    it.each([
        String.raw`pikabu.ru$$script:contains(/\.getPropertyPriority.*=requestAnimationFrame/)`,
        'pikabu.ru$$script[tag-content=".getPropertyPriority"]',
    ])('filters Windows-1251 HTML with literal noscript content using %s', async (rule) => {
        const literal = '<p>&#128293; &amp;#x2764;</p>';
        const html = '<!doctype html><body><script>window.getPropertyPriority=requestAnimationFrame;</script>'
            + `<p title="&#128293;">Привет &#128293;</p><noscript>${literal}</noscript></body>`;
        const context = { ...createContext('text/html; charset=windows-1251'), requestUrl: 'https://pikabu.ru/' };
        const { filter, log, events } = createFilter(context, RawRuleConverter.convertToAdg(rule).result);
        const mockFilter = new MockStreamFilter();
        const stream = new ContentStream(context, filter, () => mockFilter, log);
        stream.init();
        const encoder = new LegacyTextEncoder(WIN_1251, { NONSTANDARD_allowLegacyEncoding: true });
        mockFilter.send(encoder.encode(html));
        const bytes = mockFilter.receive();
        if (!(bytes instanceof Uint8Array)) {
            throw new TypeError('Expected encoded HTML bytes');
        }
        const doc = await loadHtml(bytes.slice(), WIN_1251);
        expect(doc.characterSet).toBe(WIN_1251);
        expect(doc.querySelector('script')).toBeNull();
        expect(doc.querySelector('p')?.textContent).toBe('Привет 🔥');
        expect(doc.querySelector('p')?.title).toBe('🔥');
        expect(getNoscriptTexts(doc)).toEqual([literal]);
        expect(events).toHaveLength(1);
    });

    const charsets = [WIN_1251, DEFAULT_CHARSET];
    it.each(charsets)('keeps numeric references through the response stream in %s', async (charset) => {
        const utf8 = charset === DEFAULT_CHARSET;
        const literal = '&#x2764; &amp;#x2764; &#10084;';
        const outside = utf8 ? 'Пример &amp;#x2764; &#x2764; &#10084;' : 'Пример &amp;#x2764; &#x2764;';
        const html = `<div class="ad">target</div><p>${outside}</p><noscript>${literal}</noscript>`;
        const context = createContext(`text/html; charset=${charset}`);
        const { filter, log, events } = createFilter(context, ['$$div[class="ad"]']);
        const mockFilter = new MockStreamFilter();
        const stream = new ContentStream(context, filter, () => mockFilter, log);
        stream.init();
        const encoder = new LegacyTextEncoder(charset, { NONSTANDARD_allowLegacyEncoding: true });
        mockFilter.send(encoder.encode(html));
        const response = new TextDecoder(charset).decode(mockFilter.receive());

        const expected = utf8 ? 'Пример &amp;#x2764; ❤ ❤' : 'Пример &amp;#x2764; &#10084;';
        expect(response).toBe(`<html><head></head><body><p>${expected}</p>`
            + `<noscript>${literal}</noscript></body></html>`);
        expect(events).toHaveLength(1);
        expect(events[0].data.element).toBe('target');
        const doc = await loadHtml(response);
        expect(doc.querySelector('p')?.textContent).toBe(utf8 ? 'Пример &#x2764; ❤ ❤' : 'Пример &#x2764; ❤');
        expect(getNoscriptTexts(doc)).toEqual([literal]);
    });
});
