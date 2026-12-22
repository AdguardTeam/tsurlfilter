import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import * as ts from 'typescript';
import {
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { collectRuntimeEntry } from '../../scripts/ci/runtime-export-surface';

import snapshot from './export-surface.json';

const packageDirectory = fileURLToPath(new URL('../../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(packageDirectory, 'package.json'), 'utf8')) as {
    /**
     * Package entry conditions.
     */
    exports: Record<string, Record<string, string>>;
};
let runtime: Record<string, unknown> = {};
let declared: Record<string, unknown> = {};

/**
 * Returns whether a declaration snapshot kind has a runtime value.
 *
 * @param kind Declaration kind list.
 *
 * @returns True for value declarations.
 */
function isDeclaredValue(kind: string): boolean {
    return /class|function|const|enum|namespace/.test(kind);
}

beforeAll(async () => {
    const importedEntries = await Promise.all(Object.entries(manifest.exports).map(async ([subpath, conditions]) => {
        const target = join(packageDirectory, conditions.import);
        const moduleNamespace = await import(pathToFileURL(target).href) as Record<string, unknown>;
        return [subpath, collectRuntimeEntry(moduleNamespace)] as const;
    }));
    runtime = Object.fromEntries(importedEntries);

    const entryFiles = Object.fromEntries(Object.entries(manifest.exports).map(([subpath, conditions]) => [
        subpath,
        join(packageDirectory, conditions.types),
    ]));
    const program = ts.createProgram(Object.values(entryFiles), {
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        skipLibCheck: false,
        noEmit: true,
        strict: true,
    });
    const checker = program.getTypeChecker();
    declared = {};
    for (const [subpath, file] of Object.entries(entryFiles)) {
        const sourceFile = program.getSourceFile(file);
        const symbol = sourceFile ? checker.getSymbolAtLocation(sourceFile) : undefined;
        const entry: Record<string, string> = {};
        for (const exported of symbol ? checker.getExportsOfModule(symbol) : []) {
            const target = exported.flags & ts.SymbolFlags.Alias
                ? checker.getAliasedSymbol(exported)
                : exported;
            const kinds: string[] = [];
            if (target.flags & ts.SymbolFlags.Class) { kinds.push('class'); }
            if (target.flags & ts.SymbolFlags.Function) { kinds.push('function'); }
            if (target.flags & ts.SymbolFlags.Variable) { kinds.push('const'); }
            if (target.flags & ts.SymbolFlags.Enum) { kinds.push('enum'); }
            if (target.flags & ts.SymbolFlags.Interface) { kinds.push('interface'); }
            if (target.flags & ts.SymbolFlags.TypeAlias) { kinds.push('type'); }
            if (target.flags & ts.SymbolFlags.Namespace && !(target.flags & ts.SymbolFlags.Enum)) {
                kinds.push('namespace');
            }
            entry[exported.getName()] = kinds.join('+') || `flags${target.flags}`;
        }
        declared[subpath] = Object.fromEntries(Object.keys(entry).sort().map((name) => [name, entry[name]]));
    }
}, 300_000);

describe('declared package surface', () => {
    it('collects inherited members, but not the members of native classes', async () => {
        const converter = await import(pathToFileURL(join(packageDirectory, 'dist/converter/index.js')).href);
        const root = await import(pathToFileURL(join(packageDirectory, 'dist/index.js')).href);
        expect(Object.getOwnPropertyNames(Object.getPrototypeOf(converter.RuleConverter))).toContain('convertToAbp');

        const converterSurface = collectRuntimeEntry(converter) as Record<string, {
            /**
             * Static class members.
             */
            static: string[];
        }>;
        const rootSurface = collectRuntimeEntry(root) as Record<string, {
            /**
             * Static class members.
             */
            static: string[];

            /**
             * Native base class.
             */
            nativeBase?: string;
        }>;

        expect(converterSurface.RuleConverter.static).toContain('convertToAbp');
        expect(rootSurface.AdblockSyntaxError.nativeBase).toBe('SyntaxError');
        expect(rootSurface.AdblockSyntaxError.static).not.toContain('captureStackTrace');
    });

    it('matches the runtime export snapshot for every entry', () => {
        expect(runtime).toEqual(snapshot.runtime);
    });

    it('matches the TypeScript declaration snapshot for every entry', () => {
        expect(declared).toEqual(snapshot.declared);
    });

    it('declares every runtime value and emits every declared value', () => {
        const differences: string[] = [];
        for (const subpath of Object.keys(manifest.exports)) {
            const runtimeNames = Object.keys(runtime[subpath] as Record<string, unknown>);
            const declaredEntry = declared[subpath] as Record<string, string>;
            const declaredValues = Object.keys(declaredEntry).filter((exportName) => (
                isDeclaredValue(declaredEntry[exportName])
            ));
            for (const exportName of runtimeNames.filter((candidate) => !declaredValues.includes(candidate))) {
                differences.push(`${subpath}: runtime-only ${exportName}`);
            }
            for (const exportName of declaredValues.filter((candidate) => !runtimeNames.includes(candidate))) {
                differences.push(`${subpath}: declared-only ${exportName}`);
            }
        }

        expect(differences).toEqual([]);
    });
});
