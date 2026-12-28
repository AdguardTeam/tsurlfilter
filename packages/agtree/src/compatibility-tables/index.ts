/**
 * @file Compatibility table exports.
 */

// Re-export compatibility table instances with proper name normalizers
export { extendedCssPseudoClassesCompatibilityTable } from './extended-css-pseudo-classes';
export { modifiersCompatibilityTable } from './modifiers';
export { redirectsCompatibilityTable } from './redirects';
export { scriptletsCompatibilityTable } from './scriptlets';

// Re-export Platform class and evaluator for convenience
export { Platform } from './platform';
export { PlatformType, PlatformSpecific } from './platform';
export { ProductCode } from '../vocabulary/product-codes';
export type { SpecificPlatformType } from './platform';
export type { SpecificProductCode } from '../vocabulary/product-codes';
export { PlatformExpressionEvaluator } from './platform-expression-evaluator';

// Re-export enums used in the data of Extended CSS pseudo-classes
export {
    ExtendedCssPseudoClassArgumentType,
    ExtendedCssPseudoClassParentheses,
} from './extended-css-pseudo-class-types';

// Re-export validation types used by compatibility table validators
export { ValidationContext, type ValidationIssue } from './validators/types';
