import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { CoreLibsCorpus } from '../../scripts/differential/commands/corelibs-corpus';
import { OfflineSuite } from '../../scripts/differential/commands/corpus';
import { CorpusRevision } from '../../scripts/differential/commands/revision';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const directories: string[] = [];

const makeRoot = (baseText = '||example.com^\n||example.org^\n'): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-corelibs-corpus-'));
    directories.push(root);
    mkdirSync(path.join(root, 'test', 'fixtures'), { recursive: true });
    mkdirSync(path.join(root, 'test', 'differential', 'fixtures'), { recursive: true });
    writeFileSync(path.join(root, 'test', 'fixtures', 'ag-base.txt'), baseText);
    writeFileSync(path.join(root, 'test', 'fixtures', 'ubo-filters.txt'), '||uBo.example^\n');
    writeFileSync(path.join(root, 'test', 'differential', 'fixtures', 'one.txt'), '||fixture.example^\n');
    return root;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('CoreLibs comparison corpus', () => {
    it('loads the real AdGuard Base corpus with a content revision key', () => {
        const documents = CoreLibsCorpus.load({
            packageRoot: PACKAGE_ROOT,
            suites: [],
            limit: 3,
        });

        expect(documents).toHaveLength(1);
        expect(documents[0]).toMatchObject({
            name: 'ag-base',
            file: 'test/fixtures/ag-base.txt',
            fixture: true,
        });
        expect(documents[0].lines).toHaveLength(3);
        expect(documents[0].revision).toMatch(/^fixtures@[0-9a-f]{64}$/);
        expect(documents[0].contentSha256).toBe(CorpusRevision.sha256(documents[0].text));
    });

    it('derives all default documents from AdGuard Base and adds the uBlock Origin list on request', () => {
        const options = { packageRoot: makeRoot(), suites: [OfflineSuite.Fixtures, OfflineSuite.Mutants] };
        const names = (uboList: boolean) => CoreLibsCorpus.load({ ...options, uboList })
            .map((document) => document.name);

        expect(names(false)).toEqual(['ag-base', 'mutants/ag-base.txt']);
        expect(names(true)).toEqual([
            'ag-base',
            'mutants/ag-base.txt',
            'fixtures/ubo-filters.txt',
            'mutants/ubo-filters.txt',
        ]);
        expect(CoreLibsCorpus.load({ ...options, uboList: true }).map(CoreLibsCorpus.isUboList))
            .toEqual([false, false, true, true]);
    });

    it('keeps every revision key independent of the selected suites and of a line limit', () => {
        const root = makeRoot();
        const [base] = CoreLibsCorpus.load({ packageRoot: root, suites: [] });
        const full = CoreLibsCorpus.load({ packageRoot: root, suites: [OfflineSuite.Mutants] });
        const limited = CoreLibsCorpus.load({ packageRoot: root, suites: [OfflineSuite.Mutants], limit: 3 });

        expect(full[0].revision).toBe(base.revision);
        expect(limited.map((document) => document.lines.length)).toEqual([2, 1]);
        expect(limited.map((document) => document.revision)).toEqual(full.map((document) => document.revision));
        expect(limited[1].contentSha256).toBe(CorpusRevision.sha256(limited[1].text));
    });

    it('changes the revision when the corpus content changes', () => {
        const first = CoreLibsCorpus.load({ packageRoot: makeRoot(), suites: [] });
        const second = CoreLibsCorpus.load({
            packageRoot: makeRoot('||example.com^\n||example.net^\n'),
            suites: [],
        });

        expect(second[0].revision).not.toBe(first[0].revision);
    });

    it('fails when the AdGuard Base fixture is missing', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-corelibs-corpus-missing-'));
        directories.push(root);

        expect(() => CoreLibsCorpus.load({ packageRoot: root, suites: [] }))
            .toThrow(/corpus is unavailable/);
    });
});
