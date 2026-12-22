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
        expect(documents[0].revision).toMatch(/^corelibs@[0-9a-f]{64}$/);
    });

    it('combines AdGuard Base with selected offline suites', () => {
        const documents = CoreLibsCorpus.load({
            packageRoot: makeRoot(),
            suites: [OfflineSuite.Fixtures],
        });

        expect(documents.map((document) => document.name)).toEqual([
            'ag-base',
            'fixtures/ubo-filters.txt',
        ]);
        expect(new Set(documents.map((document) => document.revision)).size).toBe(1);
    });

    it('derives the revision from the complete corpus even when a smoke limit truncates it', () => {
        const root = makeRoot();
        const full = CoreLibsCorpus.load({ packageRoot: root, suites: [OfflineSuite.Fixtures] });
        const limited = CoreLibsCorpus.load({
            packageRoot: root,
            suites: [OfflineSuite.Fixtures],
            limit: 2,
        });

        expect(limited.flatMap((document) => document.lines)).toHaveLength(2);
        expect(limited[0].revision).toBe(full[0].revision);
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
