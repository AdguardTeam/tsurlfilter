import {
    mkdir,
    mkdtemp,
    rm,
    utimes,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    EngineAcceptanceCli,
    type EngineAcceptanceCliDependencies,
    type ReleasedEngineModule,
} from '../../scripts/differential/engine-acceptance/cli';
import { EngineAcceptanceDistStatus } from '../../scripts/differential/engine-acceptance/dist-status';
import { EngineAcceptanceVersionError } from '../../scripts/differential/engine-acceptance/errors';
import { EngineAcceptanceGenerator } from '../../scripts/differential/engine-acceptance/generator';
import { EngineAcceptanceReportFactory } from '../../scripts/differential/engine-acceptance/report';
import {
    AcceptanceStatus,
    type EngineAcceptanceAdapter,
    type EngineAcceptanceCase,
    EngineAcceptanceCaseKind,
    type EngineAcceptanceMetadata,
} from '../../scripts/differential/engine-acceptance/types';
import { OperationStatus } from '../../scripts/shared/status';

const TEST_VERSIONS = {
    engineVersion: '7.0.1',
    engineAgTreeVersion: '5.0.1',
};

const TEST_METADATA: EngineAcceptanceMetadata = {
    command: 'pnpm test:differential:engine-acceptance',
    agTreeRevision: 'test-revision',
    agTreeDirty: false,
    agTreeDistSha256: 'test-dist-hash',
    agTreeDistStale: false,
    engineAlias: 'tsurlfilter-v7',
    engineVersion: '7.0.1',
    engineAgTreeVersion: '5.0.1',
    runtime: 'node-v22.23.5',
    os: 'test-os',
    cpu: 'test-cpu',
    inputSha256: 'test-input-hash',
};

const TEST_CASE: EngineAcceptanceCase = {
    modifier: 'script',
    pairedWith: null,
    input: '||example.org^$script',
    kind: EngineAcceptanceCaseKind.SingleBlock,
};

const defaultExactVersions = async (): Promise<typeof TEST_VERSIONS> => TEST_VERSIONS;
let exactVersions = defaultExactVersions;

/**
 * Released-engine test double with a one-modifier vocabulary.
 */
class FakeReleasedEngineAdapter implements EngineAcceptanceAdapter {
    /**
     * Accepts every injected input.
     *
     * @returns Accepted verdict.
     */
    // eslint-disable-next-line class-methods-use-this
    public accept(): ReturnType<EngineAcceptanceAdapter['accept']> {
        return {
            status: AcceptanceStatus.Accepted,
            error: null,
        };
    }

    /**
     * Returns the injected vocabulary.
     *
     * @returns Injected modifier names.
     */
    public static modifierNames(): string[] {
        return ['script'];
    }

    /**
     * Returns the configured version result.
     *
     * @returns Exact test versions.
     */
    public static async exactVersions(): Promise<typeof TEST_VERSIONS> {
        return exactVersions();
    }
}

const RELEASED_MODULE: ReleasedEngineModule = {
    ReleasedEngineAcceptanceAdapter: FakeReleasedEngineAdapter,
};

const cliDependencies = (): Partial<EngineAcceptanceCliDependencies> => ({
    loadReleasedEngine: async () => RELEASED_MODULE,
    generateCases: () => [TEST_CASE],
    git: async (args) => (args[0] === 'rev-parse' ? 'test-revision' : ''),
    inspectDist: async () => ({
        contents: Buffer.from('test-dist'),
        stale: false,
    }),
});

const runCli = async (argv: string[], overrides: Partial<EngineAcceptanceCliDependencies>) => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
        const exitCode = await EngineAcceptanceCli.main(argv, overrides);
        const output = JSON.parse(String(write.mock.calls[0]?.[0])) as {
            status: OperationStatus;
            error?: string;
        };
        return {
            exitCode,
            output,
        };
    } finally {
        write.mockRestore();
    }
};

