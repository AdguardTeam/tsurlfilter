/**
 * @file Answers of the modifier checks, and the grammars of modifier values.
 */

/**
 * Grammar of the value of a modifier.
 */
export const ValueGrammar = {
    /**
     * The modifier takes no value.
     */
    None: 'None',

    /**
     * Text without a public grammar, for example of `$cookie`, `$csp`, `$header`, `$permissions`, `$urltransform`.
     */
    Opaque: 'Opaque',

    /**
     * Domains, separated by `|`.
     */
    DomainList: 'DomainList',

    /**
     * Other items, separated by `|`.
     */
    PipeList: 'PipeList',

    /**
     * A regular expression and its replacement.
     */
    RegexSubstitution: 'RegexSubstitution',

    /**
     * The name of a query parameter, or a regular expression.
     */
    RemoveParam: 'RemoveParam',

    /**
     * The name of a resource.
     */
    ResourceName: 'ResourceName',
} as const;

/**
 * One of the grammars.
 */
// intentionally naming the variable the same as the type
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type ValueGrammar = typeof ValueGrammar[keyof typeof ValueGrammar];

/**
 * Verdict about one modifier. `Ok` means that no other verdict applies. If several others apply, the first one in the
 * order of the members is returned.
 */
export const ModifierCheck = {
    Ok: 'Ok',

    /**
     * No product knows the modifier.
     */
    Unknown: 'Unknown',

    /**
     * The product had the modifier and removed it.
     */
    Removed: 'Removed',

    /**
     * Only other products support the modifier.
     */
    NotSupported: 'NotSupported',
    BlockOnly: 'BlockOnly',
    ExceptionOnly: 'ExceptionOnly',
    NotNegatable: 'NotNegatable',
    ValueRequired: 'ValueRequired',
    ValueForbidden: 'ValueForbidden',

    /**
     * The value does not have the right form, for example `$domain=a.com||b.com`. Only the validator gives this,
     * because the checks of the vocabulary do not read the value.
     */
    InvalidValue: 'InvalidValue',

    /**
     * The product supports the modifier, and will remove it.
     */
    Deprecated: 'Deprecated',
} as const;

/**
 * One of the verdicts about a modifier.
 */
// intentionally naming the variable the same as the type
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type ModifierCheck = typeof ModifierCheck[keyof typeof ModifierCheck];

/**
 * Verdict about the modifiers of a rule together.
 */
export const CombinationCheck = {
    /**
     * No other verdict applies.
     */
    Ok: 'Ok',

    /**
     * The two modifiers exclude each other.
     */
    Conflict: 'Conflict',

    /**
     * One of the two modifiers allows only certain others, and the other one is none of them.
     */
    OnlyWith: 'OnlyWith',

    /**
     * The modifier may occur only once.
     */
    Duplicate: 'Duplicate',
} as const;

/**
 * One of the verdicts about several modifiers.
 */
// intentionally naming the variable the same as the type
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type CombinationCheck = typeof CombinationCheck[keyof typeof CombinationCheck];
