/* eslint-disable no-await-in-loop -- The evaluate protocol handles one request at a time by design. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { UboCanon, UboCanonSentinel } from './canon.mjs';
import { UboProvider, UboRecordKind, UboSuite } from './provider.mjs';

const ENV = Object.freeze(['ublock', 'firefox', 'html_filtering', 'native_css_has']);
const mode = process.argv[2];
const stagingDirectory = path.resolve(process.argv[3] ?? '');
const suite = process.argv[4];

if (!stagingDirectory || !['run', 'evaluate'].includes(mode)) {
    throw new Error('Use: child.mjs <run|evaluate> <staging-directory> [small|full]');
}
if (mode === 'run' && !Object.values(UboSuite).includes(suite)) {
    throw new Error('Use: child.mjs <run|evaluate> <staging-directory> [small|full]');
}

/**
 * Builds a confined path inside the verified staging directory.
 *
 * @param {...string} segments Path segments.
 * @returns {string} Confined absolute path.
 */
const stagingPath = (...segments) => {
    const resolved = path.resolve(stagingDirectory, ...segments);
    const relative = path.relative(stagingDirectory, resolved);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error('Path escapes the verified staging directory');
    }
    return resolved;
};

/**
 * Reads a locked file and verifies its size and SHA-256.
 *
 * @param {string} repository Repository staging name.
 * @param {object} file Locked manifest file.
 * @returns {Buffer} Verified bytes.
 */
const readVerified = (repository, file) => {
    const body = readFileSync(stagingPath('repositories', repository, ...file.path.split('/')));
    const sha256 = createHash('sha256').update(body).digest('hex');
    if (body.length !== file.bytes || sha256 !== file.sha256) {
        throw new Error(`Cached file failed integrity verification: ${file.path}`);
    }
    return body;
};

const manifest = JSON.parse(readFileSync(stagingPath('manifest.json'), 'utf8'));
if (manifest.schema !== 'agtree-corpus-manifest/1') {
    throw new Error('Unsupported corpus manifest');
}
for (const file of manifest.files.filter((candidate) => (
    candidate.repository === 'uBO' && candidate.role === 'ubo-module'
))) {
    readVerified('uBO', file);
}

