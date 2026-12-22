/* eslint-disable no-await-in-loop -- Cache files are compared sequentially for a stable first failure. */

import {
    readFile,
    rename,
    rm,
    symlink,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import {
    GeneratedCorpusCache,
    type GeneratedCorpusCacheResult,
    GeneratedCorpusCacheState,
    type GeneratedCorpusManifest,
} from '../../scripts/shared/generator-cache';
import { GeneratorSuite, SeededGenerators } from '../../scripts/shared/generators';

const SOURCES = [{ id: 'AG-63808', revision: 'seeded-generators/1' }];
const temporaryDirectories: string[] = [];

const cacheRoot = async (name: string): Promise<string> => {
    const directory = path.join(tmpdir(), `agtree-${name}-${process.pid}-${temporaryDirectories.length}`);
    temporaryDirectories.push(directory);
    await rm(directory, { recursive: true, force: true });
    return directory;
};

const optionsFor = (root: string, seed: string, suite = GeneratorSuite.Small) => ({
    cacheRoot: root,
    seed,
    sources: SOURCES,
    catalog: [...SeededGenerators.catalog({ seed, suite })],
});

const writeGenerated = (options: ReturnType<typeof optionsFor>): Promise<GeneratedCorpusCacheResult> => (
    GeneratedCorpusCache.write({
        ...options,
        documents: SeededGenerators.generate({ seed: options.seed, suite: GeneratorSuite.Small }),
    })
);

const unreadableDocuments = {
    [Symbol.iterator](): Iterator<never> {
        throw new Error('A warm cache must not generate documents');
    },
};

const refuseWarmReuse = async (
    options: ReturnType<typeof optionsFor>,
    expectedError: RegExp,
): Promise<void> => {
    await expect(GeneratedCorpusCache.write({
        ...options,
        documents: unreadableDocuments,
    })).rejects.toThrow(expectedError);
};

const updateManifest = async (
    result: GeneratedCorpusCacheResult,
    update: (manifest: GeneratedCorpusManifest) => void,
): Promise<void> => {
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf8')) as GeneratedCorpusManifest;
    update(manifest);
    await writeFile(result.manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
};

afterEach(async () => {
    const removals = temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }));
    await Promise.all(removals);
});

