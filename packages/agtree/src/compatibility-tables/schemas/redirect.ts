/**
 * @file Schema for redirect data.
 */

import zod from 'zod';

import { zodToCamelCase } from '../utils/zod-camelcase';

import { baseCompatibilityDataSchema, baseRefineLogic, booleanSchema } from './base';
import { resourceTypeSchema } from './resource-type';

/**
 * Zod schema for redirect data.
 *
 * The schema does not describe resource-specific parameters. For example,
 * uBlock Origin accepts `aliasURL` and `url` parameters for `click2load.html`,
 * but the compatibility table has no field for them.
 */
export const redirectDataSchema = zodToCamelCase(baseCompatibilityDataSchema.extend({
    /**
     * Whether the redirect is blocking.
     */
    is_blocking: booleanSchema.default(false),

    /**
     * Resource type(s) belonging to the redirect.
     *
     * @see {@link https://developer.chrome.com/docs/extensions/reference/declarativeNetRequest/#type-ResourceType}
     */
    resource_types: zod.array(resourceTypeSchema).default([]),
}).superRefine(baseRefineLogic));

/**
 * Type of the redirect data schema.
 */
export type RedirectDataSchema = zod.infer<typeof redirectDataSchema>;
