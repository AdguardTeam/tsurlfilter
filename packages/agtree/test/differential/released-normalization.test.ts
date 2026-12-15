import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { AgTreeReleasedAdapter, RELEASED_NORMALIZATIONS } from '../../scripts/differential/adapters/agtree-released';

const normalize = (value: unknown): unknown => JSON.parse(AgTreeReleasedAdapter.normalizeFacts(value));

describe('released normalization changelog references', () => {
    it('validates every pointer as exact text in its referenced changelog', () => {
        for (const normalization of RELEASED_NORMALIZATIONS) {
            const [file, ...textParts] = normalization.changelog.split(': ');
            const text = textParts.join(': ');
            const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

            expect(file).toBe('CHANGELOG.md');
            expect(text.length).toBeGreaterThan(10);
            expect(source).toContain(text);
        }
    });

    it('rejects a pointer whose text is absent', () => {
        const source = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8');

        expect(source).not.toContain('scriptlet parameter nodes and quote metadata');
    });
});

describe('released normalization behavior', () => {
    it('maps only Raw nodes to Value nodes', () => {
        expect(normalize({ type: 'Raw', value: 'body', kind: 'CssSelector' })).toEqual({
            type: 'Value',
            value: 'body',
        });
        expect(normalize({ type: 'RawRule', raw: 'source' })).toEqual({
            type: 'RawRule',
            raw: 'source',
        });
    });

    it('maps Parameter nodes and unquotes only released ParameterList values', () => {
        expect(normalize({
            type: 'ParameterList',
            children: [
                { type: 'Parameter', value: 'foo', quoteType: 'none' },
                { type: 'Value', value: '"bar"' },
            ],
        })).toEqual({
            type: 'ParameterList',
            children: [
                { type: 'Value', value: 'foo' },
                { type: 'Value', value: 'bar' },
            ],
        });
        expect(normalize({ type: 'Value', value: '"bar"' })).toEqual({
            type: 'Value',
            value: '"bar"',
        });
    });

    it('drops only documented location, raw-cache, and source-spelling fields', () => {
        expect(normalize({
            type: 'Value',
            value: 'x',
            start: 0,
            end: 1,
            kind: 'Identifier',
            markerSpacing: ' ',
            quoteType: 'single',
            raws: { text: 'x' },
            raw: 'x',
        })).toEqual({ type: 'Value', value: 'x', raw: 'x' });
    });

    it('drops syntax without dropping similarly named facts', () => {
        expect(normalize({ type: 'NetworkRule', syntax: 7, syntaxNote: 'keep' })).toEqual({
            type: 'NetworkRule',
            syntaxNote: 'keep',
        });
    });

    it('drops undefined properties but preserves null and false values', () => {
        expect(normalize({
            type: 'Value', optional: undefined, empty: null, flag: false,
        })).toEqual({
            type: 'Value',
            empty: null,
            flag: false,
        });
    });

    it('drops only the default false remove flag', () => {
        expect(normalize({ type: 'CssInjectionRuleBody', remove: false })).toEqual({
            type: 'CssInjectionRuleBody',
        });
        expect(normalize({ type: 'CssInjectionRuleBody', remove: true })).toEqual({
            type: 'CssInjectionRuleBody',
            remove: true,
        });
    });

    it('defaults only missing Modifier exception flags', () => {
        expect(normalize({ type: 'Modifier', name: { type: 'Value', value: 'script' } })).toEqual({
            type: 'Modifier',
            name: { type: 'Value', value: 'script' },
            exception: false,
        });
        expect(normalize({ type: 'Modifier', exception: true })).toEqual({
            type: 'Modifier',
            exception: true,
        });
        expect(normalize({ type: 'Domain', value: 'example.com' })).toEqual({
            type: 'Domain',
            value: 'example.com',
        });
    });

    it('trims only released simple-comment text', () => {
        expect(normalize({
            type: 'CommentRule',
            text: { type: 'Value', value: '  text  ' },
        })).toEqual({
            type: 'CommentRule',
            text: { type: 'Value', value: 'text' },
        });
        expect(normalize({
            type: 'MetadataCommentRule',
            value: { type: 'Value', value: '  text  ' },
        })).toEqual({
            type: 'MetadataCommentRule',
            value: { type: 'Value', value: '  text  ' },
        });
    });
});
