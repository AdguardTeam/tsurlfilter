import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    cp,
    link,
    mkdir,
    mkdtemp,
    readFile,
    readlink,
    rm,
    symlink,
    writeFile,
} from 'node:fs/promises';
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
const COMMAND = join(PACKAGE, 'scripts/extract-doc-examples.ts');
const TSX = join(PACKAGE, 'node_modules/.bin/tsx');
const REVISION = 'KnowledgeBase@832f402813c0390fee2cfe31fe04c48893061897';
const temporaryDirectories: string[] = [];

interface StoredSource {
    /**
     * Source identifier.
     */
    id: string;

    /**
     * Normalized source text hash.
     */
    normalizedTextSha256: string;
}

interface StoredRegistry {
    /**
     * Stored source records.
     */
    sources: StoredSource[];
}

/**
 * Creates a local pinned source and its stored registry.
 *
 * @param markdown Normalized source Markdown.
 *
 * @returns Temporary directory and command arguments.
 */
async function extractionInputs(markdown: string): Promise<[string, string[]]> {
    const directory = await mkdtemp(join(tmpdir(), 'agtree-extraction-'));
    temporaryDirectories.push(directory);
    const registry = join(directory, 'registry.json');
    const normalizedTextSha256 = createHash('sha256').update(markdown).digest('hex');
    await Promise.all([
        writeFile(join(directory, 'KB.md'), markdown),
        writeFile(registry, JSON.stringify({
            format: 'agtree-doc-sources/1',
            sources: [{ id: 'KB', revision: REVISION, normalizedTextSha256 }],
        })),
    ]);
    return [directory, [
        '--source-dir', directory, '--source', 'KB', '--registry', registry,
        '--output', join(directory, 'fixture.json'), '--sources-output', join(directory, 'sources.json'),
    ]];
}

/**
 * Replaces output paths in extraction arguments.
 *
 * @param args Original arguments.
 * @param output Fixture output path.
 * @param sourcesOutput Registry output path.
 *
 * @returns Arguments with replaced output paths.
 */
function withOutputs(args: string[], output: string, sourcesOutput: string): string[] {
    const replaced = [...args];
    replaced[replaced.indexOf('--output') + 1] = output;
    replaced[replaced.indexOf('--sources-output') + 1] = sourcesOutput;
    return replaced;
}

/**
 * Runs extraction in an isolated directory.
 *
 * @param directory Working directory.
 * @param args Command arguments.
 *
 * @returns Extraction process result.
 */
function runExtraction(directory: string, args: string[]): ReturnType<typeof spawnSync> {
    return spawnSync(TSX, [COMMAND, ...args], {
        cwd: directory,
        encoding: 'utf8',
    });
}

afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, {
        recursive: true,
        force: true,
    })));
});

