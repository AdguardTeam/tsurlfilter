import { describe, expect, it } from 'vitest';

import {
    type Guarantee,
    type GuaranteeId,
    GUARANTEES,
    GuaranteeState,
    guaranteeTitle,
} from './contract';
import { ContractReferences } from './contract-references';

const THIS_FILE = 'test/api/contract.test.ts';

describe('guarantees of the contract', () => {
    for (const [id, { state }] of Object.entries<Guarantee>(GUARANTEES)) {
        if (state === GuaranteeState.Planned) {
            it.todo(guaranteeTitle(id as GuaranteeId));
        }
    }
});

describe('references to the guarantees', () => {
    it('gives every tested guarantee one test, and a planned one none', () => {
        const files = ContractReferences.readTestFiles();
        // This file contains made-up references for the tests below.
        files.delete(THIS_FILE);

        expect(files.size).toBeGreaterThan(0);
        expect(ContractReferences.check(GUARANTEES, files)).toEqual([]);
    });

    it('names a test file', () => {
        const files = Object.values<Guarantee>(GUARANTEES).map(({ file }) => file);

        expect(files.filter((file) => !/^test\/[\w/-]+\.test\.ts$/.test(file))).toEqual([]);
    });

    const guarantee = { text: 'Text', file: 'test/a.test.ts' };
    const tested: Guarantee = { ...guarantee, state: GuaranteeState.Tested };
    const planned: Guarantee = { ...guarantee, state: GuaranteeState.Planned };
    const reference = "it(guaranteeTitle('a.b'), () => {});";

    it.each([
        ['one test', tested, [['test/a.test.ts', reference]], 0],
        ['no test of a planned guarantee', planned, [['test/a.test.ts', '']], 0],
        ['no test', tested, [['test/a.test.ts', '']], 1],
        ['a test in another file', tested, [['test/b.test.ts', reference]], 1],
        ['two tests in one file', tested, [['test/a.test.ts', `${reference}\n    ${reference}`]], 1],
        ['tests in two files', tested, [['test/a.test.ts', reference], ['test/b.test.ts', reference]], 1],
        ['a test of a planned guarantee', planned, [['test/a.test.ts', reference]], 1],
        ['a test in a comment', tested, [['test/a.test.ts', `// ${reference}`]], 1],
        ['a skipped test', tested, [['test/a.test.ts', reference.replace('it(', 'it.skip(')]], 1],
        ['an unknown id', planned, [['test/a.test.ts', reference.replace('a.b', 'a.c')]], 1],
    ] as const)('checks %s', (_, row, files, problems) => {
        expect(ContractReferences.check({ 'a.b': row }, new Map(files))).toHaveLength(problems);
    });
});
