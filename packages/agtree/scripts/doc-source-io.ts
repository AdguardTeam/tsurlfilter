import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { RemoteSource, SourceDocument, SourceRegistryEntry } from './doc-example-types';
import { extractExamples } from './doc-examples-lib';
import { htmlToMarkdown } from './html-to-markdown';

/**
 * Options of the source loader.
 */
interface LoadOptions {
    sourceDir?: string;
    latest?: boolean;
    registryPath?: string;
}

/**
 * Stored pin fields used by the loader.
 */
type StoredPin = Pick<SourceRegistryEntry, 'id' | 'revision' | 'normalizedTextSha256'>
& Partial<Pick<SourceRegistryEntry, 'pinnedRawUrl'>>;

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REGISTRY = join(SCRIPTS, '../test/compliance/sources.json');

/**
 * Reads one file from a remote Git repository at a pinned revision.
 *
 * @param source Source descriptor with Git metadata.
 * @param revision Commit or branch to fetch.
 *
 * @returns File contents.
 */
async function readGitSource(
    source: RemoteSource & Required<Pick<RemoteSource, 'gitRepository' | 'gitPath'>>,
    revision: string,
): Promise<string> {
    const directory = await mkdtemp(join(tmpdir(), 'agtree-doc-git-'));
    try {
        const commands = [
            ['init', '--quiet', directory],
            ['-C', directory, 'fetch', '--quiet', '--depth', '1', source.gitRepository, revision],
            ['-C', directory, 'checkout', '--quiet', 'FETCH_HEAD', '--', source.gitPath],
        ];
        for (const args of commands) {
            const result = spawnSync('git', args, { encoding: 'utf8', timeout: 120000 });
            if (result.status !== 0) {
                throw new Error(
                    `${source.id}: git ${args.join(' ')} failed: ${result.error?.message ?? result.stderr}`,
                );
            }
        }
        return await readFile(join(directory, source.gitPath), 'utf8');
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

/**
 * Reads a normalized `<id>.md` file, or a saved `<id>.html` page.
 *
 * @param directory Source directory.
 * @param source Source descriptor.
 *
 * @returns Normalized Markdown.
 */
async function readLocalSource(directory: string, source: RemoteSource): Promise<string> {
    const htmlPath = join(directory, `${source.id}.html`);
    if (source.format === 'html' && existsSync(htmlPath)) {
        return htmlToMarkdown(await readFile(htmlPath, 'utf8'));
    }
    return readFile(join(directory, `${source.id}.md`), 'utf8');
}

/**
 * Loads and extracts every source from local files or the network.
 *
 * @param sources Source descriptors.
 * @param options Load options.
 *
 * @returns Loaded source documents.
 */
export async function loadSourceDocuments(
    sources: readonly RemoteSource[],
    options: LoadOptions = {},
): Promise<SourceDocument[]> {
    const storedById = new Map<string, StoredPin>();
    if (!options.latest) {
        const registry = JSON.parse(await readFile(options.registryPath ?? DEFAULT_REGISTRY, 'utf8')) as {
            sources: StoredPin[];
        };
        for (const stored of registry.sources) {
            storedById.set(stored.id, stored);
        }
    }
    return Promise.all(sources.map(async (source) => {
        const stored = storedById.get(source.id);
        if (!options.latest && !stored) {
            throw new Error(`${source.id}: no stored source pin`);
        }
        if (stored && stored.revision !== source.revision) {
            throw new Error(`${source.id}: stored registry revision differs from the source pin`);
        }
        if (stored?.pinnedRawUrl && stored.pinnedRawUrl !== source.pinnedRawUrl) {
            throw new Error(`${source.id}: stored registry URL differs from the source pin`);
        }
        if (stored && !/^[0-9a-f]{64}$/.test(stored.normalizedTextSha256)) {
            throw new Error(`${source.id}: stored normalized text hash is invalid`);
        }
        let markdown: string;
        if (options.sourceDir) {
            markdown = await readLocalSource(options.sourceDir, source);
        } else {
            const url = options.latest ? source.latestRawUrl : source.pinnedRawUrl;
            const get = (address: string): Promise<Response> => fetch(address, {
                headers: { 'user-agent': 'agtree-doc-drift' },
            });
            let response = await get(url);
            if (!response.ok && source.format === 'html' && url !== source.latestRawUrl) {
                // The archive may refuse automated requests. The live page is equally good while its hash matches.
                console.warn(`${source.id}: GET ${url} returned ${response.status}, trying ${source.latestRawUrl}`);
                response = await get(source.latestRawUrl);
            }
            if (!response.ok) {
                const { gitRepository, gitRevision, gitPath } = source;
                if (response.status !== 404 || !gitRepository || !gitRevision || !gitPath) {
                    throw new Error(`${source.id}: GET ${url} returned ${response.status}`);
                }
                markdown = await readGitSource(
                    { ...source, gitRepository, gitPath },
                    options.latest ? 'master' : gitRevision,
                );
            } else {
                const body = await response.text();
                markdown = source.format === 'html' ? htmlToMarkdown(body) : body;
            }
        }
        const normalizedTextSha256 = createHash('sha256').update(markdown).digest('hex');
        if (stored && normalizedTextSha256 !== stored.normalizedTextSha256) {
            const live = !options.sourceDir && source.pinnedRawUrl === source.latestRawUrl
                ? '; the page has no archived copy and has changed since it was pinned'
                : '';
            throw new Error(`${source.id}: normalized text hash differs from the pin${live}`);
        }
        const extracted = extractExamples(markdown, source);
        return {
            source,
            markdown,
            normalizedTextSha256,
            headings: extracted.headings,
            desyncs: extracted.desyncs,
        };
    }));
}

/**
 * Returns the serializable source registry entry.
 *
 * @param document Loaded source document.
 *
 * @returns Source registry entry.
 */
export function sourceRegistryEntry(document: SourceDocument): SourceRegistryEntry {
    const { source } = document;
    return {
        id: source.id,
        url: source.url,
        revision: source.revision,
        dialect: source.dialect,
        licence: source.licence,
        pinnedRawUrl: source.pinnedRawUrl,
        latestRawUrl: source.latestRawUrl,
        normalizedTextSha256: document.normalizedTextSha256,
        headings: document.headings,
    };
}
