import { describe, expect, it } from 'vitest';

import { ConversionStressGenerator } from '../../scripts/differential/conversion-stress';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';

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

    it('keeps generated variants parseable for prefixed modifiers and existing uBO modifiers', () => {
        const generated = ConversionStressGenerator.generate([
            '[$domain=example.org,path=/foo]example.com##.advert',
            'example.com##.ad:matches-path(/foo)',
            'example.com##.ad:remove()',
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).toContain('[$domain=example.org,path=/foo]example.com/path##.advert');
        expect(generated).toContain('example.com##.ad:style(color: red)');
        expect(generated).toContain('example.com##.ad:matches-path(/path)');
        expect(generated).not.toContain('example.com##.ad:matches-path(/foo):matches-path(/path)');
        expect(generated).not.toContain('example.com##.ad:remove():remove()');
        expect(generated).not.toContain('[$domain=example.org/path,path=/foo]example.com##.advert');
    });

    it('selects a non-regex domain for the path variant', () => {
        const generated = ConversionStressGenerator.generate([
            String.raw`/example\.(com|org)/,example.org##.ad`,
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated.some((line) => line.includes('//path'))).toBe(false);
        expect(generated).toContain(String.raw`/example\.(com|org)/,example.org/path##.ad`);
        expect(generated).toContain(String.raw`/example\.(com|org)/,example.org##.ad:style(color: red)`);
    });

    it('adds the path variant to the first positive host domain', () => {
        const generated = ConversionStressGenerator.generate(['~example.org,example.net##.ad']);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).toContain('~example.org,example.net/path##.ad');
        expect(generated).not.toContain('~example.org/path,example.net##.ad');
    });

    it('skips the path variant when no positive host domain exists', () => {
        const generated = ConversionStressGenerator.generate([
            String.raw`/example\.com/##.ad`,
            '*##.ad',
            '~example.org##.ad',
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated.some((line) => line.includes('/path##'))).toBe(false);
        expect(generated).not.toContain('*/path##.ad');
        expect(generated).not.toContain('~example.org/path##.ad');
    });

    it('preserves prefix modifiers when synthesizing a default path domain', () => {
        const generated = ConversionStressGenerator.generate(['[$domain=example.org]##.ad']);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).toContain('[$domain=example.org]example.com/path##.ad');
        expect(generated).not.toContain('example.com##.ad');
    });

    it('skips the path variant when the selector is empty', () => {
        const generated = ConversionStressGenerator.generate([
            '##:style(padding: 0)',
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).not.toContain('example.com##');
        expect(generated).not.toContain('example.com/path##');
        expect(generated).toContain('##:style(padding: 0)');
        expect(generated).toContain('##:remove()');
    });

    it('does not append selector variants to selectors with an action pseudo-class', () => {
        const generated = ConversionStressGenerator.generate([
            'example.com#$#.ad:style(padding: 0) { color: red; }',
            'example.com#$#.ad:remove() { color: red; }',
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).not.toContain('example.com##.ad:style(padding: 0):style(color: red;)');
        expect(generated).not.toContain('example.com##.ad:style(padding: 0):remove()');
        expect(generated).not.toContain('example.com##.ad:remove():remove()');
        expect(generated).toContain('example.com/path##.ad:style(padding: 0)');
        expect(generated).toContain('example.com##^div:has-text(example)');
    });

    it('does not append selector variants to action pseudo-classes with whitespace', () => {
        const generated = ConversionStressGenerator.generate([
            'example.com#$#.ad:remove( ) { color: red; }',
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).not.toContain('example.com##.ad:remove( ):style(color: red;)');
        expect(generated).not.toContain('example.com##.ad:remove( ):remove()');
        expect(generated).toContain('example.com/path##.ad:remove( )');
        expect(generated).toContain('example.com##^div:has-text(example)');
    });

    it('skips path variants when action pseudo-classes are nested', () => {
        const generated = ConversionStressGenerator.generate([
            'example.com#$#.ad:not(:remove()) { color: red; }',
            'example.com#$#.ad:not(:remove( )) { color: red; }',
        ]);
        const parser = new RuleParserPipeline();

        for (const line of generated) {
            expect(() => parser.parse(line)).not.toThrow();
        }
        expect(generated).not.toContain('example.com/path##.ad:not(:remove())');
        expect(generated).not.toContain('example.com/path##.ad:not(:remove( ))');
        expect(generated).toContain('example.com##^div:has-text(example)');
    });

    it('is deterministic across repeated calls', () => {
        const lines = [
            'example.com##.advert',
            'example.org#$#.banner { color: red; }',
        ];

        expect(ConversionStressGenerator.generate(lines)).toEqual(ConversionStressGenerator.generate(lines));
    });
});
