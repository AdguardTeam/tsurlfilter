import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Temporary AGTree package roots for command tests.
 *
 * The differential commands only read the size and the hash of the built entry point for the report metadata, and
 * they write reports below the package root. With a temporary root, the tests need no build and leave the reports of
 * the developer alone.
 */
export class TestPackageRoot {
    /**
     * Creates a package root with a stub build, its own Git repository, and the real fixture lists.
     *
     * The caller removes the directory.
     *
     * @returns Absolute package root.
     *
     * @throws Error when Git is not usable.
     */
    public static create(): string {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-package-root-'));
        writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
        writeFileSync(path.join(root, '.gitignore'), '.differential/\n.differential-tmp-*/\n');
        for (const directory of ['src', 'dist']) {
            mkdirSync(path.join(root, directory));
            writeFileSync(path.join(root, directory, 'index.js'), 'export {};\n');
        }
        mkdirSync(path.join(root, 'test'));
        symlinkSync(path.join(PACKAGE_ROOT, 'test', 'fixtures'), path.join(root, 'test', 'fixtures'), 'dir');
        TestPackageRoot.git(root, ['init', '--quiet']);
        TestPackageRoot.git(root, [
            '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false',
            'commit', '--quiet', '--allow-empty', '--no-verify', '--message', 'test',
        ]);
        return root;
    }

    /**
     * Runs one Git command in the package root.
     *
     * @param root Package root.
     * @param args Git arguments.
     *
     * @throws Error when the command fails.
     */
    private static git(root: string, args: readonly string[]): void {
        const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
        if (result.status !== 0) {
            throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
        }
    }
}
