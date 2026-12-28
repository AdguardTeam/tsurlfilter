import { describe, expect, it } from 'vitest';

import { type AnyRule, CosmeticRuleType } from '../../src/nodes';
import { SYNTAX_ADG } from '../../src/vocabulary/syntax-flags';
import { fromAst } from '../cases/_facts';
import { DialectConfiguration } from '../cases/_schema';
import {
    ALL_BODIES,
    type CaseParseOptions,
    createAstParser,
    parseAstWithParser,
} from '../helpers/parse';
import { readFixtureLines } from '../state/fixtures';

const OPTIONS: CaseParseOptions = {
    locations: true,
    bodies: ALL_BODIES,
};

describe('dialects of an AdGuard list', () => {
    it('gives the same AST with all dialects and with AdGuard only', () => {
        const parser = createAstParser();
        const parse = (line: string, configuration: DialectConfiguration): AnyRule | string => {
            try {
                return parseAstWithParser(parser, line, OPTIONS, configuration);
            } catch (error) {
                return String(error);
            }
        };
        const lines = readFixtureLines('ag-base');
        const different = lines.filter((line) => (
            JSON.stringify(parse(line, DialectConfiguration.Default))
                !== JSON.stringify(parse(line, DialectConfiguration.AdGuard))
        ));

        expect(lines.length).toBeGreaterThan(0);
        expect(different).toEqual([]);
    });
});

describe('markers of CSS injection rules', () => {
    // The guarantee `dialects.css-injection-marker` needs this without AdGuard too, which is no option today
    it('give a rule with the syntax AdGuard, also without uBlock Origin and Adblock Plus', () => {
        const parser = createAstParser();
        const bodies = ['.ad { color: red; }', '@media (min-width: 750px) { .ad { color: red; } }'];

        for (const configuration of Object.values(DialectConfiguration)) {
            for (const body of bodies) {
                for (const [separator, exception] of [['#$#', false], ['#@$#', true]]) {
                    const rule = parseAstWithParser(parser, `example.com${separator}${body}`, OPTIONS, configuration);

                    expect(rule, `${configuration} ${separator}`).toMatchObject({
                        type: CosmeticRuleType.CssInjectionRule,
                        syntax: SYNTAX_ADG,
                        exception,
                    });
                }
            }
        }
    });
});

describe('marker of uBlock Origin scriptlets', () => {
    const configurations = [
        DialectConfiguration.AdGuard,
        DialectConfiguration.Abp,
        DialectConfiguration.AdGuardAbp,
    ];

    for (const configuration of configurations) {
        for (const body of ['+js', '+js (a)']) {
            const title = `${configuration}: ##${body} is an element hiding rule`;

            it.fails(`[v6-architecture] ${title} — remove \`fails\` if this passes`, () => {
                const rule = parseAstWithParser(createAstParser(), `example.com##${body}`, {}, configuration);

                expect(fromAst(rule)).toEqual({
                    kind: 'Cosmetic',
                    type: 'ElementHidingRule',
                    syntax: 'Common',
                    exception: false,
                    domains: ['example.com'],
                });
            });
        }
    }
});
