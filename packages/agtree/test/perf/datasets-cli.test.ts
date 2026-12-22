import {
    mkdtemp,
    readdir,
    readFile,
    rm,
    stat,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { DatasetsCli } from '../../scripts/perf/datasets-cli';

const temporaryDirectories: string[] = [];

/**
 * Creates a tracked temporary directory.
 *
 * @returns Absolute temporary directory path.
 */
async function temporaryDirectory(): Promise<string> {
    const directory = await mkdtemp(path.join(tmpdir(), 'agtree-datasets-cli-'));
    temporaryDirectories.push(directory);
    return directory;
}

afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(temporaryDirectories.splice(0).map((directory) => (
        rm(directory, { recursive: true, force: true })
    )));
});

describe('dataset command', () => {
    it('rejects invalid arguments without acquisition', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch');
        vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

        expect(await DatasetsCli.main(['--unknown'], {})).toBe(1);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('returns unavailable for a cold cache without network access', async () => {
        const cacheRoot = await temporaryDirectory();
        const fetch = vi.spyOn(globalThis, 'fetch');
        let output = '';
        vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
            output += String(chunk);
            return true;
        });

        expect(await DatasetsCli.main(['--cache-root', cacheRoot], {})).toBe(2);
        expect(fetch).not.toHaveBeenCalled();
        expect(output).toContain('corpus:acquire');
        expect(output).toContain('test/benchmarks/corpus.lock.json');
        expect(output).toContain('test/differential/ubo-differential.lock.json');
    });

    it('writes the manifest through a temporary file and atomic rename', async () => {
        const directory = await temporaryDirectory();
        const manifestPath = path.join(directory, 'nested', 'datasets.manifest.json');
        const content = '{"schema":"test"}\n';

        await DatasetsCli.writeManifest(manifestPath, content);

        expect(await readFile(manifestPath, 'utf8')).toBe(content);
        await expect(stat(`${manifestPath}.partial`)).rejects.toMatchObject({ code: 'ENOENT' });
        expect(await readdir(path.dirname(manifestPath))).toEqual(['datasets.manifest.json']);
    });
});
