import { describe, expect, it } from 'vitest';

import { DownstreamStage } from '../../scripts/perf/downstream';
import { BuiltDownstreamAdapter } from '../../scripts/perf/downstream-engine';
import { ImplementationRole } from '../../scripts/perf/method';

/**
 * Creates an adapter over an engine that caches its materialized rules, as the real one does.
 *
 * @returns Adapter and the indexes of the rules that were really created.
 */
const makeAdapter = (): { adapter: BuiltDownstreamAdapter; created: number[] } => {
    const created: number[] = [];
    const createSync = ({ filters }: { filters: { content: string }[] }): unknown => {
        const cache = new Map<number, object>();
        const count = filters[0].content.split('\n').length;
        return {
            ruleStorage: {
                cache,
                createRuleStorageScanner: () => {
                    let index = -1;
                    return {
                        scan: () => {
                            index += 1;
                            return index < count;
                        },
                        getRuleParts: () => ({ index }),
                    };
                },
                retrieveRule: (index: number) => {
                    if (!cache.has(index)) {
                        created.push(index);
                        cache.set(index, {});
                    }
                    return cache.get(index);
                },
            },
        };
    };
    const module = { Engine: { createSync } } as unknown as ConstructorParameters<typeof BuiltDownstreamAdapter>[0];
    const counters = {} as ConstructorParameters<typeof BuiltDownstreamAdapter>[1];
    const adapter = new BuiltDownstreamAdapter(module, counters, {
        role: ImplementationRole.Head,
        graphSha256: '',
        redirects: {},
        importers: {},
    });
    return { adapter, created };
};

describe('built downstream adapter', () => {
    it('creates every rule again in each materialization pass', () => {
        const { adapter, created } = makeAdapter();
        const prepared = adapter.prepare(DownstreamStage.Materialization, ['||a.com^', '||b.com^'], 0, 2);

        expect(adapter.run(prepared)).toBe(3);
        expect(adapter.run(prepared)).toBe(3);
        expect(created).toEqual([0, 1, 0, 1]);
    });
});
