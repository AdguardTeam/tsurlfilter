import { describe, expect, it } from 'vitest';

import { NodeProcessExecutor } from '../../scripts/perf/node-process-transport';

describe('bounded Node process execution', () => {
    it('stops a child at the configured timeout', async () => {
        await expect(NodeProcessExecutor.execute({
            cwd: process.cwd(),
            args: ['-e', 'setTimeout(() => {}, 1000)'],
            timeoutMs: 20,
            maxStdoutBytes: 1024,
            maxStderrBytes: 1024,
        })).rejects.toThrow(/timed out/i);
    });

    it('bounds standard output instead of buffering without a limit', async () => {
        await expect(NodeProcessExecutor.execute({
            cwd: process.cwd(),
            args: ['-e', "process.stdout.write('x'.repeat(10000))"],
            timeoutMs: 5000,
            maxStdoutBytes: 128,
            maxStderrBytes: 1024,
        })).rejects.toThrow(/stdout.*limit|output.*limit/i);
    });

    it('times out a child with its process index and captured stderr', async () => {
        await expect(NodeProcessExecutor.execute({
            cwd: process.cwd(),
            args: ['-e', "process.stderr.write('hung worker'); setTimeout(() => {}, 10000)"],
            timeoutMs: 2000,
            maxStdoutBytes: 1024,
            maxStderrBytes: 1024,
            processIndex: 2,
        })).rejects.toThrow(/process 2.*timed out after 2000 ms.*hung worker/i);
    });

    it('reports the terminating signal when a child is killed', async () => {
        await expect(NodeProcessExecutor.execute({
            cwd: process.cwd(),
            args: ['-e', "process.kill(process.pid, 'SIGTERM')"],
            timeoutMs: 5000,
            maxStdoutBytes: 1024,
            maxStderrBytes: 1024,
            processIndex: 1,
        })).rejects.toThrow(/process 1.*signal SIGTERM/i);
    });

    it('returns bounded streams for a successful child', async () => {
        const result = await NodeProcessExecutor.execute({
            cwd: process.cwd(),
            args: ['-e', "process.stdout.write('ok')"],
            timeoutMs: 5000,
            maxStdoutBytes: 128,
            maxStderrBytes: 128,
        });

        expect(result.stdout).toBe('ok');
    });
});
