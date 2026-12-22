import { spawnSync } from 'node:child_process';
import {
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI = path.join(PACKAGE_ROOT, 'scripts', 'differential', 'commands', 'offline-cli.ts');
const HARNESS = path.join(PACKAGE_ROOT, 'test', 'differential', 'fixtures', 'offline-cli-harness.ts');

let gitDirectory = '';

/**
 * Creates a Git directory for the package. The report needs a revision and
 * ignore rules, but the CI image has no Git history.
 */
const createGitDirectory = (): void => {
    gitDirectory = mkdtempSync(path.join(tmpdir(), 'agtree-offline-cli-git-'));
    const commands = [
        ['init', '--quiet', '--bare', gitDirectory],
        [
            '--git-dir', gitDirectory, '--work-tree', PACKAGE_ROOT,
            '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false',
            'commit', '--quiet', '--allow-empty', '--message', 'test',
        ],
    ];
    for (const args of commands) {
        const result = spawnSync('git', args, { encoding: 'utf8' });
        if (result.status !== 0) {
            throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
        }
    }
    writeFileSync(path.join(gitDirectory, 'info', 'exclude'), '.differential/\n.differential-tmp-*/\n');
};

const spawnTsx = (script: string, args: readonly string[], environment: NodeJS.ProcessEnv = {}) => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', script, ...args], {
        cwd: PACKAGE_ROOT,
        encoding: 'utf8',
        timeout: 120_000,
        env: {
            ...process.env,
            GIT_DIR: gitDirectory,
            GIT_WORK_TREE: PACKAGE_ROOT,
            ...environment,
        },
    });
    if (result.error) {
        throw result.error;
    }
    return result;
};

describe('offline CLI process', () => {
    beforeAll(createGitDirectory);

    afterAll(() => {
        rmSync(gitDirectory, { recursive: true, force: true });
    });

    it('parses options and writes actual commandLine metadata for a limited real-corpus run', () => {
        const args = [
            '--suite', 'fixtures',
            '--references', 'agtree-v5',
            '--adapters', 'ast',
            '--limit', '40',
            '--no-minimize',
        ];
        const result = spawnTsx(CLI, args);
        const summary = JSON.parse(result.stdout) as {
            status: string;
            reports: Array<{ totals: { lines: number }; paths: { json: string } }>;
        };

        expect(result.status).toBe(0);
        expect(summary.status).toBe(OperationStatus.Passed);
        expect(summary.reports).toHaveLength(1);
        expect(summary.reports[0].totals.lines).toBeLessThanOrEqual(40);
        const report = JSON.parse(
            readFileSync(path.join(PACKAGE_ROOT, summary.reports[0].paths.json), 'utf8'),
        ) as {
            meta: {
                commandLine: string[];
                method: { suites: string[]; limit: number; minimize: boolean };
                corpus: Array<{ name: string }>;
            };
        };
        expect(report.meta.commandLine).toEqual(['pnpm', 'test:differential', ...args]);
        expect(report.meta.method).toMatchObject({
            suites: ['fixtures'],
            limit: 40,
            minimize: false,
        });
        expect(report.meta.corpus[0].name).toBe('fixtures/ag-base.txt');
    }, 120_000);

    it('runs both references and adapters for a small smoke run', () => {
        const result = spawnTsx(CLI, [
            '--suite', 'fixtures',
            '--references', 'agtree-v5,agtree-v4',
            '--adapters', 'ast,validator',
            '--limit', '20',
            '--no-minimize',
        ]);
        const summary = JSON.parse(result.stdout) as { status: string; reports: Array<{ reference: string }> };

        expect([0, 1]).toContain(result.status);
        expect(summary.reports.map((report) => report.reference)).toEqual([
            'agtree-v5',
            'agtree-v4',
        ]);
    }, 120_000);

    it('returns exit one with neutral JSON for invalid options', () => {
        const result = spawnTsx(CLI, ['--suite', '../escape']);
        const summary = JSON.parse(result.stdout) as { status: string; error: string };

        expect(result.status).toBe(1);
        expect(summary.status).toBe(OperationStatus.Failed);
        expect(summary.error).not.toContain('/Volumes');
    }, 120_000);

    it.each([
        ['passed', OperationStatus.Passed, 0],
        ['failed', OperationStatus.Failed, 1],
        ['infra', OperationStatus.InfraUnavailable, 2],
        ['skipped', OperationStatus.Skipped, 3],
    ])('returns the documented process status for %s', (mode, status, code) => {
        const result = spawnTsx(HARNESS, [], { OFFLINE_CLI_TEST_MODE: mode });
        const summary = JSON.parse(result.stdout) as { status: string };

        expect(result.status).toBe(code);
        expect(summary.status).toBe(status);
    }, 120_000);
});
