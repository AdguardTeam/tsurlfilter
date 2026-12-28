import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { NodeType } from '../../src/nodes';
import type { ParseOptions } from '../../src/options/parse-options';
import { QuoteUtils } from '../../src/shared/quotes';

const SKIPPED_KEYS = new Set(['type', 'category', 'syntax', 'raws', 'start', 'end', 'separator']);

/**
 * Checks whether a value is an object or a list without items.
 *
 * @param value Value to check.
 *
 * @returns Whether the value is empty.
 */
const isEmpty = (value: unknown): boolean => (
    typeof value === 'object' && value !== null && Object.keys(value).length === 0
);

/**
 * Turns a node into plain texts, lists and objects, so a table of rules can show
 * the whole expected result.
 *
 * Empty lists and `false` are left out. A list item with an exception mark starts
 * with `~`. A modifier is `name=value`, with the kind or the type of the value
 * after it if it is not a plain one. A parameter has its quotes.
 *
 * @param value Node or property of a node.
 *
 * @returns Outline of the value.
 */
function outline(value: any): any {
    if (value === null || typeof value !== 'object') {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map(outline);
    }

    const mark = value.exception === true && value.category === undefined ? '~' : '';
    if (value.type === NodeType.Modifier) {
        const { name, value: item } = value;
        if (item === undefined) {
            return `${mark}${name.value}`;
        }
        const kind = item.kind ?? (item.type === NodeType.Value ? undefined : item.type);
        return `${mark}${name.value}=${item.value}${kind === undefined ? '' : ` (${kind})`}`;
    }
    if (typeof value.value === 'string') {
        return value.quoteType === undefined
            ? `${mark}${value.value}`
            : QuoteUtils.setStringQuoteType(value.value, value.quoteType);
    }

    const entries = Object.entries(value)
        .filter(([key]) => !SKIPPED_KEYS.has(key))
        .map(([key, item]) => [key, outline(item)] as const)
        .filter(([, item]) => item !== undefined && item !== false && !isEmpty(item));

    return entries.length === 1 && entries[0][0] === 'children' ? entries[0][1] : Object.fromEntries(entries);
}

/**
 * Parses a rule and describes the result.
 *
 * @param rule Rule text.
 * @param options Parse options.
 * @param parser Parser to use, a new one by default.
 *
 * @returns Outline of the node with its type, or the message of the error.
 */
export function outlineRule(rule: string, options: ParseOptions = {}, parser = new RuleParserPipeline()): unknown {
    try {
        const node = parser.parse(rule, options);
        const result = outline(node);
        return Array.isArray(result) ? { type: node.type, children: result } : { type: node.type, ...result };
    } catch (error) {
        return (error as Error).message;
    }
}
