import { describe, expect, it } from 'vitest';

import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { Platform } from '../../src/compatibility-tables/platform';
import { modifierValidator } from '../../src/validator';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';
import { MODIFIER_NAMES, ModifierId } from '../../src/vocabulary/generated/modifiers';
import {
    checkCombination,
    checkModifierName,
    type CombinationResult,
    findModifierId,
    getValueGrammar,
} from '../../src/vocabulary/modifiers';
import { ProductCode } from '../../src/vocabulary/products';
import { CombinationCheck, ModifierCheck, ValueGrammar } from '../../src/vocabulary/verdicts';
import { guaranteeTitle } from '../api/contract';
import { validateText } from '../api/validator-v5';
import type { ValidationPlatform } from '../cases/_schema';
import { SeededRandom } from '../fuzz/random';

import { readModifierFiles } from './modifier-files';

const PRODUCTS = Object.entries(ProductCode) as [ValidationPlatform, ProductCode][];
const MODIFIERS = readModifierFiles();
const IDS = MODIFIERS.map((_, id) => id as ModifierId);
const BOTH = [false, true];

/**
 * Start of the message of the validator for each verdict.
 */
const MESSAGES: readonly (readonly [string, ModifierCheck])[] = [
    [VALIDATION_ERROR_PREFIX.NOT_EXISTENT, ModifierCheck.Unknown],
    [VALIDATION_ERROR_PREFIX.REMOVED, ModifierCheck.Removed],
    [VALIDATION_ERROR_PREFIX.NOT_SUPPORTED.replace('%s', ''), ModifierCheck.NotSupported],
    [VALIDATION_ERROR_PREFIX.BLOCK_ONLY, ModifierCheck.BlockOnly],
    [VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY, ModifierCheck.ExceptionOnly],
    [VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER, ModifierCheck.NotNegatable],
    [VALIDATION_ERROR_PREFIX.VALUE_REQUIRED, ModifierCheck.ValueRequired],
    [VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN, ModifierCheck.ValueForbidden],
];

/**
 * A modifier in a rule.
 */
type RuleModifier = readonly [id: ModifierId, isNegated: boolean];

/**
 * Asks the validator about one modifier.
 *
 * @param name Name of the modifier.
 * @param product Product.
 * @param negated Whether the modifier has a `~`.
 * @param exception Whether it is in an exception rule.
 * @param hasValue Whether it has a value.
 *
 * @returns Verdict. A problem of the value itself is ignored.
 */
function validateModifier(
    name: string,
    product: ValidationPlatform,
    negated: boolean,
    exception: boolean,
    hasValue: boolean,
): ModifierCheck {
    const platform = Platform[product];
    const { error, warn } = modifierValidator.validate([platform], {
        type: 'Modifier',
        name: { type: 'Value', value: name },
        exception: negated,
        ...(hasValue && { value: { type: 'Value', value: 'a' } }),
    }, exception);
    const verdict = MESSAGES.find(([message]) => error?.includes(message))?.[1];
    const deprecation = modifiersCompatibilityTable.query(name, platform)?.deprecationMessage?.replace('\n', ' ');

    return verdict ?? (deprecation && warn?.includes(deprecation) ? ModifierCheck.Deprecated : ModifierCheck.Ok);
}

/**
 * Checks modifiers together.
 *
 * @param modifiers Modifiers of the rule.
 * @param product Product.
 *
 * @returns Verdict and the positions of the pair.
 */
function check(modifiers: readonly RuleModifier[], product: ProductCode): [CombinationCheck, number, number] {
    const ids = Int32Array.from(modifiers, ([id]) => id);
    const negated = Uint8Array.from(modifiers, ([, isNegated]) => Number(isNegated));
    const out: CombinationResult = { first: 9, second: 9 };
    const verdict = checkCombination(ids, negated, modifiers.length, false, product, out);
    return [verdict, out.first, out.second];
}

/**
 * Gets the main name of a modifier.
 *
 * @param id Modifier.
 * @param product Product.
 *
 * @returns Name for the product, or the name of the file if the product does not have the modifier.
 */
function getName(id: ModifierId, product: ValidationPlatform): string {
    return MODIFIERS[id].names.get(Platform[product].toString())?.[0] ?? MODIFIERS[id].file;
}

describe('findModifierId()', () => {
    it('finds the modifier of every name in the tables', () => {
        const found = new Set<string>();

        for (const [id, { names }] of MODIFIERS.entries()) {
            for (const [product, productNames] of names) {
                for (const name of productNames.filter((text) => !text.startsWith('~'))) {
                    // The only name of two modifiers
                    const isAlias = name === 'object-subrequest' && product.startsWith('ubo');
                    expect(findModifierId(name), name).toBe(isAlias ? ModifierId.ObjectSubrequest : id);
                    found.add(name);
                }
            }
        }

        expect([...found].sort()).toEqual(MODIFIER_NAMES);
    });

    it.each([
        ['', ModifierId.Unknown],
        ['~third-party', ModifierId.Unknown],
        ['Script', ModifierId.Unknown],
        ['scrip', ModifierId.Unknown],
        ['scripts', ModifierId.Unknown],
        ['_', ModifierId.Noop],
        ['____', ModifierId.Noop],
        ['__a', ModifierId.Unknown],
    ])('gives the modifier of `%s`', (name, id) => {
        expect(findModifierId(name)).toBe(id);
        // The characters around the name are not a part of it
        expect(findModifierId(`a_${name}_t`, 2, 2 + name.length)).toBe(id);
    });
});

