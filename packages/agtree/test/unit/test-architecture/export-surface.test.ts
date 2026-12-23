/* eslint-disable max-classes-per-file */
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';

import { ExportSurfaceCheck } from '../../../scripts/ci/check-export-surface';
import { collectRuntimeEntry } from '../../../scripts/ci/runtime-export-surface';

describe('runtime export surface', () => {
    it('collects inherited members, but not the members of native classes', () => {
        /* eslint-disable class-methods-use-this, jsdoc/require-jsdoc */
        class Base extends Error {
            public static create(): void {}

            public describe(): void {}
        }

        class Derived extends Base {}
        /* eslint-enable class-methods-use-this, jsdoc/require-jsdoc */

        expect(collectRuntimeEntry({ Derived, text: 'a', list: [] })).toEqual({
            Derived: {
                kind: 'class',
                static: ['create'],
                instance: ['describe'],
                nativeBase: 'Error',
            },
            list: { kind: 'array' },
            text: { kind: 'string' },
        });
    });
});

describe('export surface check', () => {
    let directory: string;

    /**
     * Writes a fixture package with one entry.
     *
     * @param code Built JavaScript, or undefined when the package is not built.
     * @param types Built type declarations.
     */
    const writePackage = (code: string | undefined, types: string): void => {
        writeFileSync(path.join(directory, 'package.json'), JSON.stringify({
            type: 'module',
            exports: { '.': { import: './dist/index.js', types: './dist/index.d.ts' } },
        }));
        if (code !== undefined) {
            mkdirSync(path.join(directory, 'dist'));
            writeFileSync(path.join(directory, 'dist/index.js'), code);
            writeFileSync(path.join(directory, 'dist/index.d.ts'), types);
        }
    };

    beforeEach(() => {
        directory = mkdtempSync(path.join(tmpdir(), 'agtree-export-surface-'));
    });

    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    it('asks for a build when the built files are missing', async () => {
        writePackage(undefined, '');

        await expect(ExportSurfaceCheck.collect(directory)).rejects.toThrow('Run "pnpm build" first');
    });

    it('collects both sides and reports exports that exist only on one side', async () => {
        writePackage(
            'export const both = 1; export const extra = 2;',
            'export declare const both: number; export declare function missing(): void; export type Shape = {};',
        );
        const surface = await ExportSurfaceCheck.collect(directory);

        expect(surface).toEqual({
            runtime: { '.': { both: { kind: 'number' }, extra: { kind: 'number' } } },
            declared: { '.': { Shape: 'type', both: 'const', missing: 'function' } },
        });
        expect(ExportSurfaceCheck.findMismatches(surface)).toEqual([
            '.: extra has no type declaration',
            '.: missing is declared but does not exist at runtime',
        ]);
    });

    it('lists added, removed and changed exports', () => {
        const before = { runtime: { '.': { a: { kind: 'string' }, b: { kind: 'string' } } }, declared: {} };
        const after = { runtime: { '.': { a: { kind: 'number' }, c: { kind: 'string' } } }, declared: { './new': {} } };

        expect(ExportSurfaceCheck.compare(before, before)).toEqual([]);
        expect(ExportSurfaceCheck.compare(before, after)).toEqual([
            'added: declared ./new',
            'changed: runtime . a {"kind":"string"} -> {"kind":"number"}',
            'removed: runtime . b',
            'added: runtime . c {"kind":"string"}',
        ]);
    });
});
