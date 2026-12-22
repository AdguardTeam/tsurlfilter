import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line import/extensions
import { buildDocExamplesFixture, extractExamples, guessRole } from '../../../scripts/doc-examples-lib.mjs';

const SOURCE = {
    id: 'KB',
    dialect: 'adg',
    anchorStyle: 'github',
} as const;

describe('documentation example extractor', () => {
    it('uses text hashes and retains reviewed non-rule and template rows', () => {
        const markdown = [
            '## Rules',
            '',
            '```adblock',
            '||example.com^$script',
            '$removeparam=[,]',
            'modifier name',
            '```',
            '',
            'Use `||example.org^$image` in a list.',
        ].join('\n');
        const first = buildDocExamplesFixture([{ source: SOURCE, markdown }]);
        const second = buildDocExamplesFixture([{ source: SOURCE, markdown }]);

        expect(first.examples).toHaveLength(4);
        expect(first.examples.map((example) => example.role).sort()).toEqual([
            'non-rule',
            'rule',
            'rule',
            'template',
        ]);
        expect(first.examples.find((example) => example.text === '||example.com^$script')?.id)
            .toBe(`KB:${createHash('sha1').update('||example.com^$script').digest('hex').slice(0, 10)}`);
        expect(first.examples.every((example) => example.review === 'reviewed')).toBe(true);
        expect(JSON.stringify(first)).toBe(JSON.stringify(second));
        expect(extractExamples(markdown, SOURCE).examples).toHaveLength(4);
    });

    it('reports a desynchronizing fence and emits no heading prose as a rule', () => {
        const result = extractExamples([
            '```adblock',
            '||example.com^$script',
            '## This heading must not become a rule',
            '||example.org^$image',
            '```',
        ].join('\n'), SOURCE);

        expect(result.desyncs).toEqual([3]);
        expect(result.examples.map((example) => example.text)).toEqual(['||example.com^$script']);
    });

    it('recovers an indented unclosed fence at outdented prose', () => {
        const result = extractExamples([
            '    ```adblock',
            "    example.org#%#//scriptlet('trusted-set-cookie', 'cmpconsent', 'decline', '', 'none')",
            '',
            '1. Set cookie with domain',
            '',
            '    ```adblock',
            "    example.org#%#//scriptlet('trusted-set-cookie', 'cmpconsent', 'decline', '', 'none', 'example.org')",
            '    ```',
            '',
            '* * *',
            '',
            '## trusted-set-local-storage-item',
        ].join('\n'), { ...SOURCE, id: 'TSCR' });

        expect(result.desyncs).toEqual([4]);
        expect(result.examples.map((example) => example.text)).toEqual([
            "example.org#%#//scriptlet('trusted-set-cookie', 'cmpconsent', 'decline', '', 'none')",
            "example.org#%#//scriptlet('trusted-set-cookie', 'cmpconsent', 'decline', '', 'none', 'example.org')",
        ]);
    });

    it.each([
        '1. Set cookie with domain',
        '* * *',
        'This sentence is prose and not a filtering rule.',
    ])('does not classify %j as a rule', (text) => {
        expect(guessRole(text, 'fence:adblock')).toBe('non-rule');
    });

    it('extracts indented fences and rule-like inline code', () => {
        const result = extractExamples([
            '## Scriptlets',
            '- Example:',
            '  ```text',
            '  example.com##+js(set-constant, a, 1)',
            '  ```',
            '- Inline `example.org#$#log value` text.',
        ].join('\n'), SOURCE);

        expect(result.examples.map((example) => example.text)).toEqual([
            'example.com##+js(set-constant, a, 1)',
            'example.org#$#log value',
        ]);
    });
});
