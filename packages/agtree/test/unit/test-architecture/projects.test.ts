import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const packageDirectory = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Lists the test files that Vitest runs for the given arguments.
 *
 * @param args Vitest filters.
 *
 * @returns Sorted package-relative paths, one for each project that runs the file.
 */
function listVitestFiles(args: string[]): string[] {
    const vitest = path.join(packageDirectory, 'node_modules/vitest/vitest.mjs');
    const result = spawnSync(process.execPath, [vitest, 'list', '--filesOnly', '--json', ...args], {
        cwd: packageDirectory,
        encoding: 'utf8',
    });
    const files = JSON.parse(result.stdout) as { file: string }[];
    return files.map(({ file }) => path.relative(packageDirectory, file)).sort();
}

describe('Vitest projects', () => {
    it('runs every test file in exactly one project', () => {
        const files = readdirSync(path.join(packageDirectory, 'test'), { recursive: true, encoding: 'utf8' })
            .filter((file) => file.endsWith('.test.ts') && !file.includes('node_modules'))
            .map((file) => path.join('test', file))
            .sort();

        expect(files.length).toBeGreaterThan(0);
        expect(listVitestFiles([])).toEqual(files);
    });
});
