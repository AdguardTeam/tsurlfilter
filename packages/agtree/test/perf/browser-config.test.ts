import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { assertBuiltEntry } from '../../vitest.bench.config';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('benchmark configuration', () => {
    it('stops with a build instruction when the package is not built', () => {
        const missingEntry = path.join(path.dirname(fileURLToPath(import.meta.url)), 'missing-dist', 'index.js');

        expect(() => assertBuiltEntry(missingEntry)).toThrow(/Missing built package entry.*Build the package first/);
        expect(() => assertBuiltEntry(fileURLToPath(import.meta.url))).not.toThrow();
    });

    it('stops a browser run without cross-origin isolation', async () => {
        vi.stubGlobal('crossOriginIsolated', false);
        await expect(import('./browser-setup')).rejects.toThrow(/expected false to be true/);

        vi.resetModules();
        vi.stubGlobal('crossOriginIsolated', true);
        await expect(import('./browser-setup')).resolves.toBeDefined();
    });
});
