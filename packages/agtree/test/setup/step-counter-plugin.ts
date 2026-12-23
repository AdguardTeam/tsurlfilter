import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Plugin } from 'vitest/config';

const SOURCE_ROOT = fileURLToPath(new URL('../../src/', import.meta.url));
const COUNTER_DECLARATION = 'const __agtreeOps = (globalThis.__agtreeOps ??= { n: 0 });\n';
const INCREMENT = '__agtreeOps.n++;';
const LOOP_TYPES = new Set([
    'WhileStatement',
    'DoWhileStatement',
    'ForStatement',
    'ForInStatement',
    'ForOfStatement',
]);
const FUNCTION_TYPES = new Set([
    'FunctionDeclaration',
    'FunctionExpression',
    'ArrowFunctionExpression',
]);

/**
 * Global operation counter written by instrumented source modules.
 */
export interface AgTreeOperations {
    /**
     * Number of function entries and loop iterations.
     */
    n: number;
}

declare global {
    // eslint-disable-next-line no-var, vars-on-top, no-underscore-dangle, @typescript-eslint/naming-convention
    var __agtreeOps: AgTreeOperations;
}

/**
 * ESTree node fields used by the instrumenter.
 */
interface EstreeNode extends Record<string, unknown> {
    /**
     * ESTree node type.
     */
    type: string;
}

/**
 * Source location accepted by the instrumenter.
 */
interface SourcePosition {
    /**
     * Zero-based character offset.
     */
    pos: number;

    /**
     * Text to insert at the offset.
     */
    text: string;
}

/**
 * Parser callback compatible with Vite's plugin context.
 */
export type StepCounterParser = (code: string) => unknown;

/**
 * Returns whether an AST value is an ESTree node.
 *
 * @param value Value to inspect.
 *
 * @returns True when the value has an ESTree type field.
 */
function isNode(value: unknown): value is EstreeNode {
    return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

/**
 * Adds operation probes to JavaScript after TypeScript stripping.
 *
 * @param code JavaScript source text.
 * @param parse ESTree parser supplied by Vite.
 *
 * @returns Instrumented source text.
 */
export function instrumentStepCounter(code: string, parse: StepCounterParser): string {
    const ast = parse(code);
    const insertions: SourcePosition[] = [];

    const visit = (node: unknown): void => {
        if (!isNode(node)) {
            return;
        }

        if (LOOP_TYPES.has(node.type) || FUNCTION_TYPES.has(node.type)) {
            const { body } = node;
            if (isNode(body) && body.type === 'BlockStatement') {
                insertions.push({ pos: Number(body.start) + 1, text: INCREMENT });
            } else if (isNode(body)) {
                if (LOOP_TYPES.has(node.type)) {
                    insertions.push({ pos: Number(body.start), text: `{${INCREMENT}` });
                    insertions.push({ pos: Number(body.end), text: '}' });
                } else {
                    insertions.push({ pos: Number(body.start), text: `(${INCREMENT.slice(0, -1)},` });
                    insertions.push({ pos: Number(body.end), text: ')' });
                }
            }
        }

        for (const value of Object.values(node)) {
            if (Array.isArray(value)) {
                for (const child of value) {
                    visit(child);
                }
            } else {
                visit(value);
            }
        }
    };

    visit(ast);
    insertions.sort((a, b) => b.pos - a.pos || (a.text === '}' || a.text === ')' ? 1 : -1));

    let instrumented = code;
    for (const { pos, text } of insertions) {
        instrumented = instrumented.slice(0, pos) + text + instrumented.slice(pos);
    }
    return COUNTER_DECLARATION + instrumented;
}

/**
 * Creates the source-only operation counter used by the complexity project.
 *
 * @returns Vite plugin.
 */
export function stepCounterPlugin(): Plugin {
    return {
        name: 'agtree-step-counter',
        enforce: 'post',
        transform(code, id) {
            const cleanId = id.split('?')[0];
            const absoluteId = path.resolve(cleanId.startsWith('/@fs/') ? cleanId.slice(4) : cleanId);
            const insideSource = absoluteId === SOURCE_ROOT.slice(0, -1)
                || absoluteId.startsWith(SOURCE_ROOT);
            if (!insideSource || !/\.[cm]?[jt]s$/.test(cleanId)) {
                return null;
            }
            return {
                code: instrumentStepCounter(code, (source) => this.parse(source)),
                map: null,
            };
        },
    };
}
