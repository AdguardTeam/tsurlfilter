import { createHash } from 'node:crypto';
import {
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
} from 'vitest';

import { CorpusAcquisition } from '../../scripts/shared/acquisition';
import {
    CorpusFileRole,
    LockFile,
    LockSchema,
    type UboDifferentialLock,
} from '../../scripts/shared/lock';
import { UboSuite } from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';
import { UboSandboxRunner } from '../../scripts/shared/ubo-sandbox';

const COMMIT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ENTRY_PATH = 'src/js/static-filtering-parser.js';
const temporaryDirectories: string[] = [];

const parserSource = `
export const AST_TYPE_NONE = 0;
export const AST_TYPE_UNKNOWN = -1;
export const utils = { preparser: { splitter(content, env) {
    const start = content.indexOf('!#if env_never');
    if (start === -1) return [0, content.length];
    const endMarker = '!#endif';
    const end = content.indexOf(endMarker, start) + endMarker.length + 1;
    return [0, start, end, content.length];
} } };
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
        this.astTypeFlavor = 0;
        this.astError = 0;
    }
    parse(raw) { this.raw = raw; }
    hasError() { return false; }
    isUnsupported() { return false; }
    isException() { return this.raw.startsWith('@@'); }
    getType() { return this.raw.trim() === '' ? 0 : 1; }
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

const makeLock = (parser = parserSource): UboDifferentialLock => {
    const files = [
        ['LICENSE.txt', LICENSE_TEXT, CorpusFileRole.UboLicense],
        [ENTRY_PATH, parser, CorpusFileRole.UboModule],
    ] as const;
    const lists = [
        ['filters/filters.txt', ROOT_LIST, CorpusFileRole.UboList],
        ['filters/filters-2026.txt', YEAR_LIST, CorpusFileRole.UboList],
        ['filters/privacy-removeparam.txt', PRIVACY_LIST, CorpusFileRole.UboList],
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
                files: lists.map(([filePath, text, role]) => ({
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
): Promise<void> => {
    const files = [...lock.repositories.uBO.files, ...lock.repositories.uAssets.files];
    const bodies = new Map([
        ['LICENSE.txt', LICENSE_TEXT],
        [ENTRY_PATH, parser],
        ['filters/filters.txt', ROOT_LIST],
        ['filters/filters-2026.txt', YEAR_LIST],
        ['filters/privacy-removeparam.txt', PRIVACY_LIST],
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

const itOnDarwin = it.runIf(process.platform === 'darwin');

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

    itOnDarwin('does not overwrite a symlinked cache shim target', async () => {
        const lock = makeLock();
        const root = makeTemporaryDirectory();
        const cacheRoot = path.join(root, 'cache');
        await acquireSyntheticCorpus(lock, cacheRoot);
        const external = path.join(root, 'external.json');
        writeFileSync(external, 'keep');
        const shim = cachedRepositoryFile(lock, cacheRoot, 'uBO', 'package.json');
        symlinkSync(external, shim);

        const result = await UboSandboxRunner.run({ lock, cacheRoot, suite: UboSuite.Small });

        expect(result.status, result.error).toBe(OperationStatus.Passed);
        expect(readFileSync(external, 'utf8')).toBe('keep');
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

        expect(result.status, result.error).toBe(OperationStatus.Passed);
        expect(result.records.length).toBeGreaterThan(0);
        expect(result.records.some((record) => record.type === 42)).toBe(false);
        expect(result.records.some((record) => (
            record.text === '||root.example.com^' && record.type === 1
        ))).toBe(true);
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

    itOnDarwin('proves network, writes, children, workers, and eval are refused', async () => {
        const result = await UboSandboxRunner.probe({ timeoutMs: 10_000 });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.probes.map((probe) => probe.name)).toEqual(expect.arrayContaining([
            'network',
            'write',
            'child-process',
            'worker',
            'eval',
        ]));
        expect(result.probes.every((probe) => probe.refused)).toBe(true);
        expect(result.probes.find((probe) => probe.name === 'environment')?.refused).toBe(true);
    });
});
