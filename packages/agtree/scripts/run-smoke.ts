import { spawnSync } from 'node:child_process';
import {
    existsSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Runs an action while modified manifests are restored afterwards, including
 * when the process is interrupted by Ctrl-C or a CI timeout.
 *
 * @param files Manifest paths to restore.
 * @param originals Original contents of the manifests, in the same order.
 * @param action Action to run while the manifests are modified.
 */
function withRestoredManifests(
    files: readonly string[],
    originals: readonly string[],
    action: () => void,
): void {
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
        action();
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
export function withTemporaryVersion(packageDirectory: string, action: () => void): void {
    const manifest = path.join(packageDirectory, 'package.json');
    const original = readFileSync(manifest, 'utf8');
    const packageJson = JSON.parse(original) as {
        /**
         * The version value.
         */
        version?: string;
    };
    if (packageJson.version) {
        action();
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
        withRestoredManifests(manifests, originals, () => {
            const result = spawnSync(process.execPath, [
                injector,
                '--package',
                'agtree',
                '--version',
                '0.0.0',
            ], { cwd: repositoryRoot, stdio: 'inherit' });
            if (result.status !== 0) {
                throw new Error('Could not inject workspace package versions');
            }
            action();
        });
        return;
    }
    packageJson.version = '0.0.0';
    writeFileSync(manifest, `${JSON.stringify(packageJson, null, 4)}\n`);
    withRestoredManifests([manifest], [original], action);
}

/**
 * Runs one smoke project and stops on a failed command.
 *
 * @param directory Smoke project directory.
 */
function runSmokeProject(directory: string): void {
    const result = spawnSync('pnpm', ['test'], {
        cwd: directory,
        stdio: 'inherit',
    });
    if (result.status !== 0) {
        throw new Error(`Smoke project failed: ${directory}`);
    }
}

/**
 * Runs both existing smoke projects with a restorable local version.
 */
function main(): void {
    const packageDirectory = fileURLToPath(new URL('..', import.meta.url));
    withTemporaryVersion(packageDirectory, () => {
        runSmokeProject(path.join(packageDirectory, 'test/smoke/esm'));
        runSmokeProject(path.join(packageDirectory, 'test/smoke/exports'));
    });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    main();
}
