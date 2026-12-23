import { type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
    chmodSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CorpusAcquisition } from '../../scripts/shared/acquisition';
import {
    CorpusFileRole,
    LockFile,
    LockSchema,
    type UboDifferentialLock,
} from '../../scripts/shared/lock';
import { UboProbeName, UboSuite } from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';
import {
    UboSandboxRunner,
    UboSandboxSession,
    UboTimingLevel,
    UboTimingWorkload,
} from '../../scripts/shared/ubo-sandbox';

const COMMIT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ENTRY_PATH = 'src/js/static-filtering-parser.js';
const temporaryDirectories: string[] = [];

const parserSource = `
export const AST_TYPE_NONE = 0;
export const AST_TYPE_NETWORK = 1;
export const AST_TYPE_COMMENT = 2;
export const AST_TYPE_EXTENDED = 4;
export const AST_TYPE_UNKNOWN = -1;
export const AST_TYPE_NETWORK_PATTERN_ANY = 0;
export const AST_TYPE_NETWORK_PATTERN_PLAIN = 1;
export const AST_TYPE_NETWORK_PATTERN_HOSTNAME = 2;
export const AST_TYPE_NETWORK_PATTERN_REGEX = 3;
export const AST_TYPE_NETWORK_PATTERN_GENERIC = 4;
export const AST_TYPE_NETWORK_PATTERN_BAD = 5;
export const AST_TYPE_EXTENDED_COSMETIC = 6;
export const AST_TYPE_EXTENDED_SCRIPTLET = 7;
export const AST_TYPE_EXTENDED_HTML = 8;
export const AST_TYPE_EXTENDED_RESPONSEHEADER = 9;
export const AST_TYPE_COMMENT_PREPARSER = 10;
export const AST_FLAG_NET_PATTERN_LEFT_HNANCHOR = 1;
export const AST_FLAG_NET_PATTERN_LEFT_ANCHOR = 2;
export const AST_FLAG_NET_PATTERN_RIGHT_ANCHOR = 4;
export const AST_FLAG_EXT_SCRIPTLET_ADG = 8;
export const NODE_TYPE_NET_PATTERN_RAW = 1;
export const NODE_TYPE_NET_OPTIONS = 2;
export const NODE_TYPE_NET_OPTION_RAW = 3;
export const NODE_TYPE_EXT_OPTIONS = 4;
export const NODE_TYPE_EXT_OPTIONS_ANCHOR = 5;
export const NODE_TYPE_EXT_PATTERN_COSMETIC = 6;
export const NODE_TYPE_EXT_PATTERN_RAW = 7;
export const NODE_TYPE_EXT_PATTERN_SCRIPTLET = 8;
export const NODE_TYPE_EXT_PATTERN_HTML = 9;
export const NODE_TYPE_EXT_PATTERN_RESPONSEHEADER = 10;
export const utils = { preparser: { splitter(content, env) {
    const start = content.indexOf('!#if env_never');
    if (start === -1) return [0, content.length];
    const endMarker = '!#endif';
    const end = content.indexOf(endMarker, start) + endMarker.length + 1;
    return [0, start, end, content.length];
} } };
const optionFixtures = new Map([
    ['||example.com^$replace=/a,b/c/,domain=x.com', {
        pattern: '||example.com^',
        patternNodeText: '||example.com^$replace=/a,b/c/,domain=x.com',
        options: ['replace=/a,b/c/', 'domain=x.com'],
        leftHostname: true,
    }],
    ['||example.com^$replace=/a{1,3}/', {
        pattern: '||example.com^',
        options: ['replace=/a{1,3}/'],
        leftHostname: true,
    }],
    ['||example.com^$script,~third-party,domain=a.com|~b.com', {
        pattern: '||example.com^',
        options: ['script', '~third-party', 'domain=a.com|~b.com'],
        leftHostname: true,
    }],
]);
export class AstFilterParser {
    constructor(options) {
        const expected = {
            trustedSource: true,
            maxTokenLength: 7,
            nativeCssHas: true,
            canFilterResponseBody: true,
            interactive: true,
        };
        if (JSON.stringify(options) !== JSON.stringify(expected)) throw new Error('Wrong parser options');
        this.astType = 0;
        this.astTypeFlavor = 0;
        this.astError = 0;
        this.flags = 0;
        this.nodes = new Map();
        this.branches = new Map();
        this.walkers = new Map();
        this.nextNode = 1;
    }
    parse(raw) {
        this.raw = raw;
        this.nodes.clear();
        this.branches.clear();
        this.walkers.clear();
        this.nextNode = 1;
        this.flags = 0;
        this.astError = 0;
        const trimmed = raw.trim();
        if (trimmed === '') {
            this.astType = 0;
            this.astTypeFlavor = 0;
            return;
        }
        this.astType = 1;
        this.astTypeFlavor = 1;
        const fixture = optionFixtures.get(trimmed);
        if (!fixture) { return; }
        this.flags = fixture.leftHostname ? 1 : 0;
        const addNode = (type, text, beg, end) => {
            const id = this.nextNode++;
            this.nodes.set(id, { type, text, beg, end });
            return id;
        };
        const optionsBeg = raw.indexOf('$') + 1;
        const patternText = fixture.patternNodeText ?? fixture.pattern;
        this.branches.set(1, addNode(1, patternText, 0, patternText.length));
        const optionsNode = addNode(2, fixture.options.join(','), optionsBeg, raw.length);
        const optionNodes = fixture.options.map((text) => addNode(3, text, optionsBeg, raw.length));
        this.branches.set(2, optionsNode);
        this.walkers.set(optionsNode, optionNodes);
    }
    hasError() { return false; }
    isUnsupported() { return false; }
    isException() { return this.raw.startsWith('@@'); }
    getType() { return this.astType; }
    getFlags() { return this.flags; }
    isHtmlFilter() { return false; }
    isResponseheaderFilter() { return false; }
    getResponseheaderName() { return ''; }
    getBranchFromType(type) { return this.branches.get(type) ?? 0; }
    getNodeString(node) { return this.nodes.get(node)?.text ?? ''; }
    getNodeStringBeg(node) { return this.nodes.get(node)?.beg ?? 0; }
    getNodeStringEnd(node) { return this.nodes.get(node)?.end ?? 0; }
    getNodeType(node) { return this.nodes.get(node)?.type ?? 0; }
    getWalker(from) {
        const ids = this.walkers.get(from) ?? [];
        let index = 0;
        return { next() { return ids[index++] ?? 0; }, dispose() {} };
    }
    getScriptletArgs() { return []; }
    finish() {}
}
`;

