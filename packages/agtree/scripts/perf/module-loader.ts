import { build } from 'esbuild';

import type { PerformanceArtifact } from './artifacts';
import type { ImplementationRole } from './method';

/**
 * Loads isolated, self-contained modules from built artifacts.
 */
export class ArtifactModuleLoader {
    /**
     * Pre-bundles one built artifact and imports a unique module graph.
     *
     * @param artifact Built artifact to bundle.
     * @param role Base or head role.
     * @param processIndex Independent process index.
     *
     * @returns Isolated native ESM module namespace.
     */
    public static async load(
        artifact: PerformanceArtifact,
        role: ImplementationRole,
        processIndex: number,
    ): Promise<Record<string, unknown>> {
        const result = await build({
            entryPoints: [artifact.entryPath],
            bundle: true,
            format: 'esm',
            platform: 'node',
            write: false,
            outfile: `agtree-perf-${role}-${processIndex}.js`,
            logLevel: 'silent',
            sourcemap: false,
        });
        const code = result.outputFiles[0].text;
        const source = `${code}\n//# sourceURL=agtree-perf-${role}-${processIndex}.js\n`;
        const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
        return import(url) as Promise<Record<string, unknown>>;
    }
}
