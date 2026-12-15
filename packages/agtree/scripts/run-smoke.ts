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
 * Runs an action with a local package version when the manifest has none.
 * The original manifest is restored even when the action throws.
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
        try {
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
        } finally {
            for (const [index, file] of manifests.entries()) {
                writeFileSync(file, originals[index]);
            }
        }
        return;
    }
    packageJson.version = '0.0.0';
    writeFileSync(manifest, `${JSON.stringify(packageJson, null, 4)}\n`);
    try {
        action();
    } finally {
        writeFileSync(manifest, original);
    }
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
