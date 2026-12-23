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

import { AnchorStyle, DocDialect } from '../../../scripts/doc-example-types';
import { loadSourceDocuments } from '../../../scripts/doc-source-io';
import { htmlToMarkdown } from '../../../scripts/html-to-markdown';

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
    vi.restoreAllMocks();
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
            dialect: DocDialect.AdGuard,
            licence: 'test',
            anchorStyle: AnchorStyle.GitHub,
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
            dialect: DocDialect.Abp,
            licence: 'test',
            anchorStyle: AnchorStyle.Explicit,
            format: 'html' as const,
        };
        const fetchMock = vi.fn().mockResolvedValue(new Response('<html><body><h1>Title</h1></body></html>', {
            status: 200,
        }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(loadSourceDocuments([source], { registryPath: registry }))
            .rejects.toThrow('ABP: normalized text hash differs from the pin');
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('uses the live page when the archive refuses the request, and still checks the stored hash', async () => {
        const source = {
            id: 'ABP',
            revision: 'fetched test',
            url: 'https://example.com/ABP',
            pinnedRawUrl: 'https://example.org/archive/ABP',
            latestRawUrl: 'https://example.com/ABP',
            dialect: DocDialect.Abp,
            licence: 'test',
            anchorStyle: AnchorStyle.Explicit,
            format: 'html' as const,
        };
        const page = '<html><body><h1>Title</h1></body></html>';
        const normalizedHash = createHash('sha256').update(htmlToMarkdown(page)).digest('hex');
        const [, registry] = await storedRegistry('ABP', 'fetched test', normalizedHash);
        const [, changed] = await storedRegistry('ABP', 'fetched test', '0'.repeat(64));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async (url: string) => (
            url === source.pinnedRawUrl ? new Response('', { status: 429 }) : new Response(page)
        )));

        await expect(loadSourceDocuments([source], { registryPath: registry })).resolves.toHaveLength(1);
        await expect(loadSourceDocuments([source], { registryPath: changed }))
            .rejects.toThrow('ABP: normalized text hash differs from the pin');
    });
});
