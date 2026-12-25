import { describe, expect, it } from 'vitest';

import { FilterList } from '../../src/filterlist/filter-list';

describe('FilterList', () => {
    it('should return original filter list unchanged when no conversion needed', () => {
        const original = [
            '||example.com^',
            '||example.org^',
        ].join('\n');
        const list = new FilterList(original);

        expect(list.getContent()).toEqual(original);
        expect(list.getOriginalContent()).toEqual(original);
    });

    it('should convert known scriptlet rules and retain original rules', () => {
        const original = [
            'example.com##+js(aopr)',
            'example.com#$#abort-on-property-read;json-prune',
        ].join('\n');

        const list = new FilterList(original);

        const content = list.getContent();
        expect(content).toBe([
            "example.com#%#//scriptlet('ubo-aopr')",
            "example.com#%#//scriptlet('abp-abort-on-property-read')",
            "example.com#%#//scriptlet('abp-json-prune')",
        ].join('\n'));

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    it('should convert known scriptlet rules and retain original rules 1', () => {
        const original = [
            'example.com##+js(aopr)',
            'example.com#$#abort-on-property-read;json-prune',
            '',
        ].join('\n');

        const list = new FilterList(original);

        const content = list.getContent();
        expect(content).toBe([
            "example.com#%#//scriptlet('ubo-aopr')",
            "example.com#%#//scriptlet('abp-abort-on-property-read')",
            "example.com#%#//scriptlet('abp-json-prune')",
            '',
        ].join('\n'));

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    it('should convert known scriptlet rules and retain original rules', () => {
        const original = [
            'example.com##+js(aopr)',
            'example.com#$#abort-on-property-read;json-prune',
            '',
        ].join('\r\n');

        const list = new FilterList(original);

        const content = list.getContent();
        expect(content).toBe([
            "example.com#%#//scriptlet('ubo-aopr')",
            "example.com#%#//scriptlet('abp-abort-on-property-read')",
            "example.com#%#//scriptlet('abp-json-prune')",
            '',
        ].join('\r\n'));

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    // mixed newlines
    it('should convert known scriptlet rules and retain original rules', () => {
        const original = [
            'example.com##+js(aopr)\r\n',
            'example.com#$#abort-on-property-read;json-prune\n',
            'example.com##+js(acs)\r\n',
        ].join('');

        const list = new FilterList(original);

        const content = list.getContent();
        expect(content).toBe([
            "example.com#%#//scriptlet('ubo-aopr')\r\n",
            "example.com#%#//scriptlet('abp-abort-on-property-read')\n",
            "example.com#%#//scriptlet('abp-json-prune')\n",
            "example.com#%#//scriptlet('ubo-acs')\r\n",
            '',
        ].join(''));

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    // should handle duplicated rules
    it('should convert known scriptlet rules and retain original rules', () => {
        const original = [
            'example.com#$#abort-on-property-read;json-prune',
            'example.com#$#abort-on-property-read;json-prune',
        ].join('\n');

        const list = new FilterList(original);

        const content = list.getContent();
        expect(content).toBe([
            "example.com#%#//scriptlet('abp-abort-on-property-read')",
            "example.com#%#//scriptlet('abp-json-prune')",
            "example.com#%#//scriptlet('abp-abort-on-property-read')",
            "example.com#%#//scriptlet('abp-json-prune')",
        ].join('\n'));

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    // should handle duplicated rules with mixed line endings
    it('should convert known scriptlet rules and retain original rules', () => {
        const original = [
            'example.com#$#abort-on-property-read;json-prune\n',
            'example.com#$#abort-on-property-read;json-prune\r\n',
            'example.com#$#abort-on-property-read;json-prune',
        ].join('');

        const list = new FilterList(original);

        const content = list.getContent();
        expect(content).toBe([
            "example.com#%#//scriptlet('abp-abort-on-property-read')\n",
            "example.com#%#//scriptlet('abp-json-prune')\n",
            "example.com#%#//scriptlet('abp-abort-on-property-read')\r\n",
            "example.com#%#//scriptlet('abp-json-prune')\r\n",
            "example.com#%#//scriptlet('abp-abort-on-property-read')\n",
            "example.com#%#//scriptlet('abp-json-prune')",
        ].join(''));

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    it('keeps a scriptlet rule without an AdGuard equivalent and records the error', () => {
        const original = 'example.com##+js(unknown-name)\n||example.com^';
        const list = new FilterList(original, 42);

        expect(list.getContent()).toBe(original);
        expect(list.getConversionErrors()).toEqual([expect.objectContaining({ filterId: 42, offset: 0 })]);
    });

    it('should ignore invalid rules and retain original text for them', () => {
        const original = [
            '||valid.com^',
            'invalid rule syntax',
            '||another.com^',
        ].join('\n');
        const list = new FilterList(original);

        const restored = list.getOriginalContent();
        expect(restored).toEqual(original);
    });

    it('should handle CRLF line endings correctly', () => {
        const original = [
            '||example.com^\r\n',
            '||example.org^',
        ].join('');
        const list = new FilterList(original);

        expect(list.getOriginalContent()).toEqual(original);
    });

    it('should not return original rule if the line index is not a line start', () => {
        const original = [
            '||example.com^\n',
            '||example.org^\n',
            '##+js(acs)',
        ].join('');
        const list = new FilterList(original);

        expect(list.getOriginalRuleText(0)).toBe('||example.com^');
        expect(list.getOriginalRuleText(
            list.getContent().indexOf("#%#//scriptlet('ubo-acs')"),
        )).toBe('##+js(acs)');
    });

    it('should not return original rule if the line index is not a line start', () => {
        const original = '##+js(acs)';
        const list = new FilterList(original);

        expect(list.getOriginalRuleText(0)).toEqual('##+js(acs)'); // not line start, fallback
    });

    it('should return null for out-of-bound index', () => {
        const original = '||example.com^';
        const list = new FilterList(original);

        expect(list.getOriginalRuleText(-1)).toBeNull();
        expect(list.getOriginalRuleText(100)).toBeNull();
    });

    it('should capture a conversion error when RawRuleConverter.convertToAdg throws', () => {
        // '##^:has-text()' is an HTML-filtering rule that the converter rejects because
        // the has-text pseudo-class requires at least one argument.
        const badRule = '##^:has-text()';
        const list = new FilterList(badRule);

        const errors = list.getConversionErrors();

        expect(errors).toHaveLength(1);
        expect(errors[0].rule).toBe(badRule);
        expect(errors[0].offset).toBe(0);
        expect(errors[0].message).toContain('has-text');
        // No filterId supplied → falls back to FILTER_LIST_ID_NONE (-1)
        expect(errors[0].filterId).toBe(-1);

        // The bad rule must still be present verbatim in the converted content
        // (the converter keeps it as-is when it throws).
        expect(list.getContent()).toBe(badRule);
    });

    it('should convert large [min-length]/[max-length] values without a conversion error', () => {
        // A real AdGuard Base filter rule: values above the PCRE2 quantifier
        // limit (65535) must still convert. Otherwise FilterList.prepare()
        // keeps the raw line, tsurlfilter treats the attributes as literal
        // DOM attributes, and the rule becomes a no-op in the engine.
        const rule = 'meteologix.com$$script[tag-content="Flags."][min-length="20000"][max-length="300000"]';
        const list = new FilterList(rule);

        expect(list.getConversionErrors()).toHaveLength(0);
        expect(list.getContent()).toBe(
            'meteologix.com$$script:contains(Flags.):contains(/^(?=.{20000})(?!(?:.{65535}){4}.{37861}).*/s)',
        );
    });

    it('should propagate filterId to every FilterListConversionError', () => {
        const FILTER_ID = 42;
        const list = new FilterList(
            ['##^:has-text()', '##^:min-text-length(abc)'].join('\n'),
            FILTER_ID,
        );

        const errors = list.getConversionErrors();

        expect(errors).toHaveLength(2);
        errors.forEach((err) => {
            expect(err.filterId).toBe(FILTER_ID);
        });
    });

    it('should work with single-argument constructor (no filterId, no conversionData)', () => {
        const original = '||example.com^';
        const list = new FilterList(original);

        // The list should still prepare and convert correctly
        expect(list.getContent()).toEqual(original);

        // No errors for valid rules
        expect(list.getConversionErrors()).toHaveLength(0);
    });

    it('delegates conversion to agtree', () => {
        const list = new FilterList('example.com##+js(aopr)', 42);
        expect(list.getContent()).toBe("example.com#%#//scriptlet('ubo-aopr')");
        expect(list.getConvertedRuleOriginal(0)).toBe('example.com##+js(aopr)');
    });

    it('does not re-convert when constructed from stored conversion data', () => {
        const stored = { originals: ['example.com##+js(aopr)'], conversions: { 0: 0 } };
        const list = new FilterList("example.com#%#//scriptlet('ubo-aopr')", 7, stored);
        expect(list.getConversionData()).toBe(stored);
        expect(list.getOriginalContent()).toBe('example.com##+js(aopr)');
    });
});
