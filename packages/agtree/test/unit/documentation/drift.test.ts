import { describe, expect, it } from 'vitest';

// eslint-disable-next-line import/extensions
import { diffExamples, similarity } from '../../../scripts/doc-examples-lib.mjs';

const example = (text: string, anchor = 'rules') => ({
    id: `KB:${text.length}`,
    source: 'KB',
    text,
    anchor,
});

describe('documentation drift comparison', () => {
    it('uses Levenshtein similarity for edits in one anchor', () => {
        expect(similarity('||example.com^$script', '||example.com^$image')).toBeGreaterThanOrEqual(0.6);
        expect(similarity('abc', 'xyz')).toBeLessThan(0.6);
    });

    it('reports added, removed, changed, and moved examples', () => {
        const before = [
            example('||example.com^$script'),
            example('||example.org^$image'),
            example('example.com##.old', 'cosmetic'),
        ];
        const after = [
            example('||example.com^$script', 'network'),
            example('||example.org^$stylesheet'),
            example('! new comment', 'cosmetic'),
        ];

        const diff = diffExamples(before, after);
        expect(diff.unchanged).toBe(1);
        expect(diff.moved).toEqual([{
            text: '||example.com^$script',
            from: 'rules',
            to: 'network',
        }]);
        expect(diff.changed).toHaveLength(1);
        expect(diff.changed[0]).toMatchObject({
            from: '||example.org^$image',
            to: '||example.org^$stylesheet',
        });
        expect(diff.added.map((item) => item.text)).toEqual(['! new comment']);
        expect(diff.removed.map((item) => item.text)).toEqual(['example.com##.old']);
    });

    it('does not pair edits below the threshold or across anchors', () => {
        const diff = diffExamples(
            [example('||example.com^$script')],
            [example('completely different', 'other')],
        );

        expect(diff.changed).toEqual([]);
        expect(diff.added).toHaveLength(1);
        expect(diff.removed).toHaveLength(1);
    });
});
