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
 * Contract files, relative to the package directory.
 */
export enum ContractFile {
    Root = 'contract/index.d.ts',
    Cursor = 'contract/cursor.d.ts',
    Vocabulary = 'contract/vocabulary.d.ts',
    Values = 'contract/values.d.ts',
    Css = 'contract/css.d.ts',
    Converter = 'contract/converter.d.ts',
}

/**
 * Contract file of every entry that has one.
 */
export const CONTRACT_FILES: Readonly<Partial<Record<ContractEntry, ContractFile>>> = {
    [ContractEntry.Root]: ContractFile.Root,
    [ContractEntry.Cursor]: ContractFile.Cursor,
    [ContractEntry.Vocabulary]: ContractFile.Vocabulary,
    [ContractEntry.Values]: ContractFile.Values,
    [ContractEntry.Css]: ContractFile.Css,
    [ContractEntry.Converter]: ContractFile.Converter,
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
        'QuoteUtils',
        'RegExpUtils',
        'collectRegexValueRegions',
        'getCssInjectionMarkers',
        'hasNativeCssPseudoClass',
        'isModifierListStart',
        'unescapeParameter',
    ],
    [ContractEntry.CompatibilityTables]: [
        'ProductCode',
        'ProductGroup',
        'modifiersCompatibilityTable',
        'productGroups',
        'productNames',
        'redirectsCompatibilityTable',
        'scriptletsCompatibilityTable',
    ],
};

/**
 * Entry points of 5.x that 6.0.0 does not have.
 */
export const REMOVED_ENTRIES: readonly string[] = ['./compat', './parser'];
