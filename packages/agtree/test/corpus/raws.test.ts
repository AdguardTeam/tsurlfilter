import { expect, it } from 'vitest';

import { generateList, parseList } from '../helpers/parse';
import { InvariantId } from '../invariants/invariants';

import { testCorpusOption } from './option-test';
import { CorpusOption } from './options';
import { RawListOracle } from './raw-list';

testCorpusOption(CorpusOption.Raws);

it.fails('[v6-architecture] raw corpus parsing preserves nodes and byte-equal list generation', () => {
    const source = '! comment\r\n||example.com^\r\n';
    const list = parseList(source, { raws: true, locations: true });

    expect(list.children.every((rule) => 'raws' in rule)).toBe(true);
    expect(generateList(list)).toBe(source);
});

it('separates three missing raw values from unequal list generation', () => {
    const source = '! comment\r\n||example.com^\r\n';
    const violations = RawListOracle.check(source);
    const missing = violations.filter((violation) => violation.invariant === InvariantId.RawMissing);
    const generation = violations.filter((violation) => violation.invariant === InvariantId.RawGeneration);

    expect(missing).toHaveLength(1);
    expect(missing[0].detail).toBe('3 nodes missing raw source');
    expect(generation).toHaveLength(1);
    expect(generation[0].detail).toContain('\\r\\n');
});
