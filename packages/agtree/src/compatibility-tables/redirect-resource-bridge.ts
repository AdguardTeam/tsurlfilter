/**
 * @file Redirect resource validation bridge.
 *
 * This module provides the shared redirect validation used by
 * {@link ModifiersCompatibilityTable} and {@link RedirectsCompatibilityTable}.
 * It cannot live in `redirects.ts`: importing `redirects.ts` from `modifiers.ts`
 * would create a circular dependency
 * (`modifiers.ts` → `redirects.ts` → `utils/resource-type-helpers.ts` → `modifiers.ts`).
 *
 * `RedirectsCompatibilityTable.validate()` delegates here, so this is the
 * single implementation of the validation logic.
 */

import { sprintf } from 'sprintf-js';

import { EMPTY, NEWLINE, SPACE } from '../shared/constants';
import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from '../validator/constants';
import { ProductCode } from '../vocabulary/product-codes';

import { CompatibilityTableBase } from './base';
import { type Platform } from './platform';
import { redirectsCompatibilityTableData } from './redirects-compatibility-table-data';
import { type RedirectDataSchema } from './schemas';
import { hasManifestV3 } from './utils/manifest-v3';
import { type ValidationContext } from './validators/types';

/**
 * Prefix of a resource name with which uBlock Origin redirects to a `data:` URL.
 */
export const UBO_DATA_URL_PREFIX = '%';

/**
 * Matches the priority of a redirect in uBlock Origin, e.g. `:99` in `noop.js:99`. It can be negative, see AG-48788.
 *
 * @see https://github.com/AdguardTeam/tsurlfilter/issues/59
 * @see https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#redirect
 */
const PRIORITY_SUFFIX = /:-?\d+$/;

/**
 * Matches the priority of a redirect in uBlock Origin Lite, which cannot be negative.
 */
const UBO_LITE_PRIORITY_SUFFIX = /:\d+$/;

/**
 * Returns the priority of a redirect.
 *
 * @param name Redirect name, e.g. `noop.js:99`.
 *
 * @returns Priority with the colon, e.g. `:99`, or an empty string.
 */
export const getRedirectPriority = (name: string): string => PRIORITY_SUFFIX.exec(name)?.[0] ?? EMPTY;

/**
 * Normalizes the redirect name.
 *
 * Strips the `:[integer]` priority suffix. For uBlock Origin, it strips one `%` first, because other products do not
 * know this prefix. UBlock Origin Lite knows neither the prefix nor a negative priority, and Adblock Plus has no
 * priorities.
 * Shared by {@link RedirectsCompatibilityTable} and the modifier table's
 * redirect resource validation.
 *
 * @param name Redirect name to normalize.
 * @param platform Platform of the lookup.
 *
 * @returns Normalized redirect name.
 *
 * @example
 * redirectNameNormalizer('noop.js:99') // => 'noop.js'
 * redirectNameNormalizer('noop.js:99', Platform.AbpAny) // => 'noop.js:99'
 * redirectNameNormalizer('%noop.js', Platform.UboAny) // => 'noop.js'
 * redirectNameNormalizer('%noop.js', Platform.AdgAny) // => '%noop.js'
 * redirectNameNormalizer('noop.js:-1', Platform.UboExtChromeMv3) // => 'noop.js:-1'
 */
export const redirectNameNormalizer = (name: string, platform?: Platform): string => {
    if (platform?.product === ProductCode.Abp) {
        return name;
    }

    if (platform?.product === ProductCode.Ubo) {
        if (hasManifestV3(platform)) {
            return name.replace(UBO_LITE_PRIORITY_SUFFIX, EMPTY);
        }

        const uboName = name.startsWith(UBO_DATA_URL_PREFIX) ? name.slice(UBO_DATA_URL_PREFIX.length) : name;

        return uboName.replace(PRIORITY_SUFFIX, EMPTY);
    }

    return name.replace(PRIORITY_SUFFIX, EMPTY);
};

/**
 * Redirect resource table used for modifier value validation. Uses the same
 * underlying data and name normalization as `RedirectsCompatibilityTable`.
 */
class RedirectResourceTable extends CompatibilityTableBase<RedirectDataSchema> {
    /**
     * Creates a new instance of the redirect resource table.
     */
    constructor() {
        super(redirectsCompatibilityTableData, redirectNameNormalizer);
    }

    /**
     * Validates a redirect resource name against the compatibility table.
     * Also used by `RedirectsCompatibilityTable.validate()`.
     *
     * @param data Redirect name as string.
     * @param ctx Validation context to collect issues into.
     * @param platform Platform to validate against.
     */
    public validate(data: string, ctx: ValidationContext, platform?: Platform): void {
        if (platform === undefined) {
            throw new Error('Platform is required for redirect resource validation');
        }

        const redirectName = typeof data === 'string' ? data : '';

        // Get platform-specific data (product-level wildcards are supported by `query`)
        const specificRedirectData = this.query(redirectName, platform);

        if (!specificRedirectData) {
            ctx.addError(
                sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, platform.toHumanReadable()),
            );
            return;
        }

        if (specificRedirectData.removed) {
            ctx.addError(`${VALIDATION_ERROR_PREFIX.REMOVED}: '${redirectName}'`);
            return;
        }

        if (specificRedirectData.deprecated) {
            if (!specificRedirectData.deprecationMessage) {
                throw new Error(`${SOURCE_DATA_ERROR_PREFIX.NO_DEPRECATION_MESSAGE}: '${redirectName}'`);
            }
            ctx.addWarning(specificRedirectData.deprecationMessage.replace(NEWLINE, SPACE));
        }
    }
}

/**
 * Redirect resource table instance used by {@link ModifiersCompatibilityTable}
 * for validating `$redirect` and `$redirect-rule` values.
 */
export const redirectResourceTable = new RedirectResourceTable();
