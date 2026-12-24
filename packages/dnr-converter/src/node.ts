/**
 * @file Node.js-only helpers for `@adguard/dnr-converter`.
 *
 * Kept out of the main entry point, because `regexValidatorNode` loads
 * `@adguard/re2-wasm`, a peer dependency that browser consumers do not have.
 */

export { re2Validator } from './re2-regexp/re2-validator';
export { regexValidatorNode } from './re2-regexp/regex-validator-node';
