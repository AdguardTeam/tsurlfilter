import { existsSync } from 'node:fs';
import { type ResolveHook } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_DIST_ROOT = fileURLToPath(new URL('../dist', import.meta.url));
const SOURCE_MARKER = '/packages/agtree/src/';

/**
 * Resolves test-only source imports to a built AGTree module tree.
 *
 * @param specifier Module specifier.
 * @param context Parent module context.
 * @param nextResolve Next Node.js resolver.
 *
 * @returns Resolved module URL.
 */
export const resolve: ResolveHook = async (specifier, context, nextResolve) => {
    if (!specifier.startsWith('.') || !context.parentURL) {
        return nextResolve(specifier, context);
    }
    const sourceUrl = new URL(specifier, context.parentURL);
    const markerIndex = sourceUrl.pathname.indexOf(SOURCE_MARKER);
    if (markerIndex === -1) {
        return nextResolve(specifier, context);
    }
    const relative = sourceUrl.pathname.slice(markerIndex + SOURCE_MARKER.length);
    const distRoot = process.env.AGTREE_SAFETY_DIST_ROOT ?? DEFAULT_DIST_ROOT;
    const normalized = relative.replace(/\.(?:[cm]?[jt]s|tsx)$/, '');
    const base = path.join(distRoot, normalized);
    const candidates = [`${base}.js`, path.join(base, 'index.js')];
    const target = candidates.find((candidate) => existsSync(candidate));
    if (!target) {
        throw new Error(`Built safety-net module does not exist: ${base}`);
    }
    return {
        url: pathToFileURL(target).href,
        shortCircuit: true,
    };
};
