import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { DialectConfiguration } from '../cases/_schema';
import {
    ALL_BODIES,
    checkCssAtRuleFragment,
    parseAst,
    parseCssRuleFragment,
    parseDeclarationFragment,
    parseDomainComponent,
    parseLogicalComponent,
    parseModifierComponent,
    parseModifierListComponent,
    parseSelectorFragment,
} from '../helpers/parse';

import { ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import {
    ERROR_CODES,
    Grammar,
    LIMIT_MESSAGES,
    REMOVED_MESSAGES,
} from './error-codes';

/**
 * Parser of 5.x for each grammar, or `null` when it has none.
 */
const PARSERS: Readonly<Record<Grammar, ((input: string) => unknown) | null>> = {
    [Grammar.Rule]: (input) => parseAst(input, { bodies: ALL_BODIES }),
    [Grammar.AdGuardRule]: (input) => parseAst(input, {}, DialectConfiguration.AdGuard),
    [Grammar.Modifier]: (input) => parseModifierComponent(input),
    [Grammar.ModifierList]: (input) => parseModifierListComponent(input),
    [Grammar.DomainList]: (input) => parseDomainComponent(input),
    [Grammar.SelectorList]: (input) => parseSelectorFragment(input),
    [Grammar.DeclarationList]: (input) => parseDeclarationFragment(input),
    [Grammar.CssRule]: (input) => parseCssRuleFragment(input),
    [Grammar.CssAtRule]: (input) => checkCssAtRuleFragment(input),
    [Grammar.LogicalExpression]: (input) => parseLogicalComponent(input),
    [Grammar.ModifierValue]: null,
    [Grammar.NetworkRuleOnly]: null,
    [Grammar.CosmeticRuleOnly]: null,
    [Grammar.CommentRuleOnly]: null,
};

/**
 * Parses an input.
 *
 * @param parse Parser of 5.x.
 * @param input Input to parse.
 *
 * @returns Thrown error, or `null`.
 */
function getError(parse: (input: string) => unknown, input: string): unknown {
    try {
        parse(input);
        return null;
    } catch (error) {
        return error;
    }
}

/**
 * Compares a message with a pattern of the catalog.
 *
 * @param message Message of an error.
 * @param pattern Text with `…` for a changing part.
 *
 * @returns Whether the message has the pattern.
 */
function matchesPattern(message: string, pattern: string): boolean {
    const parts = pattern.split('…').map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'));
    return new RegExp(`^${parts.join('.*')}$`, 's').test(message);
}

describe('catalog of error codes', () => {
    it('has the codes of the contract', () => {
        const codes = [...ContractModel.load().getValueSet(ContractEntry.Root, 'SyntaxErrorCode').values()];

        expect(Object.keys(ERROR_CODES).sort()).toEqual(codes.sort());
    });

    it('lists no message both with a code and as a limit or removed', () => {
        const coded = new Set(Object.values(ERROR_CODES).flatMap(({ messages }) => messages));
        const others = [...LIMIT_MESSAGES, ...REMOVED_MESSAGES];

        expect(others.filter((message) => coded.has(message))).toEqual([]);
        expect(new Set(others).size).toBe(others.length);
    });

    it('lists messages of 5.x', () => {
        const directory = path.join(import.meta.dirname, '../../src');
        const source = readdirSync(directory, { recursive: true, encoding: 'utf8' })
            .filter((file) => file.endsWith('.ts'))
            .map((file) => readFileSync(path.join(directory, file), 'utf8'))
            .join('\n')
            // Joins the parts of a message, and removes escapes.
            .replace(/['"`]\s*\+\s*['"`]/g, '')
            .replaceAll('\\', '');
        const messages = [
            ...Object.values(ERROR_CODES).flatMap((row) => row.messages),
            ...LIMIT_MESSAGES,
            ...REMOVED_MESSAGES,
        ];
        // A template literal has other text than the message between its fixed parts.
        const getLongestPart = (message: string): string => (
            message.split('…').reduce((longest, part) => (part.length > longest.length ? part : longest))
        );

        expect(messages.filter((message) => !source.includes(getLongestPart(message)))).toEqual([]);
    });
});

for (const [code, { examples, messages }] of Object.entries(ERROR_CODES)) {
    describe(`error code ${code}`, () => {
        for (const [grammar, input] of examples) {
            const title = `${grammar} ${JSON.stringify(input)}`;
            const parse = PARSERS[grammar];

            if (!parse) {
                it.todo(`[v6-architecture] ${title} has the code`);
                continue;
            }

            it.fails(`[v6-architecture] ${title} has the code — remove \`fails\` if this passes`, () => {
                expect(getError(parse, input)).toMatchObject({ code });
            });

            it(`${title} is valid today or has a listed message`, () => {
                const error = getError(parse, input);
                const listed = error === null
                    || messages.some((pattern) => matchesPattern((error as Error).message, pattern));

                expect(listed, String(error)).toBe(true);
            });
        }
    });
}
