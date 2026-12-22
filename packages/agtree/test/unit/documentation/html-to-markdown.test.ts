import { describe, expect, it } from 'vitest';

import { htmlToMarkdown } from '../../../scripts/html-to-markdown';

describe('HTML to Markdown converter', () => {
    it.each([
        ['line breaks', '||example.com^<br>||example.org^'],
        ['div elements', '<div>||example.com^</div><div>||example.org^</div>'],
        ['paragraphs', '<p>||example.com^</p><p>||example.org^</p>'],
    ])('keeps every line of preformatted text with %s', (_name, content) => {
        const lines = htmlToMarkdown(`<html><body><h1>Title</h1><pre>${content}</pre></body></html>`).split('\n');
        expect(lines).toContain('||example.com^');
        expect(lines).toContain('||example.org^');
    });

    it('rejects an unknown named entity instead of changing a rule', () => {
        expect(() => htmlToMarkdown('<html><body><h1>T</h1><p>&unknownentity;</p></body></html>')).toThrow();
    });
});
