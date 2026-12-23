import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { DownstreamAdapter, DownstreamCounterResult, DownstreamGraphEvidence } from './downstream';
import { DownstreamStage } from './downstream';
import { DownstreamArtifacts } from './downstream-artifacts';
import { DownstreamCounters } from './downstream-counters';
import { AgTreeResolutionHooks } from './downstream-hook';
import type { DownstreamMemoryAdapter } from './downstream-memory';
import { ImplementationRole } from './method';

/**
 * Built TSUrlFilter converted list interface used by the benchmark.
 */
interface BuiltFilterList {
    /**
     * Returns converted content for the observable sink.
     */
    getContent: () => string;

    /**
     * Returns conversion errors for the observable sink.
     */
    getConversionErrors: () => unknown[];
}

/**
 * Built storage scanner interface.
 */
interface BuiltRuleScanner {
    /**
     * Advances to the next stored rule.
     */
    scan: () => boolean;

    /**
     * Returns the current storage index.
     */
    getRuleParts: () => { index: number } | null;
}

/**
 * Built rule storage interface used for forced materialization.
 */
interface BuiltRuleStorage {
    /**
     * Creates a scanner over network and cosmetic rules.
     */
    createRuleStorageScanner: (types: number) => BuiltRuleScanner;

    /**
     * Materializes one rule by storage index.
     */
    retrieveRule: (index: number) => unknown;

    /**
     * Materialized rules. The property is private in the engine source.
     */
    cache: { clear: () => void };
}

/**
 * Built engine interface used by the benchmark.
 */
interface BuiltEngine {
    /**
     * Rule storage retained by the engine.
     */
    ruleStorage: BuiltRuleStorage;

    /**
     * Results of recent requests. The property is private in the engine source.
     */
    resultCache: { clear: () => void };

    /**
     * Returns the engine rule count.
     */
    getRulesCount: () => number;

    /**
     * Matches one prepared request.
     */
    matchRequest: (request: unknown) => unknown;
}

/**
 * Built TSUrlFilter module namespace.
 */
interface BuiltEngineModule {
    /**
     * Converted list constructor.
     */
    FilterList: new (text: string, id?: number) => BuiltFilterList;

    /**
     * Synchronous engine factory.
     */
    Engine: {
        /**
         * Creates an engine from filter descriptors.
         */
        createSync: (options: {
            /**
             * Input filter descriptors.
             */
            filters: Array<{
                /**
                 * Stable filter identifier.
                 */
                id: number;

                /**
                 * Source text or a pre-converted list.
                 */
                content: string | BuiltFilterList;
            }>;
        }) => BuiltEngine;
    };

    /**
     * Request constructor.
     */
    Request: new (url: string, sourceUrl: string, type: number) => unknown;

    /**
     * Request type constants.
     */
    RequestType: {
        /**
         * JavaScript request type.
         */
        Script: number;
    };

}

/**
 * Harness mirror of the stable TSUrlFilter scanner flags.
 */
enum DownstreamScannerType {
    NetworkRules = 0,
    CosmeticRules = 1 << 1,
}

/**
 * Inputs prepared for one downstream stage and chunk.
 */
interface PreparedDownstreamStage {
    /**
     * Stage to execute.
     */
    stage: DownstreamStage;

    /**
     * Prepared list text.
     */
    text?: string;

    /**
     * Pre-converted list.
     */
    list?: BuiltFilterList;

    /**
     * Prepared fresh engine.
     */
    engine?: BuiltEngine;

    /**
     * Prepared requests.
     */
    requests?: unknown[];
}

/**
 * Built artifacts and module graph identity for one adapter.
 */
export interface DownstreamEngineLoadOptions {
    /**
     * Workspace TSUrlFilter facade for the current head graph.
     */
    headEngineFacadePath: string;

    /**
     * Released TSUrlFilter facade for the base graph.
     */
    baseEngineFacadePath: string;

    /**
     * Actual workspace TSUrlFilter entry path.
     */
    headEngineEntryPath: string;

    /**
     * Actual released TSUrlFilter entry path.
     */
    baseEngineEntryPath: string;

    /**
     * Selected current AGTree root entry path.
     */
    headRootEntryPath: string;

    /**
     * Selected current AGTree parser entry path.
     */
    headParserEntryPath: string;

    /**
     * Selected current AGTree generator entry path.
     */
    headGeneratorEntryPath: string;

