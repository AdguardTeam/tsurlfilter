import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { LineSplitter } from '../shared/lines';
import type { CorpusMetadata } from '../shared/report-metadata';

import {
    CONSUMER_LIST_LINES,
    ConsumerInputFactory,
    ConsumerInputName,
    type ConsumerInputs,
    type ConsumerSelection,
} from './consumer-input';

/**
 * Reads the committed fixtures in Node and identifies the selected lines.
 */
export class ConsumerFixtures {
    /**
     * Loads both committed fixtures and prepares every input.
     *
     * @param packageRoot AGTree package root.
     * @param maxLines Maximum lines per selection.
     *
     * @returns Prepared inputs and their lines.
     */
    public static load(packageRoot: string, maxLines: number): ConsumerInputs {
        const read = (name: ConsumerInputName): string[] => LineSplitter.split(
            readFileSync(path.join(packageRoot, 'test', 'fixtures', `${name}.txt`), 'utf8'),
        );
        return ConsumerInputFactory.create(
            read(ConsumerInputName.AdGuardBase),
            read(ConsumerInputName.UboFilters),
            maxLines,
            CONSUMER_LIST_LINES,
        );
    }

    /**
     * Hashes line selections.
     *
     * @param selections Named lines.
     *
     * @returns Corpus metadata without list content.
     */
    public static metadata(selections: readonly ConsumerSelection[]): CorpusMetadata[] {
        return selections.map(({ name, lines }) => ({
            name,
            sha256: createHash('sha256').update(ConsumerInputFactory.join(lines)).digest('hex'),
            lines: lines.length,
        }));
    }
}
