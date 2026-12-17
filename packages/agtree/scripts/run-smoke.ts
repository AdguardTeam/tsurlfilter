import { spawn } from 'node:child_process';
import {
    existsSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Runs a subprocess and resolves after a successful exit.
 *
 * @param command Executable to run.
 * @param args Command arguments.
 * @param options Process options.
 * @param options.cwd Working directory.
 * @param options.stdio Standard IO mode.
 */
function runCommand(
    command: string,
    args: readonly string[],
    options: { cwd: string; stdio: 'inherit' },
): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, options);
        child.once('error', reject);
        child.once('exit', (code, signal) => {
            if (code === 0) {
                resolve();
            } else if (signal) {
                reject(new Error(`Command terminated by signal ${signal}`));
            } else {
                reject(new Error(`Command failed with exit code ${code}`));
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
    const onSignal = (signal: NodeJS.Signals): void => {
        restore();
        // Re-raising the signal with no listener restores the default action,
        // which terminates the process after the manifests are restored.
        process.off('SIGINT', onSignal);
        process.off('SIGTERM', onSignal);
        process.kill(process.pid, signal);
    };
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    try {
        await action();
    } finally {
        restore();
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
    packageJson.version = '0.0.0';
    writeFileSync(manifest, `${JSON.stringify(packageJson, null, 4)}\n`);
    await withRestoredManifests([manifest], [original], action);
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
