import {
    type AnyRule,
    CosmeticRuleType,
    NetworkRuleType,
    RuleCategory,
} from '../../src/nodes';
import {
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_UBO,
    type SyntaxFlags,
} from '../../src/utils/syntax-flags';

import type { Facts } from './_schema';

/**
 * Test cursor snapshot read through today's structural adapters.
 */
export interface CursorSnapshot extends Omit<Facts, 'syntax'> {
    /**
     * Current parser syntax flags.
     */
    syntax: SyntaxFlags;

    /**
     * Fact keys that the structural cursor cannot provide for this rule.
     */
    unsupportedFacts?: (keyof Facts)[];
}

/**
 * Maps current syntax flags to the planned single-value vocabulary.
 *
 * @param syntax Current syntax flags.
 *
 * @returns Planned syntax value.
 */
function syntaxName(syntax: SyntaxFlags): Facts['syntax'] {
    if (syntax === SYNTAX_ADG) {
        return 'AdGuard';
    }
    if (syntax === SYNTAX_UBO) {
        return 'UblockOrigin';
    }
    if (syntax === SYNTAX_ABP) {
        return 'AdblockPlus';
    }
    return 'Common';
}

/**
 * Extracts comparable behavior facts from an AST.
 *
 * @param ast Rule to read.
 *
 * @returns Behavior facts.
 */
export function fromAst(ast: AnyRule): Facts {
    const facts: Facts = {
        kind: ast.category,
        type: ast.type,
        syntax: syntaxName(ast.syntax),
    };
    if ('exception' in ast && typeof ast.exception === 'boolean') {
        facts.exception = ast.exception;
    }
    if (ast.category === RuleCategory.Network) {
        if (ast.type === NetworkRuleType.NetworkRule) {
            facts.pattern = ast.pattern.value;
            if (ast.modifiers) {
                facts.modifiers = ast.modifiers.children.map((modifier) => {
                    const name = `${modifier.exception ? '~' : ''}${modifier.name.value}`;
                    return modifier.value ? `${name}=${modifier.value.value}` : name;
                });
            }
        }
    } else if (ast.category === RuleCategory.Cosmetic) {
        facts.domains = ast.domains.children.map((domain) => `${domain.exception ? '~' : ''}${domain.value}`);
        if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
            facts.args = ast.body.children.flatMap((call) => call.children.map((parameter) => parameter?.value ?? ''));
        } else if (ast.type === CosmeticRuleType.JsInjectionRule) {
            facts.body = ast.body.value;
        }
    } else if (ast.category === RuleCategory.Comment && 'marker' in ast) {
        facts.marker = ast.marker.value;
    }
    return facts;
}

/**
 * Extracts comparable behavior facts from the cursor adapter.
 *
 * @param cursor Cursor snapshot to read.
 *
 * @returns Behavior facts.
 */
export function fromCursor(cursor: CursorSnapshot): Facts {
    const facts: Facts = {
        kind: cursor.kind,
        type: cursor.type,
        syntax: syntaxName(cursor.syntax),
    };
    if (cursor.pattern !== undefined) { facts.pattern = cursor.pattern; }
    if (cursor.domains !== undefined) { facts.domains = cursor.domains; }
    if (cursor.args !== undefined) { facts.args = cursor.args; }
    if (cursor.modifiers !== undefined) { facts.modifiers = cursor.modifiers; }
    if (cursor.body !== undefined) { facts.body = cursor.body; }
    if (cursor.marker !== undefined) { facts.marker = cursor.marker; }
    if (cursor.exception !== undefined) { facts.exception = cursor.exception; }
    return facts;
}
