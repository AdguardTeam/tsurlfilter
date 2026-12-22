import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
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

import { TestPackageRoot } from './fixtures/package-root';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI = path.join(PACKAGE_ROOT, 'scripts', 'differential', 'commands', 'offline-cli.ts');
const HARNESS = path.join(PACKAGE_ROOT, 'test', 'differential', 'fixtures', 'offline-cli-harness.ts');

/**
 * Line limit of the smoke run. The first lines of the AdGuard Base fixture are only comments.
 */
const SMOKE_LINES = 200;

let packageRoot = '';

const spawnTsx = (script: string, args: readonly string[], environment: NodeJS.ProcessEnv = {}) => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', script, ...args], {
        cwd: PACKAGE_ROOT,
        encoding: 'utf8',
        timeout: 120_000,
        env: {
            ...process.env,
            OFFLINE_CLI_TEST_ROOT: packageRoot,
            ...environment,
        },
    });
    if (result.error) {
        throw result.error;
    }
    return result;
};

describe('offline CLI process', () => {
    beforeAll(() => {
        packageRoot = TestPackageRoot.create();
    });

    afterAll(() => {
        rmSync(packageRoot, { recursive: true, force: true });
    });

    it('parses options and writes actual commandLine metadata for a limited real-corpus run', () => {
        const args = [
            '--suite', 'fixtures',
            '--references', 'agtree-v5',
            '--adapters', 'ast',
            '--limit', '40',
            '--no-minimize',
        ];
        const result = spawnTsx(HARNESS, args, { OFFLINE_CLI_TEST_MODE: 'committed' });
        const summary = JSON.parse(result.stdout) as {
            status: string;
            reports: Array<{ totals: { lines: number }; paths: { json: string } }>;
        };

        expect(result.status).toBe(0);
        expect(summary.status).toBe(OperationStatus.Passed);
        expect(summary.reports).toHaveLength(1);
        expect(summary.reports[0].totals.lines).toBeLessThanOrEqual(40);
        const report = JSON.parse(
            readFileSync(path.join(packageRoot, summary.reports[0].paths.json), 'utf8'),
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

    it('compares every line of a small run with both references and both adapters', () => {
        const result = spawnTsx(HARNESS, [
            '--suite', 'fixtures',
            '--references', 'agtree-v5,agtree-v4',
            '--adapters', 'ast,validator',
            '--limit', String(SMOKE_LINES),
            '--no-minimize',
        ], { OFFLINE_CLI_TEST_MODE: 'committed' });
        const summary = JSON.parse(result.stdout) as {
            status: string;
            reports: Array<{
                reference: string;
                status: string;
                partial: boolean;
                totals: { lines: number };
                paths: { json: string };
            }>;
        };

        expect(result.status, result.stdout).toBe(0);
        expect(summary.status).toBe(OperationStatus.Passed);
        expect(summary.reports.map((report) => report.reference)).toEqual([
            'agtree-v5',
            'agtree-v4',
        ]);
        for (const {
            status, partial, totals, paths,
        } of summary.reports) {
            expect({ status, partial, lines: totals.lines }).toEqual({
                status: OperationStatus.Passed,
                partial: true,
                lines: SMOKE_LINES,
            });
            const { fieldStates } = JSON.parse(readFileSync(path.join(packageRoot, paths.json), 'utf8')) as {
                fieldStates: Record<string, Record<string, Record<string, number>>>;
            };
            expect(Object.keys(fieldStates).sort()).toEqual(['ast', 'validator']);
            for (const fields of Object.values(fieldStates)) {
                const compared = Object.values(fields.accepted).reduce((total, count) => total + count, 0);
                expect(compared).toBe(SMOKE_LINES);
                // The slice has network rules, so the comparison covers more than comments.
                expect(fields['net.pattern'].match).toBeGreaterThan(0);
            }
        }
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
