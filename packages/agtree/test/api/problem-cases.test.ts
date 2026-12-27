import { describe, expect, it } from 'vitest';

import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { Platform } from '../../src/compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { CosmeticRuleType, NetworkRuleType } from '../../src/nodes';
import { ValidationPlatform } from '../cases/_schema';
import { parseAst } from '../helpers/parse';

import { CombinationVerdict } from './combination-cases';
import { ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import {
    ACCEPTED_CONDITIONS,
    MESSAGE_WITHOUT_EXAMPLE,
    MESSAGES,
    NEW_PROBLEM_CASES,
    PROBLEM_CASES,
    PROBLEM_NAMES,
    type ProblemName,
    SCRIPTLET_PROBLEM_CASES,
    SCRIPTLET_PROBLEM_NAMES,
    ScriptletMessage,
} from './problem-cases';
import { getCombinationVerdict, listModifierFiles, validateText } from './validator-v5';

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

/**
 * Reads the modifiers of a network rule.
 *
 * @param rule Text of the rule.
 *
 * @returns Names of the modifiers, with the `~` of a negated one.
 */
function getModifierNames(rule: string): string[] {
    const node = parseAst(rule);

    if (node.type !== NetworkRuleType.NetworkRule) {
        throw new Error(`${rule} is no network rule`);
    }

    return (node.modifiers?.children ?? []).map(({ exception, name }) => `${exception ? '~' : ''}${name.value}`);
}

describe('names of the problems of a rule', () => {
    it('has an example for every name of every message, and no others', () => {
        const texts: Record<string, string> = MESSAGES;
        const names = Object.entries(PROBLEM_NAMES).map(([message, value]) => [texts[message], value] as const);

        expect(listPairs(PROBLEM_CASES.map((example) => [example.message, [example]]))).toEqual(listPairs(names));
    });

    it('has an example for every name of every message that a scriptlet call can give, and no others', () => {
        const names = Object.entries(SCRIPTLET_PROBLEM_NAMES)
            .filter(([message]) => message !== MESSAGE_WITHOUT_EXAMPLE);

        expect(listPairs(SCRIPTLET_PROBLEM_CASES.map((example) => [example.message, [example]])))
            .toEqual(listPairs(names));
    });

    it('has every deprecation text of the compatibility data', () => {
        const products = Object.values(ValidationPlatform).map((product) => Platform[product]);
        const texts = listModifierFiles().flatMap((name) => (
            products.map((product) => modifiersCompatibilityTable.query(name, product)?.deprecationMessage ?? '')
        ));
        const known = [MESSAGES.DEPRECATED, MESSAGES.DEPRECATED_NO_EFFECT];

        expect(texts.filter((text) => text !== '' && !known.some((message) => text.includes(message)))).toEqual([]);
    });

    it.each(['kind', 'code'] as const)('has an example for every %s of the contract', (field) => {
        const name = field === 'kind' ? 'RuleProblemKind' : 'RuleProblemCode';
        const values = [...ContractModel.load().getValueSet(ContractEntry.Root, name).values()];
        const examples = [...PROBLEM_CASES, ...NEW_PROBLEM_CASES, ...SCRIPTLET_PROBLEM_CASES];
        const used = new Set<string | number>(examples.map((example) => example[field]));

        expect(values.filter((value) => !used.has(value))).toEqual([]);
    });

    it.each([
        ['Modifier', 'ModifierCheck'],
        ['Combination', 'CombinationCheck'],
    ])('has an example for every code of the kind %s', (kind, checkName) => {
        const codes = [...ContractModel.load().getValueSet(ContractEntry.Vocabulary, checkName).values()];
        const used = new Set<string | number>(
            [...PROBLEM_CASES, ...NEW_PROBLEM_CASES].filter((example) => example.kind === kind).map(({ code }) => code),
        );

        expect(codes.filter((code) => !used.has(code))).toEqual([CombinationVerdict.Ok]);
    });

    // These messages have two names, so the tables of 5.x have to tell which one an example gets
    it.each(PROBLEM_CASES.filter(({ message }) => message === MESSAGES.CONFLICTS_WITH))(
        '$product: $rule is the problem $code',
        ({ rule, product, code }) => {
            expect(getCombinationVerdict(getModifierNames(rule), product)).toBe(code);
        },
    );

    it.each([
        ...PROBLEM_CASES.filter(({ message }) => message === MESSAGES.UNKNOWN_SCRIPTLET),
        ...SCRIPTLET_PROBLEM_CASES.filter(({ message }) => message === ScriptletMessage.NotSupported),
    ])('$product: $rule is the problem $code', ({ rule, code }) => {
        // Without a product, the table looks for the scriptlet in all products
        const isUnknown = validateScriptlet(rule, null).includes(ScriptletMessage.NotFound);

        expect(code).toBe(isUnknown ? 'UnknownScriptlet' : 'ScriptletNotSupported');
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