const ROOT_LIST = '!#include filters-2026.txt\n||root.example.com^\n';
const YEAR_LIST = [
    '\uFEFF!#if env_never',
    '||inactive.example.org^',
    '!#endif',
    '@@||active.example.com^$domain=example.com \\',
    '    ,script',
    'example.org##:xpath((//div))',
    '',
].join('\n');
const PRIVACY_LIST = '||example.com^$removeparam=x\n';
const LICENSE_TEXT = 'Synthetic test license.\n';

/**
 * List bodies used by a synthetic uBO corpus.
 */
interface SyntheticLists {
    root: string;
    year: string;
    privacy: string;
}

const DEFAULT_LISTS: SyntheticLists = {
    root: ROOT_LIST,
    year: YEAR_LIST,
    privacy: PRIVACY_LIST,
};

const makeLock = (parser = parserSource, lists: SyntheticLists = DEFAULT_LISTS): UboDifferentialLock => {
    const files = [
        ['LICENSE.txt', LICENSE_TEXT, CorpusFileRole.UboLicense],
        [ENTRY_PATH, parser, CorpusFileRole.UboModule],
    ] as const;
    const selectedLists = [
        ['filters/filters.txt', lists.root, CorpusFileRole.UboList],
        ['filters/filters-2026.txt', lists.year, CorpusFileRole.UboList],
        ['filters/privacy-removeparam.txt', lists.privacy, CorpusFileRole.UboList],
    ] as const;
    return {
        schema: LockSchema.UboDifferential,
        repositories: {
            uBO: {
                url: 'https://github.com/gorhill/uBlock.git',
                rawUrl: 'https://raw.githubusercontent.com/gorhill/uBlock',
                commit: COMMIT,
                entry: ENTRY_PATH,
                files: files.map(([filePath, text, role]) => ({
                    path: filePath,
                    bytes: Buffer.byteLength(text),
                    sha256: createHash('sha256').update(text).digest('hex'),
                    role,
                })),
            },
            uAssets: {
                url: 'https://github.com/uBlockOrigin/uAssets.git',
                rawUrl: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets',
                commit: COMMIT,
                files: selectedLists.map(([filePath, text, role]) => ({
                    path: filePath,
                    bytes: Buffer.byteLength(text),
                    sha256: createHash('sha256').update(text).digest('hex'),
                    role,
                })),
            },
        },
    };
};

