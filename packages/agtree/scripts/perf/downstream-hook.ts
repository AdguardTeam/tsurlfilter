import { realpathSync } from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Node resolution context used by the synchronous hook.
 */
interface ModuleResolutionContext {
    /**
     * Importing module URL.
     */
    parentURL?: string;
}

/**
 * Node resolution result.
 */
interface ModuleResolutionResult {
    /**
     * Resolved module URL.
     */
    url: string;

    /**
     * Whether Node should skip remaining resolution.
     */
    shortCircuit?: boolean;
}

/**
 * Next synchronous resolver supplied by Node.
 */
type NextResolve = (
    specifier: string,
    context: ModuleResolutionContext,
) => ModuleResolutionResult;

/**
 * Runtime shape added after the installed Node type declarations.
 */
interface ModuleWithResolutionHooks {
    /**
     * Registers synchronous module resolution hooks.
     */
    registerHooks: (options: {
        /**
         * Synchronous resolve hook.
         */
        resolve: (
            specifier: string,
            context: ModuleResolutionContext,
            nextResolve: NextResolve,
        ) => ModuleResolutionResult;
    }) => {
        /**
         * Removes the registered hooks.
         */
        deregister: () => void;
    };
}

const { registerHooks } = module as unknown as ModuleWithResolutionHooks;

/**
 * Selected built AGTree entry points and engine graph variant.
 */
export interface AgTreeResolutionHookOptions {
    /**
     * Query value that identifies the redirected engine module graph.
     */
    variant: string;

    /**
     * Absolute built entry paths keyed by bare AGTree specifier.
     */
    entries: Record<string, string>;

    /**
     * Actual engine directory whose chunks belong to this graph.
     */
    engineRootPath?: string;

    /**
     * Harness facade imported with the graph variant query.
     */
    facadePath?: string;
}

/**
 * Resolved AGTree imports observed in one engine graph.
 */
export interface AgTreeResolutionEvidence {
    /**
     * Engine graph variant.
     */
    variant: string;

    /**
     * Resolved target URL for every engine-requested specifier.
     */
    hits: Record<string, string>;

    /**
     * Actual engine importer for every resolved specifier.
     */
    importers: Record<string, string>;
}

/**
 * One resolved AGTree import and its importer.
 */
interface AgTreeResolutionHit {
    /**
     * Redirect target URL.
     */
    url: string;

    /**
     * Module that requested the AGTree specifier.
     */
    importer: string;
}

/**
 * Synchronous module hooks for a downstream engine and selected AGTree build.
 */
export class AgTreeResolutionHooks {
    /**
     * Required root and parser specifiers used by TSUrlFilter 7.
     */
    private static readonly specifiers = [
        '@adguard/agtree',
        '@adguard/agtree/parser',
        '@adguard/agtree/generator',
        '@adguard/agtree/utils',
    ];

    /**
     * Redirect hits retained until each imported graph is checked.
     */
    private static readonly hits = new Map<string, Map<string, AgTreeResolutionHit>>();

    /**
     * Registration identity used to validate actual engine importers.
     */
    private static readonly registrations = new Map<string, AgTreeResolutionHookOptions>();

    /**
     * Registers synchronous redirection for one engine module graph.
     *
     * @param options Selected artifact entries and graph variant.
     *
     * @returns Hook disposal function.
     */
    public static register(options: AgTreeResolutionHookOptions): () => void {
        for (const specifier of AgTreeResolutionHooks.specifiers) {
            const entry = options.entries[specifier];
            if (!entry || !path.isAbsolute(entry)) {
                throw new Error('All AGTree root, parser, generator, and utils entries must be absolute paths');
            }
        }
        const hits = new Map<string, AgTreeResolutionHit>();
        AgTreeResolutionHooks.hits.set(options.variant, hits);
        AgTreeResolutionHooks.registrations.set(options.variant, options);
        const hooks = registerHooks({
            resolve(specifier, context, nextResolve) {
                const entry = options.entries[specifier];
                if (entry && AgTreeResolutionHooks.matchesGraph(context.parentURL, options)) {
                    const url = pathToFileURL(entry).href;
                    hits.set(specifier, { url, importer: context.parentURL ?? '' });
                    return { url, shortCircuit: true };
                }
                return nextResolve(specifier, context);
            },
        });
        return () => hooks.deregister();
    }

    /**
     * Requires one observed redirect for every AGTree entry point.
     *
     * @param variant Engine graph variant.
     *
     * @returns Resolved redirect evidence.
     */
    public static assertComplete(variant: string): AgTreeResolutionEvidence {
        const hits = AgTreeResolutionHooks.hits.get(variant) ?? new Map<string, AgTreeResolutionHit>();
        const options = AgTreeResolutionHooks.registrations.get(variant);
        const engineHits = new Map<string, AgTreeResolutionHit>();
        for (const [specifier, hit] of hits) {
            if (options && AgTreeResolutionHooks.isEngineImporter(hit.importer, options)) {
                engineHits.set(specifier, hit);
            }
        }
        const required = AgTreeResolutionHooks.specifiers.filter((specifier) => (
            specifier !== '@adguard/agtree/parser'
        ));
        const missing = required.filter((specifier) => !engineHits.has(specifier));
        if (missing.length > 0) {
            throw new Error(`Engine graph ${variant} missed AGTree engine redirects: ${missing.join(', ')}`);
        }
        return {
            variant,
            hits: Object.fromEntries([...engineHits].map(([specifier, hit]) => [specifier, hit.url])),
            importers: Object.fromEntries([...engineHits].map(([specifier, hit]) => [specifier, hit.importer])),
        };
    }

    /**
     * Checks whether an AGTree import came from the actual engine graph.
     *
     * @param importer Importer URL recorded by Node.
     * @param options Selected engine and facade paths.
     *
     * @returns True only for engine files other than the harness facade.
     */
    private static isEngineImporter(importer: string, options: AgTreeResolutionHookOptions): boolean {
        if (!options.engineRootPath || !importer) {
            return false;
        }
        try {
            const importerPath = realpathSync(fileURLToPath(new URL(importer)));
            if (options.facadePath && importerPath === realpathSync(options.facadePath)) {
                return false;
            }
            return AgTreeResolutionHooks.isInside(
                realpathSync(options.engineRootPath),
                importerPath,
            );
        } catch {
            return false;
        }
    }

    /**
     * Checks whether a canonical path is inside a canonical directory.
     *
     * @param root Engine directory.
     * @param candidate Candidate module path.
     *
     * @returns True for the root file or a descendant.
     */
    private static isInside(root: string, candidate: string): boolean {
        const relative = path.relative(root, candidate);
        return relative === '' || (relative !== '..'
            && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
    }

    /**
     * Checks the engine graph identity without interpreting unrelated URLs.
     *
     * @param parentURL Importer URL supplied by Node.
     * @param options Selected graph identity and redirect entries.
     *
     * @returns Whether the importer belongs to the selected graph.
     */
    private static matchesGraph(parentURL: string | undefined, options: AgTreeResolutionHookOptions): boolean {
        if (!parentURL) {
            return false;
        }
        try {
            const url = new URL(parentURL);
            if (url.searchParams.get('variant') === options.variant) {
                if (!options.facadePath || url.protocol !== 'file:') {
                    return true;
                }
                return realpathSync(fileURLToPath(url)) === realpathSync(options.facadePath);
            }
            if (!options.engineRootPath || url.protocol !== 'file:') {
                return false;
            }
            return AgTreeResolutionHooks.isInside(
                realpathSync(options.engineRootPath),
                realpathSync(fileURLToPath(url)),
            );
        } catch {
            return false;
        }
    }
}