    /**
     * Selected current AGTree utils entry path.
     */
    headUtilsEntryPath: string;

    /**
     * Released AGTree root entry path.
     */
    baseRootEntryPath: string;

    /**
     * Released AGTree parser entry path.
     */
    baseParserEntryPath: string;

    /**
     * Released AGTree generator entry path.
     */
    baseGeneratorEntryPath: string;

    /**
     * Released AGTree utils entry path.
     */
    baseUtilsEntryPath: string;

    /**
     * Base or head implementation role.
     */
    role: ImplementationRole;

    /**
     * Independent process index.
     */
    processIndex: number;
}

/**
 * Built TSUrlFilter adapter with redirected AGTree modules.
 */
export class BuiltDownstreamAdapter implements DownstreamAdapter, DownstreamMemoryAdapter {
    /**
     * Lines of the prepared replay engine.
     */
    private replayLines?: readonly string[];

    /**
     * Engine reused by every replay range.
     */
    private replayEngine?: BuiltEngine;

    /**
     * Creates an adapter over one built engine module graph.
     *
     * @param module Built TSUrlFilter namespace.
     * @param counters Process-local parser counters.
     * @param graphEvidence Measured graph hash and redirect hits.
     */
    constructor(
        private readonly module: BuiltEngineModule,
        private readonly counters: DownstreamCounters,
        public readonly graphEvidence: DownstreamGraphEvidence,
    ) {}

    /**
     * Loads a separate engine graph and redirects AGTree for the head graph.
     *
     * @param options Built artifact entries and graph identity.
     *
     * @returns Built downstream adapter.
     */
    public static async load(options: DownstreamEngineLoadOptions): Promise<BuiltDownstreamAdapter> {
        const head = options.role === ImplementationRole.Head;
        const rootPath = head ? options.headRootEntryPath : options.baseRootEntryPath;
        const parserPath = head ? options.headParserEntryPath : options.baseParserEntryPath;
        const [root, parser] = await Promise.all([
            import(pathToFileURL(rootPath).href) as Promise<Record<string, unknown>>,
            import(pathToFileURL(parserPath).href) as Promise<Record<string, unknown>>,
        ]);
        const counters = head
            ? DownstreamCounters.instrumentCurrent(root)
            : DownstreamCounters.instrumentLegacy(root, parser);
        counters.disable();
        const variant = `${options.role}-${options.processIndex}`;
        const engineFacadePath = head ? options.headEngineFacadePath : options.baseEngineFacadePath;
        const engineEntryPath = head ? options.headEngineEntryPath : options.baseEngineEntryPath;
        const entries = {
            '@adguard/agtree': rootPath,
            '@adguard/agtree/parser': parserPath,
            '@adguard/agtree/generator': head ? options.headGeneratorEntryPath : options.baseGeneratorEntryPath,
            '@adguard/agtree/utils': head ? options.headUtilsEntryPath : options.baseUtilsEntryPath,
        };
        const unregister = AgTreeResolutionHooks.register({
            variant,
            engineRootPath: path.dirname(engineEntryPath),
            facadePath: engineFacadePath,
            entries,
        });
        try {
            const engineUrl = `${pathToFileURL(engineFacadePath).href}?variant=${variant}`;
            const module = await import(engineUrl) as BuiltEngineModule;
            const evidence = AgTreeResolutionHooks.assertComplete(variant);
            return new BuiltDownstreamAdapter(module, counters, {
                role: options.role,
                // The files are hashed after the import, so a rebuild since the validation is detected.
                graphSha256: DownstreamArtifacts.graphSha256(engineEntryPath, entries),
                redirects: evidence.hits,
                importers: evidence.importers,
            });
        } finally {
            unregister();
        }
    }

