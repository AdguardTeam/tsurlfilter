import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { Platform } from '../../src/compatibility-tables/platform';
import { RULE_VALIDATION_MESSAGE } from '../../src/validator/constants';
import { ValidationPlatform } from '../cases/_schema';

import { COMBINATION_CASES, CombinationVerdict, REPEATED_DOMAIN_CASES } from './combination-cases';
import { ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import { validateText } from './validator-v5';

/**
 * Compatibility tables of the modifiers, one file for each modifier.
 */
const MODIFIERS_DIRECTORY = fileURLToPath(new URL('../../src/compatibility-tables/modifiers', import.meta.url));

/**
 * Gives the verdict of the compatibility tables of 5.x.
 *
 * @param modifiers Names of the modifiers, with the `~` of a negated one.
 * @param product Name of the product.
 *
 * @returns Verdict about the modifiers.
 */
function getVerdict(modifiers: readonly string[], product: ValidationPlatform): CombinationVerdict {
    const platform = Platform[product];

    for (const modifier of modifiers) {
        const others = modifiers.filter((other) => other !== modifier);

        if (modifiersCompatibilityTable.findConflicts(modifier, others, platform).length > 0) {
            return modifiersCompatibilityTable.query(modifier, platform)?.inverseConflicts
                ? CombinationVerdict.OnlyWith
                : CombinationVerdict.Conflict;
        }
    }

    return CombinationVerdict.Ok;
}

describe('combinations with a negated modifier', () => {
    const model = ContractModel.load();

    it('uses the values and the products of the contract', () => {
        const verdicts = [...model.getValueSet(ContractEntry.Vocabulary, 'CombinationCheck').values()];
        const products = [...model.getValueSet(ContractEntry.Vocabulary, 'ProductCode').keys()];

        expect(verdicts).toEqual(expect.arrayContaining(Object.values(CombinationVerdict)));
        expect(products).toEqual(expect.arrayContaining(COMBINATION_CASES.map(({ product }) => product)));
    });

    it('has a case for every modifier that conflicts with ~script', () => {
        const products = Object.values(ValidationPlatform).map((product) => Platform[product]);
        const names = readdirSync(MODIFIERS_DIRECTORY)
            .filter((file) => file.endsWith('.yml'))
            .map((file) => path.basename(file, '.yml'))
            .filter((name) => products.some((product) => (
                modifiersCompatibilityTable.findConflicts(name, ['~script'], product).length > 0
            )));
        const examples = COMBINATION_CASES
            .filter(({ modifiers, verdict }) => modifiers[1] === '~script' && verdict !== CombinationVerdict.Ok)
            .map(({ modifiers }) => modifiers[0]);

        expect(examples.sort()).toEqual(names.sort());
    });

    it.each(COMBINATION_CASES)('$product: $modifiers gives $verdict', ({ product, modifiers, verdict }) => {
        expect(getVerdict(modifiers, product)).toBe(verdict);
        expect(getVerdict([...modifiers].reverse(), product)).toBe(verdict);
    });
});

describe('two $domain lists in a rule', () => {
    for (const { product, rule, combination } of REPEATED_DOMAIN_CASES) {
        it.todo(`[v6-architecture] ${product}: checkCombination() gives ${combination} for ${rule}`);
    }

    it.each(REPEATED_DOMAIN_CASES)('$product: $rule gives $validation', ({ product, rule, validation }) => {
        const messages = validateText(rule, product).map(({ message }) => message);

        expect(messages).toEqual(validation === CombinationVerdict.Ok
            ? []
            : [`${RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER}: 'domain'`]);
    });
});
