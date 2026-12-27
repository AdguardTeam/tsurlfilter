/**
 * @file Compatibility table exports.
 */

// Re-export compatibility table instances with proper name normalizers
export { cssPseudoClassesCompatibilityTable } from './css-pseudo-classes';
export { modifiersCompatibilityTable } from './modifiers';
export { redirectsCompatibilityTable } from './redirects';
export { scriptletsCompatibilityTable } from './scriptlets';

// Re-export Platform class and evaluator for convenience
export { Platform } from './platform';
export { ProductCode, PlatformType, PlatformSpecific } from './platform';
export type { SpecificProductCode, SpecificPlatformType } from './platform';
export { PlatformExpressionEvaluator } from './platform-expression-evaluator';

// Re-export enums used in the data of CSS pseudo-classes
export { CssPseudoClassArgumentType, CssPseudoClassParentheses } from './css-pseudo-class-types';

// Re-export validation types used by compatibility table validators
export { ValidationContext, type ValidationIssue } from './validators/types';
