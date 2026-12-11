/**
 * @vitest-environment jsdom
 */
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    DocumentParser,
    HtmlParseMode,
} from '../../../../../../src/lib/mv2/background/services/content-filtering/doc-parser';

import { mockNoscriptText } from './noscript-fragment-mock';

const HTML_WITH_NOSCRIPT = '<body><noscript><i>A &amp; B</i></noscript><div class="ad">target</div></body>';

const HTML_WITH_ENTITIES = '<body><noscript>&#x2764; &amp;#x2764; &#10084;</noscript>'
    + '<p id="outside">&#x2764;</p></body>';

describe('Document parser wrapper', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('checks document parser', () => {
        const parser = new DocumentParser();
        const doc = parser.parse('<html><body></body></html>');
        expect(doc).not.toBeNull();
    });

    it('checks document parser - namespace', () => {
        const parser = new DocumentParser();
        // eslint-disable-next-line max-len
        const doc = parser.parse('<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en"><body></body></html>');
        expect(doc).not.toBeNull();
    });

    it('accepts a supported noscript text parser', () => {
        mockNoscriptText();

        const parser = new DocumentParser();
        const doc = parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText);

        expect(doc).not.toBeNull();

        const noscript = doc!.querySelector('noscript');
        expect(noscript).not.toBeNull();
        expect(noscript!.childNodes).toHaveLength(1);
        expect(noscript!.firstChild!.nodeType).toBe(Node.TEXT_NODE);
        expect(noscript!.textContent).toBe('<i>A &amp; B</i>');
    });

    it('keeps the result of a failed capability check for the parser lifetime', () => {
        mockNoscriptText().mockImplementationOnce(function unsupported(this: Element) {
            const element = this.ownerDocument.createElement('noscript');
            element.append(this.ownerDocument.createElement('span'));
            this.append(element);
        });
        const parser = new DocumentParser();
        expect(parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText)).toBeNull();

        // A later request must reuse the failed result even though the boundary
        // now supports noscript text mode.
        expect(parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText)).toBeNull();
        expect(new DocumentParser().parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText)).not.toBeNull();
    });

    it('keeps the supported mode after a document-specific parse failure', () => {
        const setter = mockNoscriptText();

        const parser = new DocumentParser();
        const supported = parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText);
        expect(supported!.querySelector('noscript')!.firstChild!.nodeType).toBe(Node.TEXT_NODE);

        setter.mockImplementationOnce(() => {
            throw new Error('Fragment parsing failed');
        });
        expect(parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText)).toBeNull();

        const next = parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText);
        expect(next).not.toBeNull();
        expect(next!.querySelector('noscript')!.firstChild!.nodeType).toBe(Node.TEXT_NODE);
        expect(next!.querySelector('noscript')!.textContent).toBe('<i>A &amp; B</i>');
    });

    it('caches an exception during the capability check', () => {
        mockNoscriptText().mockImplementationOnce(() => {
            throw new Error('Fragment parsing failed');
        });
        const parser = new DocumentParser();
        expect(parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText)).toBeNull();
        expect(parser.parse(HTML_WITH_NOSCRIPT, HtmlParseMode.NoscriptText)).toBeNull();
        expect(parser.parse(HTML_WITH_NOSCRIPT)).not.toBeNull();
    });

    it('keeps the original noscript text when escaping legacy entities', () => {
        mockNoscriptText();

        const parser = new DocumentParser();
        const doc = parser.parse(HTML_WITH_ENTITIES, HtmlParseMode.NoscriptText);

        expect(doc).not.toBeNull();

        const noscript = doc!.querySelector('noscript');
        expect(noscript).not.toBeNull();
        expect(noscript!.textContent).toBe('&#x2764; &amp;#x2764; &#10084;');

        // Outside the block the legacy four-digit hex entity keeps its
        // protected representation.
        expect(doc!.querySelector('#outside')!.textContent).toBe('&#x2764;');
    });
});
