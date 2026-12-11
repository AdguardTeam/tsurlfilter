import { type DeclarativeRule } from '../../declarative-rule';
import { type Rule } from '../../rule/rule';

import { InvalidDeclarativeRuleError } from './invalid-declarative-rule-error';

/**
 * Describes error when a converted rule cannot keep all domain restrictions
 * of the original rule.
 *
 * Unlike {@link EmptyDomainsError}, the converted rule may contain some
 * domains, but it loses at least one domain or restriction that the original
 * rule has.
 *
 * @see {@link InvalidDeclarativeRuleError} parent class.
 */
export class UnrepresentableDomainsError extends InvalidDeclarativeRuleError {
    /**
     * Describes error when a converted rule cannot keep all domain restrictions
     * of the original rule.
     *
     * @param message Message of error.
     * @param rule {@link Rule}.
     * @param declarativeRule {@link DeclarativeRule}.
     */
    constructor(
        message: string,
        rule: Rule,
        declarativeRule: DeclarativeRule,
    ) {
        super(message, rule, declarativeRule);

        // For proper work of the "instanceof" operator
        Object.setPrototypeOf(this, UnrepresentableDomainsError.prototype);

        // Set the error name to the class name only after setting the prototype
        // to avoid issues with name being overwritten in some environments
        this.name = this.constructor.name;
    }
}
