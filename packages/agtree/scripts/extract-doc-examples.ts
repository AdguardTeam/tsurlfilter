import {
    lstat,
    readlink,
    realpath,
    writeFile,
} from 'node:fs/promises';
import {
    basename,
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';

import { ReviewState } from './doc-example-types';
import { assertInspectedDesyncs, buildDocExamplesFixture } from './doc-examples-lib';
import { loadSourceDocuments, sourceRegistryEntry } from './doc-source-io';
import { documentationSources } from './doc-sources';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Reads a command-line option value.
 *
 * @param name Option name.
 *
 * @returns Option value.
 */
function option(name: string): string | undefined {
    const index = process.argv.indexOf(name);
    return index < 0 ? undefined : process.argv[index + 1];
}

/**
 * Resolves an output path and its inode through symlinks and missing components.
 *
 * @param path Output path.
 * @param seen Visited symbolic links.
 *
 * @returns Portable canonical output identity.
 */
async function outputIdentity(
    path: string,
    seen = new Set<string>(),
): Promise<{ path: string; dev?: number; ino?: number }> {
    const absolute = resolve(path);
    let current = absolute;
    const missing: string[] = [];
    // Each step depends on the previous one.
    /* eslint-disable no-await-in-loop */
    while (true) {
        let stats;
        try {
            stats = await lstat(current);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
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
    /* eslint-enable no-await-in-loop */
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
    assertInspectedDesyncs(document.source, document.desyncs);
    if (document.desyncs.length > 0) {
        const lines = document.desyncs.map(({ line }) => line).join(', ');
        console.warn(`Inspected ${document.source.id} fence desync at lines ${lines}`);
    }
}
const fixture = buildDocExamplesFixture(documents);
const registry = {
    format: 'agtree-doc-sources/1',
    sources: documents.map(sourceRegistryEntry),
};
await writeFile(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`);
await writeFile(sourcesPath, `${JSON.stringify(registry, null, 2)}\n`);
const roles: Record<string, number> = {};
for (const { role } of fixture.examples) {
    roles[role] = (roles[role] ?? 0) + 1;
}
const headingCount = registry.sources.reduce((sum, source) => sum + source.headings.length, 0);
console.log(`Wrote ${fixture.examples.length} examples: ${JSON.stringify(roles)}`);
console.log(`Wrote ${registry.sources.length} sources and ${headingCount} headings`);
const unreviewed = fixture.examples.filter((example) => example.review === ReviewState.Unreviewed);
if (unreviewed.length > 0) {
    console.warn(`${unreviewed.length} examples need a review in scripts/doc-example-reviewed-roles.json:`);
    for (const example of unreviewed) {
        console.warn(`UNREVIEWED ${example.id} ${example.role} ${JSON.stringify(example.text)}`);
    }
}
