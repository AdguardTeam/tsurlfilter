import { describe, expect, it } from 'vitest';

import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { Platform } from '../../src/compatibility-tables/platform';
import { RULE_VALIDATION_MESSAGE } from '../../src/validator/constants';
import { checkCombination, findModifierId } from '../../src/vocabulary/modifiers';
import { ProductCode } from '../../src/vocabulary/products';
import type { CombinationCheck } from '../../src/vocabulary/verdicts';
import { ValidationPlatform } from '../cases/_schema';

import { COMBINATION_CASES, CombinationVerdict, REPEATED_DOMAIN_CASES } from './combination-cases';
import { ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import { getCombinationVerdict, listModifierFiles, validateText } from './validator-v5';

/**
 * Checks modifiers with `checkCombination()`.
 *
 * @param modifiers Names of the modifiers, with the `~` of a negated one.
 * @param product Name of the product.
 *
 * @returns Verdict.
 */
function checkNames(modifiers: readonly string[], product: ValidationPlatform): CombinationCheck {
    const ids = Int32Array.from(modifiers, (name) => findModifierId(name.replace('~', '')));
    const negated = Uint8Array.from(modifiers, (name) => Number(name.startsWith('~')));
    const code = ProductCode[product as keyof typeof ProductCode];
    return checkCombination(ids, negated, ids.length, false, code, { first: 0, second: 0 });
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
        const names = listModifierFiles().filter((name) => products.some((product) => (
            modifiersCompatibilityTable.findConflicts(name, ['~script'], product).length > 0
        )));
        const examples = COMBINATION_CASES
            .filter(({ modifiers, verdict }) => modifiers[1] === '~script' && verdict !== CombinationVerdict.Ok)
            .map(({ modifiers }) => modifiers[0]);

        expect(examples.sort()).toEqual(names.sort());
    });

    it.each(COMBINATION_CASES)('$product: $modifiers gives $verdict', ({ product, modifiers, verdict }) => {
        expect(getCombinationVerdict(modifiers, product)).toBe(verdict);
        expect(getCombinationVerdict([...modifiers].reverse(), product)).toBe(verdict);
        expect(checkNames(modifiers, product)).toBe(verdict);
        expect(checkNames([...modifiers].reverse(), product)).toBe(verdict);
    });
});

describe('two $domain lists in a rule', () => {
    it.each(REPEATED_DOMAIN_CASES)('$product: checkCombination() gives $combination for $rule', (example) => {
        expect(checkNames(['domain', 'domain'], example.product)).toBe(example.combination);
    });

    it.each(REPEATED_DOMAIN_CASES)('$product: $rule gives $validation', ({ product, rule, validation }) => {
        const messages = validateText(rule, product).map(({ message }) => message);

        expect(messages).toEqual(validation === CombinationVerdict.Ok
            ? []
            : [`${RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER}: 'domain'`]);
    });
});