describe('getValueGrammar()', () => {
    it('gives `None` for exactly the modifiers that have no value in any product', () => {
        for (const id of IDS) {
            const hasValue = PRODUCTS.some(([product]) => (
                modifiersCompatibilityTable.query(getName(id, product), Platform[product])?.assignable
            ));
            expect(getValueGrammar(id) !== ValueGrammar.None, MODIFIERS[id].file).toBe(hasValue);
        }
    });

    it('gives the grammar of the values that can be split', () => {
        const grammars = IDS
            .filter((id) => getValueGrammar(id) !== ValueGrammar.None && getValueGrammar(id) !== ValueGrammar.Opaque)
            .map((id) => [MODIFIERS[id].file, getValueGrammar(id)]);

        expect(Object.fromEntries(grammars)).toEqual({
            app: ValueGrammar.PipeList,
            denyallow: ValueGrammar.DomainList,
            domain: ValueGrammar.DomainList,
            method: ValueGrammar.PipeList,
            redirect: ValueGrammar.ResourceName,
            'redirect-rule': ValueGrammar.ResourceName,
            removeparam: ValueGrammar.RemoveParam,
            replace: ValueGrammar.RegexSubstitution,
            stealth: ValueGrammar.PipeList,
            to: ValueGrammar.DomainList,
            top: ValueGrammar.DomainList,
        });
    });

    it('gives `Opaque` for an unknown modifier', () => {
        expect(getValueGrammar(ModifierId.Unknown)).toBe(ValueGrammar.Opaque);
    });
});

describe('checkModifierName()', () => {
    it.each(PRODUCTS)('gives the verdict of the validator for %s', (product, code) => {
        const differences: string[] = [];
        const verdicts = new Set<ModifierCheck>();

        for (const name of [...MODIFIER_NAMES, '___', 'unknown', '']) {
            for (const negated of BOTH) {
                for (const exception of BOTH) {
                    for (const hasValue of BOTH) {
                        const verdict = checkModifierName(name, code, negated, exception, hasValue);
                        const expected = validateModifier(name, product, negated, exception, hasValue);
                        verdicts.add(verdict);
                        if (verdict !== expected) {
                            differences.push(`${name} ${negated} ${exception} ${hasValue}: ${verdict} ${expected}`);
                        }
                    }
                }
            }
        }

        expect(differences).toEqual([]);
        expect(verdicts.size).toBeGreaterThan(3);
    });

    it('reads the name as written', () => {
        expect(checkModifierName('Script', ProductCode.AdgExtChrome, false, false, false)).toBe(ModifierCheck.Unknown);
        expect(checkModifierName('~script', ProductCode.AdgExtChrome, false, false, false)).toBe(ModifierCheck.Unknown);
    });

    it.each([0, 35, 1.5, NaN])('throws for the product %s', (product) => {
        expect(() => checkModifierName('script', product as ProductCode, false, false, false)).toThrow(TypeError);
    });
});

