import {
    type CorpusAdapter,
    type CorpusAdapterContext,
    CorpusAdapterKind,
    type ExternalCorpusCatalogEntry,
    type ExternalCorpusDocument,
} from '../../shared/generators';
import { LineSplitter } from '../../shared/lines';

import { OfflineCorpusSeed } from './corpus-seed';

/**
 * One in-memory fixture source used by a deterministic corpus adapter.
 */
export interface OfflineAdapterSource {
    /**
     * Adapter-local file name.
     */
    readonly name: string;

    /**
     * Exact source text.
     */
    readonly text: string;

    /**
     * Full SHA-256 digest of the source text.
     */
    readonly sha256: string;
}

/**
 * Deterministic seeded mutation adapter over committed corpus sources.
 */
export class OfflineMutationAdapter implements CorpusAdapter {
    /**
     * Exact implementation revision for this adapter.
     */
    public static readonly IMPLEMENTATION_REVISION = 'offline-mutation/1';

    /**
     * Stable adapter identifier.
     */
    public readonly id = 'offline-mutation';

    /**
     * Wrapped external corpus kind.
     */
    public readonly kind = CorpusAdapterKind.Mutation;

    /**
     * Source implementation revision used in cache and revision identity.
     */
    public readonly revision: string = OfflineMutationAdapter.IMPLEMENTATION_REVISION;

    /**
     * Source documents in stable fixture order.
     */
    private readonly sources: readonly OfflineAdapterSource[];

    /**
     * Creates a mutation adapter for the supplied sources.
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
     * Generates one deterministic mutated document per source.
     *
     * @param context Generation inputs.
     *
     * @returns Mutated documents in source order.
     *
     * @yields One mutated document.
     */
    public* generate(context: CorpusAdapterContext): Generator<ExternalCorpusDocument> {
        for (const source of this.sources) {
            yield {
                name: source.name,
                origin: `${context.seed}:${source.sha256}`,
                text: OfflineMutationAdapter.mutate(source.text, context.seed),
            };
        }
    }

    /**
     * Applies seeded line mutations without network access.
     *
     * @param text Source text.
     * @param seed Exact generation seed.
     *
     * @returns Mutated text with a final line break.
     */
    private static mutate(text: string, seed: string): string {
        const lines = LineSplitter.split(text);
        let changed = false;
        const mutated = lines.map((line, index) => {
            const choice = OfflineMutationAdapter.choice(seed, index, line);
            const next = OfflineMutationAdapter.mutateLine(line, choice);
            changed ||= next !== line;
            return next;
        });
        if (!changed) {
            const index = mutated.findIndex((line) => line !== '' && !line.startsWith('!'));
            if (index !== -1) {
                mutated[index] = `${mutated[index]}$important`;
            }
        }
        return `${mutated.join('\n')}\n`;
    }

    /**
     * Selects one stable mutation for one source line.
     *
     * @param seed Exact generation seed.
     * @param index Zero-based line index.
     * @param line Original line.
     *
     * @returns Mutation choice from zero to seven.
     */
    private static choice(seed: string, index: number, line: string): number {
        return OfflineCorpusSeed.hash(`${seed}\0${index}\0${line}`) % 8;
    }

    /**
     * Applies one mutation choice.
     *
     * @param line Original line.
     * @param choice Mutation choice.
     *
     * @returns Mutated line, or the original line for the keep choice.
     */
    private static mutateLine(line: string, choice: number): string {
        if (line === '') {
            return line;
        }
        switch (choice) {
            case 0:
                return line.includes('$') ? line : `${line}$third-party`;
            case 1:
                return line.startsWith('@@') || line.startsWith('!') ? line : `@@${line}`;
            case 2:
                return line.startsWith('!') ? line : `${line}$important`;
            case 3:
                return `${line} `;
            case 4:
                return line.includes('$') ? `${line},domain=example.com` : line;
            case 5:
                return line.startsWith('!') ? `${line} ${OfflineCorpusSeed.token(line)}` : line;
            case 6:
                return line.includes('replace=') ? line.replaceAll(',', '\\,') : line;
            default:
                return line;
        }
    }
}
