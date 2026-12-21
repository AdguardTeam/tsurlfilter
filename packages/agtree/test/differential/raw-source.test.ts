import { describe, expect, it } from 'vitest';

import { agtreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { AgTreeCanon } from '../../scripts/differential/adapters/agtree-canon';
import { CanonicalField, CanonicalSentinel, CanonicalSubtype } from '../../scripts/differential/canon';
import { compare, ComparisonState } from '../../scripts/differential/compare';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';

describe('AGTree canonical raw source spans', () => {
    it('preserves preprocessor expression whitespace without regenerated text', () => {
        const [record] = agtreeAstAdapter.toCanonical(['!#if   adguard   &&   !env_x  ']);

        expect(record.subtype).toBe(CanonicalSubtype.Preparser);
        expect(record[CanonicalField.PreValue]).toBe('  adguard   &&   !env_x  ');
    });

    it('preserves trailing preprocessor bytes when a directive has no parameters', () => {
        const parser = new RuleParserPipeline();
        const line = '!#endif  ';
        const [record] = agtreeAstAdapter.toCanonical([line]);
        const noLocRecord = AgTreeCanon.toRecord(
            parser.parse(line, { isLocIncluded: false }),
            line,
        );

        const endifRecord = AgTreeCanon.toRecord(
            parser.parse('!#endif', { isLocIncluded: true }),
            '!#endif',
        );

        expect(record[CanonicalField.PreValue]).toBe(' ');
        expect(noLocRecord[CanonicalField.PreValue]).toBe(CanonicalSentinel.NotExposed);
        expect(endifRecord[CanonicalField.PreValue]).toBe('');
    });

    it('preserves network modifier values and domain item whitespace', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            '||example.com^$domain= example.com | ~example.org ,script',
        ]);

        expect(record[CanonicalField.NetModifiers]).toEqual([
            ['domain', false, ' example.com | ~example.org '],
            ['script', false, null],
        ]);
        expect(record[CanonicalField.NetDomainLists]).toEqual([
            ['domain', [[' example.com ', false], [' example.org ', true]]],
        ]);
    });

    it('preserves cosmetic domain whitespace and keeps negation separate', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            ' Example.COM , ~example.org ##.advert',
        ]);

        expect(record[CanonicalField.CosDomains]).toEqual([
            [' Example.COM ', false],
            [' example.org ', true],
        ]);
    });

    it('exposes raw cosmetic modifiers and their domain lists', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            '[$domain= example.org | ~example.net ]example.com##.advert',
        ]);

        expect(record[CanonicalField.NetModifiers]).toEqual([
            ['domain', false, ' example.org | ~example.net '],
        ]);
        expect(record[CanonicalField.NetDomainLists]).toEqual([
            ['domain', [[' example.org ', false], [' example.net ', true]]],
        ]);
        expect(record[CanonicalField.CosDomains]).toEqual([['example.com', false]]);
    });

    it('exposes cosmetic modifiers that follow the separator with their raw values', () => {
        const records = agtreeAstAdapter.toCanonical([
            'example.com##.ad:matches-path(/foo)',
            'example.com##.ad:matches-media(min-width: 100px)',
            'example.com##.ad:matches-path( /foo bar )',
        ]);

        expect(records[0][CanonicalField.CosDomains]).toEqual([['example.com', false]]);
        expect(records[0][CanonicalField.NetModifiers]).toEqual([['matches-path', false, '/foo']]);
        expect(records[0][CanonicalField.NetDomainLists]).toEqual([]);
        expect(records[1][CanonicalField.NetModifiers]).toEqual([
            ['matches-media', false, 'min-width: 100px'],
        ]);
        expect(records[2][CanonicalField.NetModifiers]).toEqual([['matches-path', false, ' /foo bar ']]);
    });

    it('reads parenthesized modifier values with escaped or bracketed parentheses', () => {
        const records = agtreeAstAdapter.toCanonical([
            String.raw`example.com##.ad:matches-path(/foo\)/)`,
            'example.com##.ad:matches-path(/foo[)]/)',
        ]);

        expect(records[0][CanonicalField.NetModifiers]).toEqual([
            ['matches-path', false, String.raw`/foo\)/`],
        ]);
        expect(records[1][CanonicalField.NetModifiers]).toEqual([
            ['matches-path', false, '/foo[)]/'],
        ]);
    });

    it('reads negated uBO modifier values inside :not() wrappers', () => {
        const records = agtreeAstAdapter.toCanonical([
            'example.com##.ad:not(:matches-path(/foo))',
            'example.com##.ad:not(:matches-media(min-width: 1px))',
            String.raw`example.com##.ad:not(:matches-path(/foo\)/))`,
            'example.com##.ad:not(:matches-path(/foo[)]/))',
            'example.com##.ad:not(:matches-path( /foo bar ))',
        ]);

        expect(records[0][CanonicalField.NetModifiers]).toEqual([
            ['matches-path', true, '/foo'],
        ]);
        expect(records[1][CanonicalField.NetModifiers]).toEqual([
            ['matches-media', true, 'min-width: 1px'],
        ]);
        expect(records[2][CanonicalField.NetModifiers]).toEqual([
            ['matches-path', true, String.raw`/foo\)/`],
        ]);
        expect(records[3][CanonicalField.NetModifiers]).toEqual([
            ['matches-path', true, '/foo[)]/'],
        ]);
        expect(records[4][CanonicalField.NetModifiers]).toEqual([
            ['matches-path', true, ' /foo bar '],
        ]);
    });

    it('reads modifier values after prefix commas without inserting into the value', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            '[$domain=example.org,path=/foo]example.com##.advert',
        ]);

        expect(record[CanonicalField.NetModifiers]).toEqual([
            ['domain', false, 'example.org'],
            ['path', false, '/foo'],
        ]);
        expect(record[CanonicalField.NetDomainLists]).toEqual([
            ['domain', [['example.org', false]]],
        ]);
        expect(record[CanonicalField.CosDomains]).toEqual([['example.com', false]]);
    });

    it('returns not-exposed for parsed CSS selector and declaration lists without raw text', () => {
        const parser = new RuleParserPipeline();
        const styleLine = 'example.com##.ad:style(color: red)';
        const declarationLine = 'example.com#$#.advert { color: red; }';
        const selectorRecord = AgTreeCanon.toRecord(
            parser.parse(styleLine, { parseCssSelectorList: true }),
            styleLine,
        );
        const declarationRecord = AgTreeCanon.toRecord(
            parser.parse(styleLine, { parseCssDeclarationList: true }),
            styleLine,
        );
        const bothRecord = AgTreeCanon.toRecord(
            parser.parse(declarationLine, {
                parseCssSelectorList: true,
                parseCssDeclarationList: true,
            }),
            declarationLine,
        );

        expect(selectorRecord[CanonicalField.CosStyle]).toBe(CanonicalSentinel.NotExposed);
        expect(declarationRecord[CanonicalField.CosStyle]).toBe(CanonicalSentinel.NotExposed);
        expect(bothRecord[CanonicalField.CosStyle]).toBe(CanonicalSentinel.NotExposed);
    });

    it('returns not-exposed when raw source spans are unavailable', () => {
        const parser = new RuleParserPipeline();
        const preprocessor = '!#if   adguard   &&   !env_x  ';
        const network = '||example.com^$domain= example.com | ~example.org ';
        const cosmetic = ' Example.COM , ~example.org ##.advert';
        const scriptlet = 'example.com##+js(foo, "a,b")';
        const css = 'example.com#$#.advert { color: red; }';
        const html = 'example.com##^script:has-text(example)';
        const preprocessorRecord = AgTreeCanon.toRecord(
            parser.parse(preprocessor, { isLocIncluded: false }),
            preprocessor,
        );
        const networkRecord = AgTreeCanon.toRecord(
            parser.parse(network, { isLocIncluded: false }),
            network,
        );
        const cosmeticRecord = AgTreeCanon.toRecord(
            parser.parse(cosmetic, { isLocIncluded: false }),
            cosmetic,
        );
        const scriptletRecord = AgTreeCanon.toRecord(
            parser.parse(scriptlet, { isLocIncluded: false }),
            scriptlet,
        );
        const cssRecord = AgTreeCanon.toRecord(
            parser.parse(css, { isLocIncluded: false }),
            css,
        );
        const htmlRecord = AgTreeCanon.toRecord(
            parser.parse(html, { isLocIncluded: false }),
            html,
        );

        expect(preprocessorRecord[CanonicalField.PreValue]).toBe(CanonicalSentinel.NotExposed);
        expect(networkRecord[CanonicalField.NetModifiers]).toBe(CanonicalSentinel.NotExposed);
        expect(networkRecord[CanonicalField.NetDomainLists]).toBe(CanonicalSentinel.NotExposed);
        expect(cosmeticRecord[CanonicalField.CosDomains]).toBe(CanonicalSentinel.NotExposed);
        expect(cosmeticRecord[CanonicalField.CosBody]).toBe(CanonicalSentinel.NotExposed);
        expect(scriptletRecord[CanonicalField.ScrArgsRaw]).toBe(CanonicalSentinel.NotExposed);
        expect(scriptletRecord[CanonicalField.ScrArgs]).toEqual(['foo', 'a,b']);
        expect(cssRecord[CanonicalField.CosBody]).toBe(CanonicalSentinel.NotExposed);
        expect(htmlRecord[CanonicalField.HtmlBody]).toBe(CanonicalSentinel.NotExposed);

        const states = compare(networkRecord, networkRecord);
        expect(states[CanonicalField.NetModifiers]).toBe(ComparisonState.NotExposed);
        expect(states[CanonicalField.NetDomainLists]).toBe(ComparisonState.NotExposed);
        expect(states[CanonicalField.NetModifiers]).not.toBe(ComparisonState.Match);
        expect(states[CanonicalField.NetDomainLists]).not.toBe(ComparisonState.Match);
    });
});

describe('plain-comment preprocessor sentinels', () => {
    it.each(['! ordinary comment', '# ordinary comment'])(
        'keeps both preprocessor fields not-applicable for %j',
        (line) => {
            const [record] = agtreeAstAdapter.toCanonical([line]);

            expect(record[CanonicalField.PreDirective]).toBe(CanonicalSentinel.NotApplicable);
            expect(record[CanonicalField.PreValue]).toBe(CanonicalSentinel.NotApplicable);
            expect(Object.values(record).filter((value) => value === CanonicalSentinel.NotApplicable)).toHaveLength(19);
        },
    );

    it('does not infer preprocessor exposure from a source prefix for a plain-comment AST', () => {
        const node = new RuleParserPipeline().parse('! ordinary comment');
        const record = AgTreeCanon.toRecord(node, '!# plain comment');

        expect(record[CanonicalField.PreDirective]).toBe(CanonicalSentinel.NotApplicable);
        expect(record[CanonicalField.PreValue]).toBe(CanonicalSentinel.NotApplicable);
    });
});
