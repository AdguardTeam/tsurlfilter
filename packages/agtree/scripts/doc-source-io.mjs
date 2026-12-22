import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { extractExamples } from './doc-examples-lib.mjs';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REGISTRY = join(SCRIPTS, '../test/compliance/sources.json');

/**
 * Converts a fetched HTML source with the deterministic ABP converter.
 *
 * @param {string} html Source HTML.
 * @returns {string} Normalized Markdown.
 */
export function htmlToMarkdown(html) {
    const result = spawnSync('python3', ['-I', join(SCRIPTS, 'html-to-markdown.py')], {
        input: html,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
    });
    if (result.status !== 0) {
        throw new Error(`HTML conversion failed: ${result.stderr}`);
    }
    return result.stdout;
}

/**
 * Reads one file from a remote Git repository at a pinned revision.
 *
 * @param {object} source Source descriptor with Git metadata.
 * @param {string} revision Commit or branch to fetch.
 * @returns {Promise<string>} File contents.
 */
async function readGitSource(source, revision) {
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
                throw new Error(`${source.id}: git ${args.join(' ')} failed: ${result.stderr}`);
            }
        }
        return await readFile(join(directory, source.gitPath), 'utf8');
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

/**
 * Loads and extracts every source from local files or the network.
 *
 * @param {object[]} sources Source descriptors.
 * @param {{ sourceDir?: string, latest?: boolean, registryPath?: string }} options Load options.
 * @returns {Promise<object[]>} Loaded source documents.
 */
export async function loadSourceDocuments(sources, options = {}) {
    const storedById = new Map();
    if (!options.latest) {
        const registry = JSON.parse(await readFile(options.registryPath ?? DEFAULT_REGISTRY, 'utf8'));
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
        const pinnedSource = stored ? { ...source, normalizedTextSha256: stored.normalizedTextSha256 } : source;
        let markdown;
        if (options.sourceDir) {
            markdown = await readFile(join(options.sourceDir, `${source.id}.md`), 'utf8');
        } else {
            const url = options.latest ? source.latestRawUrl : source.pinnedRawUrl;
            const response = await fetch(url, { headers: { 'user-agent': 'agtree-doc-drift' } });
            if (!response.ok) {
                if (response.status !== 404 || !source.gitRepository) {
                    throw new Error(`${source.id}: GET ${url} returned ${response.status}`);
                }
                markdown = await readGitSource(source, options.latest ? 'master' : source.gitRevision);
            } else {
                const body = await response.text();
                markdown = source.format === 'html' ? htmlToMarkdown(body) : body;
            }
        }
        const normalizedTextSha256 = createHash('sha256').update(markdown).digest('hex');
        if (!options.latest && normalizedTextSha256 !== pinnedSource.normalizedTextSha256) {
            throw new Error(`${source.id}: normalized text hash differs from the pin`);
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
 * @param {object} document Loaded source document.
 * @returns {object} Source registry entry.
 */
export function sourceRegistryEntry(document) {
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
