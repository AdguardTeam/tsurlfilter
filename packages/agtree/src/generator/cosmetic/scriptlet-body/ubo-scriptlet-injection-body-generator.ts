import type { ScriptletInjectionRuleBody } from '../../../nodes';
import { UBO_SCRIPTLET_MASK } from '../../../shared/constants';
import { BaseGenerator } from '../../base-generator';

import { MULTIPLE_CALLS_ERROR, ScriptletCallGenerator } from './scriptlet-call-generator';

/**
 * Generator of the uBlock Origin scriptlet injection body.
 */
export class UboScriptletInjectionBodyGenerator extends BaseGenerator {
    /**
     * Error messages used by the generator.
     */
    public static readonly ERROR_MESSAGES = {
        NO_MULTIPLE_SCRIPTLET_CALLS: `uBO ${MULTIPLE_CALLS_ERROR}`,
    };

    /**
     * Generates a string representation of the uBlock Origin scriptlet call body.
     *
     * @param node Scriptlet injection rule body.
     *
     * @returns String representation of the rule body.
     *
     * @throws Error if the body has more than one scriptlet call.
     */
    public static generate(node: ScriptletInjectionRuleBody): string {
        // During generation, we only support the modern scriptlet mask
        return ScriptletCallGenerator.generate(
            node,
            UBO_SCRIPTLET_MASK,
            UboScriptletInjectionBodyGenerator.ERROR_MESSAGES.NO_MULTIPLE_SCRIPTLET_CALLS,
        );
    }
}