    /**
     * Prepares one stage outside its measured region.
     *
     * @param stage Downstream operation.
     * @param lines Shared source lines.
     * @param from Inclusive line index, or request index for replay.
     * @param to Exclusive line index, or request index for replay.
     *
     * @returns Prepared stage input.
     */
    public prepare(
        stage: DownstreamStage,
        lines: readonly string[],
        from: number,
        to: number,
    ): PreparedDownstreamStage {
        if (stage === DownstreamStage.Replay) {
            // Every request range uses the same engine of the complete list.
            if (this.replayLines !== lines) {
                this.replayEngine = this.createEngine(lines.join('\n'));
                this.materialize(this.replayEngine);
                this.replayLines = lines;
            }
            const requests = Array.from({ length: to - from }, (_, index) => new this.module.Request(
                `https://example.com/resource-${from + index}.js`,
                'https://example.org/',
                this.module.RequestType.Script,
            ));
            return { stage, engine: this.replayEngine, requests };
        }
        this.drop();
        const text = lines.slice(from, to).join('\n');
        if (stage === DownstreamStage.FilterList || stage === DownstreamStage.EngineFromText) {
            return { stage, text };
        }
        if (stage === DownstreamStage.EngineFromList) {
            return { stage, list: this.createList(text) };
        }
        return { stage, engine: this.createEngine(text) };
    }

    /**
     * Runs one prepared stage and returns an observable checksum.
     *
     * @param prepared Prepared stage input.
     *
     * @returns Observable result checksum.
     */
    public run(prepared: unknown): number {
        const input = prepared as PreparedDownstreamStage;
        if (input.stage === DownstreamStage.FilterList) {
            const list = this.createList(input.text as string);
            return list.getContent().length + list.getConversionErrors().length + 1;
        }
        if (input.stage === DownstreamStage.EngineFromText) {
            return this.createEngine(input.text as string).getRulesCount() + 1;
        }
        if (input.stage === DownstreamStage.EngineFromList) {
            return this.createEngineFromList(input.list as BuiltFilterList).getRulesCount() + 1;
        }
        if (input.stage === DownstreamStage.Materialization) {
            const engine = input.engine as BuiltEngine;
            // Without this, a repeated pass would read the rules of the first pass from the cache.
            engine.ruleStorage.cache.clear();
            return this.materialize(engine);
        }
        const { engine, requests } = input as { engine: BuiltEngine; requests: unknown[] };
        // Without this, a repeated pass would measure the cache instead of the matching.
        engine.resultCache.clear();
        let sink = 0;
        for (const request of requests) {
            sink += engine.matchRequest(request) ? 1 : 0;
        }
        return sink + 1;
    }

    /**
     * Creates an engine from text for isolated memory measurement.
     *
     * @param text Prepared list text.
     *
     * @returns Built engine.
     */
    public createEngine(text: string): BuiltEngine {
        return this.module.Engine.createSync({ filters: [{ id: 1, content: text }] });
    }

    /**
     * Materializes every stored rule and returns a non-zero checksum.
     *
     * @param engine Prepared engine.
     *
     * @returns Number of materialized rules plus one.
     */
    // eslint-disable-next-line class-methods-use-this
    public materialize(engine: unknown): number {
        const storage = (engine as BuiltEngine).ruleStorage;
        const scanner = storage.createRuleStorageScanner(
            DownstreamScannerType.NetworkRules | DownstreamScannerType.CosmeticRules,
        );
        let sink = 1;
        while (scanner.scan()) {
            const parts = scanner.getRuleParts();
            if (parts && storage.retrieveRule(parts.index)) {
                sink += 1;
            }
        }
        return sink;
    }

    /**
     * Releases adapter-owned engine references.
     */
    public drop(): void {
        this.replayLines = undefined;
        this.replayEngine = undefined;
    }

    /**
     * Counts parser calls during one engine build from a converted list.
     *
     * @param lines Shared source lines.
     *
     * @returns Engine-build parser counts.
     */
    public measureCounts(lines: readonly string[]): DownstreamCounterResult {
        this.drop();
        return this.counters.runEnabled(() => {
            const list = this.createList(lines.join('\n'));
            this.counters.readAndReset();
            const engine = this.createEngineFromList(list);
            const engineBuild = this.counters.readAndReset();
            if (engine.getRulesCount() < 0) {
                throw new Error('Invalid engine count sink');
            }
            return { engineBuild, matchedTargets: this.counters.matchedTargetCount };
        });
    }

    /**
     * Creates one converted list.
     *
     * @param text Prepared source text.
     *
     * @returns Built converted list.
     */
    private createList(text: string): BuiltFilterList {
        return new this.module.FilterList(text, 1);
    }

    /**
     * Creates an engine from a pre-converted list.
     *
     * @param list Prepared list.
     *
     * @returns Built engine.
     */
    private createEngineFromList(list: BuiltFilterList): BuiltEngine {
        return this.module.Engine.createSync({ filters: [{ id: 1, content: list }] });
    }
}
