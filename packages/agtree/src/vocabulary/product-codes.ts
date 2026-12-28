/**
 * @file Short names of the products.
 */

/**
 * Product identifiers (short codes).
 */
export enum ProductCode {
    Adg = 'adg',
    Ubo = 'ubo',
    Abp = 'abp',
    Any = 'any',
}

/**
 * Specific (non-wildcard) product codes.
 */
export type SpecificProductCode = Exclude<ProductCode, ProductCode.Any>;
