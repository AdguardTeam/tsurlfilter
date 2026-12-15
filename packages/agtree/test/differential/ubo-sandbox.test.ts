import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { CorpusAcquisition } from '../../scripts/shared/acquisition';
import { CorpusFileRole, LockSchema, type UboDifferentialLock } from '../../scripts/shared/lock';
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

const makeLock = (): UboDifferentialLock => {
    const files = [
        ['LICENSE.txt', LICENSE_TEXT, CorpusFileRole.UboLicense],
        [ENTRY_PATH, parserSource, CorpusFileRole.UboModule],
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

const acquireSyntheticCorpus = async (lock: UboDifferentialLock, cacheRoot: string): Promise<void> => {
    const files = [...lock.repositories.uBO.files, ...lock.repositories.uAssets.files];
    const bodies = new Map([
        ['LICENSE.txt', LICENSE_TEXT],
        [ENTRY_PATH, parserSource],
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
