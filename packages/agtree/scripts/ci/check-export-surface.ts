import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import ts from 'typescript';

import { collectRuntimeEntry, type RuntimeExportSurface } from './runtime-export-surface';

/**
 * Declaration kinds in the order in which the snapshot joins them.
 */
const DECLARATION_KINDS: readonly (readonly [ts.SymbolFlags, string])[] = [
    [ts.SymbolFlags.Class, 'class'],
    [ts.SymbolFlags.Function, 'function'],
    [ts.SymbolFlags.Variable, 'const'],
    [ts.SymbolFlags.Enum, 'enum'],
    [ts.SymbolFlags.Interface, 'interface'],
    [ts.SymbolFlags.TypeAlias, 'type'],
];

/**
 * Exports of the built package, keyed by package subpath.
 */
export interface ExportSurface {
    /**
     * Values that exist at runtime.
     */
    runtime: Record<string, Record<string, RuntimeExportSurface>>;

    /**
     * Kinds of the exports in the type declarations.
     */
    declared: Record<string, Record<string, string>>;
}

/**
 * Compares the exports of the built package with the committed snapshot, or
 * updates the snapshot.
 */
export class ExportSurfaceCheck {
    /**
     * Collects the exports of every package entry.
     *
     * @param packageDirectory Package directory with a finished build.
     *
     * @returns Runtime and declared exports.
     *
     * @throws When a built entry is missing.
     */
    public static async collect(packageDirectory: string): Promise<ExportSurface> {
        const manifest = JSON.parse(readFileSync(path.join(packageDirectory, 'package.json'), 'utf8')) as {
            exports: Record<string, { import: string; types: string }>;
        };
        const entries = Object.entries(manifest.exports).map(([subpath, conditions]) => ({
            subpath,
            code: path.join(packageDirectory, conditions.import),
            types: path.join(packageDirectory, conditions.types),
        }));
        const missing = entries.flatMap(({ code, types }) => [code, types]).find((file) => !existsSync(file));
        if (missing) {
            throw new Error(`Built file is missing: ${missing}. Run "pnpm build" first.`);
        }

        const runtime = await Promise.all(entries.map(async ({ subpath, code }) => (
            [subpath, collectRuntimeEntry(await import(pathToFileURL(code).href))] as const
        )));
        const program = ts.createProgram(entries.map(({ types }) => types), {
            module: ts.ModuleKind.NodeNext,
            moduleResolution: ts.ModuleResolutionKind.NodeNext,
            skipLibCheck: false,
            noEmit: true,
            strict: true,
        });

        return {
            runtime: Object.fromEntries(runtime),
            declared: Object.fromEntries(entries.map(({ subpath, types }) => (
                [subpath, ExportSurfaceCheck.collectDeclared(program, types)]
            ))),
        };
    }

    /**
     * Collects the declaration kinds of one entry.
     *
     * @param program Program that contains the entry.
     * @param file Entry declaration file.
     *
     * @returns Kinds keyed by export name.
     */
    private static collectDeclared(program: ts.Program, file: string): Record<string, string> {
        const checker = program.getTypeChecker();
        const sourceFile = program.getSourceFile(file);
        const symbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
        const kinds = (symbol ? checker.getExportsOfModule(symbol) : []).map((exported) => {
            const { flags } = exported.flags & ts.SymbolFlags.Alias
                ? checker.getAliasedSymbol(exported)
                : exported;
            const names = DECLARATION_KINDS.filter(([flag]) => flags & flag).map(([, name]) => name);
            if (flags & ts.SymbolFlags.Namespace && !(flags & ts.SymbolFlags.Enum)) {
                names.push('namespace');
            }
            return [exported.getName(), names.join('+') || `flags${flags}`] as const;
        });
        return Object.fromEntries(kinds.sort(([left], [right]) => {
            if (left === right) {
                return 0;
            }
            return left < right ? -1 : 1;
        }));
    }

    /**
     * Finds exports that exist only at runtime or only in the declarations.
     *
     * @param surface Exports of the built package.
     *
     * @returns One line for each difference.
     */
    public static findMismatches(surface: ExportSurface): string[] {
        return Object.keys(surface.runtime).flatMap((subpath) => {
            const runtimeNames = Object.keys(surface.runtime[subpath]);
            const declaredValues = Object.entries(surface.declared[subpath] ?? {})
                .filter(([, kind]) => /class|function|const|enum|namespace/.test(kind))
                .map(([name]) => name);
            return [
                ...runtimeNames
                    .filter((name) => !declaredValues.includes(name))
                    .map((name) => `${subpath}: ${name} has no type declaration`),
                ...declaredValues
                    .filter((name) => !runtimeNames.includes(name))
                    .map((name) => `${subpath}: ${name} is declared but does not exist at runtime`),
            ];
        });
    }

    /**
     * Compares two export surfaces.
     *
     * @param expected Committed snapshot.
     * @param actual Exports of the built package.
     *
     * @returns One line for each added, removed or changed export.
     */
    public static compare(expected: ExportSurface, actual: ExportSurface): string[] {
        const flatten = (surface: ExportSurface): Map<string, string> => new Map(
            Object.entries(surface).flatMap(([part, entries]) => (
                Object.entries(entries as Record<string, Record<string, unknown>>).flatMap(([subpath, names]) => (
                    [
                        // An entry without exports must also be compared
                        [`${part} ${subpath}`, ''] as const,
                        ...Object.entries(names).map(([name, value]) => (
                            [`${part} ${subpath} ${name}`, JSON.stringify(value)] as const
                        )),
                    ]
                ))
            )),
        );
        const before = flatten(expected);
        const after = flatten(actual);
        return [...new Set([...before.keys(), ...after.keys()])].sort().flatMap((key) => {
            if (!after.has(key)) {
                return [`removed: ${key}`];
            }
            if (!before.has(key)) {
                return [`added: ${key} ${after.get(key)}`.trimEnd()];
            }
            return before.get(key) === after.get(key)
                ? []
                : [`changed: ${key} ${before.get(key)} -> ${after.get(key)}`];
        });
    }

    /**
     * Checks the snapshot, or writes it with `--update`.
     */
    public static async main(): Promise<void> {
        const packageDirectory = fileURLToPath(new URL('../../', import.meta.url));
        const snapshotFile = path.join(packageDirectory, 'test/api/export-surface.json');
        const actual = await ExportSurfaceCheck.collect(packageDirectory);
        const problems = ExportSurfaceCheck.findMismatches(actual);
        if (process.argv.includes('--update')) {
            writeFileSync(snapshotFile, `${JSON.stringify(actual, null, 4)}\n`);
        } else {
            const expected = JSON.parse(readFileSync(snapshotFile, 'utf8')) as ExportSurface;
            const differences = ExportSurfaceCheck.compare(expected, actual);
            problems.push(...differences);
            if (differences.length > 0) {
                console.error('The exports differ from the snapshot. If this is intended, run "pnpm test:api:update".');
            }
        }
        if (problems.length > 0) {
            console.error(problems.join('\n'));
            process.exitCode = 1;
            return;
        }
        console.log(`Checked the exports of ${Object.keys(actual.runtime).length} package entries`);
    }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    ExportSurfaceCheck.main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}