describe('checkCombination()', () => {
    it(guaranteeTitle('vocabulary.combinations'), () => {
        const modifiers = IDS.flatMap((id) => BOTH.map((isNegated): RuleModifier => [id, isNegated]));
        const differences: string[] = [];

        for (const [product, code] of PRODUCTS) {
            const platform = Platform[product];
            const names = modifiers.map(([id, isNegated]) => `${isNegated ? '~' : ''}${getName(id, product)}`);
            const tableNames = modifiers.map(([id]) => {
                const name = getName(id, product);
                return modifiersCompatibilityTable.query(name, platform)?.name ?? name;
            });
            const conflicts = modifiers.map(([id]) => (
                new Set(modifiersCompatibilityTable.findConflicts(getName(id, product), names, platform))
            ));
            const getVerdict = (index: number, other: number): CombinationCheck => {
                if (!conflicts[index].has(names[other])) {
                    return CombinationCheck.Ok;
                }
                return modifiersCompatibilityTable.query(tableNames[index], platform)?.inverseConflicts
                    ? CombinationCheck.OnlyWith
                    : CombinationCheck.Conflict;
            };

            for (const [index, modifier] of modifiers.entries()) {
                for (let other = index + 1; other < modifiers.length; other += 1) {
                    // The next tests repeat a modifier
                    if (tableNames[index] !== tableNames[other]) {
                        const both = [getVerdict(index, other), getVerdict(other, index)];
                        const expected = [CombinationCheck.Conflict, CombinationCheck.OnlyWith]
                            .find((verdict) => both.includes(verdict)) ?? CombinationCheck.Ok;
                        const positions = expected === CombinationCheck.Ok ? [-1, -1] : [0, 1];
                        const result = check([modifier, modifiers[other]], code).join();
                        const reverse = check([modifiers[other], modifier], code).join();

                        if (result !== reverse || result !== [expected, ...positions].join()) {
                            differences.push(`${product} ${names[index]},${names[other]}: ${result} ${reverse}`);
                        }
                    }
                }
            }
        }

        expect(differences).toEqual([]);
    });

    it('accepts a repeated modifier like the validator', () => {
        const differences: string[] = [];

        for (const [product, code] of PRODUCTS) {
            for (const id of IDS) {
                const name = getName(id, product);
                for (const start of ['', '~']) {
                    const isRepeated = validateText(`||example.org^$${start}${name},${name}`, product)
                        .some(({ message }) => message.startsWith(RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER));
                    const [verdict] = check([[id, start !== ''], [id, false]], code);
                    if (verdict !== (isRepeated ? CombinationCheck.Duplicate : CombinationCheck.Ok)) {
                        differences.push(`${product} ${start}${name}: ${verdict}`);
                    }
                }
            }
        }

        expect(differences).toEqual([]);
    });

    it('treats `object-subrequest` as `object` for uBlock Origin', () => {
        const modifiers: RuleModifier[] = [[ModifierId.ObjectSubrequest, false], [ModifierId.Object, false]];

        expect(check(modifiers, ProductCode.UboExtFirefox)).toEqual([CombinationCheck.Duplicate, 0, 1]);
        expect(check(modifiers, ProductCode.AdgExtFirefox)).toEqual([CombinationCheck.Ok, -1, -1]);
        for (const id of [ModifierId.ObjectSubrequest, ModifierId.Object]) {
            expect(check([[id, false], [ModifierId.Mp4, false]], ProductCode.UboExtFirefox))
                .toEqual([CombinationCheck.Conflict, 0, 1]);
        }
    });

    it('accepts an unknown modifier, except next to one that allows only certain others', () => {
        const unknown: RuleModifier = [ModifierId.Unknown, false];

        expect(check([unknown, unknown], ProductCode.UboExtFirefox)).toEqual([CombinationCheck.Ok, -1, -1]);
        expect(check([unknown, [ModifierId.Csp, false]], ProductCode.UboExtFirefox))
            .toEqual([CombinationCheck.Ok, -1, -1]);
        expect(check([unknown, [ModifierId.Permissions, false]], ProductCode.AdgExtChrome))
            .toEqual([CombinationCheck.OnlyWith, 0, 1]);
    });

    it('reports the first pair of a long list', () => {
        const random = new SeededRandom(1);
        // Few products and modifiers, so that a list has several problems and repeated modifiers
        const products = [ProductCode.AdgOsWindows, ProductCode.AdgExtChrome, ProductCode.AdgDnsApps];
        const seen = new Set<string>();

        for (let i = 0; i < 3000; i += 1) {
            const product = random.pick(products);
            const pool = Array.from(
                { length: 2 + random.integer(6) },
                (): RuleModifier => [random.pick(IDS), random.pick(BOTH)],
            );
            const modifiers = Array.from({ length: random.integer(9) }, () => random.pick(pool));
            const pairs = modifiers.flatMap((first, index) => modifiers.slice(index + 1).map((second, offset) => (
                [check([first, second], product)[0], index, index + 1 + offset] as const
            )));
            const expected = pairs.find(([verdict]) => verdict !== CombinationCheck.Ok)
                ?? [CombinationCheck.Ok, -1, -1];

            expect(check(modifiers, product)).toEqual(expected);
            seen.add(expected.slice(0, 2).join());
        }

        expect([...seen]).toEqual(expect.arrayContaining([
            'Ok,-1',
            'Conflict,0',
            'Conflict,2',
            'OnlyWith,1',
            'Duplicate,1',
        ]));
    });

    it('checks a modifier with a `~` and without one separately', () => {
        const permissions: RuleModifier = [ModifierId.Permissions, false];

        expect(check(
            [[ModifierId.FirstParty, false], [ModifierId.FirstParty, true], permissions],
            ProductCode.AdgExtChrome,
        )).toEqual([CombinationCheck.OnlyWith, 1, 2]);
        expect(check(
            [[ModifierId.ThirdParty, true], [ModifierId.ThirdParty, false], permissions],
            ProductCode.AdgExtChrome,
        )).toEqual([CombinationCheck.OnlyWith, 1, 2]);
    });

    it('reads only `count` modifiers', () => {
        const ids = Int32Array.of(ModifierId.Csp, ModifierId.Script);
        const out: CombinationResult = { first: 9, second: 9 };

        expect(checkCombination(ids, new Uint8Array(2), 2, false, ProductCode.UboExtFirefox, out))
            .toBe(CombinationCheck.Conflict);
        expect(checkCombination(ids, new Uint8Array(2), 1, false, ProductCode.UboExtFirefox, out))
            .toBe(CombinationCheck.Ok);
        expect(out).toEqual({ first: -1, second: -1 });
    });

    it.each([0, 35, 1.5, NaN])('throws for the product %s', (product) => {
        expect(() => check([], product as ProductCode)).toThrow(TypeError);
    });
});
