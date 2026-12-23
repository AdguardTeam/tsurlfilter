import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DocExamplesReader } from '../test/helpers/doc-examples';

import { ReviewState } from './doc-example-types';
import { assertInspectedDesyncs, buildDocExamplesFixture, diffExamples } from './doc-examples-lib';
import { loadSourceDocuments } from './doc-source-io';
import { documentationSources } from './doc-sources';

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
 * @param name Option name.
 *
 * @returns Option value.
 */
function option(name: string): string | undefined {
    const index = process.argv.indexOf(name);
    return index < 0 ? undefined : process.argv[index + 1];
}

if (process.argv.includes('--help')) {
    console.log(USAGE);
    process.exit(0); // eslint-disable-line n/no-process-exit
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
const fixture = DocExamplesReader.read(JSON.parse(await readFile(fixturePath, 'utf8')));
const unreviewedIds: string[] = [];
for (const document of documents) {
    assertInspectedDesyncs(document.source, document.desyncs);
    const current = buildDocExamplesFixture([document]).examples;
    const committed = fixture.examples.filter((example) => example.source === document.source.id);
    const diff = diffExamples(committed, current);
    const unreviewed = new Set(
        current.filter((example) => example.review === ReviewState.Unreviewed).map((example) => example.id),
    );
    unreviewedIds.push(...diff.added.map((example) => example.id).filter((id) => unreviewed.has(id)));
    const counts = [
        `unchanged=${diff.unchanged}`,
        `added=${diff.added.length}`,
        `removed=${diff.removed.length}`,
        `changed=${diff.changed.length}`,
        `moved=${diff.moved.length}`,
    ];
    console.log(`${document.source.id}: ${counts.join(' ')}`);
    for (const example of diff.added) {
        console.log(`ADDED ${example.id} [${example.anchor}] ${example.text}`);
    }
    for (const example of diff.removed) {
        console.log(`REMOVED ${example.id} [${example.anchor}] ${example.text}`);
    }
    for (const change of diff.changed) {
        const { fromId, anchor, similarity } = change;
        console.log(`CHANGED ${fromId} [${anchor}] similarity=${similarity} ${change.from} -> ${change.to}`);
    }
    for (const move of diff.moved) {
        console.log(`MOVED ${move.text} [${move.from} -> ${move.to}]`);
    }
    if (document.desyncs.length > 0) {
        const lines = document.desyncs.map(({ line }) => line).join(',');
        console.warn(`INSPECTED DESYNC ${document.source.id} lines=${lines}`);
    }
}
if (process.argv.includes('--fail-on-added') && unreviewedIds.length > 0) {
    console.error(`Unreviewed additions: ${unreviewedIds.length} (${unreviewedIds.join(', ')})`);
    process.exitCode = 1;
}
