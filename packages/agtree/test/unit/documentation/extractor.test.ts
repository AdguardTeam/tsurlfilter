import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { AnchorStyle, DocDialect, ExampleRole } from '../../../scripts/doc-example-types';
import {
    assertInspectedDesyncs,
    buildDocExamplesFixture,
    compareCodeUnits,
    exampleId,
    extractExamples,
    guessRole,
} from '../../../scripts/doc-examples-lib';

const SOURCE = {
    id: 'KB',
    dialect: DocDialect.AdGuard,
    anchorStyle: AnchorStyle.GitHub,
};

describe('documentation example extractor', () => {
    it('uses text hashes and retains non-rule and template rows', () => {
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
        const first = buildDocExamplesFixture([{ source: SOURCE, markdown }], {});
        const second = buildDocExamplesFixture([{ source: SOURCE, markdown }], {});

        expect(first.examples).toHaveLength(4);
        expect(first.examples.map((example) => example.role).sort()).toEqual([
            'non-rule',
            'rule',
            'rule',
            'template',
        ]);
        expect(first.examples.find((example) => example.text === '||example.com^$script')?.id)
            .toBe(`KB:${createHash('sha1').update('||example.com^$script').digest('hex').slice(0, 10)}`);
        expect(JSON.stringify(first)).toBe(JSON.stringify(second));
        expect(extractExamples(markdown, SOURCE).examples).toHaveLength(4);
    });

    it('marks an example as reviewed only when its identifier and role are listed', () => {
        const markdown = '```adblock\n||example.com^$script\n```';
        const id = exampleId('KB', '||example.com^$script');
        const review = (reviewedRoles: Record<string, Record<string, ExampleRole>>) => (
            buildDocExamplesFixture([{ source: SOURCE, markdown }], reviewedRoles).examples.map((item) => item.review)
        );
        const hash = id.split(':')[1];

        expect(review({})).toEqual(['unreviewed']);
        expect(review({ KB: { [hash]: ExampleRole.Rule } })).toEqual(['reviewed']);
        expect(review({ KB: { [hash]: ExampleRole.Template } })).toEqual(['unreviewed']);
        expect(review({ UBO: { [hash]: ExampleRole.Rule } })).toEqual(['unreviewed']);
    });

    it('sorts examples by code units instead of the system locale', () => {
        // An English locale puts `a` before `B`, and a Danish one puts `aa` after `z`.
        const names = ['z', 'aa', 'B', 'a'];

        expect([...names].sort(compareCodeUnits)).toEqual(['B', 'a', 'aa', 'z']);

        const inputs = names.map((id) => ({
            source: { ...SOURCE, id },
            markdown: '```adblock\n||example.com^$script\n```',
        }));
        const { examples } = buildDocExamplesFixture(inputs, {});

        expect(examples.map(({ source }) => source)).toEqual(['B', 'a', 'aa', 'z']);
    });

    it('closes a fence only with a marker at least as long as the opening one', () => {
        const result = extractExamples([
            '````adblock',
            '||example.com^$script',
            '```',
            '||example.org^$image',
            '`````',
            '',
            '||example.net^$font',
        ].join('\n'), SOURCE);

        expect(result.desyncs).toEqual([]);
        expect(result.examples.map((example) => example.text)).toEqual([
            '||example.com^$script',
            '||example.org^$image',
        ]);
    });

    it('accepts an inspected desync on any line, and no other desync', () => {
        const desync = { anchor: 'cookie', text: '1. Set cookie with domain' };
        const source = { ...SOURCE, acceptedDesyncs: [desync] };

        expect(() => assertInspectedDesyncs(source, [{ ...desync, line: 4 }])).not.toThrow();
        expect(() => assertInspectedDesyncs(source, [{ ...desync, line: 400 }])).not.toThrow();
        expect(() => assertInspectedDesyncs(source, [{ ...desync, anchor: 'other', line: 4 }]))
            .toThrow('KB: desynchronized fences at line 4');
    });

    it('reports a desynchronizing fence and emits no heading prose as a rule', () => {
        const result = extractExamples([
            '```adblock',
            '||example.com^$script',
            '## This heading must not become a rule',
            '||example.org^$image',
            '```',
        ].join('\n'), SOURCE);

        expect(result.desyncs).toMatchObject([{ line: 3, text: '## This heading must not become a rule' }]);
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

        expect(result.desyncs).toMatchObject([{ line: 4, text: '1. Set cookie with domain' }]);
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
