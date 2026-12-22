import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { OperationStatus } from '../../shared/status';
import type { ValidatorProduct } from '../adapter';
import { DifferentialCliError } from '../cli-status';

import type { ListEntry, ListShard } from './types';

/**
 * Where every line of the selected lists went.
 *
 * `physical` is the sum of `joined`, `blank`, `inactive`, `duplicate` and `unique`.
 */
export interface ListCorpusLines {
    /**
     * Lines of the source files.
     */
    readonly physical: number;

    /**
     * Lines that continue the previous uAssets line.
     */
    readonly joined: number;

    /**
     * Lines without text.
     */
    readonly blank: number;

    /**
     * Lines in an inactive uBO preparser block. Only the uBO corpus leaves them out.
     */
    readonly inactive: number;

    /**
     * Repeated occurrences of an earlier line.
     */
    readonly duplicate: number;

    /**
     * Different lines.
     */
    readonly unique: number;

    /**
     * Unique lines selected by the limit.
     */
    readonly selected: number;
}

/**
 * Unique lines of the selected lists, split into shards.
 */
export interface ListCorpus {
    /**
     * Compared lists as `<repository>/<path>`, with their physical line counts and content hashes.
     */
    readonly lists: readonly { readonly name: string; readonly sha256: string; readonly lines: number }[];

    /**
     * Line totals.
     */
    readonly lines: ListCorpusLines;

    /**
     * Files with the selected unique lines.
     */
    readonly shards: readonly ListShard[];
}

/**
 * First source and occurrences of one unique line.
 */
interface UniqueLine {
    /**
     * List name.
     */
    readonly file: string;

    /**
     * One-based line number.
     */
    readonly line: number;

    /**
     * Number of occurrences.
     */
    count: number;

    /**
     * Product of the list.
     */
    readonly product: ValidatorProduct;
}

/**
 * Collects unique lines and counts all others.
 */
export class UniqueLines {
    /**
     * Compared lists.
     */
    private readonly lists: ListCorpus['lists'][number][] = [];

    /**
     * Unique lines in source order. A line of several lists has the product of its first list.
     */
    private readonly entries = new Map<string, UniqueLine>();

    /**
     * Line counts without the derived ones.
     */
    private readonly counts = {
        physical: 0, joined: 0, blank: 0, inactive: 0, duplicate: 0,
    };

    /**
     * Adds the lines of one list.
     *
     * @param list List identity.
     * @param list.name List name.
     * @param list.sha256 Content hash.
     * @param list.product Product of the list.
     * @param records Logical lines. Lines with `active: false` are only counted.
     */
    public add(
        list: { name: string; sha256: string; product: ValidatorProduct },
        records: readonly { line: number; lineEnd: number; text: string; active: boolean }[],
    ): void {
        const physical = records.length === 0 ? 0 : records[records.length - 1].lineEnd;
        this.lists.push({ name: list.name, sha256: list.sha256, lines: physical });
        this.counts.physical += physical;
        this.counts.joined += physical - records.length;
        for (const { line, text, active } of records) {
            const known = this.entries.get(text);
            if (text.trim() === '') {
                this.counts.blank += 1;
            } else if (!active) {
                this.counts.inactive += 1;
            } else if (known) {
                known.count += 1;
                this.counts.duplicate += 1;
            } else {
                this.entries.set(text, {
                    file: list.name, line, count: 1, product: list.product,
                });
            }
        }
    }

    /**
     * Writes the shards and checks the line totals.
     *
     * @param directory Existing output directory.
     * @param name Shard name prefix.
     * @param shardLines Maximum number of lines in one shard.
     * @param limit Maximum number of unique lines.
     *
     * @returns Corpus with its shards.
     */
    public write(directory: string, name: string, shardLines: number, limit = Infinity): ListCorpus {
        const unique = this.entries.size;
        const selected = Math.min(limit, unique);
        const shards: ListShard[] = [];
        const open = new Map<ValidatorProduct, string[]>();
        const flush = (product: ValidatorProduct, lines: string[]): void => {
            const body = `${lines.join('\n')}\n`;
            const shardPath = path.join(directory, `${name}-${shards.length}.ndjson`);
            writeFileSync(shardPath, body, { flag: 'wx' });
            shards.push({
                path: shardPath,
                sha256: createHash('sha256').update(body).digest('hex'),
                lines: lines.length,
                product,
            });
        };
        let index = 0;
        for (const [text, { product, ...source }] of this.entries) {
            // Takes `selected` lines at equal distances, so a limited run reads every large list.
            const isSelected = Math.floor(((index + 1) * selected) / unique) > Math.floor((index * selected) / unique);
            index += 1;
            if (!isSelected) {
                continue;
            }
            const lines = open.get(product) ?? [];
            const entry: ListEntry = { text, ...source };
            lines.push(JSON.stringify(entry));
            open.set(product, lines);
            if (lines.length === shardLines) {
                flush(product, lines);
                open.delete(product);
            }
        }
        open.forEach((lines, product) => flush(product, lines));
        const lines: ListCorpusLines = { ...this.counts, unique, selected };
        if (lines.physical !== lines.joined + lines.blank + lines.inactive + lines.duplicate + lines.unique
            || shards.reduce((total, shard) => total + shard.lines, 0) !== selected) {
            throw new DifferentialCliError(OperationStatus.Failed, 'The line totals of the list corpus do not add up');
        }
        return { lists: this.lists, lines, shards };
    }
}
