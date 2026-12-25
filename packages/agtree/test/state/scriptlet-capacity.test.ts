/* eslint-disable max-len */
import { describe, expect, it } from 'vitest';

import { createAstParser } from '../helpers/parse';

// The first free slot after 63 arguments is the end of the 128-slot region.
const LIMIT = 63;

const OVERFLOW = /buffer overflow|too large for current capacity/i;

/**
 * Builds distinct argument names.
 *
 * @param count Number of arguments, the scriptlet name included.
 *
 * @returns Argument names.
 */
const names = (count: number): string[] => Array.from({ length: count }, (_, index) => `p${index}`);

describe('scriptlet capacity without growth', () => {
    const parser = createAstParser({ grow: false });

    it.each([
        ['AdGuard scriptlet', (args: string[]) => `example.com#%#//scriptlet(${args.map((arg) => `'${arg}'`).join(',')})`],
        ['uBO scriptlet', (args: string[]) => `example.com##+js(${args.join(',')})`],
        ['ABP snippet', (args: string[]) => `example.com#$#${args.join(' ')}`],
    ])('accepts a full %s and rejects one more argument', (_, build) => {
        expect(() => parser.parse(build(names(LIMIT)))).not.toThrow();
        expect(() => parser.parse(build(names(LIMIT + 1)))).toThrow(OVERFLOW);
    });

    it('counts an empty last uBO argument', () => {
        expect(() => parser.parse(`##+js(${names(LIMIT - 1).join(',')},)`)).not.toThrow();
        expect(() => parser.parse(`##+js(${names(LIMIT).join(',')},)`)).toThrow(OVERFLOW);
    });

    it('counts the arguments of every ABP snippet call', () => {
        const call = names(14).join(' ');

        expect(() => parser.parse(`example.com#$#${Array(5).fill(call).join('; ')}`)).toThrow(OVERFLOW);
    });
});
