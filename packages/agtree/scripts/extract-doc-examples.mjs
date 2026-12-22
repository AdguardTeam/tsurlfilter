import {
    lstat,
    readlink,
    realpath,
    writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDocExamplesFixture } from './doc-examples-lib.mjs';
import { loadSourceDocuments, sourceRegistryEntry } from './doc-source-io.mjs';
import { documentationSources } from './doc-sources.mjs';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Reads a command-line option value.
 *
 * @param {string} name Option name.
 * @returns {string|undefined} Option value.
 */
function option(name) {
    const index = process.argv.indexOf(name);
    return index < 0 ? undefined : process.argv[index + 1];
}

/**
 * Resolves an output path and its inode through symlinks and missing components.
 *
 * @param {string} path Output path.
 * @param {Set<string>} seen Visited symbolic links.
 * @returns {Promise<{ path: string, dev?: number, ino?: number }>} Portable canonical output identity.
 */
async function outputIdentity(path, seen = new Set()) {
    const absolute = resolve(path);
    let current = absolute;
    const missing = [];
    while (true) {
        let stats;
        try {
            stats = await lstat(current);
        } catch (error) {
            if (error.code !== 'ENOENT') {
                throw error;
            }
            missing.unshift(basename(current));
            current = dirname(current);
            continue;
        }
        if (stats.isSymbolicLink()) {
            if (seen.has(current) || seen.size >= 40) {
                throw new Error(`Cannot resolve output path ${absolute}: symbolic link cycle`);
            }
            seen.add(current);
            const target = await readlink(current);
            const targetPath = resolve(dirname(current), target);
            return outputIdentity(join(targetPath, ...missing), seen);
        }
        const ancestor = await realpath(current);
        return {
            path: join(ancestor, ...missing).normalize('NFC').toLowerCase(),
            ...(missing.length === 0 ? { dev: stats.dev, ino: stats.ino } : {}),
        };
    }
}

const sourceDir = option('--source-dir');
const sourceId = option('--source');
const output = option('--output');
const sourcesOutput = option('--sources-output');
const fixturePath = resolve(output ?? join(PACKAGE, 'test/fixtures/doc-examples.json'));
const sourcesPath = resolve(sourcesOutput ?? join(PACKAGE, 'test/compliance/sources.json'));
const sources = documentationSources().filter((source) => !sourceId || source.id === sourceId);
if (sources.length === 0) {
    throw new Error(`Unknown source ID: ${sourceId}`);
}
if (sourceId && (!output || !sourcesOutput)) {
    throw new Error('--source requires explicit --output and --sources-output');
}
const [fixtureIdentity, sourcesIdentity] = await Promise.all([
    outputIdentity(fixturePath),
    outputIdentity(sourcesPath),
]);
const sameInode = fixtureIdentity.dev !== undefined
    && fixtureIdentity.dev === sourcesIdentity.dev
    && fixtureIdentity.ino === sourcesIdentity.ino;
if (fixtureIdentity.path === sourcesIdentity.path || sameInode) {
    throw new Error('--output and --sources-output must refer to different files');
}
const documents = await loadSourceDocuments(sources, {
    sourceDir,
    registryPath: option('--registry'),
});
for (const document of documents) {
    const unexpected = document.desyncs.filter((line) => !(document.source.acceptedDesyncs ?? []).includes(line));
    if (unexpected.length > 0) {
        throw new Error(`${document.source.id}: desynchronized fences at ${unexpected.join(', ')}`);
    }
    if (document.desyncs.length > 0) {
        console.warn(`Inspected ${document.source.id} fence desync at lines ${document.desyncs.join(', ')}`);
    }
}
const fixture = buildDocExamplesFixture(documents);
const registry = {
    format: 'agtree-doc-sources/1',
    sources: documents.map(sourceRegistryEntry),
};
await writeFile(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`);
await writeFile(sourcesPath, `${JSON.stringify(registry, null, 2)}\n`);
const roles = fixture.examples.reduce((counts, example) => {
    counts[example.role] = (counts[example.role] ?? 0) + 1;
    return counts;
}, {});
console.log(`Wrote ${fixture.examples.length} examples: ${JSON.stringify(roles)}`);
console.log(`Wrote ${registry.sources.length} sources and ${registry.sources.reduce((sum, source) => sum + source.headings.length, 0)} headings`);
