import {
    type CorpusAdapter,
    type CorpusAdapterContext,
    CorpusAdapterKind,
    type ExternalCorpusCatalogEntry,
    type ExternalCorpusDocument,
} from '../../shared/generators';
import { LineSplitter } from '../../shared/lines';

import type { OfflineAdapterSource } from './corpus-mutation';
import { OfflineCorpusSeed } from './corpus-seed';

/**
 * Deterministic seeded padding adapter over committed corpus sources.
 */
export class OfflinePaddingAdapter implements CorpusAdapter {
    /**
     * Exact implementation revision for this adapter.
     */
    public static readonly IMPLEMENTATION_REVISION = 'offline-padding/1';

    /**
     * Stable adapter identifier.
     */
    public readonly id = 'offline-padding';

    /**
     * Wrapped external corpus kind.
     */
    public readonly kind = CorpusAdapterKind.Padding;

    /**
     * Source implementation revision used in cache and revision identity.
     */
    public readonly revision: string = OfflinePaddingAdapter.IMPLEMENTATION_REVISION;

    /**
     * Source documents in stable fixture order.
     */
    private readonly sources: readonly OfflineAdapterSource[];

    /**
     * Creates a padding adapter for the supplied sources.
     *
     * @param sources Committed corpus sources.
     */
    constructor(sources: readonly OfflineAdapterSource[]) {
        this.sources = sources;
    }

    /**
     * Returns trusted source identities without reading generated contents.
     *
     * @param context Generation inputs.
     *
     * @returns One catalog entry per source.
     *
     * @yields One source identity.
     */
    public* catalog(context: CorpusAdapterContext): Generator<ExternalCorpusCatalogEntry> {
        for (const source of this.sources) {
            yield { name: source.name, origin: `${context.seed}:${source.sha256}` };
        }
    }

    /**
     * Generates one deterministic padded document per source.
     *
     * @param context Generation inputs.
     *
     * @returns Padded documents in source order.
     *
     * @yields One padded document.
     */
    public* generate(context: CorpusAdapterContext): Generator<ExternalCorpusDocument> {
        for (const source of this.sources) {
            yield {
                name: source.name,
                origin: `${context.seed}:${source.sha256}`,
                text: OfflinePaddingAdapter.pad(source.text, context.seed),
            };
        }
    }

    /**
     * Inserts seeded blank lines, comments, and platform hints.
     *
     * @param text Source text.
     * @param seed Exact generation seed.
     *
     * @returns Padded text with a final line break.
     */
    private static pad(text: string, seed: string): string {
        const lines = LineSplitter.split(text);
        const output: string[] = [];
        let inserted = 0;
        for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index];
            const hash = OfflineCorpusSeed.hash(`${seed}\0padding\0${index}\0${line}`);
            if (hash % 7 === 0) {
                output.push('');
                inserted += 1;
            }
            if (hash % 11 === 0) {
                output.push(`! offline padded comment ${OfflineCorpusSeed.token(line)}`);
                inserted += 1;
            }
            if (hash % 13 === 0) {
                output.push('!+ NOT_PLATFORM(ios)');
                inserted += 1;
            }
            output.push(line);
        }
        if (inserted === 0) {
            output.unshift(`! offline padded comment ${OfflineCorpusSeed.token(seed)}`);
        }
        return `${output.join('\n')}\n`;
    }
}
