/**
 * @file Checks of network rule modifiers. They read generated data, and allocate nothing.
 */

import { CHAR_UNDERSCORE } from '../shared/char-codes';

import {
    CONFLICTS,
    FIRST_ONLY_WITH_LIST,
    LIST_ROWS,
    MODIFIER_LIST_ROWS,
    MODIFIER_NAMES,
    ModifierId,
    MODIFIERS_WITHOUT_NEGATED_TYPES,
    NAME_MODIFIERS,
    NAME_ROWS,
    PRODUCT_COLUMNS,
    REQUEST_TYPES,
    SINGLE_USE_MODIFIERS,
    TRAIT_ROWS,
    TRAITS,
    VALUE_GRAMMARS,
} from './generated/modifiers';
import { NameTable } from './name-table';
import { ProductCode, productGroups } from './products';
import { CombinationCheck, ModifierCheck, ValueGrammar } from './verdicts';

/**
 * Character in a row for a product without the name or the modifier.
 */
const NOT_SUPPORTED = '-';

/**
 * Character in a row for a modifier without a list of conflicts.
 */
const NO_LIST = '.';

/**
 * Character code of the index 0 in a row.
 */
const FIRST_INDEX = 'A'.charCodeAt(0);

/**
 * Positions of two modifiers that cannot be together.
 */
export interface CombinationResult {
    /**
     * Position in `ids`, -1 for `Ok`.
     */
    first: number;

    /**
     * Position in `ids`, -1 for `Ok`.
     */
    second: number;
}

/**
 * Gets the position of a product in the rows of the generated data.
 *
 * @param product Product.
 *
 * @returns Position.
 *
 * @throws TypeError if the value is not a product.
 */
function getColumn(product: ProductCode): number {
    const column = PRODUCT_COLUMNS[product - 1];
    if (column === undefined) {
        throw new TypeError(`Unknown product: ${product}`);
    }
    return column;
}

/**
 * Finds a name in the sorted names.
 *
 * @param source Text that contains the name.
 * @param start Start of the name.
 * @param end End of the name.
 *
 * @returns Index of the name, or -1.
 */
function findName(source: string, start: number, end: number): number {
    // `$_`, `$__` and longer ones are the same modifier
    let underscoresEnd = start;
    while (underscoresEnd < end && source.charCodeAt(underscoresEnd) === CHAR_UNDERSCORE) {
        underscoresEnd += 1;
    }
    const isNoop = underscoresEnd === end && start < end;

    return NameTable.find(MODIFIER_NAMES, source, start, isNoop ? start + 1 : end);
}

/**
 * Gets the entry of a modifier in the rows of the lists.
 *
 * @param id Modifier.
 * @param column Position of the product.
 *
 * @returns One character. A modifier that no product knows is like one that the product does not support.
 */
function getListEntry(id: ModifierId, column: number): string {
    return id === ModifierId.Unknown ? NOT_SUPPORTED : LIST_ROWS[MODIFIER_LIST_ROWS[id]][column];
}

/**
 * Checks whether one modifier allows the other.
 *
 * @param id Modifier whose list is checked.
 * @param other Other modifier.
 * @param isOtherNegated Whether the other modifier has a `~`.
 * @param column Position of the product.
 *
 * @returns Verdict.
 */
function checkList(id: ModifierId, other: ModifierId, isOtherNegated: boolean, column: number): CombinationCheck {
    const entry = getListEntry(id, column);
    if (entry === NOT_SUPPORTED || entry === NO_LIST) {
        return CombinationCheck.Ok;
    }

    let otherId = other;
    if (isOtherNegated) {
        if (REQUEST_TYPES.includes(other) && !MODIFIERS_WITHOUT_NEGATED_TYPES.includes(id)) {
            return CombinationCheck.Ok;
        }
        if (other === ModifierId.FirstParty) {
            otherId = ModifierId.ThirdParty;
        } else if (other === ModifierId.ThirdParty) {
            otherId = ModifierId.FirstParty;
        }
    }

    const list = entry.charCodeAt(0) - FIRST_INDEX;
    const isOnlyWith = list >= FIRST_ONLY_WITH_LIST;
    if (CONFLICTS[list].includes(otherId) === isOnlyWith) {
        return CombinationCheck.Ok;
    }
    return isOnlyWith ? CombinationCheck.OnlyWith : CombinationCheck.Conflict;
}

/**
 * Checks whether a modifier can occur only once in a rule.
 *
 * @param id Modifier.
 * @param product Product.
 *
 * @returns Whether the product rejects the second one.
 */
function isSingleUse(id: ModifierId, product: ProductCode): boolean {
    if (product === ProductCode.AdgDnsApps) {
        return true;
    }
    if (productGroups.UboAny.includes(product)) {
        return id !== ModifierId.Noop;
    }
    return productGroups.AdgOsAny.includes(product) && SINGLE_USE_MODIFIERS.includes(id);
}

/**
 * Gets the modifier that a number means for a product.
 *
 * @param id Modifier.
 * @param product Product.
 *
 * @returns Modifier. For uBlock Origin, `object-subrequest` is an alias of `object`.
 */
function resolveId(id: ModifierId, product: ProductCode): ModifierId {
    return id === ModifierId.ObjectSubrequest && productGroups.UboAny.includes(product) ? ModifierId.Object : id;
}

/**
 * Checks whether a modifier is in the rule before, with or without a `~` like this one. The search starts at the
 * nearest modifier, so all searches together take a time that is linear in the number of the modifiers.
 *
 * @param ids Modifiers of the rule.
 * @param negated Whether the modifiers have a `~`.
 * @param index Position of the modifier.
 *
 * @returns Whether an earlier one is the same.
 */
