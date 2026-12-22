import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDocExamplesFixture, diffExamples } from './doc-examples-lib.mjs';
import { loadSourceDocuments } from './doc-source-io.mjs';
import { documentationSources } from './doc-sources.mjs';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = `Usage: pnpm docs:drift [--pinned] [--source <id>] [--fail-on-added]

Compare committed documentation examples with the latest upstream documents.
Use --pinned to verify the committed pins instead. Network access is required
unless --source-dir supplies normalized Markdown files.

Options:
  --pinned             Read pinned revisions and verify their text hashes.
  --source <id>        Check one source ID.
  --source-dir <path>  Read <id>.md files from a local directory.
  --fixture <path>     Read a different reviewed example fixture.
  --registry <path>    Read stored source revisions and normalized text hashes.
  --fail-on-added      Exit 1 when unreviewed additions exist.
  --help               Show this usage text.
`;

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

if (process.argv.includes('--help')) {
    console.log(USAGE);
    process.exit(0);
}

const sourceId = option('--source');
const sources = documentationSources().filter((source) => !sourceId || source.id === sourceId);
if (sources.length === 0) {
    throw new Error(`Unknown source ID: ${sourceId}`);
}
const latest = !process.argv.includes('--pinned');
const documents = await loadSourceDocuments(sources, {
    latest,
    sourceDir: option('--source-dir'),
    registryPath: option('--registry'),
});
const fixturePath = resolve(option('--fixture') ?? join(PACKAGE, 'test/fixtures/doc-examples.json'));
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
let addedCount = 0;
for (const document of documents) {
    const unexpected = document.desyncs.filter((line) => !(document.source.acceptedDesyncs ?? []).includes(line));
    if (unexpected.length > 0) {
        throw new Error(`${document.source.id}: desynchronized fences at ${unexpected.join(', ')}`);
    }
    const current = buildDocExamplesFixture([document]).examples;
    const committed = fixture.examples.filter((example) => example.source === document.source.id);
    const diff = diffExamples(committed, current);
    addedCount += diff.added.length;
    console.log(`${document.source.id}: unchanged=${diff.unchanged} added=${diff.added.length} removed=${diff.removed.length} changed=${diff.changed.length} moved=${diff.moved.length}`);
    for (const example of diff.added) {
        console.log(`ADDED ${example.id} [${example.anchor}] ${example.text}`);
    }
    for (const example of diff.removed) {
        console.log(`REMOVED ${example.id} [${example.anchor}] ${example.text}`);
    }
    for (const change of diff.changed) {
        console.log(`CHANGED ${change.fromId} [${change.anchor}] similarity=${change.similarity} ${change.from} -> ${change.to}`);
    }
    for (const move of diff.moved) {
        console.log(`MOVED ${move.text} [${move.from} -> ${move.to}]`);
    }
    if (document.desyncs.length > 0) {
        console.warn(`INSPECTED DESYNC ${document.source.id} lines=${document.desyncs.join(',')}`);
    }
}
if (process.argv.includes('--fail-on-added') && addedCount > 0) {
    console.error(`Unreviewed additions: ${addedCount}`);
    process.exitCode = 1;
}
