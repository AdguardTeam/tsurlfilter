import type { DownstreamParserCounts } from './downstream';

/**
 * Counter kind patched into one built parser method.
 */
enum CounterKind {
    Structural = 'structural',
    Ast = 'ast',
    StructuralAndAst = 'structural-and-ast',
}

/**
 * Process-local parser instrumentation for built artifacts.
 */
export class DownstreamCounters {
    /**
     * Structural calls observed since the last reset.
     */
    private structuralParses = 0;

    /**
     * AST calls observed since the last reset.
     */
    private astBuilds = 0;

    /**
     * Whether structural parsing is absent from the instrumented API.
     */
    private legacy = false;

    /**
     * Depth of an outer parse that already includes both counter kinds.
     */
    private compositeDepth = 0;

    /**
     * Depth of nested AST calls. A legacy rule parser calls other parsers, and only the outermost call counts.
     */
    private astDepth = 0;

    /**
     * Number of parser methods replaced by this instrumentation.
     */
    private matchedTargets = 0;

    /**
     * Whether wrappers update counters instead of only forwarding calls.
     */
    private enabled = true;

    /**
     * Creates a counter without patching a module.
     */
    private constructor() {
        this.legacy = false;
    }

    /**
     * Number of parser methods replaced by this instrumentation.
     *
     * @returns Matched method count.
     */
    public get matchedTargetCount(): number {
        return this.matchedTargets;
    }

    /**
     * Disables counter updates while retaining parser behavior.
     */
    public disable(): void {
        this.enabled = false;
    }

    /**
     * Enables counters only around one explicit measurement callback.
     *
     * @param callback Count-phase operation.
     *
     * @returns Callback result.
     */
    public runEnabled<T>(callback: () => T): T {
        const previous = this.enabled;
        this.enabled = true;
        try {
            return callback();
        } finally {
            this.enabled = previous;
        }
    }

    /**
     * Instruments current pipeline methods on their built prototypes.
     *
     * @param root Current built root module.
     *
     * @returns Counter bound to the built module graph.
     */
    public static instrumentCurrent(root: Record<string, unknown>): DownstreamCounters {
        const counters = new DownstreamCounters();
        counters.patchPipeline(root.RuleParserPipeline, true);
        counters.patchPipeline(root.FilterListPipeline, false);
        if (counters.matchedTargets === 0) {
            throw new Error('Current parser instrumentation matched zero targets');
        }
        return counters;
    }

    /**
     * Instruments legacy static parser methods once per shared class.
     *
     * @param root Released built root module.
     * @param parser Released built parser module.
     *
     * @returns Counter bound to the released module graph.
     */
    public static instrumentLegacy(
        root: Record<string, unknown>,
        parser: Record<string, unknown>,
    ): DownstreamCounters {
        const counters = new DownstreamCounters();
        counters.legacy = true;
        const exports = { ...root, ...parser };
        for (const name of ['NetworkRuleParser', 'CosmeticRuleParser']) {
            const target: unknown = exports[name];
            if (typeof target !== 'function'
                || typeof (target as unknown as { parse?: unknown }).parse !== 'function') {
                throw new Error(`Legacy parser instrumentation target is missing: ${name}.parse`);
            }
        }
        const candidates = new Set(Object.values(exports));
        for (const candidate of candidates) {
            if (typeof candidate === 'function' && candidate.name.endsWith('Parser')) {
                counters.patch(candidate, 'parse', CounterKind.Ast);
            }
        }
        if (counters.matchedTargets === 0) {
            throw new Error('Legacy parser instrumentation matched zero targets');
        }
        return counters;
    }

    /**
     * Reads and resets both counters.
     *
     * @returns Current numeric counts, with structural counts unavailable for legacy APIs.
     */
    public readAndReset(): DownstreamParserCounts {
        const result: DownstreamParserCounts = {
            structuralParses: this.legacy ? null : this.structuralParses,
            astBuilds: this.astBuilds,
        };
        this.structuralParses = 0;
        this.astBuilds = 0;
        return result;
    }

    /**
     * Patches current parser methods and validates required targets.
     *
     * @param candidate Exported class value.
     * @param required Whether all current pipeline methods are required.
     */
    private patchPipeline(candidate: unknown, required: boolean): void {
        if (typeof candidate !== 'function') {
            if (required) {
                throw new Error('Current parser instrumentation target is missing: RuleParserPipeline');
            }
            return;
        }
        const { prototype } = candidate as { prototype?: Record<string, unknown> };
        if (!prototype) {
            if (required) {
                throw new Error('Current parser instrumentation target has no prototype');
            }
            return;
        }
        for (const [key, kind] of [
            ['parseStructural', CounterKind.Structural],
            ['parseFromCurrentCtx', CounterKind.Ast],
            ['parse', CounterKind.StructuralAndAst],
        ] as const) {
            if (required && typeof prototype[key] !== 'function') {
                throw new Error(`Current parser instrumentation target is missing: ${key}`);
            }
            this.patch(prototype, key, kind);
        }
    }

    /**
     * Replaces one built method with a forwarding counter wrapper.
     *
     * @param target Prototype or class object.
     * @param key Method property name.
     * @param kind Counter kind.
     */
    private patch(target: object, key: string, kind: CounterKind): void {
        const record = target as Record<string, unknown>;
        const original = record[key];
        if (typeof original !== 'function') {
            return;
        }
        const method = original as (this: unknown, ...args: unknown[]) => unknown;
        const counters = this;
        record[key] = function countedMethod(this: unknown, ...args: unknown[]): unknown {
            if (!counters.enabled) {
                return method.apply(this, args);
            }
            const composite = kind === CounterKind.StructuralAndAst;
            if (composite) {
                counters.structuralParses += 1;
                counters.astBuilds += 1;
                counters.compositeDepth += 1;
            } else if (counters.compositeDepth === 0) {
                if (kind === CounterKind.Structural) {
                    counters.structuralParses += 1;
                } else if (counters.astDepth === 0) {
                    counters.astBuilds += 1;
                }
            }
            if (kind === CounterKind.Ast) {
                counters.astDepth += 1;
            }
            try {
                return method.apply(this, args);
            } finally {
                if (composite) {
                    counters.compositeDepth -= 1;
                }
                if (kind === CounterKind.Ast) {
                    counters.astDepth -= 1;
                }
            }
        };
        this.matchedTargets += 1;
    }
}