const parserEntry = manifest.repositories.uBO?.entry;
const parserEntryFile = manifest.files.find((file) => (
    file.repository === 'uBO' && file.path === parserEntry && file.role === 'ubo-module'
));
if (!parserEntry || !parserEntryFile) {
    throw new Error('The trusted manifest has no locked uBO parser module entry');
}
readVerified('uBO', parserEntryFile);
const parserModule = await import(pathToFileURL(stagingPath(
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
const parserOptions = {
    trustedSource: true,
    maxTokenLength: 7,
    nativeCssHas: ENV.includes('native_css_has'),
    canFilterResponseBody: ENV.includes('html_filtering'),
    interactive: true,
};

/**
 * Chooses one parser flavor name for the canonical subtype mapping.
 *
 * @param {number} flavor Numeric uBO AST flavor.
 * @returns {string|null} Stable flavor name, or null.
 */
const flavorName = (flavor) => {
    switch (flavor) {
        case parserModule.AST_TYPE_EXTENDED_COSMETIC: return 'cosmetic';
        case parserModule.AST_TYPE_EXTENDED_SCRIPTLET: return 'scriptlet';
        case parserModule.AST_TYPE_EXTENDED_HTML: return 'html';
        case parserModule.AST_TYPE_EXTENDED_RESPONSEHEADER: return 'responseheader';
        case parserModule.AST_TYPE_NETWORK_PATTERN_REGEX: return 'regex';
        case parserModule.AST_TYPE_NETWORK_PATTERN_HOSTNAME: return 'hostname';
        case parserModule.AST_TYPE_NETWORK_PATTERN_PLAIN: return 'plain';
        case parserModule.AST_TYPE_NETWORK_PATTERN_GENERIC: return 'generic';
        case parserModule.AST_TYPE_NETWORK_PATTERN_ANY: return 'any';
        case parserModule.AST_TYPE_NETWORK_PATTERN_BAD: return 'bad';
        case parserModule.AST_TYPE_COMMENT_PREPARSER: return 'commentPreparser';
        default: return null;
    }
};

/**
 * Picks a stable parsed kind name.
 *
 * @param {number} type Numeric uBO AST type.
 * @returns {string} Canonical parsed kind.
 */
const kindName = (type) => {
    switch (type) {
        case parserModule.AST_TYPE_COMMENT: return 'comment';
        case parserModule.AST_TYPE_NETWORK: return 'network';
        case parserModule.AST_TYPE_EXTENDED: return 'extended';
        case parserModule.AST_TYPE_UNKNOWN: return 'unknown';
        case parserModule.AST_TYPE_NONE: return 'none';
        default: return 'unknown';
    }
};

/**
 * Reads one registered node as raw source text.
 *
 * @param {number} nodeType Exported uBO node type.
 * @returns {string} Raw source slice, or an empty string.
 */
const nodeText = (nodeType) => {
    if (nodeType === undefined) { return ''; }
    const node = parser.getBranchFromType(nodeType);
    return node === 0 ? '' : parser.getNodeString(node);
};

/**
 * Reads the raw network pattern without the `@@` exception prefix or options.
 *
 * Some parser fast-path templates give the pattern-raw node the end offset of
 * the whole line, so the end is bounded by the registered options node when
 * present.
 *
 * @returns {string} Raw pattern as written.
 */
const networkPatternRaw = () => {
    const nodeType = parserModule.NODE_TYPE_NET_PATTERN_RAW;
    if (nodeType === undefined) { return ''; }
    const patternNode = parser.getBranchFromType(nodeType);
    if (patternNode === 0) { return ''; }
    if (typeof parser.getNodeStringBeg !== 'function'
        || typeof parser.getNodeStringEnd !== 'function'
        || typeof parser.raw !== 'string') {
        return parser.getNodeString(patternNode);
    }
    const start = parser.getNodeStringBeg(patternNode);
    const optionsNodeType = parserModule.NODE_TYPE_NET_OPTIONS;
    const optionsNode = optionsNodeType === undefined
        ? 0
        : parser.getBranchFromType(optionsNodeType);
    let end = parser.getNodeStringEnd(patternNode);
    if (optionsNode !== 0) {
        const optionsBeg = parser.getNodeStringBeg(optionsNode);
        if (optionsBeg > start) {
            end = optionsBeg;
            if (parser.raw[end - 1] === '$') {
                end -= 1;
            }
        }
    }
    return parser.raw.slice(start, Math.max(start, end));
};

/**
 * Reads raw option slices from the parser's option nodes.
 *
 * The parser already applies its regex-aware option comma grammar when it
 * builds these nodes, so values such as `replace=/a,b/c/` or `/a{1,3}/`
 * remain one option even though they contain commas.
 *
 * @returns {string[]|undefined} Raw option slices, or undefined when unavailable.
 */
const networkOptions = () => {
    if (parserModule.NODE_TYPE_NET_OPTIONS === undefined
        || parserModule.NODE_TYPE_NET_OPTION_RAW === undefined
        || typeof parser.getWalker !== 'function') {
        return undefined;
    }
    const root = parser.getBranchFromType(parserModule.NODE_TYPE_NET_OPTIONS);
    if (root === 0) {
        return [];
    }
    const walker = parser.getWalker(root);
    const options = [];
    try {
        for (let node = walker.next(); node !== 0; node = walker.next()) {
            if (parser.getNodeType(node) === parserModule.NODE_TYPE_NET_OPTION_RAW) {
                options.push(parser.getNodeString(node));
            }
        }
    } finally {
        walker.dispose();
    }
    return options;
};

/**
 * Builds canonical reader values for the current parse.
 *
 * @param {string} text Logical line text.
 * @returns {import('./canon.mjs').UboCanonReader} Reader values.
 */
const canonicalReader = (text) => {
    const type = parser.getType();
    const flags = parser.getFlags();
    const htmlPattern = nodeText(parserModule.NODE_TYPE_EXT_PATTERN_RAW);
    return {
        kind: kindName(type),
        flavor: flavorName(parser.astTypeFlavor),
        accepted: !parser.hasError()
            && !parser.isUnsupported()
            && type !== parserModule.AST_TYPE_UNKNOWN,
        exception: parser.isException(),
        error: parser.astError || null,
        unsupported: parser.isUnsupported(),
        anchors: {
            leftHostname: (flags & parserModule.AST_FLAG_NET_PATTERN_LEFT_HNANCHOR) !== 0,
            left: (flags & parserModule.AST_FLAG_NET_PATTERN_LEFT_ANCHOR) !== 0,
            right: (flags & parserModule.AST_FLAG_NET_PATTERN_RIGHT_ANCHOR) !== 0,
        },
        netPatternRaw: networkPatternRaw(),
        netOptionsRaw: nodeText(parserModule.NODE_TYPE_NET_OPTIONS),
        netOptions: networkOptions(),
        cosmeticDomainsRaw: nodeText(parserModule.NODE_TYPE_EXT_OPTIONS),
        cosmeticSeparator: nodeText(parserModule.NODE_TYPE_EXT_OPTIONS_ANCHOR),
        cosmeticBodyRaw: nodeText(parserModule.NODE_TYPE_EXT_PATTERN_COSMETIC),
        htmlBodyRaw: parser.isHtmlFilter() && htmlPattern.startsWith('^')
            ? htmlPattern.slice(1)
            : htmlPattern,
        responseHeader: parser.isResponseheaderFilter() ? parser.getResponseheaderName() : null,
        scriptletArgsRaw: nodeText(parserModule.NODE_TYPE_EXT_PATTERN_SCRIPTLET),
        scriptletArgs: parser.getScriptletArgs(),
    };
};

/**
 * Parses one line and returns behavior flags plus the canonical record.
 *
 * @param {string} text Logical line text.
 * @returns {object} Parsed line values.
 */
const parseLine = (text) => {
    try {
        parser.parse(text);
        const type = parser.getType();
        return {
            accepted: !parser.hasError()
                && !parser.isUnsupported()
                && type !== parserModule.AST_TYPE_UNKNOWN,
            exception: parser.isException(),
            type,
            flavor: parser.astTypeFlavor ?? null,
            network: type === parserModule.AST_TYPE_NETWORK,
            regex: type === parserModule.AST_TYPE_NETWORK
                && parser.astTypeFlavor === parserModule.AST_TYPE_NETWORK_PATTERN_REGEX,
            error: parser.astError || null,
            unsupported: parser.isUnsupported(),
            thrown: false,
            canonical: UboCanon.record(text, canonicalReader(text)),
        };
    } catch (error) {
        const thrown = {
            accepted: false,
            exception: false,
            type: null,
            flavor: null,
            network: false,
            regex: false,
            error: error?.constructor?.name ?? 'Error',
            unsupported: false,
            thrown: true,
        };
        return {
            ...thrown,
            canonical: {
                ...UboCanon.blank(),
                accepted: false,
                cls: UboCanonSentinel.NotExposed,
                error: String(thrown.error),
            },
        };
    }
};

if (mode === 'evaluate') {
    process.stdout.write(`${JSON.stringify({ kind: 'ready' })}\n`);
    const readline = await import('node:readline');
    const reader = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const line of reader) {
        if (line.trim() === '') { continue; }
        let request;
        try {
            request = JSON.parse(line);
        } catch {
            process.stdout.write(`${JSON.stringify({
                id: null,
                error: 'Invalid evaluate request',
            })}\n`);
            continue;
        }
        if (typeof request?.id !== 'number' || typeof request?.text !== 'string') {
            process.stdout.write(`${JSON.stringify({
                id: request?.id ?? null,
                error: 'Invalid evaluate request',
            })}\n`);
            continue;
        }
        process.stdout.write(`${JSON.stringify({
            id: request.id,
            ...parseLine(request.text),
        })}\n`);
    }
    parser.finish();
    process.exit(0);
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
    options: parserOptions,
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
        process.stdout.write(`${JSON.stringify({
            kind: UboRecordKind.Line,
            ...record,
            chainActive: chain,
            active,
            ...parseLine(record.text),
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
    records,
    lines,
    empty,
    inactive,
    xpathUnvalidated,
    fileCounts,
})}\n`);
