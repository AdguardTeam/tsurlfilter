import {
    chmodSync,
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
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

import { CoreLibsRunMode, CoreLibsRunner } from '../../scripts/shared/corelibs-runner';
import { OperationStatus } from '../../scripts/shared/status';

const temporaryDirectories: string[] = [];

const makeAdapter = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-corelibs-runner-'));
    temporaryDirectories.push(directory);
    const executable = path.join(directory, 'adapter.mjs');
    writeFileSync(executable, `#!/usr/bin/env node
import { closeSync, writeFileSync as markLaunch } from 'node:fs';
if (process.env.SYNTHETIC_ADAPTER_MARKER) markLaunch(process.env.SYNTHETIC_ADAPTER_MARKER, 'launched');
const behavior = process.env.SYNTHETIC_ADAPTER_BEHAVIOR ?? 'success';
if (behavior === 'drop-stdin') {
    if (process.env.SYNTHETIC_ADAPTER_PID_FILE) {
        markLaunch(process.env.SYNTHETIC_ADAPTER_PID_FILE, String(process.pid));
    }
    closeSync(0);
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    process.exit(0);
}
let input = '';
for await (const chunk of process.stdin) input += chunk;
if (behavior === 'flood-line') {
    await new Promise((resolve) => {
        process.stdout.write('x'.repeat(8192) + '\\n', resolve);
    });
    process.exit(0);
}
if (behavior === 'flood-total') {
    await new Promise((resolve) => {
        process.stdout.write('{}\\n'.repeat(10000), resolve);
    });
    process.exit(0);
}
if (behavior === 'failure') process.exit(3);
const rules = input === '' ? [] : input.trimEnd().split(/\\r?\\n/);
const records = behavior === 'mismatch' ? rules.slice(1) : rules;
for (const rule of records) {
    if (behavior === 'invalid') {
        process.stdout.write('not-json\\n');
    } else {
        process.stdout.write(JSON.stringify({
            cls: 'network',
            subtype: 'network',
            accepted: true,
            exception: rule.startsWith('@@'),
            timing: process.argv.includes('--timing'),
            sampleMs: process.argv[process.argv.indexOf('--sample-ms') + 1],
        }) + '\\n');
    }
}
`);
    chmodSync(executable, 0o755);
    return executable;
};

const environmentFor = (executable: string, behavior?: string): NodeJS.ProcessEnv => ({
    PATH: process.env.PATH,
    AGTREE_CORELIBS_ADAPTER: executable,
    ...(behavior ? { SYNTHETIC_ADAPTER_BEHAVIOR: behavior } : {}),
});

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('optional CoreLibs runner interface', () => {
    it('returns the exact skipped status when the adapter variable is absent', async () => {
        const result = await CoreLibsRunner.run({ rules: ['||example.com^'], environment: {} });

        expect(result.status).toBe(OperationStatus.Skipped);
        expect(result.message).toBe('CoreLibs reference unavailable');
        expect(result.records).toEqual([]);
    });

    it('treats an empty adapter variable as unavailable', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^'],
            environment: { AGTREE_CORELIBS_ADAPTER: '' },
        });

        expect(result.status).toBe(OperationStatus.Skipped);
        expect(result.message).toBe('CoreLibs reference unavailable');
    });

    it('sends one rule per line and reads one canonical record per line', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^', '@@||example.org^'],
            environment: environmentFor(makeAdapter()),
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.records).toHaveLength(2);
        expect(result.records[1]).toMatchObject({ exception: true });
    });

    it('declares and forwards the timing contract without timing in the runner', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^'],
            environment: environmentFor(makeAdapter()),
            mode: CoreLibsRunMode.Timing,
            timing: { sampleMs: CoreLibsRunner.minimumTimingSampleMs },
        });

        expect(CoreLibsRunner.minimumTimingSampleMs).toBe(200);
        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.records[0]).toMatchObject({ timing: true, sampleMs: '200' });
    });

    it('rejects timing samples shorter than 200 ms', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^'],
            environment: environmentFor(makeAdapter()),
            mode: CoreLibsRunMode.Timing,
            timing: { sampleMs: 199 },
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(/200/);
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
        'rejects non-finite timing sample %s before adapter launch',
        async (sampleMs) => {
            const executable = makeAdapter();
            const marker = path.join(path.dirname(executable), 'launched');
            const environment = environmentFor(executable);
            environment.SYNTHETIC_ADAPTER_MARKER = marker;

            const result = await CoreLibsRunner.run({
                rules: ['||example.com^'],
                environment,
                mode: CoreLibsRunMode.Timing,
                timing: { sampleMs },
            });

            expect(result.status).toBe(OperationStatus.Failed);
            expect(result.message).toMatch(/finite|200/);
            expect(existsSync(marker)).toBe(false);
        },
    );

    it.each([
        ['mismatch', /line.*count|count.*line/i],
        ['failure', /exit|failed/i],
        ['invalid', /JSON|record/i],
    ])('returns failed for adapter %s', async (behavior, message) => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^', '||example.org^'],
            environment: environmentFor(makeAdapter(), behavior),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(message);
    });

    it('kills an adapter that closes stdin early', async () => {
        const executable = makeAdapter();
        const pidFile = path.join(path.dirname(executable), 'pid');
        const environment = environmentFor(executable, 'drop-stdin');
        environment.SYNTHETIC_ADAPTER_PID_FILE = pidFile;

        const result = await CoreLibsRunner.run({
            rules: ['x'.repeat(8_388_608)],
            environment,
            timeoutMs: 5000,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(/stdin/i);
        const pid = Number(readFileSync(pidFile, 'utf8'));
        await new Promise((resolve) => {
            setTimeout(resolve, 500);
        });
        try {
            expect(() => process.kill(pid, 0)).toThrow();
        } finally {
            try {
                process.kill(pid, 'SIGKILL');
            } catch {
                // The adapter is already gone.
            }
        }
    }, 300_000);

    it('kills an adapter that exceeds the per-line output limit', async () => {
        const result = await CoreLibsRunner.run({
            rules: [],
            environment: environmentFor(makeAdapter(), 'flood-line'),
            maxOutputLineBytes: 128,
            maxOutputBytes: 16_384,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(/line.*limit/i);
    });

    it('kills an adapter that exceeds the total output limit', async () => {
        const result = await CoreLibsRunner.run({
            rules: [],
            environment: environmentFor(makeAdapter(), 'flood-total'),
            maxOutputLineBytes: 1024,
            maxOutputBytes: 2048,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(/total.*limit|output.*limit/i);
    });

    it('rejects embedded line breaks before starting the adapter', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^\n||example.org^'],
            environment: environmentFor(makeAdapter()),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(/one rule|line break/i);
    });
});
