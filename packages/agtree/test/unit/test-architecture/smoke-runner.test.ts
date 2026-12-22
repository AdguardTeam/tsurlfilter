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

import { withTemporaryVersion } from '../../../scripts/run-smoke';

const tsxBinary = fileURLToPath(new URL('../../../node_modules/.bin/tsx', import.meta.url));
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
            runner = spawn(tsxBinary, [runnerScript, agtree], {
                cwd: root,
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
