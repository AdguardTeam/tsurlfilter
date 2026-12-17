import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { withTemporaryVersion } from '../../../scripts/run-smoke';

describe('smoke runner', () => {
    it('injects and restores a missing package version', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture"\n}\n';
        writeFileSync(manifest, original);
        try {
            await withTemporaryVersion(directory, () => {
                expect(JSON.parse(readFileSync(manifest, 'utf8')).version).toBe('0.0.0');
            });
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('restores the manifest after an async failure', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture"\n}\n';
        writeFileSync(manifest, original);
        try {
            await expect(withTemporaryVersion(directory, async () => {
                await Promise.resolve();
                throw new Error('synthetic smoke failure');
            })).rejects.toThrow('synthetic smoke failure');
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('preserves an existing package version', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-'));
        const manifest = path.join(directory, 'package.json');
        const original = '{\n    "name": "fixture",\n    "version": "1.2.3"\n}\n';
        writeFileSync(manifest, original);
        try {
            await withTemporaryVersion(directory, () => {
                expect(readFileSync(manifest, 'utf8')).toBe(original);
            });
            expect(readFileSync(manifest, 'utf8')).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('injects and restores versions for workspace dependencies', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-smoke-workspace-'));
        const agtree = path.join(root, 'packages/agtree');
        const dependency = path.join(root, 'packages/dependency');
        const scripts = path.join(root, 'scripts');
        mkdirSync(agtree, { recursive: true });
        mkdirSync(dependency, { recursive: true });
        mkdirSync(scripts, { recursive: true });
        const agtreeManifest = path.join(agtree, 'package.json');
        const dependencyManifest = path.join(dependency, 'package.json');
        writeFileSync(agtreeManifest, '{"name":"@adguard/agtree"}\n');
        writeFileSync(dependencyManifest, '{"name":"dependency"}\n');
        writeFileSync(path.join(agtree, 'CHANGELOG.md'), '## [1.0.0]\n');
        writeFileSync(path.join(dependency, 'CHANGELOG.md'), '## [1.0.0]\n');
        writeFileSync(path.join(scripts, 'inject-package-versions.mjs'), `
            import fs from 'node:fs';
            for (const name of ['agtree', 'dependency']) {
                const file = new URL('../packages/' + name + '/package.json', import.meta.url);
                fs.writeFileSync(file, JSON.stringify({ name, version: '0.0.0' }));
            }
        `);
        try {
            await withTemporaryVersion(agtree, () => {
                expect(JSON.parse(readFileSync(agtreeManifest, 'utf8')).version).toBe('0.0.0');
                expect(JSON.parse(readFileSync(dependencyManifest, 'utf8')).version).toBe('0.0.0');
            });
            expect(readFileSync(agtreeManifest, 'utf8')).toBe('{"name":"@adguard/agtree"}\n');
            expect(readFileSync(dependencyManifest, 'utf8')).toBe('{"name":"dependency"}\n');
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