const makeTemporaryDirectory = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-ubo-sandbox-'));
    temporaryDirectories.push(directory);
    return directory;
};

const cacheDirectory = (lock: UboDifferentialLock, cacheRoot: string): string => (
    path.join(cacheRoot, LockFile.sha256(lock))
);

const cachedRepositoryFile = (
    lock: UboDifferentialLock,
    cacheRoot: string,
    repository: string,
    file: string,
): string => path.join(cacheDirectory(lock, cacheRoot), 'repositories', repository, file);

const acquireSyntheticCorpus = async (
    lock: UboDifferentialLock,
    cacheRoot: string,
    parser = parserSource,
    lists: SyntheticLists = DEFAULT_LISTS,
): Promise<void> => {
    const files = [...lock.repositories.uBO.files, ...lock.repositories.uAssets.files];
    const bodies = new Map([
        ['LICENSE.txt', LICENSE_TEXT],
        [ENTRY_PATH, parser],
        ['filters/filters.txt', lists.root],
        ['filters/filters-2026.txt', lists.year],
        ['filters/privacy-removeparam.txt', lists.privacy],
    ]);
    const result = await CorpusAcquisition.acquireUboStaticClosure({
        lock,
        cacheRoot,
        transport: {
            request: async (url) => {
                const file = files.find((candidate) => url.endsWith(candidate.path));
                if (!file) {
                    return { status: 404, body: Buffer.alloc(0) };
                }
                return { status: 200, body: Buffer.from(bodies.get(file.path)!) };
            },
        },
    });
    expect(result.status).toBe(OperationStatus.Passed);
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

const makePaddedLock = (): UboDifferentialLock => {
    const lock = makeLock();
    lock.repositories.Padding = {
        url: `https://example.com/${'a'.repeat(256 * 1024)}`,
        rawUrl: 'https://example.com',
        commit: COMMIT,
        files: [],
    };
    return lock;
};

const writeFakeNode = (source: string): string => {
    const script = path.join(makeTemporaryDirectory(), 'fake-node');
    writeFileSync(script, `#!/bin/sh\n${source}\n`);
    chmodSync(script, 0o755);
    return script;
};

const itOnDarwin = it.runIf(process.platform === 'darwin');
const itOnSandbox = it.runIf(process.platform === 'darwin' || process.platform === 'linux');

describe('uBO sandbox runner', () => {
    it('returns infra-unavailable for a cold offline cache', async () => {
        const result = await UboSandboxRunner.run({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            suite: UboSuite.Small,
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.records).toEqual([]);
    });

    itOnDarwin('executes the small suite with preparser activity and exact options', async () => {
        const lock = makeLock();
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);

        const result = await UboSandboxRunner.run({
            lock,
            cacheRoot,
            suite: UboSuite.Small,
            timeoutMs: 10_000,
            heapSizeMb: 128,
        });

        expect(result.status, result.error).toBe(OperationStatus.Passed);
        expect(result.header?.options).toEqual({
            trustedSource: true,
            maxTokenLength: 7,
            nativeCssHas: true,
            canFilterResponseBody: true,
            interactive: true,
        });
        expect(result.header?.env).toEqual([
            'ublock', 'firefox', 'html_filtering', 'native_css_has',
        ]);
        expect(result.records.some((record) => (
            record.text === '@@||active.example.com^$domain=example.com,script'
        ))).toBe(true);
        expect(result.records.some((record) => record.active === false)).toBe(true);
        expect(result.footer).toMatchObject({
            files: 3,
            records: 8,
            inactive: 3,
            xpathUnvalidated: 1,
        });
    });

    itOnDarwin('keeps a file active when any include chain is active', async () => {
        const lists: SyntheticLists = {
            root: [
                '!#if env_never',
                '!#include filters-2026.txt',
                '!#endif',
                '||root.example.com^',
                '',
            ].join('\n'),
            year: '||included.example.com^\n',
            privacy: '!#include filters-2026.txt\n||example.com^$removeparam=x\n',
        };
        const lock = makeLock(parserSource, lists);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parserSource, lists);

        const result = await UboSandboxRunner.run({ lock, cacheRoot, suite: UboSuite.Small });

        expect(result.status, result.error).toBe(OperationStatus.Passed);
        const included = result.records.filter((record) => record.file === 'filters/filters-2026.txt');
        expect(included.length).toBeGreaterThan(0);
        expect(included.every((record) => record.chainActive)).toBe(true);
        expect(included.every((record) => record.active)).toBe(true);
    });

    itOnDarwin('rejects a parser symlink even when its target has locked bytes', async () => {
        const lock = makeLock();
        const root = makeTemporaryDirectory();
        const cacheRoot = path.join(root, 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const external = path.join(root, 'external-parser.js');
        writeFileSync(external, parserSource);
        const entry = cachedRepositoryFile(lock, cacheRoot, 'uBO', ENTRY_PATH);
        rmSync(entry);
        symlinkSync(external, entry);

        const result = await UboSandboxRunner.run({ lock, cacheRoot, suite: UboSuite.Small });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/symlink|regular file/i);
    });

    itOnDarwin('never executes an unlisted entry from a tampered on-disk manifest', async () => {
        const lock = makeLock();
        const root = makeTemporaryDirectory();
        const cacheRoot = path.join(root, 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const evilSource = parserSource.replace(
            "getType() { return this.raw.trim() === '' ? 0 : 1; }",
            'getType() { return 42; }',
        );
        const evilPath = cachedRepositoryFile(lock, cacheRoot, 'uBO', 'evil.mjs');
        writeFileSync(evilPath, evilSource);
        const manifestPath = path.join(cacheDirectory(lock, cacheRoot), 'manifest.json');
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        manifest.repositories.uBO.entry = 'evil.mjs';
        manifest.files.push({
            repository: 'uBO',
            path: 'evil.mjs',
            bytes: Buffer.byteLength(evilSource),
            sha256: createHash('sha256').update(evilSource).digest('hex'),
            role: CorpusFileRole.UboModule,
        });
        writeFileSync(manifestPath, JSON.stringify(manifest));

        const result = await UboSandboxRunner.run({ lock, cacheRoot, suite: UboSuite.Small });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/manifest/i);
        expect(result.records).toEqual([]);
        expect(result.records.some((record) => record.type === 42)).toBe(false);
    });

    itOnDarwin('kills a child that exceeds the per-line output limit', async () => {
        const parser = `process.stdout.write('x'.repeat(8192) + '\\n');\n${parserSource}`;
        const lock = makeLock(parser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parser);

        const result = await UboSandboxRunner.run({
            lock,
            cacheRoot,
            suite: UboSuite.Small,
            maxOutputLineBytes: 128,
            maxOutputBytes: 16_384,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/line.*limit/i);
    });

    itOnDarwin('kills a child that exceeds the independent diagnostic output limit', async () => {
        const parser = `
await new Promise((resolve) => {
    process.stderr.write('x'.repeat(16384), resolve);
});
process.exit(0);
${parserSource}`;
        const lock = makeLock(parser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parser);

        const result = await UboSandboxRunner.run({
            lock,
            cacheRoot,
            suite: UboSuite.Small,
            maxOutputLineBytes: 128,
            maxOutputBytes: 128,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toBe('uBO sandbox failed: Sandbox diagnostic byte limit exceeded');
        expect(result.records).toEqual([]);
    });

    itOnDarwin('kills a child that exceeds the total output limit', async () => {
        const parser = `for (let index = 0; index < 10000; index += 1) process.stdout.write('{}\\n');\n${parserSource}`;
        const lock = makeLock(parser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parser);

        const result = await UboSandboxRunner.run({
            lock,
            cacheRoot,
            suite: UboSuite.Small,
            maxOutputLineBytes: 1024,
            maxOutputBytes: 2048,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/total.*limit|output.*limit/i);
    });

    itOnDarwin('evaluates lines through one persistent canonical session', async () => {
        const lock = makeLock();
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot,
            timeoutMs: 10_000,
            heapSizeMb: 128,
        });

        expect(opened.status, opened.error).toBe(OperationStatus.Passed);
        expect(opened.evaluator).toBeDefined();
        const evaluation = await opened.evaluator!.evaluate([
            '||example.com^',
            'example.com##.ad',
            '! comment',
        ]);

        expect(evaluation.status, evaluation.error).toBe(OperationStatus.Passed);
        expect(evaluation.records.map((record) => record.text)).toEqual([
            '||example.com^',
            'example.com##.ad',
            '! comment',
        ]);
        expect(evaluation.records.every((record) => typeof record.canonical === 'object')).toBe(true);
        const source = '||a.example^\n!#if env_never\n||b.example^\n!#endif\n||c.example^\n';
        const kept = await opened.evaluator!.keptRanges(source);
        expect(kept.status, kept.error).toBe(OperationStatus.Passed);
        expect(kept.keptRanges).toEqual([0, 13, source.indexOf('||c.example'), source.length]);
        await opened.evaluator!.close();
        const closed = await opened.evaluator!.evaluate(['||example.com^']);
        expect(closed.status).toBe(OperationStatus.Failed);
        expect((await opened.evaluator!.keptRanges(source)).status).toBe(OperationStatus.Failed);
    });

    it('returns infra-unavailable when the configured node executable does not exist', async () => {
        const lock = makeLock();
        const root = makeTemporaryDirectory();
        const cacheRoot = path.join(root, 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot,
            nodePath: path.join(root, 'missing-node'),
            timeoutMs: 5000,
        });

        expect(opened.status, opened.error).toBe(OperationStatus.InfraUnavailable);
        expect(opened.evaluator).toBeUndefined();
    });

    itOnDarwin('maps a child that exits during evaluation to a failed result without stdin errors', async () => {
        const parser = parserSource.replace(
            '    parse(raw) {',
            "    parse(raw) {\n        if (raw === 'exit-now') process.exit(0);",
        );
        const lock = makeLock(parser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parser);
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot,
            timeoutMs: 5000,
            heapSizeMb: 128,
        });
        expect(opened.status, opened.error).toBe(OperationStatus.Passed);
        const exited = await opened.evaluator!.evaluate(['exit-now']);
        const closed = await opened.evaluator!.evaluate(['||example.com^']);
        await opened.evaluator!.close();

        expect(exited.status).toBe(OperationStatus.Failed);
        expect(closed.status).toBe(OperationStatus.Failed);
    });

    itOnDarwin('stops a child that hangs on one line', async () => {
        const parser = parserSource.replace(
            '    parse(raw) {',
            "    parse(raw) {\n        while (raw === 'hang') { this.raw = raw; }",
        );
        const lock = makeLock(parser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parser);
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot,
            timeoutMs: 10_000,
            heapSizeMb: 128,
        });
        expect(opened.status, opened.error).toBe(OperationStatus.Passed);
        const { child } = opened.evaluator as unknown as { child: ChildProcess };
        const stopped = once(child, 'exit');

        const evaluation = await opened.evaluator!.evaluate(['hang']);

        expect(evaluation.status).toBe(OperationStatus.Failed);
        expect(evaluation.error).toMatch(/timed out/i);
        expect(await stopped).toEqual([null, 'SIGKILL']);
    }, 120_000);

    itOnDarwin('fails to open a session when the child exits before readiness', async () => {
        const parser = `throw new Error('broken parser module');\n${parserSource}`;
        const lock = makeLock(parser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, parser);
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot,
            timeoutMs: 5000,
            heapSizeMb: 128,
        });

        expect(opened.status, opened.error).toBe(OperationStatus.Failed);
        expect(opened.evaluator).toBeUndefined();
        expect(opened.error).toMatch(/exited|ready/i);
    });

    it('returns infra-unavailable when a session cache is cold', async () => {
        const opened = await UboSandboxSession.open({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
        });

        expect(opened.status).toBe(OperationStatus.InfraUnavailable);
        expect(opened.evaluator).toBeUndefined();
    });

    itOnDarwin('keeps parser option boundaries for regex commas and quantifiers', async () => {
        const lock = makeLock();
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot,
            timeoutMs: 10_000,
            heapSizeMb: 128,
        });
        expect(opened.status, opened.error).toBe(OperationStatus.Passed);
        const evaluation = await opened.evaluator!.evaluate([
            '||example.com^$replace=/a,b/c/,domain=x.com',
            '||example.com^$replace=/a{1,3}/',
            '||example.com^$script,~third-party,domain=a.com|~b.com',
        ]);
        await opened.evaluator!.close();

        expect(evaluation.status, evaluation.error).toBe(OperationStatus.Passed);
        const [regexComma, quantifier, ordered] = evaluation.records.map(
            (record) => record.canonical as Record<string, unknown>,
        );
        expect(regexComma['net.pattern']).toBe('||example.com^');
        expect(regexComma['net.modifiers']).toEqual([
            ['replace', false, '/a,b/c/'],
            ['domain', false, 'x.com'],
        ]);
        expect(regexComma['net.domainLists']).toEqual([
            ['domain', [['x.com', false]]],
        ]);
        expect(regexComma['net.anchors']).toEqual({ leftHostname: true, left: false, right: false });
        expect(quantifier['net.modifiers']).toEqual([
            ['replace', false, '/a{1,3}/'],
        ]);
        expect(ordered['net.modifiers']).toEqual([
            ['script', false, null],
            ['third-party', true, null],
            ['domain', false, 'a.com|~b.com'],
        ]);
        expect(ordered['net.types']).toEqual(['script']);
        expect(ordered['net.domainLists']).toEqual([
            ['domain', [['a.com', false], ['b.com', true]]],
        ]);
    });

    itOnSandbox('proves network, writes, SQLite, children, workers, eval, and outside reads are refused', async () => {
        const result = await UboSandboxRunner.probe({ timeoutMs: 10_000 });

        if (result.status === OperationStatus.InfraUnavailable && process.platform === 'linux') {
            expect(result.error).toMatch(/user namespaces are unavailable/i);
            return;
        }
        expect(result.status, result.error).toBe(OperationStatus.Passed);
        expect(result.probes.map((probe) => probe.name)).toEqual(expect.arrayContaining([
            UboProbeName.Network,
            UboProbeName.Sqlite,
            UboProbeName.Write,
            UboProbeName.ChildProcess,
            UboProbeName.Worker,
            UboProbeName.Eval,
            UboProbeName.OutsideRead,
        ]));
        expect(result.probes.every((probe) => probe.refused)).toBe(true);
        expect(result.probes.find((probe) => probe.name === UboProbeName.Environment)?.refused).toBe(true);
    });

    itOnDarwin('keeps probe records when the probe exits unsuccessfully', async () => {
        const script = path.join(makeTemporaryDirectory(), 'fake-node');
        writeFileSync(script, [
            '#!/bin/sh',
            'echo \'{"name":"network","refused":false}\'',
            'echo \'{"kind":"footer","passed":false}\'',
            'exit 1',
            '',
        ].join('\n'));
        chmodSync(script, 0o755);

        const result = await UboSandboxRunner.probe({ nodePath: script, timeoutMs: 5000 });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/exited with code 1/i);
        expect(result.probes).toEqual([{ name: UboProbeName.Network, refused: false }]);
    });

    it('kills a fake child that closes stdin early', async () => {
        const pidFile = path.join(makeTemporaryDirectory(), 'pid');
        const script = writeFakeNode([
            `echo $$ > '${pidFile}'`,
            'exec 0<&-',
            'exec sleep 30',
        ].join('\n'));
        const createCommand = vi.spyOn(UboSandboxRunner, 'createCommand').mockReturnValue({
            executable: script,
            args: [],
        });
        const { execute } = (UboSandboxRunner as unknown as {
            execute: (options: {
                entry: string;
                entryArguments: string[];
                input?: string;
                readDirectories: string[];
                nodePath: string;
                timeoutMs: number;
                heapSizeMb: number;
                maxOutputLineBytes: number;
                maxOutputBytes: number;
                maxDiagnosticBytes: number;
            }) => Promise<{ code: number | null; error?: string }>;
        });
        let pid: number | undefined;
        try {
            const result = await execute({
                entry: 'unused',
                entryArguments: [],
                input: 'x'.repeat(1024 * 1024),
                readDirectories: [],
                nodePath: script,
                timeoutMs: 5000,
                heapSizeMb: 128,
                maxOutputLineBytes: 1024,
                maxOutputBytes: 2048,
                maxDiagnosticBytes: 2048,
            });

            expect(result.code).not.toBe(0);
            expect(result.error).toMatch(/stdin/i);
            pid = Number(readFileSync(pidFile, 'utf8'));
            await new Promise((resolve) => {
                setTimeout(resolve, 500);
            });
            expect(() => process.kill(pid!, 0)).toThrow();
        } finally {
            createCommand.mockRestore();
            if (pid !== undefined) {
                try {
                    process.kill(pid, 'SIGKILL');
                } catch {
                    // The fake child is already gone.
                }
            }
        }
    }, 120_000);

    it('classifies a Linux namespace failure when stdin fails before close', async () => {
        const lock = makePaddedLock();
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const pidFile = path.join(makeTemporaryDirectory(), 'pid');
        const script = writeFakeNode([
            `echo $$ > '${pidFile}'`,
            "echo 'unshare: unshare failed: Operation not permitted' >&2",
            'exec 0<&-',
            'i=0',
            'while [ "$i" -lt 200000 ]; do i=$((i + 1)); done',
            'exit 1',
        ].join('\n'));
        const createCommand = vi.spyOn(UboSandboxRunner, 'createCommand').mockReturnValue({
            executable: script,
            args: [],
        });
        const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;
        Object.defineProperty(process, 'platform', { configurable: true, value: 'linux' });
        let pid: number | undefined;
        try {
            const result = await UboSandboxRunner.run({
                lock,
                cacheRoot,
                suite: UboSuite.Small,
                nodePath: script,
                timeoutMs: 5000,
            });

            expect(result.status).toBe(OperationStatus.InfraUnavailable);
            expect(result.error).toMatch(/user namespaces are unavailable/i);
            pid = Number(readFileSync(pidFile, 'utf8'));
            await new Promise((resolve) => {
                setTimeout(resolve, 500);
            });
            expect(() => process.kill(pid!, 0)).toThrow();
        } finally {
            Object.defineProperty(process, 'platform', originalPlatform);
            createCommand.mockRestore();
            if (pid !== undefined) {
                try {
                    process.kill(pid, 'SIGKILL');
                } catch {
                    // The fake child is already gone.
                }
            }
        }
    }, 120_000);
});

