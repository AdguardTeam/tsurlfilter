import { type ChildProcess, spawn } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { runCommand, withTemporaryVersion } from '../../../scripts/run-smoke';

const packageDirectory = fileURLToPath(new URL('../../../', import.meta.url));
const smokeScriptUrl = new URL('../../../scripts/run-smoke.ts', import.meta.url).href;

/**
 * Checks whether a process with the given PID is alive.
 *
 * @param pid Process identifier.
 *
 * @returns True when the process exists.
 */
function isProcessAlive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
            return false;
        }
        throw error;
    }
}

/**
 * Waits for a child process to exit.
 *
 * @param child Child process to wait for.
 * @param timeoutMs Maximum wait time in milliseconds.
 *
 * @returns Exit code and terminating signal.
 */
function waitForExit(
    child: ChildProcess,
    timeoutMs: number,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error('Timed out waiting for smoke runner to exit'));
        }, timeoutMs);
        child.once('error', (error) => {
            clearTimeout(timer);
            reject(error);
        });
        child.once('exit', (code, signal) => {
            clearTimeout(timer);
            resolve({ code, signal });
        });
    });
}

describe('smoke runner', () => {
    it('injects and restores a missing package version', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture"\n}\n';
        writeFileSync(manifest, original);
        try {
            await withTemporaryVersion(directory, () => {
                expect(JSON.parse(readFileSync(manifest, 'utf8')).version).toBe('0.0.0');
            });
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('restores the manifest after an async failure', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture"\n}\n';
        writeFileSync(manifest, original);
        try {
            await expect(withTemporaryVersion(directory, async () => {
                await Promise.resolve();
                throw new Error('synthetic smoke failure');
            })).rejects.toThrow('synthetic smoke failure');
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('restores the manifest after a failed command', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture"\n}\n';
        writeFileSync(manifest, original);
        try {
            await expect(withTemporaryVersion(directory, () => (
                runCommand(process.execPath, ['-e', 'process.exit(3)'], { cwd: directory, stdio: 'inherit' })
            ))).rejects.toThrow('exit code 3');
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it.each(['SIGINT', 'SIGTERM'] as const)('stops on %s and starts no other command', async (signal) => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-interrupt-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture"\n}\n';
        const readyMarker = path.join(directory, 'ready.marker');
        const nextMarker = path.join(directory, 'next.marker');
        const runnerScript = path.join(directory, 'runner.mts');
        const write = (file: string): string => `require('fs').writeFileSync(${JSON.stringify(file)}, '')`;
        writeFileSync(manifest, original);
        writeFileSync(runnerScript, `
            import { runCommand, withTemporaryVersion } from ${JSON.stringify(smokeScriptUrl)};
            const run = (code) => (
                runCommand(process.execPath, ['-e', code], { cwd: process.argv[2], stdio: 'inherit' })
            );
            await withTemporaryVersion(process.argv[2], async () => {
                await run(${JSON.stringify(`${write(readyMarker)}; setInterval(() => {}, 1000)`)}).catch(() => {});
                await run(${JSON.stringify(write(nextMarker))});
            });
        `);
        // Starts Node.js directly, because the tsx binary handles signals itself
        const runner = spawn(process.execPath, ['--import', 'tsx', runnerScript, directory], {
            cwd: packageDirectory,
            stdio: 'ignore',
        });
        try {
            const exitPromise = waitForExit(runner, 60_000);
            await vi.waitFor(() => {
                expect(existsSync(readyMarker)).toBe(true);
            }, { timeout: 30_000, interval: 10 });
            expect(JSON.parse(readFileSync(manifest, 'utf8')).version).toBe('0.0.0');

            runner.kill(signal);

            expect((await exitPromise).signal).toBe(signal);
            expect(readFileSync(manifest, 'utf8')).toBe(original);
            // A command that started anyway would outlive the runner
            await new Promise((resolve) => {
                setTimeout(resolve, 1000);
            });
            expect(existsSync(nextMarker)).toBe(false);
        } finally {
            if (runner.exitCode === null && runner.signalCode === null) {
                runner.kill('SIGKILL');
            }
            rmSync(directory, { recursive: true, force: true });
        }
    }, 120_000);

    it('preserves an existing package version', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture",\n    "version": "1.2.3"\n}\n';
        writeFileSync(manifest, original);
        try {
            await withTemporaryVersion(directory, () => {
                expect(readFileSync(manifest, 'utf8')).toBe(original);
            });
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('injects and restores versions for workspace dependencies', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-workspace-'));
        const agtree = path.join(root, 'packages/agtree');
        const dependency = path.join(root, 'packages/dependency');
        const scripts = path.join(root, 'scripts');
        mkdirSync(agtree, { recursive: true });
        mkdirSync(dependency, { recursive: true });
        mkdirSync(scripts, { recursive: true });
        const agtreeManifest = path.join(agtree, 'package.json');
        const dependencyManifest = path.join(dependency, 'package.json');
        writeFileSync(agtreeManifest, '{"name":"@adguard/agtree"}\n');
        writeFileSync(dependencyManifest, '{"name":"dependency"}\n');
        writeFileSync(path.join(agtree, 'CHANGELOG.md'), '## [1.0.0]\n');
        writeFileSync(path.join(dependency, 'CHANGELOG.md'), '## [1.0.0]\n');
        writeFileSync(path.join(scripts, 'inject-package-versions.mjs'), `
            import fs from 'node:fs';
            for (const name of ['agtree', 'dependency']) {
                const file = new URL('../packages/' + name + '/package.json', import.meta.url);
                fs.writeFileSync(file, JSON.stringify({ name, version: '0.0.0' }));
            }
        `);
        try {
            await withTemporaryVersion(agtree, () => {
                expect(JSON.parse(readFileSync(agtreeManifest, 'utf8')).version).toBe('0.0.0');
                expect(JSON.parse(readFileSync(dependencyManifest, 'utf8')).version).toBe('0.0.0');
            });
            expect(readFileSync(agtreeManifest, 'utf8')).toBe('{"name":"@adguard/agtree"}\n');
            expect(readFileSync(dependencyManifest, 'utf8')).toBe('{"name":"dependency"}\n');
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it('stops active children before restoring manifests on SIGTERM', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-signal-'));
        const agtree = path.join(root, 'packages/agtree');
        const dependency = path.join(root, 'packages/dependency');
        const scripts = path.join(root, 'scripts');
        mkdirSync(agtree, { recursive: true });
        mkdirSync(dependency, { recursive: true });
        mkdirSync(scripts, { recursive: true });
        const agtreeManifest = path.join(agtree, 'package.json');
        const dependencyManifest = path.join(dependency, 'package.json');
        const agtreeOriginal = '{"name":"@adguard/agtree"}\n';
        const dependencyOriginal = '{"name":"dependency"}\n';
        const readyMarker = path.join(root, 'ready.marker');
        const pidFile = path.join(root, 'injector.pid');
        const runnerScript = path.join(root, 'runner.mts');
        const overwriteDelayMs = 600;
        writeFileSync(agtreeManifest, agtreeOriginal);
        writeFileSync(dependencyManifest, dependencyOriginal);
        writeFileSync(path.join(agtree, 'CHANGELOG.md'), '## [1.0.0]\n');
        writeFileSync(path.join(dependency, 'CHANGELOG.md'), '## [1.0.0]\n');
        writeFileSync(runnerScript, `
            import { withTemporaryVersion } from ${JSON.stringify(smokeScriptUrl)};
            try {
                await withTemporaryVersion(process.argv[2], async () => {
                    await new Promise(() => {});
                });
            } catch {
                // The signal handler re-raises SIGTERM after cleanup.
            }
        `);
        writeFileSync(path.join(scripts, 'inject-package-versions.mjs'), `
            import fs from 'node:fs';
            for (const name of ['agtree', 'dependency']) {
                const file = new URL('../packages/' + name + '/package.json', import.meta.url);
                fs.writeFileSync(file, JSON.stringify({ name, version: '0.0.0' }));
            }
            fs.writeFileSync(new URL('../injector.pid', import.meta.url), String(process.pid));
            fs.writeFileSync(new URL('../ready.marker', import.meta.url), 'ready');
            setTimeout(() => {
                for (const name of ['agtree', 'dependency']) {
                    const file = new URL('../packages/' + name + '/package.json', import.meta.url);
                    fs.writeFileSync(file, JSON.stringify({ name, version: '0.0.2' }));
                }
            }, ${overwriteDelayMs});
        `);
        let runner: ChildProcess | undefined;
        let injectorPid: number | undefined;
        try {
            // Starts Node.js directly, because the tsx binary can exit before the cleanup ends
            runner = spawn(process.execPath, ['--import', 'tsx', runnerScript, agtree], {
                cwd: packageDirectory,
                stdio: 'ignore',
            });
            const exitPromise = waitForExit(runner, 60_000);
            await vi.waitFor(() => {
                expect(existsSync(readyMarker)).toBe(true);
            }, { timeout: 10000, interval: 10 });
            injectorPid = Number(readFileSync(pidFile, 'utf8'));
            expect(Number.isInteger(injectorPid)).toBe(true);
            expect(isProcessAlive(injectorPid)).toBe(true);

            runner.kill('SIGTERM');
            const exit = await exitPromise;
            expect(exit.signal === 'SIGTERM' || exit.code === 143).toBe(true);
            expect(isProcessAlive(injectorPid)).toBe(false);
            expect(readFileSync(agtreeManifest, 'utf8')).toBe(agtreeOriginal);
            expect(readFileSync(dependencyManifest, 'utf8')).toBe(dependencyOriginal);

            await new Promise((resolve) => {
                setTimeout(resolve, overwriteDelayMs + 200);
            });
            expect(readFileSync(agtreeManifest, 'utf8')).toBe(agtreeOriginal);
            expect(readFileSync(dependencyManifest, 'utf8')).toBe(dependencyOriginal);
        } finally {
            if (runner && runner.exitCode === null && runner.signalCode === null) {
                runner.kill('SIGKILL');
            }
            if (injectorPid !== undefined && isProcessAlive(injectorPid)) {
                process.kill(injectorPid, 'SIGKILL');
            }
            rmSync(root, { recursive: true, force: true });
        }
    }, 120_000);
});
