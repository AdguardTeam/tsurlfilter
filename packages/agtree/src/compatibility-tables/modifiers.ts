/**
 * @file Compatibility tables for modifiers.
 */

import { sprintf } from 'sprintf-js';

import { type Modifier } from '../nodes';
import { parseModifier } from '../parser/fragments';
import {
    CSP_MODIFIER,
    NEGATION_MARKER,
    NETWORK_MODIFIER,
    UNDERSCORE,
} from '../shared/constants';
import { getErrorMessage } from '../shared/error';
import { isValidNoopModifier } from '../shared/noop-modifier';
import { isString } from '../shared/type-guards';
import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from '../validator/constants';
import { ProductCode } from '../vocabulary/product-codes';

import { CompatibilityTableBase } from './base';
import { ModifierChecks } from './modifier-checks';
import { modifiersCompatibilityTableData } from './modifiers-compatibility-table-data';
import { type Platform } from './platform';
import { redirectResourceTable } from './redirect-resource-bridge';
import { type ModifierDataSchema } from './schemas';
import { type CompatibilityTable } from './types';
import { RESOURCE_TYPE_MODIFIERS } from './utils/resource-type-modifiers';
import { isRegisteredValidator, REDIRECT_RESOURCE_VALIDATOR_NAME, validate } from './validators';
import { ValidationContext } from './validators/types';

/**
 * Modifiers whose conflicts with a request type, e.g. `script`, include the negated type, e.g. `~script`.
 */
const MODIFIERS_WITHOUT_TYPES: ReadonlySet<string> = new Set([
    'cname',
    CSP_MODIFIER,
    'mp4',
    NETWORK_MODIFIER,
    'permissions',
]);

/**
 * Modifiers that are the same as a negated modifier, e.g. `first-party` for `~third-party`.
 */
const NEGATED_PARTIES: ReadonlyMap<string, string> = new Map([
    ['first-party', 'third-party'],
    ['third-party', 'first-party'],
]);

/**
 * Transforms the name of the modifier to a normalized form.
 * This is a special case: the noop modifier normally '_', but it can consist of any number of characters,
 * e.g. '____' is also valid. In this case, we need to normalize the name to '_'.
 *
 * @param name Modifier name to normalize.
 *
 * @returns Normalized modifier name.
 */
const noopModifierNameNormalizer = (name: string): string => {
    if (name.startsWith(UNDERSCORE)) {
        if (isValidNoopModifier(name)) {
            // in compatibility tables, we just store '_', so we need to reduce the number of underscores to 1
            // before checking the existence of the noop modifier
            return UNDERSCORE;
        }
    }

    return name;
};

/**
 * Compatibility table for modifiers.
 */
class ModifiersCompatibilityTable extends CompatibilityTableBase<ModifierDataSchema> {
    /**
     * Creates a new instance of the compatibility table for modifiers.
     *
     * @param data Compatibility table data.
     */
    constructor(data: CompatibilityTable<ModifierDataSchema>) {
        super(data, noopModifierNameNormalizer);
    }

    /**
     * Validates a modifier against the compatibility table.
     *
     * @param data Modifier as string (to be parsed) or already parsed Modifier node.
     * @param ctx Validation context to collect issues into.
     * @param platform Platform to validate against.
     * @param isExceptionRule Whether the modifier is used in an exception rule (default: false).
     * @param ruleModifierNames Names of all modifiers in the current rule, see {@link findConflicts}. Conflicts are
     * checked only if it is specified.
     */
    public validate(
        data: Modifier | string,
        ctx: ValidationContext,
        platform?: Platform,
        isExceptionRule?: boolean,
        ruleModifierNames: ReadonlySet<string> = new Set(),
    ): void {
        if (platform === undefined) {
            throw new Error('Platform is required for modifier validation');
        }

        let modifier: Modifier;

        if (isString(data)) {
            try {
                modifier = parseModifier(data);
            } catch (error) {
                ctx.addError(getErrorMessage(error));
                return;
            }
        } else {
            modifier = data;
        }

        const lowerCaseName = modifier.name.value.toLowerCase();

        if (!this.has(modifier.name.value) && this.has(lowerCaseName)) {
            const problem = ModifierChecks.checkNameCase(modifier.name.value, [platform]);

            if (!problem.isWarning) {
                ctx.addErrorFromNode(problem.message, modifier);
                return;
            }

            ctx.addWarningFromNode(problem.message, modifier);
            modifier = { ...modifier, name: { ...modifier.name, value: lowerCaseName } };
        }

        const normalizedName = this.nameTransformer
            ? this.nameTransformer(modifier.name.value)
            : modifier.name.value;

        // A multi-product wildcard (`Platform.Any`) spans several products, so
        // there is no single product row whose flags apply — `query()` would
        // return the first product's row (AdGuard). Mirror `ModifierValidator`,
        // which skips product-specific checks for multi-product platform sets:
        // only the modifier's existence is checked.
        if (platform.product === ProductCode.Any) {
            if (!this.has(normalizedName)) {
                ctx.addErrorFromNode(
                    sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, platform.toHumanReadable()),
                    modifier,
                );
            }
            return;
        }

