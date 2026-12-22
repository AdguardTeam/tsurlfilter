import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
    type CorpusAdapter,
    CorpusAdapterKind,
    type ExternalCorpusDocument,
    GeneratorSuite,
    SeededGenerators,
    SyntheticSet,
    WorstCaseScale,
    WorstCaseShape,
} from '../../scripts/shared/generators';
import { LineSplitter } from '../../scripts/shared/lines';

const documentsByName = (seed: string): Map<string, string> => new Map(
    [...SeededGenerators.generate({ seed, suite: GeneratorSuite.Small })]
        .map((document) => [document.name, document.text]),
);

describe('seeded synthetic generators', () => {
    it('derives the revision from the generator source and keeps the source free of local imports', () => {
        const source = readFileSync(new URL('../../scripts/shared/generators.ts', import.meta.url), 'utf8');

        expect(SeededGenerators.revision())
            .toBe(`seeded-generators/${createHash('sha256').update(source).digest('hex')}`);
        expect(source).not.toMatch(/from '\./);
    });

    it('repeats every byte and changes output for an independent seed', () => {
        const first = [...SeededGenerators.generate({ seed: 'repeatable', suite: GeneratorSuite.Small })];
        const repeated = [...SeededGenerators.generate({ seed: 'repeatable', suite: GeneratorSuite.Small })];
        const independent = [...SeededGenerators.generate({ seed: 'independent', suite: GeneratorSuite.Small })];

        expect(repeated).toEqual(first);
        expect(independent).not.toEqual(first);
        expect(first.every((document) => document.provenance.seed === 'repeatable')).toBe(true);
        expect(first.every((document) => document.provenance.source === 'AG-63808')).toBe(true);
    });

    it('covers every required synthetic set with local example domains', () => {
        const documents = documentsByName('coverage');

        for (const set of [
            SyntheticSet.Invalid,
            SyntheticSet.Host,
            SyntheticSet.AglintComment,
            SyntheticSet.Agent,
            SyntheticSet.RegexDomain,
            SyntheticSet.EscapedDelimiter,
            SyntheticSet.ScriptletException,
            SyntheticSet.Metadata,
        ]) {
            expect(documents.get(`synthetic/${set}.txt`)).toBeTruthy();
        }
        expect(documents.get(`synthetic/${SyntheticSet.AglintComment}.txt`)).toMatch(/^! aglint /);
        expect(documents.get(`synthetic/${SyntheticSet.RegexDomain}.txt`)).toContain('$domain=/');
        expect(documents.get(`synthetic/${SyntheticSet.ScriptletException}.txt`)).toContain('#@%#//scriptlet(');
        for (const text of documents.values()) {
            expect(text).not.toMatch(/example\d+\.com|example\.net/);
        }
    });

    it('preserves CRLF and BOM bytes while the shared splitter yields equal lines', () => {
        const documents = documentsByName('line-endings');
        const lf = documents.get('synthetic/line-endings-lf.txt')!;
        const crlf = documents.get('synthetic/line-endings-crlf.txt')!;
        const bom = documents.get('synthetic/line-endings-crlf-bom.txt')!;

        expect(lf).not.toContain('\r');
        expect(crlf).toContain('\r\n');
        expect(crlf.replaceAll('\r\n', '')).not.toContain('\n');
        expect(bom.startsWith('\uFEFF')).toBe(true);
        expect(LineSplitter.split(crlf)).toEqual(LineSplitter.split(lf));
        expect(LineSplitter.split(bom)).toEqual(LineSplitter.split(lf));
    });

    it('assigns zero-based indexes across each complete generation invocation', () => {
        const small = [...SeededGenerators.generate({ seed: 'indexes', suite: GeneratorSuite.Small })];
        const full = [...SeededGenerators.catalog({ seed: 'indexes', suite: GeneratorSuite.Full })];
        const standalone = [...SeededGenerators.worstCase('indexes', WorstCaseScale.Real)];

        expect(small.map((document) => document.provenance.index)).toEqual(Array.from({ length: 11 }, (_, i) => i));
        expect(full.map((document) => document.provenance.index)).toEqual(Array.from({ length: 29 }, (_, i) => i));
        expect(standalone.map((document) => document.provenance.index)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it.each([
        [WorstCaseScale.Real, 1],
        [WorstCaseScale.Four, 4],
        [WorstCaseScale.Sixteen, 16],
    ])('creates exact maxima at multiplier %i', (scale, multiplier) => {
        const documents = new Map(
            [...SeededGenerators.worstCase('maxima', scale)]
                .map((document) => [document.provenance.generator, LineSplitter.split(document.text)[0]]),
        );
        const longLine = documents.get(WorstCaseShape.LongLine)!;
        const cosmetic = documents.get(WorstCaseShape.CosmeticDomains)!;
        const domain = documents.get(WorstCaseShape.ModifierDomains)!;
        const modifiers = documents.get(WorstCaseShape.Modifiers)!;
        const scriptlet = documents.get(WorstCaseShape.ScriptletArguments)!;
        const backslashes = documents.get(WorstCaseShape.Backslashes)!;

        expect(longLine).toHaveLength(30_388 * multiplier);
        expect(cosmetic.slice(0, cosmetic.indexOf('##')).split(',')).toHaveLength(1918 * multiplier);
        expect(domain.slice(domain.indexOf('domain=') + 'domain='.length).split('|')).toHaveLength(1379 * multiplier);
        expect(modifiers.slice(modifiers.indexOf('$') + 1).split(',')).toHaveLength(10 * multiplier);
        expect(scriptlet.match(/, 'arg\d+'/g)).toHaveLength(11 * multiplier);
        expect(backslashes.match(/\\/g)).toHaveLength(184 * multiplier);
    });
});

describe('AG-63810 source adapters', () => {
    const sourceDocument = (name: string, text: string): ExternalCorpusDocument => ({
        name,
        text,
        origin: `fixture:${name}`,
    });

    const adapter = (
        id: string,
        kind: CorpusAdapterKind,
        documents: ExternalCorpusDocument[],
        calls: string[],
    ): CorpusAdapter => ({
        id,
        kind,
        revision: `${id}@test-revision`,
        catalog() {
            return documents.map(({ name, origin }) => ({ name, origin }));
        },
        generate({ seed }) {
            calls.push(`${id}:${seed}`);
            return documents;
        },
    });

    it('wraps each source document once in adapter and source order', async () => {
        const calls: string[] = [];
        const mutationDocuments = [
            sourceDocument('001.txt', 'mutation one'),
            sourceDocument('002.txt', 'mutation two'),
        ];
        const paddingDocuments = [sourceDocument('003.txt', 'padding one')];
        const adversarialDocuments = [sourceDocument('004.txt', 'adversarial one')];
        const wrapped = SeededGenerators.wrap('wrapped-seed', [
            adapter('mutations', CorpusAdapterKind.Mutation, mutationDocuments, calls),
            adapter('padding', CorpusAdapterKind.Padding, paddingDocuments, calls),
            adapter('adversarial', CorpusAdapterKind.Adversarial, adversarialDocuments, calls),
        ]);

        const documents = [];
        for await (const document of wrapped) {
            documents.push(document);
        }

        expect(documents.map((document) => document.text)).toEqual([
            'mutation one',
            'mutation two',
            'padding one',
            'adversarial one',
        ]);
        expect(documents.map((document) => document.provenance.index)).toEqual([0, 1, 2, 3]);
        expect(documents.map((document) => document.provenance.kind)).toEqual([
            CorpusAdapterKind.Mutation,
            CorpusAdapterKind.Mutation,
            CorpusAdapterKind.Padding,
            CorpusAdapterKind.Adversarial,
        ]);
        expect(documents.map((document) => document.provenance.origin)).toEqual([
            'mutations@test-revision:fixture:001.txt',
            'mutations@test-revision:fixture:002.txt',
            'padding@test-revision:fixture:003.txt',
            'adversarial@test-revision:fixture:004.txt',
        ]);
        expect(calls).toEqual(['mutations:wrapped-seed', 'padding:wrapped-seed', 'adversarial:wrapped-seed']);
    });

    it('reads an adapter catalog without generating document contents', async () => {
        const source: CorpusAdapter = {
            id: 'catalog-only',
            kind: CorpusAdapterKind.Mutation,
            revision: 'catalog-only@1',
            catalog() {
                return [{ name: '001.txt', origin: 'fixture:001.txt' }];
            },
            generate() {
                throw new Error('Catalog generation must not read document contents');
            },
        };

        const entries = [];
        for await (const entry of SeededGenerators.wrapCatalog('catalog-seed', [source])) {
            entries.push(entry);
        }

        expect(entries).toHaveLength(1);
        expect(entries[0]).not.toHaveProperty('text');
        expect(entries[0].provenance).toMatchObject({
            source: 'AG-63810',
            generator: 'catalog-only',
            seed: 'catalog-seed',
            index: 0,
            origin: 'catalog-only@1:fixture:001.txt',
        });
    });

    it('stops before later documents and adapters when iteration stops', async () => {
        const calls: string[] = [];
        const first: CorpusAdapter = {
            id: 'first',
            kind: CorpusAdapterKind.Mutation,
            revision: 'first@1',
            catalog() {
                return [{ name: 'first.txt', origin: 'fixture:first.txt' }];
            },
            async* generate() {
                calls.push('first:start');
                yield sourceDocument('first.txt', 'first');
                calls.push('first:too-far');
                yield sourceDocument('unused.txt', 'unused');
            },
        };
        const second = adapter('second', CorpusAdapterKind.Padding, [sourceDocument('second.txt', 'second')], calls);
        const iterator = SeededGenerators.wrap('bounded', [first, second])[Symbol.asyncIterator]();

        expect((await iterator.next()).value.text).toBe('first');
        await iterator.return!(undefined);

        expect(calls).toEqual(['first:start']);
    });
});
