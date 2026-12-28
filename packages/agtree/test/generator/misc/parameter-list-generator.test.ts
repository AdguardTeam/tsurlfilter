import { describe, expect, it } from 'vitest';

import { ParameterListGenerator } from '../../../src/generator/misc/parameter-list-generator';
import { NodeType, type ParameterList } from '../../../src/nodes';
import { COMMA, SPACE } from '../../../src/shared/constants';
import { QuoteType } from '../../../src/shared/quotes';

/**
 * Creates a parameter list.
 *
 * @param values Values, each with its quote type.
 *
 * @returns Parameter list.
 */
const list = (...values: [string, QuoteType][]): ParameterList => ({
    type: NodeType.ParameterList,
    children: values.map(([value, quoteType]) => ({ type: NodeType.Parameter, value, quoteType })),
});

describe('ParameterListGenerator', () => {
    it('keeps a comma away from a backslash at the end of a parameter', () => {
        const params = list(['a\\', QuoteType.None], ['b\\', QuoteType.None]);

        expect(ParameterListGenerator.generate(params, COMMA)).toBe('a\\ , b\\');
        expect(ParameterListGenerator.generate(params, SPACE)).toBe('a\\ b\\');
    });

    it('writes the comma directly after an escaped backslash', () => {
        const params = list(['a\\\\', QuoteType.None], ['b', QuoteType.None]);

        expect(ParameterListGenerator.generate(params, COMMA)).toBe('a\\\\, b');
    });

    it('escapes the separators only in parameters without quotes', () => {
        const params = list(['a b', QuoteType.None], ['a b', QuoteType.Single]);

        expect(ParameterListGenerator.generate(params, SPACE, true, true)).toBe("a\\ b 'a b'");
        expect(ParameterListGenerator.generate(params, SPACE)).toBe("a b 'a b'");
    });

    it('writes one space after a comma, and none after a space', () => {
        const params = list(['a', QuoteType.None], ['b', QuoteType.Double], ['c', QuoteType.None]);

        expect(ParameterListGenerator.generate(params)).toBe('a, "b", c');
        expect(ParameterListGenerator.generate(params, COMMA, false)).toBe('a,"b",c');
        expect(ParameterListGenerator.generate(params, SPACE)).toBe('a "b" c');
        expect(ParameterListGenerator.generate(params, SPACE, false)).toBe('a "b" c');
    });

    it('writes nothing for a missing parameter and for an empty list', () => {
        const params = list(['a', QuoteType.None], ['b', QuoteType.None]);
        params.children.splice(1, 0, null);

        expect(ParameterListGenerator.generate(params)).toBe('a, , b');
        expect(ParameterListGenerator.generate(list())).toBe('');
    });
});
