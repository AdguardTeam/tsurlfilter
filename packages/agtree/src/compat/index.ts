/**
 * @file V4-compatible parser API.
 *
 * The v4-compatible `RuleParser` entry point lives here instead of in the
 * `./parser` subpath, and `FilterListPipeline` replaces v4's `FilterListParser`.
 * The `./parser` subpath is the light structural layer and must
 * not pull the AST builders, the node barrel and the walker into the module
 * graph (F-015). The package root still re-exports `RuleParser`, marked
 * `@deprecated`, so existing imports keep working until `@adguard/scriptlets`
 * ships a v5 build (D-14).
 */

export { RuleParser, defaultParserOptions } from './rule-parser';
export type { LegacyParserOptions, OnParseError } from './rule-parser';
