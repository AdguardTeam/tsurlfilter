import { describe, expect, it } from 'vitest';

import {
    NetworkRuleType,
    type Node,
    NodeType,
    ValueKind,
} from '../../src/nodes';
import { parseAst, parseDomainComponent } from '../helpers/parse';

/**
 * Values of the modifiers and their domains, with `~` for an excluded domain.
 */
const DOMAINS: Readonly<Record<string, readonly string[]>> = {
    'example.net': ['example.net'],
    'example.org|example.net': ['example.org', 'example.net'],
    'example.org|~a.example.org': ['example.org', '~a.example.org'],
    'example.*|~example.org': ['example.*', '~example.org'],
};

const VALUES = Object.keys(DOMAINS);

/**
 * Reads the value of the only modifier of a rule.
 *
 * @param modifier Text of the modifier.
 *
 * @returns Node of the value.
 */
function getValue(modifier: string): Node | undefined {
    const rule = parseAst(`||example.com^$${modifier}`);

    return rule.type === NetworkRuleType.NetworkRule ? rule.modifiers?.children[0].value : undefined;
}

describe('modifiers with a list of domains', () => {
    it.each(VALUES)('%s is a list of domains', (value) => {
        const { children } = parseDomainComponent(value);

        expect(children.map((domain) => `${domain.exception ? '~' : ''}${domain.value}`)).toEqual(DOMAINS[value]);
    });

    describe.each(['domain', 'from', 'denyallow', 'to'])('$%s', (name) => {
        it.each(VALUES)('%s stays a raw list', (value) => {
            expect(getValue(`${name}=${value}`)).toMatchObject({
                type: NodeType.Raw,
                kind: ValueKind.DomainList,
                value,
            });
        });
    });

    describe('$top', () => {
        for (const value of VALUES) {
            it.fails(`[v6-architecture] ${value} stays a raw list — remove \`fails\` if this passes`, () => {
                expect(getValue(`top=${value}`)).toMatchObject({
                    type: NodeType.Raw,
                    kind: ValueKind.DomainList,
                    value,
                });
            });
        }
    });
});
