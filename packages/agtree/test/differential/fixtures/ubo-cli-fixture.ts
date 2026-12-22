import path from 'node:path';

import { AgTreeAstAdapter } from '../../../scripts/differential/adapters/agtree-ast';
import { type CanonicalRecord } from '../../../scripts/differential/canon';
import { type UboMetadataOptions } from '../../../scripts/differential/commands/ubo';
import { UboDifferentialCli } from '../../../scripts/differential/commands/ubo-cli';
import { ReferenceKind } from '../../../scripts/differential/explainers';
import { LockFile, type UboDifferentialLock } from '../../../scripts/shared/lock';
import { UboSuite } from '../../../scripts/shared/providers';
import { UboRecordKind } from '../../../scripts/shared/providers/ubo-provider';
import { OperationStatus } from '../../../scripts/shared/status';
import { type UboSandboxLineRecord, type UboSandboxResult } from '../../../scripts/shared/ubo-sandbox';

const packageRoot = process.env.AGTREE_UBO_FIXTURE_ROOT;
const cacheRoot = process.env.AGTREE_UBO_FIXTURE_CACHE;
const fixtureCase = process.env.AGTREE_UBO_FIXTURE_CASE ?? 'pass';
if (!packageRoot || !cacheRoot) {
    throw new Error('AGTREE_UBO_FIXTURE_ROOT and AGTREE_UBO_FIXTURE_CACHE are required');
}

const adapter = new AgTreeAstAdapter();
const baseCanonical = adapter.toCanonical(['||example.com^'])[0];
const failCanonical: CanonicalRecord = {
    ...baseCanonical,
    'net.pattern': '||other.example^',
};
const suiteFile = 'filters/a.txt';
const suiteText = '||example.com^';

/**
 * Creates one synthetic sandbox line record.
 *
 * @param overrides Record overrides.
 *
 * @returns Sandbox line record.
 */
const lineRecord = (overrides: Partial<UboSandboxLineRecord> = {}): UboSandboxLineRecord => ({
    file: suiteFile,
    line: 1,
    lineEnd: 1,
    text: suiteText,
    cond: [],
    hint: null,
    affinity: null,
    active: true,
    chainActive: true,
    accepted: true,
    exception: false,
    type: 1,
    flavor: 1,
    network: true,
    regex: false,
    error: null,
    unsupported: false,
    thrown: false,
    xpathUnvalidated: false,
    canonical: fixtureCase === 'fail' ? failCanonical : baseCanonical,
    ...overrides,
});

/**
 * Builds one deterministic sandbox result for the selected fixture case.
 *
 * @param lock Active lock.
 *
 * @returns Synthetic sandbox result.
 */
const sandboxResult = (lock: UboDifferentialLock): UboSandboxResult => {
    const records = fixtureCase === 'skip' ? [] : [lineRecord()];
    return {
        status: OperationStatus.Passed,
        header: {
            kind: UboRecordKind.Header,
            side: 'ubo',
            suite: UboSuite.Small,
            env: ['ublock', 'firefox', 'html_filtering', 'native_css_has'],
            options: {
                trustedSource: true,
                maxTokenLength: 7,
                nativeCssHas: true,
                canFilterResponseBody: true,
                interactive: true,
            },
            includes: [],
            files: [{
                file: suiteFile,
                bytes: Buffer.byteLength(suiteText),
                sha256: 'e'.repeat(64),
            }],
        },
        footer: {
            kind: UboRecordKind.Footer,
            files: 1,
            lines: records.length,
            records: records.length,
            empty: 0,
            inactive: 0,
            xpathUnvalidated: 0,
            fileCounts: [{
                file: suiteFile,
                lines: records.length,
                records: records.length,
                empty: 0,
                inactive: 0,
                xpathUnvalidated: 0,
            }],
        },
        records: records.map((record) => ({
            ...record,
            corpusRevision: `ubo:${LockFile.sha256(lock).slice(0, 12)}:${UboSuite.Small}`,
        })),
    };
};

const metadata: UboMetadataOptions = {
    now: () => new Date('2026-12-15T00:00:00.000Z'),
    git: (args: string[]) => (args[0] === 'rev-parse' ? 'f'.repeat(40) : ''),
    environment: {
        nodeVersion: 'v22.23.5',
        v8Version: 'test-v8',
        platform: 'darwin',
        release: 'test',
        arch: 'arm64',
        cpuModel: 'Test CPU',
        cores: 8,
        totalMemoryBytes: 16 * 1024 ** 3,
    },
    load: { before: [1, 1, 1], after: [1, 1, 1] },
};

const lockPath = path.join(packageRoot, 'test', 'differential', 'ubo-differential.lock.json');
const emptyRegistry = {
    reference: ReferenceKind.Ubo,
    lock: 'ubo-differential.lock.json',
    entries: [],
};

process.exitCode = await UboDifferentialCli.main(process.argv.slice(2), {
    packageRoot,
    cacheRoot,
    registry: emptyRegistry,
    minimize: false,
    metadata,
    runSandbox: async (options) => sandboxResult(options.lock),
    openEvaluator: async () => ({
        status: OperationStatus.Passed,
        evaluator: {
            keptRanges: async (source: string) => ({
                status: OperationStatus.Passed,
                keptRanges: [0, source.length],
            }),
            evaluate: async (lines: readonly string[]) => ({
                status: OperationStatus.Passed,
                records: lines.map((text, index) => lineRecord({
                    file: '<evaluate>',
                    line: index + 1,
                    lineEnd: index + 1,
                    text,
                    canonical: adapter.toCanonical([text])[0],
                })),
            }),
            close: async () => undefined,
        },
    }),
    acquireLatest: async () => {
        const baseLock = await LockFile.readUbo(lockPath);
        const candidateLock: UboDifferentialLock = {
            ...baseLock,
            repositories: {
                ...baseLock.repositories,
                uBO: { ...baseLock.repositories.uBO, commit: 'e'.repeat(40) },
            },
        };
        return {
            status: OperationStatus.Passed,
            state: 'cold' as never,
            cacheDirectory: path.join(cacheRoot, 'candidate'),
            manifestPath: path.join(cacheRoot, 'candidate', 'manifest.json'),
            manifest: {
                schema: 'agtree-corpus-manifest/1',
                lockSha256: '0'.repeat(64),
                repositories: {},
                files: [],
            },
            candidateLock,
            candidateLockPath: path.join(cacheRoot, 'candidate', 'candidate.lock.json'),
            diff: {
                revisions: {
                    added: [],
                    removed: [],
                    changed: [{
                        repository: 'uBO',
                        before: baseLock.repositories.uBO.commit,
                        after: candidateLock.repositories.uBO.commit,
                    }],
                },
                files: { added: [], removed: [], changed: [] },
            },
        };
    },
});
