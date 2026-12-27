import { describe, expect, it } from 'vitest';

import { Platform } from '../../src/compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { CosmeticRuleType } from '../../src/nodes';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';
import { type ValidationPlatform } from '../cases/_schema';
import { parseAst } from '../helpers/parse';

import { ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import {
    ACCEPTED_CONDITIONS,
    MESSAGES_WITHOUT_EXAMPLE,
    NEW_PROBLEM_CASES,
    PROBLEM_CASES,
    PROBLEM_NAMES,
    type ProblemName,
    SCRIPTLET_PROBLEM_CASES,
    SCRIPTLET_PROBLEM_NAMES,
} from './problem-cases';
import { validateText } from './validator-v5';

/**
 * Lists the pairs of a message and a name.
 *
 * @param entries Names by message.
 *
 * @returns Unique texts, in order.
 */
function listPairs(entries: Iterable<readonly [message: string, names: readonly ProblemName[]]>): string[] {
    const pairs = [...entries].flatMap(([message, names]) => (
        names.map(({ kind, code }) => `${message}: ${kind} ${code}`)
    ));
    return [...new Set(pairs)].sort();
}

/**
 * Validates a scriptlet call with the compatibility table of 5.x.
 *
 * @param rule Rule with the call.
 * @param product Name of the product, `null` for all products together.
 *
 * @returns Names of the messages.
 */
function validateScriptlet(rule: string, product: ValidationPlatform | null): string[] {
    const context = new ValidationContext();
    const node = parseAst(rule);

    if (node.type !== CosmeticRuleType.ScriptletInjectionRule) {
        throw new Error(`${rule} is no scriptlet rule`);
    }

    scriptletsCompatibilityTable.validate(node.body, context, product ? Platform[product] : undefined);
    return (context.issues ?? []).map(({ messageId }) => messageId);
}

describe('names of the problems of a rule', () => {
    it('has an example for every name of every message, and no others', () => {
        const texts: Record<string, string> = { ...VALIDATION_ERROR_PREFIX, ...RULE_VALIDATION_MESSAGE };
        const known = new Set(Object.values(texts));
        const names = Object.entries(PROBLEM_NAMES).map(([message, value]) => [texts[message], value] as const);

        expect(listPairs(PROBLEM_CASES
            .filter(({ message }) => known.has(message))
            .map((example) => [example.message, [example]]))).toEqual(
            listPairs(names.filter(([message]) => !MESSAGES_WITHOUT_EXAMPLE.includes(message))),
        );
    });

    it('has an example for every name of every message about a scriptlet call, and no others', () => {
        const names = Object.entries(SCRIPTLET_PROBLEM_NAMES);

        expect(listPairs(SCRIPTLET_PROBLEM_CASES.map((example) => [example.message, [example]]))).toEqual(
            listPairs(names.filter(([message]) => !MESSAGES_WITHOUT_EXAMPLE.includes(message))),
        );
    });

    it.each(['kind', 'code'] as const)('has an example for every %s of the contract', (field) => {
        const name = field === 'kind' ? 'RuleProblemKind' : 'RuleProblemCode';
        const values = [...ContractModel.load().getValueSet(ContractEntry.Root, name).values()];
        const examples = [...PROBLEM_CASES, ...NEW_PROBLEM_CASES, ...SCRIPTLET_PROBLEM_CASES];
        const used = new Set<string | number>(examples.map((example) => example[field]));

        expect(values.filter((value) => !used.has(value))).toEqual([]);
    });

    it.each(NEW_PROBLEM_CASES)('$product: $rule is no problem in 5.x', ({ rule, product }) => {
        expect(validateText(rule, product)).toEqual([]);
    });

    it.each(SCRIPTLET_PROBLEM_CASES)('$product: $rule gives $message', ({ rule, product, message }) => {
        expect(validateScriptlet(rule, product)).toEqual([message]);
    });

    it.each(ACCEPTED_CONDITIONS)('%s is no problem for %s', (rule, product) => {
        expect(validateText(rule, product)).toEqual([]);
    });

    it.fails.each([
        ...PROBLEM_CASES,
        ...NEW_PROBLEM_CASES,
    ])('[v6-architecture] $product: $rule gives $kind and $code — remove `fails` if this passes', ({
        rule, product, severity, kind, code,
    }) => {
        expect(validateText(rule, product)).toEqual([expect.objectContaining({ severity, kind, code })]);
    });

    it.each(PROBLEM_CASES)('$product: $rule has the message of 5.x', ({
        rule, product, message, severity,
    }) => {
        const problems = validateText(rule, product);

        expect(problems).toHaveLength(1);
        expect(problems[0].severity).toBe(severity);
        expect(problems[0].message).toContain(message.replace('%s ', ''));
    });
});