const withDistFixture = async (
    sourceMtimeSeconds: number,
    distMtimeSeconds: number,
    run: (sourceRoot: string, distEntry: string) => Promise<void>,
) => {
    const root = await mkdtemp(path.join(tmpdir(), 'agtree-engine-dist-'));
    const sourceRoot = path.join(root, 'src');
    const nested = path.join(sourceRoot, 'nested');
    const distRoot = path.join(root, 'dist');
    const distEntry = path.join(distRoot, 'index.js');
    try {
        await mkdir(nested, { recursive: true });
        await mkdir(distRoot, { recursive: true });
        await Promise.all([
            writeFile(path.join(sourceRoot, 'first.ts'), 'first'),
            writeFile(path.join(nested, 'newest.ts'), 'newest'),
            writeFile(distEntry, 'dist'),
        ]);
        await utimes(path.join(sourceRoot, 'first.ts'), 1, 1);
        await utimes(path.join(nested, 'newest.ts'), sourceMtimeSeconds, sourceMtimeSeconds);
        await utimes(distEntry, distMtimeSeconds, distMtimeSeconds);
        await run(sourceRoot, distEntry);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
};

afterEach(() => {
    exactVersions = defaultExactVersions;
    vi.restoreAllMocks();
});

describe('engine-acceptance CLI status classification', () => {
    it('classifies released-module resolution as infra-unavailable', async () => {
        const root = await mkdtemp(path.join(tmpdir(), 'agtree-engine-module-'));
        try {
            const missingModule = pathToFileURL(path.join(root, 'missing.mjs')).href;
            const result = await runCli([], {
                loadReleasedEngine: () => import(missingModule),
            });

            expect(result.exitCode).toBe(2);
            expect(result.output.status).toBe(OperationStatus.InfraUnavailable);
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });

    it('classifies Git failures as infra-unavailable', async () => {
        const result = await runCli([], {
            ...cliDependencies(),
            git: async () => {
                throw new Error('Git is unavailable');
            },
        });

        expect(result.exitCode).toBe(2);
        expect(result.output.status).toBe(OperationStatus.InfraUnavailable);
    });

    it('classifies a missing dist entry as infra-unavailable', async () => {
        const result = await runCli([], {
            ...cliDependencies(),
            inspectDist: async () => {
                const error = new Error('dist/index.js is missing') as NodeJS.ErrnoException;
                error.code = 'ENOENT';
                throw error;
            },
        });

        expect(result.exitCode).toBe(2);
        expect(result.output.status).toBe(OperationStatus.InfraUnavailable);
    });

    it('classifies report I/O failures as infra-unavailable', async () => {
        const result = await runCli([], {
            ...cliDependencies(),
            writeReports: async () => {
                const error = new Error('report is read-only') as NodeJS.ErrnoException;
                error.code = 'EACCES';
                throw error;
            },
        });

        expect(result.exitCode).toBe(2);
        expect(result.output.status).toBe(OperationStatus.InfraUnavailable);
    });

    it('keeps argument errors failed', async () => {
        const loadReleasedEngine = vi.fn();
        const result = await runCli(['unexpected'], {
            loadReleasedEngine,
        });

        expect(result.exitCode).toBe(1);
        expect(result.output.status).toBe(OperationStatus.Failed);
        expect(loadReleasedEngine).not.toHaveBeenCalled();
    });

    it('keeps version mismatches failed', async () => {
        exactVersions = async () => {
            throw new EngineAcceptanceVersionError('Wrong released version');
        };
        const result = await runCli([], cliDependencies());

        expect(result.exitCode).toBe(1);
        expect(result.output.status).toBe(OperationStatus.Failed);
    });

    it('keeps generation errors failed', async () => {
        const result = await runCli([], {
            ...cliDependencies(),
            generateCases: EngineAcceptanceGenerator.generate,
        });

        expect(result.exitCode).toBe(1);
        expect(result.output.status).toBe(OperationStatus.Failed);
    });

    it('keeps determinism errors failed', async () => {
        let invocation = 0;
        const result = await runCli([], {
            ...cliDependencies(),
            generateCases: () => {
                invocation += 1;
                return [{
                    ...TEST_CASE,
                    input: `${TEST_CASE.input}${invocation}`,
                }];
            },
        });

        expect(result.exitCode).toBe(1);
        expect(result.output.status).toBe(OperationStatus.Failed);
    });
});

describe('engine-acceptance dist freshness', () => {
    it.each([
        [200, 100, true],
        [100, 200, false],
    ])('handles source mtime %i and dist mtime %i', async (sourceMtime, distMtime, expected) => {
        await withDistFixture(sourceMtime, distMtime, async (sourceRoot, distEntry) => {
            const result = await EngineAcceptanceDistStatus.inspect(sourceRoot, distEntry);

            expect(result.stale).toBe(expected);
            expect(result.contents.toString()).toBe('dist');
        });
    });

    it('reports a missing dist entry without changing installed files', async () => {
        const root = await mkdtemp(path.join(tmpdir(), 'agtree-engine-dist-missing-'));
        try {
            const sourceRoot = path.join(root, 'src');
            await mkdir(sourceRoot);
            await writeFile(path.join(sourceRoot, 'rule.ts'), 'rule');

            await expect(EngineAcceptanceDistStatus.inspect(
                sourceRoot,
                path.join(root, 'missing-dist', 'index.js'),
            )).rejects.toMatchObject({ code: 'ENOENT' });
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });

    it.each([true, false])('renders the stale warning only when needed: %s', (stale) => {
        const report = EngineAcceptanceReportFactory.create({
            cases: [TEST_CASE],
            rows: [],
            metadata: {
                ...TEST_METADATA,
                agTreeDistStale: stale,
            },
        });
        const markdown = EngineAcceptanceReportFactory.renderMarkdown(report);

        expect(report.metadata.agTreeDistStale).toBe(stale);
        expect(markdown.includes('Warning: newest src/** mtime exceeds dist/index.js.')).toBe(stale);
    });
});