describe('comparative uBO execution', () => {
    const comparativeParser = parserSource
        .replace('interactive: true,', 'interactive: false,')
        .replace('hasError() { return false; }', "hasError() { return this.raw === 'rejected'; }")
        .replace('    finish() {}', [
            '    isNetworkFilter() { return true; }',
            '    getNetPattern() { return this.raw; }',
            '    isScriptletFilter() { return false; }',
            '    finish() {}',
        ].join('\n'));
    const inputText = [
        '||example.com^',
        '!#if env_never',
        '||inactive.example.org^',
        '!#endif',
        'rejected',
        '||example.org^',
        '',
    ].join('\n');
    const prepareCache = async () => {
        const lock = makeLock(comparativeParser);
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot, comparativeParser);
        return { lock, cacheRoot };
    };
    const sample = (level: UboTimingLevel, workload: UboTimingWorkload, overrides: object = {}): string => (
        JSON.stringify({
            kind: 'timing',
            level,
            workload,
            linesTotal: 2,
            linesUsed: 2,
            nsPerLine: 100,
            warmupPasses: 8,
            ...overrides,
        })
    );

    itOnDarwin('returns the active lines that the parser accepts', async () => {
        const result = await UboSandboxRunner.prepareComparative({
            ...await prepareCache(),
            inputText,
            timeoutMs: 60_000,
        });

        expect(result.status, result.error).toBe(OperationStatus.Passed);
        expect(result.lines).toEqual(['||example.com^', '||example.org^']);
        expect(result.linesTotal).toBe(3);
        expect(result.samples).toEqual([]);
    }, 120_000);

    itOnDarwin('measures both levels in the sandbox', async () => {
        const result = await UboSandboxRunner.runComparativeTiming({
            ...await prepareCache(),
            inputText: '||example.com^\n||example.org^\n',
            rounds: 2,
            warmupNs: 1,
            timeoutMs: 60_000,
        });

        expect(result.status, result.error).toBe(OperationStatus.Passed);
        expect(result.samples.map(({ level, workload, linesUsed }) => ({ level, workload, linesUsed }))).toEqual([
            { level: UboTimingLevel.ParserOnly, workload: UboTimingWorkload.ParserOnly, linesUsed: 2 },
            { level: UboTimingLevel.Extraction, workload: UboTimingWorkload.Extraction, linesUsed: 2 },
        ]);
        expect(result.samples.every(({ warmupPasses }) => warmupPasses >= UboSandboxRunner.minimumWarmupPasses))
            .toBe(true);
    }, 120_000);

    it.each([0, 7, 8.5])('rejects %s warm-up passes before it reads the cache', async (warmupPasses) => {
        const result = await UboSandboxRunner.runComparativeTiming({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'missing-cache'),
            inputText: '||example.com^\n',
            warmupPasses,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/at least 8 warm-up passes/i);
    });

    it('accepts one sample for each level and rejects incomplete or inconsistent output', () => {
        const parserOnly = sample(UboTimingLevel.ParserOnly, UboTimingWorkload.ParserOnly);
        const extraction = sample(UboTimingLevel.Extraction, UboTimingWorkload.Extraction);

        expect(UboSandboxRunner.parseComparativeTimingOutput([parserOnly, extraction]).status)
            .toBe(OperationStatus.Passed);
        for (const lines of [
            [parserOnly],
            [parserOnly, parserOnly],
            [parserOnly, sample(UboTimingLevel.Extraction, UboTimingWorkload.ParserOnly)],
            [parserOnly, sample(UboTimingLevel.Extraction, UboTimingWorkload.Extraction, { warmupPasses: 7 })],
            [parserOnly, 'not-json'],
        ]) {
            expect(UboSandboxRunner.parseComparativeTimingOutput(lines).status).toBe(OperationStatus.Failed);
        }
    });
});
