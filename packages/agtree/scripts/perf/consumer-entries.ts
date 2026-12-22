import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { type ConsumerApi, ConsumerEntry } from './consumer-api';

/**
 * Resolves and loads the public package entries of a built artifact in Node.
 */
export class ConsumerEntries {
    /**
     * Resolves the entries published by the export map nearest to an artifact.
     *
     * Targets are resolved inside the artifact directory, so a revision build
     * without its own manifest uses the workspace export map and its own files.
     *
     * @param entryPath Built root entry point.
     *
     * @returns Existing entry files keyed by public entry.
     */
    public static resolve(entryPath: string): Partial<Record<ConsumerEntry, string>> {
        const entries: Partial<Record<ConsumerEntry, string>> = { [ConsumerEntry.Root]: entryPath };
        const exportMap = ConsumerEntries.readExportMap(path.dirname(entryPath));
        for (const entry of Object.values(ConsumerEntry)) {
            const target = ConsumerEntries.exportTarget(exportMap[entry]);
            if (entry !== ConsumerEntry.Root && target?.startsWith('./dist/')) {
                const file = path.join(path.dirname(entryPath), target.slice('./dist/'.length));
                if (existsSync(file)) {
                    entries[entry] = file;
                }
            }
        }
        return entries;
    }

    /**
     * Imports every published entry natively, so entries share module identity.
     *
     * @param entryPath Built root entry point.
     *
     * @returns Loaded public namespaces.
     */
    public static async load(entryPath: string): Promise<ConsumerApi> {
        const loaded = await Promise.all(Object.entries(ConsumerEntries.resolve(entryPath)).map(
            async ([entry, file]) => [entry, await import(pathToFileURL(file).href)] as const,
        ));
        return Object.fromEntries(loaded) as ConsumerApi;
    }

    /**
     * Reads the export map of the nearest package manifest.
     *
     * @param start Directory of the built entry.
     *
     * @returns Export map, or an empty map without a manifest.
     */
    private static readExportMap(start: string): Record<string, unknown> {
        let directory = start;
        while (true) {
            const manifest = path.join(directory, 'package.json');
            if (existsSync(manifest)) {
                const { exports } = JSON.parse(readFileSync(manifest, 'utf8')) as { exports?: unknown };
                return exports !== null && typeof exports === 'object' ? exports as Record<string, unknown> : {};
            }
            const parent = path.dirname(directory);
            if (parent === directory) {
                return {};
            }
            directory = parent;
        }
    }

    /**
     * Selects the JavaScript target of one export-map entry.
     *
     * @param value Export-map value.
     *
     * @returns Relative target, or undefined for an unpublished entry.
     */
    private static exportTarget(value: unknown): string | undefined {
        if (typeof value === 'string') {
            return value;
        }
        if (value === null || typeof value !== 'object') {
            return undefined;
        }
        const conditions = value as Record<string, unknown>;
        const target = conditions.import ?? conditions.default;
        return typeof target === 'string' ? target : undefined;
    }
}
