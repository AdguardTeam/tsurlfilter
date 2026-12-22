import { describe, expect, it } from 'vitest';

import { CorpusRevision } from '../../scripts/differential/commands/revision';

const SOURCE = CorpusRevision.sha256('ag-base source');
const GENERATOR = 'offline-mutation/1';
const SEED = 'offline-20261215';

describe('corpus revision keys', () => {
    it('uses the full content hash and suite name', () => {
        const content = CorpusRevision.sha256('||example.com^\n');

        expect(content).toMatch(/^[0-9a-f]{64}$/);
        expect(CorpusRevision.fixture(content)).toBe(`fixtures@${content}`);
        expect(CorpusRevision.key('mutants', content)).toBe(`mutants@${content}`);
        expect(CorpusRevision.key('fixtures', content)).not.toBe(CorpusRevision.key('mutants', content));
    });

    it('changes when document content changes', () => {
        const first = CorpusRevision.fixture(CorpusRevision.sha256('||example.com^'));
        const second = CorpusRevision.fixture(CorpusRevision.sha256('||example.org^'));

        expect(first).not.toBe(second);
    });

    it('changes when a generator pin or seed changes', () => {
        const content = CorpusRevision.sha256('mutated text');
        const pin = CorpusRevision.derivedPin(SOURCE, GENERATOR, SEED);
        const first = CorpusRevision.key('mutants', content, pin);
        const otherRevision = CorpusRevision.key(
            'mutants',
            content,
            CorpusRevision.derivedPin(SOURCE, 'offline-mutation/2', SEED),
        );
        const otherSeed = CorpusRevision.key(
            'mutants',
            content,
            CorpusRevision.derivedPin(SOURCE, GENERATOR, `${SEED}-other`),
        );

        expect(first).not.toBe(otherRevision);
        expect(first).not.toBe(otherSeed);
        expect(first).not.toBe(CorpusRevision.key('padding', content, pin));
    });

    it('rejects short or malformed digests and suite names', () => {
        expect(() => CorpusRevision.key('fixtures', 'abc')).toThrow(/SHA-256/);
        expect(() => CorpusRevision.key('Fixtures', CorpusRevision.sha256('x'))).toThrow(/suite/);
        expect(() => CorpusRevision.derivedPin('abc', GENERATOR, SEED)).toThrow(/SHA-256/);
        expect(() => CorpusRevision.derivedPin(SOURCE, '', SEED)).toThrow(/revision/);
    });
});
