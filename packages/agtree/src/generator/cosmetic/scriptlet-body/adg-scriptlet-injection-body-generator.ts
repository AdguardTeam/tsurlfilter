import type { ScriptletInjectionRuleBody } from '../../../nodes';
import {
    ADG_SCRIPTLET_MASK,
    CLOSE_PARENTHESIS,
    COMMA,
    OPEN_PARENTHESIS,
    SPACE,
} from '../../../shared/constants';
import { BaseGenerator } from '../../base-generator';

import { MULTIPLE_CALLS_ERROR, ScriptletCallGenerator } from './scriptlet-call-generator';

/**
 * AdGuard scriptlet injection body generator.
 */
export class AdgScriptletInjectionBodyGenerator extends BaseGenerator {
    /**
     * Error messages used by the generator.
     */
    public static readonly ERROR_MESSAGES = {
        NO_MULTIPLE_SCRIPTLET_CALLS: `ADG ${MULTIPLE_CALLS_ERROR}`,
    };

    /**
     * Generates a string representation of the AdGuard scriptlet call body.
     *
     * @param node Scriptlet injection rule body.
     *
     * @returns String representation of the rule body.
     *
     * @throws Error if the body has more than one scriptlet call.
     */
    public static generate(node: ScriptletInjectionRuleBody): string {
        return ScriptletCallGenerator.generate(
            node,
            ADG_SCRIPTLET_MASK,
            AdgScriptletInjectionBodyGenerator.ERROR_MESSAGES.NO_MULTIPLE_SCRIPTLET_CALLS,
        );
    }

    /**
     * Generates an ADG scriptlet body directly from raw (source-slice)
     * parameters, without allocating AST nodes. For the parameters of an AdGuard
     * rule, the output is the same as the output of {@link generate} for the
     * equivalent `ScriptletInjectionRuleBody`.
     *
     * @param params Raw scriptlet parameters (quotes intact), as returned by
     *   `CosmeticRuleDataReader.getScriptletParams`.
     *
     * @returns Canonical `//scriptlet(...)` body.
     */
    public static generateFromRawParams(params: readonly string[]): string {
        return ADG_SCRIPTLET_MASK + OPEN_PARENTHESIS + params.join(`${COMMA}${SPACE}`) + CLOSE_PARENTHESIS;
    }
}
