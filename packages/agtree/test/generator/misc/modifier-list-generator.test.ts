import { describe, expect, it } from 'vitest';

import { ModifierListGenerator } from '../../../src/generator/misc/modifier-list-generator';
import { NodeType } from '../../../src/nodes';

describe('ModifierListGenerator', () => {
    it.each([
        [[], ''],
        [['script'], 'script'],
        [['script', 'third-party', 'image', 'popup', 'xhr'], 'script,third-party,image,popup,xhr'],
    ])('generates the list %j', (names, expected) => {
        const children = names.map((name) => ({
            type: NodeType.Modifier,
            name: { type: NodeType.Value, value: name },
        }));

        expect(ModifierListGenerator.generate({ type: NodeType.ModifierList, children })).toBe(expected);
    });
});
