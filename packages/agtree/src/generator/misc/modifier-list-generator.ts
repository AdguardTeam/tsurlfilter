import type { ModifierList } from '../../nodes';
import { EMPTY, MODIFIERS_SEPARATOR } from '../../shared/constants';
import { BaseGenerator } from '../base-generator';

import { ModifierGenerator } from './modifier-generator';

/**
 * Generator for modifier list nodes.
 */
export class ModifierListGenerator extends BaseGenerator {
    /**
     * Converts a modifier list AST to a string.
     *
     * @param ast Modifier list AST.
     *
     * @returns Raw string.
     */
    public static generate(ast: ModifierList): string {
        const { children } = ast;
        let result = EMPTY;

        // Appending to one string is faster than `map()` and `join()`
        for (let i = 0; i < children.length; i += 1) {
            if (i > 0) {
                result += MODIFIERS_SEPARATOR;
            }
            result += ModifierGenerator.generate(children[i]);
        }

        return result;
    }
}
