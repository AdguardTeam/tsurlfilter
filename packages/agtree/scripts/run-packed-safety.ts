import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { runCommand, withTemporaryVersion } from './run-smoke';

/**
 * Corpus, mutation, and grammar checks against an unpacked release tarball.
 */
class PackedSafety {
    /**
     * Runs one command and stops on failure.
     *
     * @param command Executable.
     * @param args Command arguments.
     * @param cwd Working directory.
     * @param env Optional environment.
     */
    private static run(command: string, args: string[], cwd: string, env = process.env): void {
        const result = spawnSync(command, args, {
            cwd,
            env,
            stdio: 'inherit',
        });
        if (result.error || result.status !== 0) {
            throw new Error(`Command failed: ${command} ${args.join(' ')}`, { cause: result.error });
        }
    }

    /**
     * Packs the current build and runs every safety target against its files.
     *
     * @param packageDirectory AGTree package directory.
     * @param temporaryDirectory Temporary pack directory.
     */
    private static async checkTarball(packageDirectory: string, temporaryDirectory: string): Promise<void> {
        const tarball = path.join(temporaryDirectory, 'agtree.tgz');
        const unpacked = path.join(temporaryDirectory, 'unpacked');
        mkdirSync(unpacked, { recursive: true });
        await withTemporaryVersion(packageDirectory, () => (
            runCommand('pnpm', ['pack', '--out', tarball], { cwd: packageDirectory, stdio: 'inherit' })
        ));
        PackedSafety.run('tar', ['-xzf', tarball, '-C', unpacked], packageDirectory);
        const env = {
            ...process.env,
            AGTREE_SAFETY_DIST_ROOT: path.join(unpacked, 'package', 'dist'),
        };
        for (const target of ['corpus', 'fuzz', 'grammar']) {
            PackedSafety.run(process.execPath, [
                '--import',
                'tsx',
                '--loader',
                path.join(packageDirectory, 'scripts/dist-loader.ts'),
                path.join(packageDirectory, 'scripts/run-dist-safety.ts'),
                '--target',
                target,
            ], packageDirectory, env);
        }
    }

    /**
     * Runs packed-tarball checks and removes temporary files.
     */
    public static async main(): Promise<void> {
        const packageDirectory = fileURLToPath(new URL('..', import.meta.url));
        const cacheRoot = path.resolve(packageDirectory, 'node_modules/.cache');
        mkdirSync(cacheRoot, { recursive: true });
        const temporaryDirectory = mkdtempSync(path.join(cacheRoot, 'agtree-packed-'));
        try {
            await PackedSafety.checkTarball(packageDirectory, temporaryDirectory);
        } finally {
            rmSync(temporaryDirectory, { recursive: true, force: true });
        }
    }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    PackedSafety.main().catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    });
}
