import { describe, expect, it } from 'vitest';

import { AgTreeReleasedAdapter } from '../../scripts/differential/adapters/agtree-released';

const normalize = (value: unknown): unknown => JSON.parse(AgTreeReleasedAdapter.normalizeFacts(value));

describe('released normalization behavior', () => {
    it('maps only Raw nodes to Value nodes and drops their raw source cache', () => {
        expect(normalize({
            type: 'Raw',
            value: 'body',
            kind: 'CssSelector',
            raw: ':matches-path(/foo) body',
        })).toEqual({
            type: 'Value',
            value: 'body',
        });
        expect(normalize({ type: 'RawRule', raw: 'source' })).toEqual({
            type: 'RawRule',
            raw: 'source',
        });
    });

    it('maps Parameter nodes and removes quotes and escapes from ParameterList values', () => {
        expect(normalize({
            type: 'ParameterList',
            children: [
                { type: 'Parameter', value: 'foo', quoteType: 'none' },
                { type: 'Value', value: '"bar"' },
                { type: 'Value', value: '`a,b`' },
                { type: 'Value', value: String.raw`'a\'b'` },
                { type: 'Value', value: "'" },
            ],
        })).toEqual({
            type: 'ParameterList',
            children: [
                { type: 'Value', value: 'foo' },
                { type: 'Value', value: 'bar' },
                { type: 'Value', value: 'a,b' },
                { type: 'Value', value: "a'b" },
                { type: 'Value', value: "'" },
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

    it('drops the declaration list that accompanies a remove action', () => {
        expect(normalize({
            type: 'CssInjectionRuleBody',
            declarationList: { type: 'Value', value: '' },
            remove: true,
        })).toEqual({
            type: 'CssInjectionRuleBody',
            remove: true,
        });
        expect(normalize({
            type: 'CssInjectionRuleBody',
            declarationList: { type: 'Value', value: 'color: red' },
            remove: false,
        })).toEqual({
            type: 'CssInjectionRuleBody',
            declarationList: { type: 'Value', value: 'color: red' },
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
