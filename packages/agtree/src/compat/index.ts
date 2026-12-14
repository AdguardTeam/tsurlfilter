/**
 * @file V4-compatible parser API.
 *
 * The v4-compatible `RuleParser` entry point lives here, and
 * `FilterListPipeline` replaces v4's `FilterListParser`. The shim is
 * deprecated: new code should use `RuleParserPipeline` and
 * `FilterListPipeline`. It is re-exported from the package root and from
 * `./parser` (where legacy consumers import it from) until
 * `@adguard/scriptlets` ships a v6-compatible build (D-14).
 */

export { RuleParser, defaultParserOptions } from './rule-parser';
export type { LegacyParserOptions, OnParseError } from './rule-parser';
