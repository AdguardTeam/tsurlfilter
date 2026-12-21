import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CosmeticRuleDataReader } from '../../../src/parser';
import { fromAst, fromCursor } from '../../cases/_facts';
import { DialectConfiguration } from '../../cases/_schema';
import { mapCaseOptions, parseAst, parseCursor } from '../../helpers/parse';

describe('case facts', () => {
    it('extracts network facts', () => {
        const ast = parseAst('@@||example.com^$script,~third-party,domain=example.com|~example.org');

        expect(fromAst(ast)).toEqual({
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            exception: true,
            pattern: '||example.com^',
            modifiers: ['script', '~third-party', 'domain=example.com|~example.org'],
        });
    });

    it('extracts cosmetic domains and flattened scriptlet arguments', () => {
        const ast = parseAst('example.com,~example.org##+js(set-constant, a, 1)');

        expect(fromAst(ast)).toEqual({
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            exception: false,
            domains: ['example.com', '~example.org'],
            args: ['set-constant', 'a', '1'],
        });
    });

    it('preserves pre-AST cosmetic facts through the cursor adapter', () => {
        const input = 'example.com#$#div.class#id[attr="value"]:has-text(ad) > span { color: red !important; }';
        const options = { bodies: { selectors: true, declarations: true } };

        expect(parseCursor(input, options)).toMatchObject({
            domains: ['example.com'],
            exception: false,
        });
    });

    it('maps shared syntax flags to Common', () => {
        expect(fromAst(parseAst('!#if (adguard)'))).toMatchObject({
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        });
    });

    it('extracts equal facts through the structural cursor adapter', () => {
        const input = 'example.com##+js(set-constant, a, 1)';
        const ast = parseAst(input);
        const cursor = parseCursor(input);

        expect(fromCursor(cursor)).toEqual(fromAst(ast));
    });

    it('decodes structural scriptlet parameters like the AST path', () => {
        const input = "example.com##+js(set-constant, 'a\\'b', 'c  d')";
        const astFacts = fromAst(parseAst(input));

        expect(astFacts.args).toEqual(['set-constant', "a'b", 'c  d']);
        expect(fromCursor(parseCursor(input))).toEqual(astFacts);
    });

    it('reports multi-call scriptlet arguments as unsupported instead of using AST facts', () => {
        const input = 'example.com#$#foo a; bar b';
        const astFacts = fromAst(parseAst(input));
        const cursor = parseCursor(input);
        const { args, ...supportedAstFacts } = astFacts;

        expect(args).toEqual(['foo', 'a', 'bar', 'b']);
        expect(cursor.args).toBeUndefined();
        expect(cursor.unsupportedFacts).toEqual(['args']);
        expect(fromCursor(cursor)).toEqual({
            ...supportedAstFacts,
            unsupportedFacts: ['args'],
        });
    });

    it('omits empty modifiers for network rules without modifiers', () => {
        const input = '||example.com^';
        const astFacts = fromAst(parseAst(input));
        const cursor = parseCursor(input);

        expect(astFacts).not.toHaveProperty('modifiers');
        expect(cursor).not.toHaveProperty('modifiers');
        expect(fromCursor(cursor)).not.toHaveProperty('modifiers');
        expect(fromCursor(cursor)).toEqual(astFacts);
        expect(fromCursor({ ...cursor, modifiers: [] })).toEqual(astFacts);
    });

    it('does not replace unexpected empty single-call structural arguments with AST facts', () => {
        const reader = vi.spyOn(CosmeticRuleDataReader.prototype, 'getScriptletParams').mockReturnValue([]);
        try {
            const cursor = parseCursor('example.com##+js(set-constant, a, 1)');

            expect(cursor.args).toEqual([]);
            expect(cursor.unsupportedFacts).toBeUndefined();
        } finally {
            reader.mockRestore();
        }
    });

    it('maps planned options and dialect sets to the current API', () => {
        expect(mapCaseOptions({
            locations: true,
            hostRules: true,
            bodies: { selectors: true, declarations: true, html: true },
        }, DialectConfiguration.AdGuard)).toEqual({
            isLocIncluded: true,
            parseHostRules: true,
            parseCssSelectorList: true,
            parseCssDeclarationList: true,
            parseHtmlFilteringRuleBodies: true,
            parseUboSpecificRules: false,
            parseAbpSpecificRules: false,
        });
    });
});