function isRepeated(ids: Int32Array, negated: Uint8Array, index: number): boolean {
    for (let i = index - 1; i >= 0; i -= 1) {
        if (ids[i] === ids[index] && negated[i] === negated[index]) {
            return true;
        }
    }
    return false;
}

/**
 * Finds the modifier with the name `source[start, end)`. The name is compared as written.
 *
 * @param source Text that contains the name.
 * @param start Start of the name, without the `~`.
 * @param end End of the name.
 *
 * @returns Modifier, or `ModifierId.Unknown`.
 */
export function findModifierId(source: string, start = 0, end = source.length): ModifierId {
    const index = findName(source, start, end);
    return index === -1 ? ModifierId.Unknown : NAME_MODIFIERS[index];
}

/**
 * Gets the grammar of the value of a modifier.
 *
 * @param id Modifier.
 *
 * @returns Grammar.
 */
export function getValueGrammar(id: ModifierId): ValueGrammar {
    return id === ModifierId.Unknown ? ValueGrammar.Opaque : VALUE_GRAMMARS[id];
}

/**
 * Checks a modifier by its name. Every spelling has its own support, and the name is compared as written.
 *
 * @param name Name without the `~`.
 * @param product One concrete product.
 * @param negated Whether the modifier has a `~`.
 * @param exception Whether it is in an exception rule.
 * @param hasValue Whether it has a value.
 *
 * @returns Verdict.
 *
 * @throws TypeError if `product` is not a product.
 */
export function checkModifierName(
    name: string,
    product: ProductCode,
    negated: boolean,
    exception: boolean,
    hasValue: boolean,
): ModifierCheck {
    const column = getColumn(product);
    const index = findName(name, 0, name.length);
    if (index === -1) {
        return ModifierCheck.Unknown;
    }

    const entry = TRAIT_ROWS[NAME_ROWS[index]][column];
    if (entry === NOT_SUPPORTED) {
        return ModifierCheck.NotSupported;
    }

    const traits = TRAITS[entry.charCodeAt(0) - FIRST_INDEX];
    if (traits.isRemoved) {
        return ModifierCheck.Removed;
    }
    if (exception && traits.isBlockOnly) {
        return ModifierCheck.BlockOnly;
    }
    if (!exception && traits.isExceptionOnly) {
        return ModifierCheck.ExceptionOnly;
    }
    if (negated && !traits.isNegatable) {
        return ModifierCheck.NotNegatable;
    }
    if (!hasValue && (exception ? traits.needsValueInException : traits.needsValue)) {
        return ModifierCheck.ValueRequired;
    }
    if (hasValue && !traits.hasValue) {
        return ModifierCheck.ValueForbidden;
    }
    return traits.isDeprecated ? ModifierCheck.Deprecated : ModifierCheck.Ok;
}

/**
 * Checks two modifiers of a rule against each other.
 *
 * @param first First modifier.
 * @param isFirstNegated Whether the first modifier has a `~`.
 * @param second Second modifier.
 * @param isSecondNegated Whether the second modifier has a `~`.
 * @param product Product.
 * @param column Position of the product.
 *
 * @returns Verdict. It is the same for both orders of the modifiers.
 */
function checkPair(
    first: ModifierId,
    isFirstNegated: boolean,
    second: ModifierId,
    isSecondNegated: boolean,
    product: ProductCode,
    column: number,
): CombinationCheck {
    if (first === second) {
        return getListEntry(first, column) !== NOT_SUPPORTED && isSingleUse(first, product)
            ? CombinationCheck.Duplicate
            : CombinationCheck.Ok;
    }

    // One of the two lists is enough for a conflict
    const verdict = checkList(first, second, isSecondNegated, column);
    return verdict === CombinationCheck.Ok ? checkList(second, first, isFirstNegated, column) : verdict;
}

/**
 * Checks the modifiers of a rule against each other. The order of two modifiers does not change their verdict. If
 * several pairs have a problem, the one with the lowest `first`, then the lowest `second`, is reported.
 *
 * A negated modifier can have another verdict: `~third-party` counts as `first-party`, and a negated request type is a
 * type only for some modifiers. Two different `$domain` lists are `Ok` for AdGuard Browser Extension, because this
 * function does not know the values.
 *
 * @param ids Modifiers of the rule.
 * @param negated Whether the modifier at the same position of `ids` has a `~`: 1 if it does, else 0.
 * @param count Number of entries of `ids` and `negated` that are used.
 * @param exception Whether it is an exception rule. No product has a list that depends on it.
 * @param product One concrete product.
 * @param out Receives the positions of the pair.
 *
 * @returns Verdict.
 *
 * @throws TypeError if `product` is not a product.
 */
export function checkCombination(
    ids: Int32Array,
    negated: Uint8Array,
    count: number,
    exception: boolean,
    product: ProductCode,
    out: CombinationResult,
): CombinationCheck {
    const column = getColumn(product);
    const result = out;
    result.first = -1;
    result.second = -1;

    for (let first = 0; first < count; first += 1) {
        // The same modifier before this one had no problem with the ones after it
        if (!isRepeated(ids, negated, first)) {
            for (let second = first + 1; second < count; second += 1) {
                const verdict = checkPair(
                    resolveId(ids[first] as ModifierId, product),
                    negated[first] !== 0,
                    resolveId(ids[second] as ModifierId, product),
                    negated[second] !== 0,
                    product,
                    column,
                );
                if (verdict !== CombinationCheck.Ok) {
                    result.first = first;
                    result.second = second;
                    return verdict;
                }
            }
        }
    }

    return CombinationCheck.Ok;
}
