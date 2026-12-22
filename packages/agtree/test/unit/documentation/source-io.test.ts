import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

// eslint-disable-next-line import/extensions
import { loadSourceDocuments } from '../../../scripts/doc-source-io.mjs';

const temporaryDirectories: string[] = [];

/**
 * Creates a stored source registry.
 *
 * @param id Source identifier.
 * @param revision Stored revision.
 * @param normalizedTextSha256 Stored normalized text hash.
 *
 * @returns Temporary directory and registry path.
 */
async function storedRegistry(
    id: string,
    revision: string,
    normalizedTextSha256: string,
): Promise<[string, string]> {
    const directory = await mkdtemp(join(tmpdir(), 'agtree-source-io-'));
    temporaryDirectories.push(directory);
    const registry = join(directory, 'registry.json');
    await writeFile(registry, JSON.stringify({
        format: 'agtree-doc-sources/1',
        sources: [{ id, revision, normalizedTextSha256 }],
    }));
    return [directory, registry];
}

afterEach(async () => {
    vi.unstubAllGlobals();
    await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, {
        recursive: true,
        force: true,
    })));
});

describe('documentation source loading', () => {
    it('rejects a stored revision that differs from the source pin', async () => {
        const markdown = '';
        const [directory, registry] = await storedRegistry(
            'KB',
            'KnowledgeBase@different',
            createHash('sha256').update(markdown).digest('hex'),
        );
        await writeFile(join(directory, 'KB.md'), markdown);
        const source = {
            id: 'KB',
            revision: 'KnowledgeBase@pinned',
            url: 'https://example.com/KB',
            pinnedRawUrl: 'https://example.com/KB',
            latestRawUrl: 'https://example.com/KB',
            dialect: 'adg',
            licence: 'test',
            anchorStyle: 'github',
        };

        await expect(loadSourceDocuments([source], {
            sourceDir: directory,
            registryPath: registry,
        })).rejects.toThrow('KB: stored registry revision differs from the source pin');
    });

    it('enforces the stored hash after live HTML normalization', async () => {
        const [, registry] = await storedRegistry('ABP', 'fetched test', '0'.repeat(64));
        const source = {
            id: 'ABP',
            revision: 'fetched test',
            url: 'https://example.com/ABP',
            pinnedRawUrl: 'https://example.com/ABP',
            latestRawUrl: 'https://example.com/ABP',
            dialect: 'abp',
            licence: 'test',
            anchorStyle: 'explicit',
            format: 'html',
        };
        const fetchMock = vi.fn().mockResolvedValue(new Response('<html><body><h1>Title</h1></body></html>', {
            status: 200,
        }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(loadSourceDocuments([source], { registryPath: registry }))
            .rejects.toThrow('ABP: normalized text hash differs from the pin');
        expect(fetchMock).toHaveBeenCalledOnce();
    });
});
