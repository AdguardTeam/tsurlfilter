import { describe, expect, it } from 'vitest';

import { fromAst, fromCursor } from '../cases/_facts';
import { parseAst, parseCursor } from '../helpers/parse';

import fixtures from './facts.json';
import { goldenInputs } from './inputs';

describe('literal fact goldens', () => {
    for (const input of goldenInputs.filter((entry) => !entry.kind || entry.kind === 'rule')) {
        it(`[${input.id}] AST and cursor facts`, () => {
            const expected = fixtures.find((fixture) => fixture.id === input.id);
            expect(expected, `Missing fact fixture ${input.id}`).toBeDefined();
            expect(fromAst(parseAst(input.input, input.options))).toEqual(expected!.ast);
            expect(fromCursor(parseCursor(input.input, input.options))).toEqual(expected!.cursor);
        });
    }
});
