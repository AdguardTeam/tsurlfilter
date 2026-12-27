/**
 * @file Sketch of a consumer that keeps a deep-frozen filter list and changes only copies of its rules. It only has to
 * compile: it shows that the functions it uses take the readonly nodes without a cast, that a copy keeps the type of
 * its node, and that a search in a mutable list gives mutable nodes.
 */

import {
    type AnyNode,
    cloneNode,
    type DeepReadonly,
    detachNode,
    type FilterList,
    find,
    findAll,
    findLast,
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
        return parameter ? unescapeParameter(parameter) : null;
    }

    /**
     * Changes the first parameter of a mutable list. The test gives the type of the node, so it needs no cast.
     *
     * @param list Mutable list.
     * @param value New value.
     */
    public static setFirstParameter(list: FilterList, value: string): void {
        const parameter = find(list, (node) => node.type === NodeType.Parameter);
        if (parameter) {
            parameter.value = value;
        }
    }

    /**
     * Makes every network rule of a mutable list an exception.
     *
     * @param list Mutable list.
     */
    public static allowAll(list: FilterList): void {
        for (const rule of findAll(list, FrozenListSketch.isNetworkRule)) {
            rule.exception = true;
        }
    }

    /**
     * Makes only the last network rule of a mutable list an exception.
     *
     * @param list Mutable list.
     */
    public static allowLast(list: FilterList): void {
        const rule = findLast(list, FrozenListSketch.isNetworkRule);
        if (rule) {
            rule.exception = true;
        }
    }

    /**
     * Tests the type of a node.
     *
     * @param node Node to test.
     *
     * @returns Whether it is a network rule.
     */
    private static isNetworkRule(node: AnyNode): node is NetworkRule {
        return node.type === NodeType.NetworkRule;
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
