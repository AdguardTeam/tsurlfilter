import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { UboProvider, UboRecordKind, UboSuite } from './provider.mjs';

const ENV = Object.freeze(['ublock', 'firefox', 'html_filtering', 'native_css_has']);
const cacheDirectory = path.resolve(process.argv[2] ?? '');
const suite = process.argv[3];

if (!cacheDirectory || !Object.values(UboSuite).includes(suite)) {
    throw new Error('Use: child.mjs <cache-directory> <small|full>');
}

/**
 * Builds a confined path inside the verified cache.
 *
 * @param {...string} segments Path segments.
 * @returns {string} Confined absolute path.
 */
const cachePath = (...segments) => {
    const resolved = path.resolve(cacheDirectory, ...segments);
    const relative = path.relative(cacheDirectory, resolved);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error('Path escapes the verified cache');
    }
    return resolved;
};

/**
 * Reads a locked file and verifies its size and SHA-256.
 *
 * @param {string} repository Repository cache name.
 * @param {object} file Locked manifest file.
 * @returns {Buffer} Verified bytes.
 */
const readVerified = (repository, file) => {
    const body = readFileSync(cachePath('repositories', repository, ...file.path.split('/')));
    const sha256 = createHash('sha256').update(body).digest('hex');
    if (body.length !== file.bytes || sha256 !== file.sha256) {
        throw new Error(`Cached file failed integrity verification: ${file.path}`);
    }
    return body;
};

const manifest = JSON.parse(readFileSync(0, 'utf8'));
if (manifest.schema !== 'agtree-corpus-manifest/1') {
    throw new Error('Unsupported corpus manifest');
}
for (const file of manifest.files.filter((candidate) => (
    candidate.repository === 'uBO' && candidate.role === 'ubo-module'
))) {
    readVerified('uBO', file);
}

const selected = manifest.files.filter((file) => file.repository === 'uAssets' && file.role === 'ubo-list');
const selectedPaths = new Set(UboProvider.selectPaths(selected.map((file) => file.path), suite));
const files = selected.filter((file) => selectedPaths.has(file.path)).map((file) => ({
    file: file.path,
    bytes: file.bytes,
    sha256: file.sha256,
    text: UboProvider.stripBom(readVerified('uAssets', file).toString('utf8')),
}));
if (files.length === 0) {
    throw new Error('The selected uBO suite has no locked lists');
}

const parserEntry = manifest.repositories.uBO?.entry;
const parserEntryFile = manifest.files.find((file) => (
    file.repository === 'uBO' && file.path === parserEntry && file.role === 'ubo-module'
));
if (!parserEntry || !parserEntryFile) {
    throw new Error('The trusted manifest has no locked uBO parser module entry');
}
readVerified('uBO', parserEntryFile);
const parserModule = await import(pathToFileURL(cachePath(
    'repositories',
    'uBO',
    ...parserEntry.split('/'),
)).href);
const parser = new parserModule.AstFilterParser({
    trustedSource: true,
    maxTokenLength: 7,
    nativeCssHas: ENV.includes('native_css_has'),
    canFilterResponseBody: ENV.includes('html_filtering'),
    interactive: true,
});

const linesByFile = new Map();
for (const file of files) {
    const keptRanges = parserModule.utils.preparser.splitter(file.text, [...ENV]);
    linesByFile.set(file.file, UboProvider.logicalLines({
        file: file.file,
        text: file.text,
        keptRanges,
    }));
}
const includes = UboProvider.includeGraph(files);
const includedBy = new Map();
for (const include of includes) {
    if (!include.resolvedFile) {
        continue;
    }
    const existing = includedBy.get(include.resolvedFile) ?? [];
    existing.push(include);
    includedBy.set(include.resolvedFile, existing);
}

/**
 * Tests whether any active include chain reaches a file without expanding it.
 *
 * A file that no selected file includes is active. A file included more than
 * once is active when any of its include directives is active and that
 * including file is itself reached by an active chain.
 *
 * @param {string} file File path.
 * @param {Set<string>} ancestors Include ancestors.
 * @returns {boolean} Whether an active include chain reaches the file.
 */
const chainActive = (file, ancestors = new Set()) => {
    if (ancestors.has(file)) {
        throw new Error('Include cycle refused');
    }
    const edges = includedBy.get(file) ?? [];
    if (edges.length === 0) {
        return true;
    }
    const nextAncestors = new Set(ancestors).add(file);
    return edges.some((include) => {
        if (!linesByFile.has(include.file)) {
            return true;
        }
        const directive = linesByFile.get(include.file).find((record) => record.line === include.line);
        return directive?.active !== false && chainActive(include.file, nextAncestors);
    });
};

const header = {
    kind: UboRecordKind.Header,
    side: 'ubo',
    suite,
    env: [...ENV],
    options: {
        trustedSource: true,
        maxTokenLength: 7,
        nativeCssHas: ENV.includes('native_css_has'),
        canFilterResponseBody: ENV.includes('html_filtering'),
        interactive: true,
    },
    includes,
    files: files.map((file) => ({ file: file.file, bytes: file.bytes, sha256: file.sha256 })),
};
process.stdout.write(`${JSON.stringify(header)}\n`);

const fileCounts = [];
let lines = 0;
let records = 0;
let empty = 0;
let inactive = 0;
let xpathUnvalidated = 0;
for (const file of files) {
    const chain = chainActive(file.file);
    const count = { file: file.file, lines: 0, records: 0, empty: 0, inactive: 0, xpathUnvalidated: 0 };
    for (const record of linesByFile.get(file.file)) {
        count.lines += 1;
        lines += 1;
        const active = record.active !== false && chain;
        if (!active) {
            count.inactive += 1;
            inactive += 1;
        }
        if (record.text.trim() === '') {
            count.empty += 1;
            empty += 1;
            continue;
        }
        const hasXpath = record.text.includes(':xpath(');
        if (hasXpath) {
            count.xpathUnvalidated += 1;
            xpathUnvalidated += 1;
        }
        let result;
        try {
            parser.parse(record.text);
            const type = parser.getType();
            result = {
                accepted: !parser.hasError()
                    && !parser.isUnsupported()
                    && type !== parserModule.AST_TYPE_UNKNOWN,
                exception: parser.isException(),
                type,
                flavor: parser.astTypeFlavor ?? null,
                error: parser.astError || null,
                unsupported: parser.isUnsupported(),
                thrown: false,
            };
        } catch (error) {
            result = {
                accepted: false,
                exception: false,
                type: null,
                flavor: null,
                error: error?.constructor?.name ?? 'Error',
                unsupported: false,
                thrown: true,
            };
        }
        process.stdout.write(`${JSON.stringify({
            kind: UboRecordKind.Line,
            ...record,
            chainActive: chain,
            active,
            ...result,
            xpathUnvalidated: hasXpath,
        })}\n`);
        count.records += 1;
        records += 1;
    }
    fileCounts.push(count);
}
parser.finish();
process.stdout.write(`${JSON.stringify({
    kind: UboRecordKind.Footer,
    files: files.length,
    lines,
    records,
    empty,
    inactive,
    xpathUnvalidated,
    fileCounts,
})}\n`);
