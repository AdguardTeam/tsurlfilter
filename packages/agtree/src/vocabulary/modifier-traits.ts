/**
 * @file What a product allows for a modifier.
 */

/**
 * Traits of a modifier in a product. A missing one is `false`.
 */
export interface ModifierTraits {
    /**
     * The product does not have the modifier any more.
     */
    readonly isRemoved?: true;

    /**
     * The product will remove the modifier.
     */
    readonly isDeprecated?: true;

    /**
     * The modifier cannot be in an exception rule.
     */
    readonly isBlockOnly?: true;

    /**
     * The modifier can be only in an exception rule.
     */
    readonly isExceptionOnly?: true;

    /**
     * The modifier can have a `~`.
     */
    readonly isNegatable?: true;

    /**
     * The modifier can have a value.
     */
    readonly hasValue?: true;

    /**
     * The modifier must have a value in a blocking rule.
     */
    readonly needsValue?: true;

    /**
     * The modifier must have a value in an exception rule.
     */
    readonly needsValueInException?: true;
}
