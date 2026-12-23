import { type ChildProcess, spawn } from 'node:child_process';
import {
    existsSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Active child processes started by the runner that may still write manifests.
 */
const activeChildren = new Map<ChildProcess, Promise<void>>();

/**
 * Sends a signal to a child process group and ignores groups that already
 * exited.
 *
 * @param child Child process whose group receives the signal.
 * @param signal Signal to send.
 */
function killProcessGroup(child: ChildProcess, signal: NodeJS.Signals): void {
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) {
        return;
    }
    try {
        if (process.platform === 'win32') {
            child.kill(signal);
        } else {
            process.kill(-child.pid, signal);
        }
    } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') {
            throw error;
        }
    }
}

/**
 * Terminates active child process groups and waits until they exit.
 *
 * @returns Resolves after all active child processes exit.
 */
async function terminateActiveChildren(): Promise<void> {
    const children = Array.from(activeChildren.entries());
    if (children.length === 0) {
        return;
    }
    for (const [child] of children) {
        killProcessGroup(child, 'SIGTERM');
    }
    let timer: NodeJS.Timeout | undefined;
    const forceKill = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
            for (const [child] of children) {
                killProcessGroup(child, 'SIGKILL');
            }
            resolve();
        }, 1000);
    });
    const exits = Promise.all(children.map(([, exited]) => exited));
    await Promise.race([exits, forceKill]);
    if (timer) {
        clearTimeout(timer);
    }
    await exits;
    for (const [child] of children) {
        activeChildren.delete(child);
    }
}

/**
 * Whether a signal stopped the runner. No command may start after that.
 */
let isInterrupted = false;

/**
 * Runs a subprocess and resolves after a successful exit. Unlike `spawnSync`,
 * it leaves the event loop free, so a signal can still restore the manifests.
 *
 * @param command Executable to run.
 * @param args Command arguments.
 * @param options Process options.
 * @param options.cwd Working directory.
 * @param options.stdio Standard IO mode.
 *
 * @returns Resolves after the command exits successfully.
 */
export function runCommand(
    command: string,
    args: readonly string[],
    options: { cwd: string; stdio: 'inherit' },
): Promise<void> {
    if (isInterrupted) {
        return Promise.reject(new Error(`Interrupted before running ${command}`));
    }
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            ...options,
            detached: process.platform !== 'win32',
        });
        const exited = new Promise<void>((exitResolve) => {
            child.once('exit', () => exitResolve());
            child.once('error', () => exitResolve());
        });
        activeChildren.set(child, exited);
        let settled = false;
        const settle = (callback: () => void): void => {
            if (settled) {
                return;
            }
            settled = true;
            activeChildren.delete(child);
            callback();
        };
        child.once('error', (error) => {
            settle(() => reject(error));
        });
        child.once('exit', (code, signal) => {
            if (code === 0) {
                settle(resolve);
            } else if (signal) {
                settle(() => reject(new Error(`Command terminated by signal ${signal}`)));
            } else {
                settle(() => reject(new Error(`Command failed with exit code ${code}`)));
            }
        });
    });
}

/**
 * Runs an action while modified manifests are restored afterwards, including
 * when the process is interrupted by Ctrl-C or a CI timeout.
 *
 * @param files Manifest paths to restore.
 * @param originals Original contents of the manifests, in the same order.
 * @param action Action to run while the manifests are modified.
 */
async function withRestoredManifests(
    files: readonly string[],
    originals: readonly string[],
    action: () => void | Promise<void>,
): Promise<void> {
    let restored = false;
    const restore = (): void => {
        if (restored) {
            return;
        }
        restored = true;
        for (const [index, file] of files.entries()) {
            writeFileSync(file, originals[index]);
        }
    };
    let cleanupPromise: Promise<void> | undefined;
    const cleanup = (): Promise<void> => {
        if (!cleanupPromise) {
            cleanupPromise = (async () => {
                await terminateActiveChildren();
                restore();
            })();
        }
        return cleanupPromise;
    };
    const onSignal = (signal: NodeJS.Signals): void => {
        isInterrupted = true;
        cleanup()
            .catch((error: unknown) => {
                console.error(error);
            })
            .finally(async () => {
                // Re-raising the signal with no listener restores the default
                // action, which terminates the process after the manifests are
                // restored and child processes have exited.
                process.off('SIGINT', onSignal);
                process.off('SIGTERM', onSignal);
                process.kill(process.pid, signal);
                // Keep the event loop alive until the queued signal terminates
                // the process with its default action.
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 1000);
                });
            });
    };
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);
    try {
        await action();
    } finally {
        await cleanup();
        process.off('SIGINT', onSignal);
        process.off('SIGTERM', onSignal);
    }
}

/**
 * Runs an action with a local package version when the manifest has none.
 * The original manifest is restored even when the action throws or the
 * process is interrupted.
 *
 * @param packageDirectory Package directory containing `package.json`.
 * @param action Smoke action to run.
 */
export async function withTemporaryVersion(
    packageDirectory: string,
    action: () => void | Promise<void>,
): Promise<void> {
    const manifest = path.join(packageDirectory, 'package.json');
    const original = readFileSync(manifest, 'utf8');
    const packageJson = JSON.parse(original) as { version?: string };
    if (packageJson.version) {
        await action();
        return;
    }
    const repositoryRoot = path.resolve(packageDirectory, '../..');
    const injector = path.join(repositoryRoot, 'scripts/inject-package-versions.mjs');
    if (existsSync(injector)) {
        const packagesDirectory = path.join(repositoryRoot, 'packages');
        const manifests = readdirSync(packagesDirectory, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => path.join(packagesDirectory, entry.name))
            .filter((directory) => existsSync(path.join(directory, 'CHANGELOG.md')))
            .map((directory) => path.join(directory, 'package.json'));
        const originals = manifests.map((file) => readFileSync(file, 'utf8'));
        await withRestoredManifests(manifests, originals, async () => {
            try {
                await runCommand(process.execPath, [
                    injector,
                    '--package',
                    'agtree',
                    '--version',
                    '0.0.0',
                ], { cwd: repositoryRoot, stdio: 'inherit' });
            } catch (error: unknown) {
                throw new Error('Could not inject workspace package versions', { cause: error });
            }
            await action();
        });
        return;
    }
    await withRestoredManifests([manifest], [original], async () => {
        packageJson.version = '0.0.0';
        writeFileSync(manifest, `${JSON.stringify(packageJson, null, 4)}\n`);
        await action();
    });
}

/**
 * Runs one smoke project and stops on a failed command.
 *
 * @param directory Smoke project directory.
 */
async function runSmokeProject(directory: string): Promise<void> {
    try {
        await runCommand('pnpm', ['test'], { cwd: directory, stdio: 'inherit' });
    } catch (error: unknown) {
        throw new Error(`Smoke project failed: ${directory}`, { cause: error });
    }
}

/**
 * Runs both existing smoke projects with a restorable local version.
 */
async function main(): Promise<void> {
    const packageDirectory = fileURLToPath(new URL('..', import.meta.url));
    await withTemporaryVersion(packageDirectory, async () => {
        await runSmokeProject(path.join(packageDirectory, 'test/smoke/esm'));
        await runSmokeProject(path.join(packageDirectory, 'test/smoke/exports'));
    });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}
