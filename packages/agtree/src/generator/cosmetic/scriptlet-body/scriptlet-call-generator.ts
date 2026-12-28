import type { ScriptletInjectionRuleBody } from '../../../nodes';
import { CLOSE_PARENTHESIS, EMPTY, OPEN_PARENTHESIS } from '../../../shared/constants';
import { ParameterListGenerator } from '../../misc/parameter-list-generator';

/**
 * Error message for a body with more than one scriptlet call, without the name of
 * the syntax at the start.
 */
export const MULTIPLE_CALLS_ERROR = 'syntax does not support multiple scriptlet calls in one rule';

/**
 * Generator of the scriptlet call in AdGuard and uBlock Origin rules.
 */
export class ScriptletCallGenerator {
    /**
     * Generates a scriptlet call, e.g. `+js(log, a)`.
     *
     * @param node Scriptlet injection rule body.
     * @param mask Text before the parentheses.
     * @param multipleCallsMessage Error message for a body with more than one call.
     *
     * @returns String representation of the call. Without a call in the body, the
     * parentheses are empty.
     *
     * @throws Error if the body has more than one scriptlet call.
     */
    public static generate(node: ScriptletInjectionRuleBody, mask: string, multipleCallsMessage: string): string {
        const { children } = node;
        if (children.length > 1) {
            throw new Error(multipleCallsMessage);
        }

        const params = children.length > 0 ? ParameterListGenerator.generate(children[0]) : EMPTY;

        return mask + OPEN_PARENTHESIS + params + CLOSE_PARENTHESIS;
    }
}