describe('generated corpus cache', () => {
    it('writes byte-identical small outputs and shared corpus metadata', async () => {
        const firstRoot = await cacheRoot('generated-first');
        const secondRoot = await cacheRoot('generated-second');
        const firstOptions = optionsFor(firstRoot, 'cache-repeatable');
        const secondOptions = optionsFor(secondRoot, 'cache-repeatable');
        const first = await writeGenerated(firstOptions);
        const second = await writeGenerated(secondOptions);

        expect(second.manifest).toEqual(first.manifest);
        expect(first.state).toBe(GeneratedCorpusCacheState.Cold);
        expect(first.manifest.files.length).toBeGreaterThan(0);
        for (const file of first.manifest.files) {
            const firstBytes = await readFile(path.join(first.cacheDirectory, file.path));
            const secondBytes = await readFile(path.join(second.cacheDirectory, file.path));
            expect(secondBytes.equals(firstBytes)).toBe(true);
            expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
            expect(file.bytes).toBe(firstBytes.length);
            expect(file.lines).toBeGreaterThan(0);
            expect(file.provenance.seed).toBe(firstOptions.seed);
        }
    });

    it('reuses a verified warm cache without iterating the source again', async () => {
        const options = optionsFor(await cacheRoot('generated-warm'), 'warm');
        await writeGenerated(options);

        const warm = await GeneratedCorpusCache.write({
            ...options,
            documents: unreadableDocuments,
        });

        expect(warm.state).toBe(GeneratedCorpusCacheState.Warm);
        expect(await GeneratedCorpusCache.verify(options)).toEqual(warm.manifest);
    });

    it('refuses changed cached bytes during offline verification', async () => {
        const options = optionsFor(await cacheRoot('generated-tampered'), 'tampered');
        const written = await writeGenerated(options);
        const firstFile = written.manifest.files[0];

        await writeFile(path.join(written.cacheDirectory, firstFile.path), 'changed\n');

        await expect(GeneratedCorpusCache.verify(options)).rejects.toThrow(/sha256|tampered/i);
    });

    it('refuses a truncated manifest before warm reuse', async () => {
        const options = optionsFor(await cacheRoot('generated-truncated'), 'truncated');
        const written = await writeGenerated(options);
        await updateManifest(written, (manifest) => {
            Reflect.set(manifest, 'files', manifest.files.slice(0, 1));
        });

        await refuseWarmReuse(options, /catalog|manifest|files/i);
    });

    it.each(['name', 'provenance'])('refuses a manifest entry with deleted %s metadata', async (property) => {
        const options = optionsFor(await cacheRoot(`generated-deleted-${property}`), 'deleted-metadata');
        const written = await writeGenerated(options);
        await updateManifest(written, (manifest) => {
            Reflect.deleteProperty(manifest.files[0], property);
        });

        await refuseWarmReuse(options, /manifest|metadata|required/i);
    });

    it('refuses a manifest entry whose name differs from its path', async () => {
        const options = optionsFor(await cacheRoot('generated-name-path'), 'name-path');
        const written = await writeGenerated(options);
        await updateManifest(written, (manifest) => {
            Reflect.set(manifest.files[0], 'name', 'synthetic/other.txt');
        });

        await refuseWarmReuse(options, /name.*path|manifest/i);
    });

    it('refuses duplicate manifest paths', async () => {
        const options = optionsFor(await cacheRoot('generated-duplicates'), 'duplicates');
        const written = await writeGenerated(options);
        await updateManifest(written, (manifest) => {
            const [firstFile] = manifest.files;
            Reflect.set(manifest.files, 1, firstFile);
        });

        await refuseWarmReuse(options, /duplicate|catalog|manifest/i);
    });

    it('refuses an unexpected catalog path with valid cached bytes', async () => {
        const options = optionsFor(await cacheRoot('generated-unexpected'), 'unexpected');
        const written = await writeGenerated(options);
        const firstFile = written.manifest.files[0];
        const body = await readFile(path.join(written.cacheDirectory, firstFile.path));
        await updateManifest(written, (manifest) => {
            manifest.files.push({
                ...firstFile,
                name: 'synthetic/unexpected.txt',
                path: 'synthetic/unexpected.txt',
                provenance: { ...firstFile.provenance },
            });
        });
        await writeFile(path.join(written.cacheDirectory, 'synthetic/unexpected.txt'), body);

        await refuseWarmReuse(options, /catalog|unexpected|manifest/i);
    });

    it.each(['seed', 'source'])('refuses unexpected provenance %s', async (property) => {
        const options = optionsFor(await cacheRoot(`generated-provenance-${property}`), 'provenance');
        const written = await writeGenerated(options);
        await updateManifest(written, (manifest) => {
            Reflect.set(manifest.files[0].provenance, property, 'unexpected');
        });

        await refuseWarmReuse(options, /catalog|provenance|manifest/i);
    });

    it('refuses a corpus leaf symlink even when external bytes match', async () => {
        const options = optionsFor(await cacheRoot('generated-leaf-link'), 'leaf-link');
        const written = await writeGenerated(options);
        const firstFile = written.manifest.files[0];
        const cachedPath = path.join(written.cacheDirectory, firstFile.path);
        const externalPath = path.join(options.cacheRoot, 'external.txt');
        await rename(cachedPath, externalPath);
        await symlink(externalPath, cachedPath);

        await refuseWarmReuse(options, /symlink|regular file/i);
    });

    it('refuses a corpus parent symlink even when external bytes match', async () => {
        const options = optionsFor(await cacheRoot('generated-parent-link'), 'parent-link');
        const written = await writeGenerated(options);
        const cachedParent = path.join(written.cacheDirectory, 'synthetic');
        const externalParent = path.join(options.cacheRoot, 'external-synthetic');
        await rename(cachedParent, externalParent);
        await symlink(externalParent, cachedParent);

        await refuseWarmReuse(options, /symlink|director/i);
    });

    it('refuses a manifest symlink even when external bytes match', async () => {
        const options = optionsFor(await cacheRoot('generated-manifest-link'), 'manifest-link');
        const written = await writeGenerated(options);
        const externalManifest = path.join(options.cacheRoot, 'external-manifest.json');
        await rename(written.manifestPath, externalManifest);
        await symlink(externalManifest, written.manifestPath);

        await refuseWarmReuse(options, /symlink|regular file/i);
    });
});
