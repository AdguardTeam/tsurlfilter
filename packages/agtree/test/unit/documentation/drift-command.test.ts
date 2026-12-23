import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const COMMAND = join(PACKAGE, 'scripts/check-doc-examples-drift.ts');
const TSX = join(PACKAGE, 'node_modules/.bin/tsx');
const temporaryDirectories: string[] = [];

/**
 * Creates an isolated source directory and empty reviewed fixture.
 *
 * @param markdown Normalized source Markdown.
 *
 * @returns Command arguments and working directory.
 */
async function driftInputs(markdown: string): Promise<[string, string[]]> {
    const directory = await mkdtemp(join(tmpdir(), 'agtree-drift-'));
    temporaryDirectories.push(directory);
    const fixture = join(directory, 'fixture.json');
    const registry = join(directory, 'registry.json');
    const normalizedTextSha256 = createHash('sha256').update(markdown).digest('hex');
    await Promise.all([
        writeFile(join(directory, 'KB.md'), markdown),
        writeFile(fixture, JSON.stringify({ format: 'agtree-doc-examples/1', sources: {}, examples: [] })),
        writeFile(registry, JSON.stringify({
            format: 'agtree-doc-sources/1',
            sources: [{
                id: 'KB',
                revision: 'KnowledgeBase@832f402813c0390fee2cfe31fe04c48893061897',
                normalizedTextSha256,
            }],
        })),
    ]);
    return [directory, [
        '--pinned', '--source-dir', directory, '--source', 'KB', '--fixture', fixture,
        '--registry', registry, '--fail-on-added',
    ]];
}

afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, {
        recursive: true,
        force: true,
    })));
});

describe('documentation drift command', () => {
    it('exits successfully without additions', async () => {
        const [directory, args] = await driftInputs('');
        const result = spawnSync(TSX, [COMMAND, ...args], {
            cwd: directory,
            encoding: 'utf8',
        });

        expect(result.status).toBe(0);
        expect(result.stdout).toContain('added=0');
    });

    it('rejects a modified local pinned source', async () => {
        const [directory, args] = await driftInputs('');
        await writeFile(join(directory, 'KB.md'), 'changed');
        const result = spawnSync(TSX, [COMMAND, ...args], {
            cwd: directory,
            encoding: 'utf8',
        });

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('KB: normalized text hash differs from the pin');
    });

    it('fails only for unreviewed additions with --fail-on-added', async () => {
        const [directory, args] = await driftInputs('```adblock\n||unreviewed.example.com^\n```\n');
        const result = spawnSync(TSX, [COMMAND, ...args], {
            cwd: directory,
            encoding: 'utf8',
        });

        expect(result.status).toBe(1);
        expect(result.stdout).toContain('ADDED KB:');
        expect(result.stdout).toContain('||unreviewed.example.com^');
        expect(result.stderr).toContain('Unreviewed additions: 1');
    });

    it('accepts an addition that is already listed as reviewed', async () => {
        const [directory, args] = await driftInputs(
            '```adblock\n||unreviewed.example.com^\n@@||example.com$document\n```\n',
        );
        const mixed = spawnSync(TSX, [COMMAND, ...args], { cwd: directory, encoding: 'utf8' });

        expect(mixed.status).toBe(1);
        expect(mixed.stdout).toContain('added=2');
        // The error names the blocking example, because both additions print an `ADDED` line.
        const blocking = mixed.stdout.match(/^ADDED (\S+) .*unreviewed\.example\.com/m)?.[1];

        expect(blocking).toBeDefined();
        expect(mixed.stderr).toContain(`Unreviewed additions: 1 (${blocking})`);

        const [reviewedDirectory, reviewedArgs] = await driftInputs('```adblock\n@@||example.com$document\n```\n');
        const reviewed = spawnSync(TSX, [COMMAND, ...reviewedArgs], { cwd: reviewedDirectory, encoding: 'utf8' });

        expect(reviewed.stdout).toContain('added=1');
        expect(reviewed.stderr).toBe('');
        expect(reviewed.status).toBe(0);
    });
});
