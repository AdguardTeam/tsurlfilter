import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { RuleProblemKind } from '../../contract';
import { Platform } from '../../src/compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';

import { ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import {
    ACCEPTED_CONDITIONS,
    NEW_PROBLEM_CASES,
    PROBLEM_CASES,
    PROBLEM_NAMES,
    SCRIPTLET_PROBLEM_CASES,
    SCRIPTLET_PROBLEM_NAMES,
} from './problem-cases';
import { validateText } from './validator-v5';

/**
 * Codes that need an example in `PROBLEM_CASES`.
 */
const CODES_WITH_EXAMPLE = [
    'MissingModifier',
    'MisplacedCondition',
    'PathNotSeparated',
    'UnescapedDollarSign',
    'ReadAsRegex',
];

describe('names of the problems of a rule', () => {
    const model = ContractModel.load();
    const getValues = (name: string) => [...model.getValueSet(ContractEntry.Root, name).values()];

    it.each([
        ...Object.values(PROBLEM_NAMES),
        ...PROBLEM_CASES,
        ...NEW_PROBLEM_CASES,
    ])('$kind: $code is in the contract', ({ kind, code }) => {
        const otherCatalogues: Partial<Record<RuleProblemKind, string[]>> = {
            Combination: ['CombinationCheck', 'RuleProblemCode'],
            Modifier: ['ModifierCheck'],
        };
        const catalogues = otherCatalogues[kind] ?? ['RuleProblemCode'];

        expect(getValues('RuleProblemKind')).toContain(kind);
        expect(catalogues.flatMap(getValues)).toContain(code);
    });

    it('names every problem of a scriptlet call', () => {
        const source = readFileSync(new URL('../../src/compatibility-tables/scriptlets.ts', import.meta.url), 'utf8');
        const messages = new Set(source.match(/(?<=')SCRIPTLET_[A-Z_]+(?=')/g));

        expect(Object.keys(SCRIPTLET_PROBLEM_NAMES).sort()).toEqual([...messages].sort());
    });

    it('gives every problem of a scriptlet call a kind and a code of the contract, except for a broken table', () => {
        const names = Object.entries(SCRIPTLET_PROBLEM_NAMES);

        expect(names.filter(([, name]) => name === null).map(([message]) => message)).toEqual([
            'SCRIPTLET_INVALID_PARAMETER_PATTERN',
            'SCRIPTLET_INVALID_TOKEN_VALUE_FORMAT',
        ]);
        expect(getValues('RuleProblemKind')).toEqual(expect.arrayContaining(
            names.flatMap(([, name]) => name?.kind ?? []),
        ));
        expect(getValues('RuleProblemCode')).toEqual(expect.arrayContaining(
            names.flatMap(([, name]) => name?.code ?? []),
        ));
    });

    it.each(SCRIPTLET_PROBLEM_CASES)('%s gives %s', (call, message) => {
        const context = new ValidationContext();
        scriptletsCompatibilityTable.validate(call, context, Platform.UboExtChrome);

        expect((context.issues ?? []).map(({ messageId }) => messageId)).toEqual([message]);
    });

    it('has an example of every code that needs one', () => {
        expect(PROBLEM_CASES.map(({ code }) => code)).toEqual(expect.arrayContaining(CODES_WITH_EXAMPLE));
    });

    it.fails.each(NEW_PROBLEM_CASES)('[v6-architecture] $product: $rule gives $code', ({
        rule, product, severity,
    }) => {
        expect(validateText(rule, product).map((found) => found.severity)).toEqual([severity]);
    });

    it.each(ACCEPTED_CONDITIONS)('%s is no problem for %s', (rule, product) => {
        expect(validateText(rule, product)).toEqual([]);
    });

    it.each(PROBLEM_CASES)('$product: $rule gives $code', ({
        rule, product, message, severity,
    }) => {
        const problems = validateText(rule, product);

        expect(problems).toHaveLength(1);
        expect(problems[0].severity).toBe(severity);
        expect(problems[0].message.startsWith(message)).toBe(true);
    });
});
