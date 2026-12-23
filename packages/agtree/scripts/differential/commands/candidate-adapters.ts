import type { CanonicalAdapter } from '../adapter';
import { AgTreeAstAdapter } from '../adapters/agtree-ast';
import { AgTreeAstValidatorAdapter } from '../adapters/agtree-ast-validator';

import { CandidateAdapterName } from './options';

/**
 * Candidate adapters selected by their command-line name.
 */
export class CandidateAdapters {
    /**
     * Creates one candidate adapter.
     *
     * @param name Candidate adapter name.
     *
     * @returns Fresh candidate adapter.
     */
    public static create(name: CandidateAdapterName): CanonicalAdapter {
        if (name === CandidateAdapterName.Ast) {
            return new AgTreeAstAdapter();
        }
        return new AgTreeAstValidatorAdapter();
    }

    /**
     * Creates the selected candidate adapters.
     *
     * @param names Candidate adapter names.
     *
     * @returns Fresh candidate adapters by name.
     */
    public static createAll(names: readonly CandidateAdapterName[]): Map<string, CanonicalAdapter> {
        return new Map(names.map((name) => [name, CandidateAdapters.create(name)]));
    }
}
