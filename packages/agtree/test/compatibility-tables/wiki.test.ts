/**
 * @file Compares the pages of the wiki with the compatibility data.
 */

import {
    mkdtemp,
    readdir,
    readFile,
    rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterAll,
    beforeAll,
    expect,
    test,
    vi,
} from 'vitest';

import { buildWiki } from '../../scripts/build-compatibility-tables-wiki';

const WIKI_PATH = fileURLToPath(new URL('../../src/compatibility-tables/wiki', import.meta.url));

let directory: string;

/**
 * Reads the pages of a directory.
 *
 * @param pagesPath Path of the directory.
 *
 * @returns Content of each page by its file name.
 */
const readPages = async (pagesPath: string): Promise<Record<string, string>> => {
    const names = (await readdir(pagesPath)).sort();

    return Object.fromEntries(await Promise.all(names.map(async (name) => (
        [name, await readFile(path.join(pagesPath, name), 'utf8')]
    ))));
};

beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    directory = await mkdtemp(path.join(tmpdir(), 'agtree-wiki-'));
    await buildWiki(directory);
});

afterAll(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true });
});

test('the pages of the wiki are up to date, run `pnpm build-compatibility-tables-wiki` if they are not', async () => {
    expect(await readPages(directory)).toEqual(await readPages(WIKI_PATH));
});
