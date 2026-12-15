import {
    type AnyRule,
    CosmeticRuleType,
    NetworkRuleType,
    type Node,
    RuleCategory,
} from '../../src/nodes';

/**
 * A range in the original source.
 */
export interface SourceRange {
    /**
     * Inclusive UTF-16 source offset.
     */
    start: number;

    /**
     * Exclusive UTF-16 source offset.
     */
    end: number;

    /**
     * Exact source text within the range.
     */
    text: string;
}

/**
 * Finds a one-based substring occurrence. Negative values count from the end.
 *
 * @param input Source text.
 * @param substring Text to find.
 * @param occurrence Non-zero occurrence index.
 *
 * @returns The UTF-16 start offset.
 */
export function findOccurrence(input: string, substring: string, occurrence: number): number {
    if (!Number.isInteger(occurrence) || occurrence === 0) {
        throw new Error('Occurrence must be a non-zero integer');
    }
    const offsets: number[] = [];
    let from = 0;
    while (from <= input.length - substring.length) {
        const index = input.indexOf(substring, from);
        if (index < 0) {
            break;
        }
        offsets.push(index);
        from = index + substring.length;
    }
    const index = occurrence > 0 ? occurrence - 1 : offsets.length + occurrence;
    if (index < 0 || index >= offsets.length) {
        throw new Error(`Substring ${JSON.stringify(substring)} occurrence ${occurrence} not found`);
    }
    return offsets[index];
}

/**
 * Resolves a substring and occurrence to a source range.
 *
 * @param input Source text.
 * @param substring Text to find.
 * @param occurrence Non-zero occurrence index.
 *
 * @returns The resolved range and exact source substring.
 */
export function rangeForSubstring(input: string, substring: string, occurrence = 1): SourceRange {
    const start = findOccurrence(input, substring, occurrence);
    return {
        start,
        end: start + substring.length,
        text: input.slice(start, start + substring.length),
    };
}

/**
 * Finds the AST node addressed by a fact path.
 *
 * @param ast Rule to inspect.
 * @param path Fact path such as `args[2]`.
 *
 * @returns Addressed node.
 */
export function nodeForFactPath(ast: AnyRule, path: string): Node {
    const match = /^([a-z]+)(?:\[(\d+)\])?$/.exec(path);
    if (!match) {
        throw new Error(`Invalid fact path ${path}`);
    }
    const key = match[1];
    const index = match[2] === undefined ? undefined : Number(match[2]);
    if (key === 'pattern' && ast.category === RuleCategory.Network && ast.type === NetworkRuleType.NetworkRule) {
        return ast.pattern;
    }
    if (key === 'modifiers' && index !== undefined && ast.category === RuleCategory.Network
        && ast.type === NetworkRuleType.NetworkRule) {
        const node = ast.modifiers?.children[index];
        if (node) { return node; }
    }
    if (key === 'domains' && index !== undefined && ast.category === RuleCategory.Cosmetic) {
        const node = ast.domains.children[index];
        if (node) { return node; }
    }
    if (key === 'args' && index !== undefined && ast.category === RuleCategory.Cosmetic
        && ast.type === CosmeticRuleType.ScriptletInjectionRule) {
        const parameters = ast.body.children.flatMap((call) => call.children);
        const node = parameters[index];
        if (node) { return node; }
    }
    if (key === 'body' && ast.category === RuleCategory.Cosmetic) {
        return ast.body as Node;
    }
    if (key === 'marker' && ast.category === RuleCategory.Comment && 'marker' in ast) {
        return ast.marker;
    }
    throw new Error(`Fact path ${path} did not resolve to a node`);
}
