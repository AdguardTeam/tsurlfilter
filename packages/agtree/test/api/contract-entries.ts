/**
 * @file Public entries of the planned 6.0.0 package, as data.
 *
 * The entries of `CONTRACT_FILES` have a file in `contract/`. The entries of `ROOT_SLICES` are parts of the root entry:
 * they export the same objects under the same names. `contract-declarations.test.ts` checks that the names exist and
 * that none is missing.
 */

/**
 * Export path of an entry, as in `exports` of `package.json`.
 */
export enum ContractEntry {
    Root = '.',
    Cursor = './cursor',
    Vocabulary = './vocabulary',
    Values = './values',
    Css = './css',
    Converter = './converter',
    Generator = './generator',
    Validator = './validator',
    Walker = './walker',
    Utils = './utils',
    CompatibilityTables = './compatibility-tables',
}

/**
 * Files of the entries that have one in `contract/`, relative to the package directory.
 */
export const CONTRACT_FILES: Readonly<Partial<Record<ContractEntry, string>>> = {
    [ContractEntry.Root]: 'contract/index.d.ts',
    [ContractEntry.Cursor]: 'contract/cursor.d.ts',
    [ContractEntry.Vocabulary]: 'contract/vocabulary.d.ts',
    [ContractEntry.Values]: 'contract/values.d.ts',
    [ContractEntry.Css]: 'contract/css.d.ts',
    [ContractEntry.Converter]: 'contract/converter.d.ts',
};

/**
 * Names that the root entry exports from the file of another entry, as in its export list. A name with `type` is no
 * value there, even if the other entry has a value with this name.
 */
export const ROOT_REEXPORTS: Readonly<Partial<Record<ContractEntry, readonly string[]>>> = {
    [ContractEntry.Vocabulary]: [
        'CombinationCheck',
        'ModifierCheck',
        'ProductCode',
        'ProductGroup',
        'productGroups',
        'productNames',
    ],
    [ContractEntry.Css]: [
        'CssDialect',
        'parseCssDeclarationList',
        'parseCssSelectorList',
        'type CssAttributeSelectorOperatorValue',
        'type CssFragmentOptions',
        'type CssSelectorCombinatorValue',
        'type CssSelectorListOptions',
        'type CssTokenLimit',
    ],
    [ContractEntry.Converter]: [
        'ConversionDiagnosticCode',
        'ConversionStatus',
        'ConversionTarget',
        'convertFilterList',
        'convertRule',
        'convertRuleText',
        'getConversionMessage',
        'getConvertedForms',
        'getConverterFingerprint',
        'getModifierAliases',
        'listConversionToText',
        'parseConversionSourceMap',
        'type ConversionDiagnostic',
        'type ConversionOutcomeBase',
        'type ListConversion',
        'type ListConversionOptions',
        'type RuleNodeConversion',
        'type RuleTextConversion',
        'type RuleTextDiagnostic',
        'type StoredConversionSourceMap',
    ],
};

/**
 * Functions and constants of the entries that are parts of the root entry. An entry also exports the types that their
 * signatures need; all of them are exported from the root entry too.
 */
export const ROOT_SLICES: Readonly<Partial<Record<ContractEntry, readonly string[]>>> = {
    [ContractEntry.Generator]: [
        'generateCosmeticRuleBody',
        'generateCssBlockContents',
        'generateCssDeclarationList',
        'generateCssSelectorList',
        'generateCssStylesheet',
        'generateFilterList',
        'generateNetworkPattern',
        'generateRule',
        'generateScriptletCall',
    ],
    [ContractEntry.Validator]: [
        'CombinationCheck',
        'ModifierCheck',
        'ProductCode',
        'RuleProblemCode',
        'RuleProblemKind',
        'RuleProblemSeverity',
        'getModifierCheckMessage',
        'getSupportedProducts',
        'validateModifier',
        'validateRule',
    ],
    [ContractEntry.Walker]: [
        'WalkAction',
        'childKeys',
        'cloneNode',
        'detachNode',
        'find',
        'findAll',
        'findLast',
        'walk',
    ],
    [ContractEntry.Utils]: [
        'ADBLOCK_URL_SEPARATOR',
        'ADBLOCK_URL_SEPARATOR_REGEX',
        'ADBLOCK_URL_START',
        'ADBLOCK_URL_START_REGEX',
        'DomainUtils',
        'LogicalExpressionUtils',
        'NATIVE_CSS_PSEUDO_CLASSES',
        'PositionProvider',
        'QuoteType',
        'QuoteUtils',
        'RegExpUtils',
        'SPECIAL_PSEUDO_CLASS_NAMES',
        'collectRegexValueRegions',
        'getCssInjectionMarkers',
        'hasNativeCssPseudoClass',
        'isModifierListStart',
        'unescapeParameter',
    ],
    [ContractEntry.CompatibilityTables]: [
        'ExtendedCssPseudoClassArgumentType',
        'ExtendedCssPseudoClassParentheses',
        'ProductCode',
        'ProductGroup',
        'extendedCssPseudoClassesCompatibilityTable',
        'modifiersCompatibilityTable',
        'productGroups',
        'productNames',
        'redirectsCompatibilityTable',
        'scriptletsCompatibilityTable',
    ],
};

/**
 * Entry points before 6.0.0. The list is fixed, because `package.json` gets the entries of 6.0.0.
 */
export const OLD_ENTRIES: readonly string[] = [
    '.',
    './compat',
    './converter',
    './generator',
    './parser',
    './utils',
    './walker',
];

/**
 * Those of the {@link OLD_ENTRIES} that 6.0.0 does not have.
 */
export const REMOVED_ENTRIES: readonly string[] = ['./compat', './parser'];
