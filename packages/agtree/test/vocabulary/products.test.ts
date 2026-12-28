import { describe, expect, it } from 'vitest';

import { Platform } from '../../src/compatibility-tables/platform';
import { PlatformExpressionEvaluator } from '../../src/compatibility-tables/platform-expression-evaluator';
import { ModifierId } from '../../src/vocabulary/generated/modifiers';
import {
    ProductCode,
    ProductGroup,
    productGroups,
    productNames,
} from '../../src/vocabulary/products';
import { CombinationCheck, ModifierCheck, ValueGrammar } from '../../src/vocabulary/verdicts';
import { ContractEntry } from '../api/contract-entries';
import { ContractModel } from '../api/contract-model';

describe('value sets of the vocabulary', () => {
    const model = ContractModel.load();

    it.each(Object.entries({
        CombinationCheck,
        ModifierCheck,
        ModifierId,
        ProductCode,
        ProductGroup,
        ValueGrammar,
    }))('%s equals the contract', (name, values) => {
        // The order of the verdicts is a part of the contract
        expect(Object.entries(values)).toEqual([...model.getValueSet(ContractEntry.Vocabulary, name)]);
    });
});

describe('products', () => {
    it('has the names of the platforms', () => {
        const names = Object.keys(ProductCode) as (keyof typeof ProductCode)[];

        expect(Object.fromEntries(names.map((name) => [ProductCode[name], Platform[name].toString()])))
            .toEqual(productNames);
        expect(['any', 'adg_dns_any'].flatMap((text) => PlatformExpressionEvaluator.evaluate(text)))
            .toHaveLength(names.length);
    });

    it.each(Object.values(ProductGroup))('%s has the members of the platform', (group) => {
        const platforms = PlatformExpressionEvaluator.evaluate(Platform[group].toString()).map(String);

        expect(productGroups[group].map((product) => productNames[product]).sort()).toEqual(platforms.sort());
    });
});
