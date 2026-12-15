import { describe, expect, it } from 'vitest';

import { ConversionStressGenerator } from '../../scripts/differential/conversion-stress';

describe('conversion stress generator', () => {
    it('rewrites element hiding into converter-triggering variants only', () => {
        const generated = ConversionStressGenerator.generate([
            'example.com##.advert',
            '||example.org^',
        ]);

        expect(generated).toEqual(expect.arrayContaining([
            'example.com##.advert:style(color: red)',
            'example.com##.advert:remove()',
            'example.com##.advert:matches-media(min-width: 1024px):style(color: red)',
            'example.com##.advert:matches-path(/path)',
            'example.com##.advert:has-text(example)',
            'example.com##.advert[-ext-has=".sponsor"]',
            'example.com/path##.advert',
            'example.com##^div:has-text(example)',
            'example.com$$div[tag-content="example"]',
        ]));
        expect(generated.some((line) => line.startsWith('||example.org^'))).toBe(false);
        expect(new Set(generated).size).toBe(generated.length);
    });

    it('reuses CSS selectors and declaration bytes in uBO style variants', () => {
        const generated = ConversionStressGenerator.generate([
            'example.org#$#.banner { color: red; }',
        ]);

        expect(generated).toContain('example.org##.banner:style(color: red;)');
        expect(generated).toContain('example.org##.banner:remove()');
        expect(generated).toContain('example.org$$div[tag-content="example"]');
    });

    it('is deterministic across repeated calls', () => {
        const lines = [
            'example.com##.advert',
            'example.org#$#.banner { color: red; }',
        ];

        expect(ConversionStressGenerator.generate(lines)).toEqual(ConversionStressGenerator.generate(lines));
    });
});
