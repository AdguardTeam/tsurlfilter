import { describe, expect, it } from 'vitest';

import { UboCorpus } from '../../scripts/differential/commands/ubo-corpus';
import { CorpusFileRole, LockSchema, type UboDifferentialLock } from '../../scripts/shared/lock';
import { UboSuite } from '../../scripts/shared/providers';

/**
 * Builds a lock with distinct revisions and file identities.
 *
 * @param uboCommit UBO revision.
 * @param uAssetsCommit UAssets revision.
 *
 * @returns Complete lock.
 */
const lock = (uboCommit: string, uAssetsCommit: string): UboDifferentialLock => ({
    schema: LockSchema.UboDifferential,
    repositories: {
        uBO: {
            url: 'https://github.com/gorhill/uBlock.git',
            rawUrl: 'https://raw.githubusercontent.com/gorhill/uBlock',
            commit: uboCommit,
            entry: 'src/js/static-filtering-parser.js',
            files: [{
                path: 'src/js/static-filtering-parser.js',
                bytes: 1,
                sha256: 'a'.repeat(64),
                role: CorpusFileRole.UboModule,
            }],
        },
        uAssets: {
            url: 'https://github.com/uBlockOrigin/uAssets.git',
            rawUrl: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets',
            commit: uAssetsCommit,
            files: [{
                path: 'filters/filters.txt',
                bytes: 1,
                sha256: 'b'.repeat(64),
                role: CorpusFileRole.UboList,
            }],
        },
    },
});

const FIXTURE = [
    '! Title: test',
    '||example.com^',
    '||example.org^$script',
    'example.com##.ad',
    '',
].join('\n');

describe('uBO fixture and mutant corpus', () => {
    it('builds the committed fixture and deterministic mutants', () => {
        const documents = UboCorpus.fromText(FIXTURE);

        expect(documents.map((document) => document.name)).toEqual([
            'fixtures/ubo-filters.txt',
            'mutants/ubo-filters.txt#suffix',
            'mutants/ubo-filters.txt#exception',
            'mutants/ubo-filters.txt#domain',
        ]);
        expect(documents[0]).toMatchObject({
            revision: UboCorpus.fixtureRevision,
            fixture: true,
        });
        expect(documents.slice(1).every((document) => (
            document.revision === UboCorpus.mutantRevision && document.fixture === false
        ))).toBe(true);
        expect(documents[1].lines).toEqual(['||example.com^$third-party']);
        expect(documents[2].lines).toEqual([
            '@@||example.com^',
            '@@||example.org^$script',
        ]);
        expect(documents[3].lines).toEqual([
            '||example.com^$domain=example.com|~static.example.org',
            '||example.org^$script,domain=example.com|~static.example.org',
        ]);
    });

    it('skips domain mutants for lines that already have a top-level domain option', () => {
        const fixture = [
            '||existing.example.com^$domain=example.org',
            '||existing2.example.com^$script,domain=example.org|~sub.example.org',
            '||existing3.example.com^$domain=example.org,script',
            '@@||exception.example.com^$domain=example.org',
            '||plain.example.com^',
            '||script.example.com^$script',
            '||quoted.example.com^$csp="script-src example.org,domain=x.example",script',
            '||regex.example.com^$replace=/a,domain=x/,script',
            '||escaped.example.com^$replace=/a\\,b/c/,script',
            '/amazon_products_prod.js$script,domain=example.org',
            '@@/key=$media,domain=example.org',
            '/foo/bar$script,domain=example.org',
            '/regex$/',
        ].join('\n');
        const documents = UboCorpus.fromText(fixture);
        const domainLines = documents[3].lines;

        expect(UboCorpus.mutantRevision).toBe('ubo-mutants@4');
        expect(domainLines).not.toContain(
            '||existing.example.com^$domain=example.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).not.toContain(
            '||existing2.example.com^$script,domain=example.org|~sub.example.org,'
            + 'domain=example.com|~static.example.org',
        );
        expect(domainLines).not.toContain(
            '@@||exception.example.com^$domain=example.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).toEqual([
            '||plain.example.com^$domain=example.com|~static.example.org',
            '||script.example.com^$script,domain=example.com|~static.example.org',
            '||quoted.example.com^$csp="script-src example.org,domain=x.example",script,'
                + 'domain=example.com|~static.example.org',
            '||regex.example.com^$replace=/a,domain=x/,script,domain=example.com|~static.example.org',
            '||escaped.example.com^$replace=/a\\,b/c/,script,domain=example.com|~static.example.org',
            '/regex$/$domain=example.com|~static.example.org',
        ]);
    });

    it('skips domain mutants when a from option is already present in the domain family', () => {
        const fixture = [
            '||from.example.com^$from=example.org|~sub.example.org',
            '||from2.example.com^$script,from=example.org',
            '||from3.example.com^$script,FROM=example.org',
            '||mixed.example.com^$from=example.org,domain=other.org',
            '||upper.example.com^$DOMAIN=example.org',
            '||quoted-from.example.com^$csp="script-src example.org,from=x.example",script',
            '||plain.example.com^',
        ].join('\n');
        const documents = UboCorpus.fromText(fixture);
        const domainLines = documents[3].lines;

        expect(UboCorpus.mutantRevision).toBe('ubo-mutants@4');
        expect(domainLines).not.toContain(
            '||from.example.com^$from=example.org|~sub.example.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).not.toContain(
            '||from2.example.com^$script,from=example.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).not.toContain(
            '||from3.example.com^$script,FROM=example.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).not.toContain(
            '||mixed.example.com^$from=example.org,domain=other.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).not.toContain(
            '||upper.example.com^$DOMAIN=example.org,domain=example.com|~static.example.org',
        );
        expect(domainLines).toEqual([
            '||quoted-from.example.com^$csp="script-src example.org,from=x.example",script,'
                + 'domain=example.com|~static.example.org',
            '||plain.example.com^$domain=example.com|~static.example.org',
        ]);
    });

    it('is deterministic across repeated loads', () => {
        expect(UboCorpus.fromText(FIXTURE)).toEqual(UboCorpus.fromText(FIXTURE));
    });

    it('applies one deterministic total line limit', () => {
        const documents = UboCorpus.fromText(FIXTURE, 6);

        expect(documents.map((document) => document.lines.length)).toEqual([4, 1, 1]);
        expect(documents[1].text).toBe('||example.com^$third-party\n');
        expect(documents[2].text).toBe('@@||example.com^\n');
    });

    it('derives the registry revision from the full lock and suite', () => {
        const first = UboCorpus.revision(lock('a'.repeat(40), 'b'.repeat(40)), UboSuite.Small);
        const second = UboCorpus.revision(lock('a'.repeat(40), 'b'.repeat(40)), UboSuite.Full);
        const third = UboCorpus.revision(lock('a'.repeat(40), 'c'.repeat(40)), UboSuite.Small);

        expect(first).toMatch(/^ubo:[0-9a-f]{12}:small$/u);
        expect(first).not.toBe(second);
        expect(first).not.toBe(third);
    });
});
