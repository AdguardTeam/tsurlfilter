/**
 * @file Runs the validator of 5.x on the text of a rule.
 */

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { Platform } from '../../src/compatibility-tables/platform';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { RuleValidator } from '../../src/validator';
import { type ValidationPlatform, ValidationVerdict } from '../cases/_schema';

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