describe('documentation extraction command', () => {
    it('accepts a local source that matches its stored pin', async () => {
        const [directory, args] = await extractionInputs('');
        const result = runExtraction(directory, args);

        expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
        expect(result.stdout).toContain('Wrote 0 examples');
    });

    it('requires explicit outputs for targeted extraction without changing defaults', async () => {
        const [directory, args] = await extractionInputs('```adblock\n||example.com^\n```\n');
        args.splice(args.indexOf('--output'), 2);
        args.splice(args.indexOf('--sources-output'), 2);
        await cp(join(PACKAGE, 'scripts'), join(directory, 'scripts'), { recursive: true });
        await writeFile(join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
        const defaultFixture = join(directory, 'test/fixtures/doc-examples.json');
        const defaultSources = join(directory, 'test/compliance/sources.json');
        await Promise.all([
            mkdir(dirname(defaultFixture), { recursive: true }),
            mkdir(dirname(defaultSources), { recursive: true }),
        ]);
        await Promise.all([
            cp(join(PACKAGE, 'test/fixtures/doc-examples.json'), defaultFixture),
            cp(join(PACKAGE, 'test/compliance/sources.json'), defaultSources),
            // The copied scripts import the issue names.
            cp(join(PACKAGE, 'test/known-issues.ts'), join(directory, 'test/known-issues.ts')),
            cp(join(PACKAGE, 'test/known-issue-keys.json'), join(directory, 'test/known-issue-keys.json')),
        ]);
        const [fixtureBefore, sourcesBefore] = await Promise.all([
            readFile(defaultFixture),
            readFile(defaultSources),
        ]);
        const isolatedCommand = join(directory, 'scripts/extract-doc-examples.ts');
        const runIsolated = (commandArgs: string[]): ReturnType<typeof spawnSync> => spawnSync(
            TSX,
            [isolatedCommand, ...commandArgs],
            { cwd: directory, encoding: 'utf8' },
        );

        const refused = runIsolated(args);
        const [fixtureAfterRefusal, sourcesAfterRefusal] = await Promise.all([
            readFile(defaultFixture),
            readFile(defaultSources),
        ]);
        expect({
            status: refused.status,
            fixtureUnchanged: fixtureAfterRefusal.equals(fixtureBefore),
            sourcesUnchanged: sourcesAfterRefusal.equals(sourcesBefore),
        }).toEqual({ status: 1, fixtureUnchanged: true, sourcesUnchanged: true });
        expect(refused.stderr).toContain('--source requires explicit --output and --sources-output');

        const output = join(directory, 'targeted-fixture.json');
        const sourcesOutput = join(directory, 'targeted-sources.json');
        const succeeded = runIsolated([...args, '--output', output, '--sources-output', sourcesOutput]);
        expect(succeeded.status, `${succeeded.stdout}${succeeded.stderr}`).toBe(0);
        const [fixture, sources] = await Promise.all([
            readFile(output, 'utf8').then((text) => JSON.parse(text)),
            readFile(sourcesOutput, 'utf8').then((text) => JSON.parse(text)),
        ]);
        expect(fixture.examples).toHaveLength(1);
        expect(sources.sources).toHaveLength(1);
        const [fixtureAfterSuccess, sourcesAfterSuccess] = await Promise.all([
            readFile(defaultFixture),
            readFile(defaultSources),
        ]);
        expect(fixtureAfterSuccess.equals(fixtureBefore)).toBe(true);
        expect(sourcesAfterSuccess.equals(sourcesBefore)).toBe(true);
    });

    it('rejects an identical output file without modifying it or the defaults', async () => {
        const [directory, args] = await extractionInputs('```adblock\n||example.com^\n```\n');
        const output = join(directory, 'same.json');
        await writeFile(output, 'original\n');
        const defaultFixture = join(PACKAGE, 'test/fixtures/doc-examples.json');
        const defaultSources = join(PACKAGE, 'test/compliance/sources.json');
        const [fixtureBefore, sourcesBefore] = await Promise.all([
            readFile(defaultFixture),
            readFile(defaultSources),
        ]);
        const result = runExtraction(directory, withOutputs(args, output, output));
        const [sameAfter, fixtureAfter, sourcesAfter] = await Promise.all([
            readFile(output, 'utf8'),
            readFile(defaultFixture),
            readFile(defaultSources),
        ]);

        expect({
            status: result.status,
            sameAfter,
            fixtureUnchanged: fixtureAfter.equals(fixtureBefore),
            sourcesUnchanged: sourcesAfter.equals(sourcesBefore),
        }).toEqual({
            status: 1,
            sameAfter: 'original\n',
            fixtureUnchanged: true,
            sourcesUnchanged: true,
        });
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');

        const succeeded = runExtraction(directory, args);
        expect(succeeded.status, `${succeeded.stdout}${succeeded.stderr}`).toBe(0);
        const [fixture, sources] = await Promise.all([
            readFile(join(directory, 'fixture.json'), 'utf8').then((text) => JSON.parse(text)),
            readFile(join(directory, 'sources.json'), 'utf8').then((text) => JSON.parse(text)),
        ]);
        expect(fixture.examples).toHaveLength(1);
        expect(sources.sources).toHaveLength(1);
    });

    it('rejects identical outputs for full extraction', async () => {
        const [directory] = await extractionInputs('');
        const defaultRegistry = join(PACKAGE, 'test/compliance/sources.json');
        const registry = JSON.parse(await readFile(defaultRegistry, 'utf8')) as StoredRegistry;
        const emptyHash = createHash('sha256').update('').digest('hex');
        const normalizedSources = registry.sources.map((source) => ({
            ...source,
            normalizedTextSha256: emptyHash,
        }));
        await Promise.all(normalizedSources.map((source) => writeFile(join(directory, `${source.id}.md`), '')));
        const registryPath = join(directory, 'full-registry.json');
        await writeFile(registryPath, JSON.stringify({ ...registry, sources: normalizedSources }));
        const output = join(directory, 'full-same.json');
        const result = runExtraction(directory, [
            '--source-dir', directory, '--registry', registryPath,
            '--output', output, '--sources-output', output,
        ]);

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(output)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('rejects relative and absolute aliases before creating a file', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'relative-output.json');
        const result = runExtraction(directory, withOutputs(args, 'relative-output.json', output));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(output)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('rejects case-only aliases before creating either file', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'case-output.json');
        const sourcesOutput = join(directory, 'CASE-OUTPUT.json');
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(output)).rejects.toMatchObject({ code: 'ENOENT' });
        await expect(readFile(sourcesOutput)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('rejects Unicode normalization aliases before creating either file', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'café.json');
        const sourcesOutput = join(directory, 'CAFE\u0301.json');
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(output)).rejects.toMatchObject({ code: 'ENOENT' });
        await expect(readFile(sourcesOutput)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('rejects symlink-equivalent outputs before creating a file', async () => {
        const [directory, args] = await extractionInputs('');
        const realDirectory = join(directory, 'real');
        const aliasDirectory = join(directory, 'alias');
        await mkdir(realDirectory);
        await symlink(realDirectory, aliasDirectory, 'dir');
        const output = join(aliasDirectory, 'same.json');
        const sourcesOutput = join(realDirectory, 'same.json');
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(sourcesOutput)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('rejects a dangling final symlink without creating its target', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'dangling.json');
        const sourcesOutput = join(directory, 'target.json');
        await symlink('target.json', output);
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(sourcesOutput)).rejects.toMatchObject({ code: 'ENOENT' });
        expect(await readlink(output)).toBe('target.json');
    });

    it('rejects a relative symlink chain with a dangling target', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'first.json');
        const second = join(directory, 'second.json');
        const sourcesOutput = join(directory, 'target.json');
        await symlink('second.json', output);
        await symlink('target.json', second);
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        await expect(readFile(sourcesOutput)).rejects.toMatchObject({ code: 'ENOENT' });
        expect(await readlink(output)).toBe('second.json');
        expect(await readlink(second)).toBe('target.json');
    });

    it('fails closed for a symlink cycle without creating the other output', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'cycle-a.json');
        const cycle = join(directory, 'cycle-b.json');
        const sourcesOutput = join(directory, 'distinct.json');
        await symlink('cycle-b.json', output);
        await symlink('cycle-a.json', cycle);
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        await expect(readFile(sourcesOutput)).rejects.toMatchObject({ code: 'ENOENT' });
        expect(await readlink(output)).toBe('cycle-b.json');
        expect(await readlink(cycle)).toBe('cycle-a.json');
    });

    it('rejects an existing final symlink without modifying its target', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'existing-link.json');
        const sourcesOutput = join(directory, 'existing-target.json');
        await writeFile(sourcesOutput, 'original\n');
        await symlink('existing-target.json', output);
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
        expect(await readFile(sourcesOutput, 'utf8')).toBe('original\n');
        expect(await readlink(output)).toBe('existing-target.json');
    });

    it('rejects existing hard links without modifying either directory entry', async () => {
        const [directory, args] = await extractionInputs('');
        const output = join(directory, 'hard-link-a.json');
        const sourcesOutput = join(directory, 'hard-link-b.json');
        await writeFile(output, 'original\n');
        await link(output, sourcesOutput);
        const result = runExtraction(directory, withOutputs(args, output, sourcesOutput));
        const [outputAfter, sourcesAfter] = await Promise.all([
            readFile(output, 'utf8'),
            readFile(sourcesOutput, 'utf8'),
        ]);

        expect({
            status: result.status,
            outputAfter,
            sourcesAfter,
        }).toEqual({
            status: 1,
            outputAfter: 'original\n',
            sourcesAfter: 'original\n',
        });
        expect(result.stderr).toContain('--output and --sources-output must refer to different files');
    });

    it('rejects a modified local pinned source', async () => {
        const [directory, args] = await extractionInputs('');
        await writeFile(join(directory, 'KB.md'), 'changed');
        const result = runExtraction(directory, args);

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('KB: normalized text hash differs from the pin');
    });
});
