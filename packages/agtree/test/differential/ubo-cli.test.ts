import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI_ENTRY = path.join(PACKAGE_ROOT, 'scripts', 'shared', 'ubo-cli.ts');
const PROBE_LOADER = path.join(PACKAGE_ROOT, 'test', 'differential', 'fixtures', 'ubo-probe-loader.mjs');

/**
 * Runs the real uBO probe CLI with a synthetic runner status.
 *
 * @param status Public probe status.
 *
 * @returns Completed process output.
 */
const runProbe = (status: OperationStatus) => spawnSync(process.execPath, [
    '--no-warnings',
    '--import',
    'tsx',
    '--experimental-loader',
    PROBE_LOADER,
    CLI_ENTRY,
    'probe',
], {
    encoding: 'utf8',
    env: { ...process.env, AGTREE_TEST_PROBE_STATUS: status },
    timeout: 30_000,
});

describe('uBO probe CLI', () => {
    it.each([
        [OperationStatus.Passed, 0],
        [OperationStatus.InfraUnavailable, 2],
        [OperationStatus.Failed, 1],
    ])('maps %s to process exit code %d', (status, expectedExitCode) => {
        const result = runProbe(status);

        expect(result.error).toBeUndefined();
        expect(result.signal).toBeNull();
        expect(result.status).toBe(expectedExitCode);
        expect(JSON.parse(result.stdout)).toMatchObject({ status });
    }, 120_000);
});
