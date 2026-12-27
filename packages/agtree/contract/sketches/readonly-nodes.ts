/**
 * @file Sketch of a consumer that keeps a deep-frozen filter list and changes only copies of its rules. It only has to
 * compile: it shows that the functions it uses take the readonly nodes without a cast, and that a copy keeps the type
 * of its node.
 */

import {
    cloneNode,
    type DeepReadonly,
    detachNode,
    type FilterList,
    find,
    generateRule,
    getModifierCheckMessage,
    type Modifier,
    type NetworkRule,
    NodeType,
    type RuleProblem,
    RuleProblemKind,
    unescapeParameter,
} from '../index';

/**
 * Rules of a list that nobody can change.
 */
export class FrozenListSketch {
    /**
     * Stores the list.
     *
     * @param list Deep-frozen list.
     */
    constructor(private readonly list: DeepReadonly<FilterList>) {}

    /**
     * Writes a network rule as an exception.
     *
     * @param index Index of the rule.
     *
     * @returns Text of the exception, `null` for another kind of rule.
     */
    public getException(index: number): string | null {
        const rule = this.list.children[index];
        if (rule.type !== NodeType.NetworkRule) {
            return null;
        }
        const copy = cloneNode(rule);
        copy.exception = true;
        return generateRule(copy);
    }

    /**
     * Copies a rule and gives the copy the pattern of another rule.
     *
     * @param target Rule that keeps its modifiers.
     * @param source Rule with the new pattern.
     *
     * @returns The new rule.
     */
    public static replacePattern(target: DeepReadonly<NetworkRule>, source: DeepReadonly<NetworkRule>): NetworkRule {
        const copy: NetworkRule = detachNode(target);
        copy.pattern = cloneNode(source.pattern);
        copy.isRegexPattern = source.isRegexPattern;
        return copy;
    }

    /**
     * Copies a node that is mutable already.
     *
     * @param modifier Modifier to copy.
     *
     * @returns A copy without a value.
     */
    public static removeValue(modifier: Modifier): Modifier {
        const copy: Modifier = cloneNode(modifier);
        copy.value = null;
        return copy;
    }

    /**
     * Reads the first parameter of the list.
     *
     * @returns Its value, `null` if there is none.
     */
    public getFirstParameter(): string | null {
        const parameter = find(this.list, (node) => node.type === NodeType.Parameter);
        return parameter?.type === NodeType.Parameter ? unescapeParameter(parameter) : null;
    }

    /**
     * Describes a problem. `kind` selects the set of codes, so no cast is needed.
     *
     * @param problem Problem of a rule.
     *
     * @returns Text for a log.
     */
    public static describe(problem: RuleProblem): string {
        return problem.kind === RuleProblemKind.Modifier ? getModifierCheckMessage(problem.code) : problem.code;
    }
}