        // Get platform-specific data (product-level wildcards are supported by `query`)
        const specificBlockerData = this.query(normalizedName, platform);

        if (!specificBlockerData) {
            ctx.addErrorFromNode(
                sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, platform.toHumanReadable()),
                modifier,
            );
            return;
        }

        if (specificBlockerData.removed) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.REMOVED}: '${normalizedName}'`,
                modifier,
            );
            return;
        }

        if (specificBlockerData.deprecated) {
            ctx.addWarningFromNode(
                `Deprecated modifier: '${normalizedName}'`,
                modifier,
            );
        }

        if (specificBlockerData.blockOnly && isExceptionRule) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.BLOCK_ONLY}: '${normalizedName}'`,
                modifier,
            );
        }

        if (specificBlockerData.exceptionOnly && !isExceptionRule) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY}: '${normalizedName}'`,
                modifier,
            );
        }

        if (!specificBlockerData.negatable && modifier.exception) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER}: '${normalizedName}'`,
                modifier,
            );
        }

        for (const conflict of this.findConflicts(normalizedName, ruleModifierNames, platform)) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: '${conflict}'`,
                modifier,
            );
        }

        if (specificBlockerData.assignable) {
            if (!modifier.value) {
                // Some assignable modifiers may omit the value only in
                // exception rules (e.g. `$csp`, `$urltransform`), while others
                // (e.g. `$cookie`) may omit it in blocking rules too.
                if (
                    specificBlockerData.valueOptional
                    && (!specificBlockerData.valueOptionalExceptionOnly || isExceptionRule)
                ) {
                    return;
                }
                ctx.addErrorFromNode(
                    `${VALIDATION_ERROR_PREFIX.VALUE_REQUIRED}: '${normalizedName}'`,
                    modifier,
                );
                return;
            }

            if (!specificBlockerData.valueFormat) {
                throw new Error(`${SOURCE_DATA_ERROR_PREFIX.NO_VALUE_FORMAT_FOR_ASSIGNABLE}: '${normalizedName}'`);
            }

            const issueCount = ctx.issues?.length ?? 0;
            this.validateValue(
                modifier,
                specificBlockerData.valueFormat,
                specificBlockerData.valueFormatFlags,
                ctx,
                platform,
            );

            // One error for a value is enough, e.g. a comma can make the format invalid too
            if (ctx.issues?.slice(issueCount).some(({ type }) => type === 'error')) {
                return;
            }

            for (const { message, isWarning } of ModifierChecks.checkListCharacters(modifier, platform)) {
                if (isWarning) {
                    ctx.addWarningFromNode(message, modifier.value);
                } else {
                    ctx.addErrorFromNode(message, modifier.value);
                }
            }
            return;
        }

        if (modifier.value) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN}: '${normalizedName}'`,
                modifier.value,
            );
        }
    }

    /**
     * Finds the modifiers of a rule that cannot be used together with the
     * given modifier. Names and aliases of a modifier are equivalent, and so
     * are `~third-party` and `first-party`. A negated request type, e.g.
     * `~script`, conflicts only with {@link MODIFIERS_WITHOUT_TYPES}: for the
     * other modifiers, it is not a type of the rule.
     *
     * @param name Name of the modifier whose compatibility data is checked.
     * @param ruleModifierNames Names of all modifiers in the rule, in any letter case. The name of a negated modifier
     * starts with `~`.
     * @param platform Platform to validate against.
     *
     * @returns Names of the conflicting modifiers, as they are written in the rule, without repetition.
     */
    public findConflicts(name: string, ruleModifierNames: Iterable<string>, platform: Platform): string[] {
        const data = this.query(name, platform);

        if (!data) {
            return [];
        }

        // Without a list, `inverseConflicts` allows no other modifier
        const listed = new Set(data.conflicts);
        const conflicts: string[] = [];

        for (const other of new Set(ruleModifierNames)) {
            const isNegated = other.startsWith(NEGATION_MARKER);
            const mainName = this.getCanonicalName(
                (isNegated ? other.slice(NEGATION_MARKER.length) : other).toLowerCase(),
                platform,
            );

            if (isNegated && RESOURCE_TYPE_MODIFIERS.has(mainName) && !MODIFIERS_WITHOUT_TYPES.has(data.name)) {
                continue;
            }

            const otherName = (isNegated && NEGATED_PARTIES.get(mainName)) || mainName;

            if (otherName !== data.name && listed.has(otherName) !== data.inverseConflicts) {
                conflicts.push(other);
            }
        }

        return conflicts;
    }

    /**
     * Gets the main name of a modifier on a platform.
     *
     * @param name Name or alias of the modifier.
     * @param platform Platform.
     *
     * @returns Main name, or the given name if the platform does not know the modifier.
     */
    private getCanonicalName(name: string, platform: Platform): string {
        return this.query(name, platform)?.name ?? noopModifierNameNormalizer(name);
    }

    /**
     * Checks whether the value for given `modifier` is valid.
     *
     * @param modifier Modifier AST node.
     * @param valueFormat Value format for the modifier.
     * @param valueFormatFlags Optional; RegExp flags for the value format.
     * @param ctx Validation context to collect issues into.
     * @param platform Optional platform to validate against.
     */
    // eslint-disable-next-line class-methods-use-this
    private validateValue(
        modifier: Modifier,
        valueFormat: string,
        valueFormatFlags: string | null | undefined,
        ctx: ValidationContext,
        platform?: Platform,
    ): void {
        const modifierName = modifier.name.value;
        const modifierValue = modifier.value?.value ?? '';

        // Platform-aware redirect resource validator — handled directly to avoid
        // circular dependency through validators/index.ts → redirect-resource.ts → redirects.ts.
        if (valueFormat === REDIRECT_RESOURCE_VALIDATOR_NAME) {
            const tempCtx = new ValidationContext();
            redirectResourceTable.validate(modifierValue, tempCtx, platform);
            if (tempCtx.issues) {
                const node = modifier.value ?? modifier;
                for (const issue of tempCtx.issues) {
                    if (issue.type === 'error') {
                        ctx.addErrorFromNode(issue.messageId, node);
                    } else {
                        ctx.addWarningFromNode(issue.messageId, node);
                    }
                }
            }
            return;
        }

        if (isRegisteredValidator(valueFormat)) {
            validate(valueFormat, modifierValue, ctx, platform);
            return;
        }

        let regExp: RegExp;
        try {
            if (isString(valueFormatFlags)) {
                regExp = new RegExp(valueFormat, valueFormatFlags);
            } else {
                regExp = new RegExp(valueFormat);
            }
        } catch (e) {
            throw new Error(`${SOURCE_DATA_ERROR_PREFIX.INVALID_VALUE_FORMAT_REGEXP}: '${modifierName}'`);
        }

        const isValid = regExp.test(modifierValue);
        if (!isValid) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}'`,
                modifier.value ?? modifier,
            );
        }
    }
}

/**
 * Compatibility table instance for modifiers.
 */
export const modifiersCompatibilityTable = new ModifiersCompatibilityTable(modifiersCompatibilityTableData);
