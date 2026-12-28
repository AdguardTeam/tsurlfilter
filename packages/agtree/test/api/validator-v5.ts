/**
 * @file Runs the validator of 5.x on the text of a rule, and reads its compatibility tables of the modifiers.
 */

import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { Platform } from '../../src/compatibility-tables/platform';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { RuleValidator } from '../../src/validator';
import { type ValidationPlatform, ValidationVerdict } from '../cases/_schema';

import { CombinationVerdict } from './combination-cases';

/**
 * Compatibility tables of the modifiers, one file for each modifier.
 */
const MODIFIERS_DIRECTORY = fileURLToPath(new URL('../../src/compatibility-tables/modifiers', import.meta.url));

/**
 * A problem, without its range.
 */
interface ValidatorProblem {
    /**
     * Weight of the problem, a value of `RuleProblemSeverity`.
     */
    severity: ValidationVerdict;

    /**
     * English text.
     */
    message: string;
}

/**
 * Validates a rule for a product.
 *
 * @param rule Text of the rule.
 * @param product Product.
 *
 * @returns All problems.
 */
export function validateText(rule: string, product: ValidationPlatform): ValidatorProblem[] {
    const context = new ValidationContext();
    const node = new RuleParserPipeline().parse(rule, { parseHtmlFilteringRuleBodies: true });
    RuleValidator.validate(node, Platform[product], context);

    return (context.issues ?? []).map(({ type, messageId }) => ({
        severity: type === 'warn' ? ValidationVerdict.Warning : ValidationVerdict.Error,
        message: messageId,
    }));
}

/**
 * Lists the files with the compatibility tables of the modifiers.
 *
 * @returns Names of the files without the extension. They are the main names of the modifiers.
 */
export function listModifierFiles(): string[] {
    return readdirSync(MODIFIERS_DIRECTORY)
        .filter((file) => file.endsWith('.yml'))
        .map((file) => path.basename(file, '.yml'));
}

/**
 * Gives the verdict of the compatibility tables of 5.x.
 *
 * @param modifiers Names of the modifiers, with the `~` of a negated one.
 * @param product Name of the product.
 *
 * @returns Verdict about the modifiers.
 */
export function getCombinationVerdict(modifiers: readonly string[], product: ValidationPlatform): CombinationVerdict {
    const platform = Platform[product];

    for (const modifier of modifiers) {
        const others = modifiers.filter((other) => other !== modifier);

        if (modifiersCompatibilityTable.findConflicts(modifier, others, platform).length > 0) {
            return modifiersCompatibilityTable.query(modifier, platform)?.inverseConflicts
                ? CombinationVerdict.OnlyWith
                : CombinationVerdict.Conflict;
        }
    }

    return CombinationVerdict.Ok;
}
