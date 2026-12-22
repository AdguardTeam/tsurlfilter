import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { LineSplitter } from '../shared/lines';
import type { CorpusMetadata } from '../shared/report-metadata';

import { PerformanceUnavailableError } from './artifacts';
import { BenchmarkFamily } from './families';
import { FrozenDatasetStore } from './frozen-store';

export { BenchmarkFamily } from './families';

/**
 * Committed fixture lists and the frozen corpus.
 */
export enum BenchmarkList {
    AdGuardBase = 'ag-base',
    Frozen = 'frozen',
}

/**
 * One loaded committed corpus.
 */
export interface LoadedCorpus {
    /**
     * Corpus metadata.
     */
    metadata: CorpusMetadata;

    /**
     * Split source lines.
     */
    lines: string[];
}

/**
 * One selected performance workload.
 */
export interface WorkloadDataset {
    /**
     * Rule family.
     */
    family: BenchmarkFamily;

    /**
     * Corpus list.
     */
    list: BenchmarkList;

    /**
     * Selected lines before common acceptance filtering.
     */
    lines: string[];
}

/**
 * Loaded corpora and selected workloads.
 */
export interface PerformanceDatasetSelection {
    /**
     * Corpus metadata without list content.
     */
    corpus: CorpusMetadata[];

    /**
     * Full-list and family workloads.
     */
    workloads: WorkloadDataset[];
}

/**
 * Loads fixtures and selects frozen benchmark families.
 */
export class PerformanceDatasets {
    /**
     * Selects one committed-fixture fallback family without consulting the build under test.
     *
     * @param lines Source lines.
     * @param family Family identifier.
     *
     * @returns Selected lines.
     */
    public static select(lines: string[], family: BenchmarkFamily): string[] {
        if (family === BenchmarkFamily.All) {
            return lines;
        }
        if (family === BenchmarkFamily.Comment) {
            return lines.filter((line) => PerformanceDatasets.isOrdinaryComment(line));
        }
        if (family === BenchmarkFamily.NetworkPlain) {
            return lines.filter((line) => /^\|{1,2}[^\s$#]+$/.test(line));
        }
        throw new PerformanceUnavailableError(`Family ${family} requires the frozen dataset`);
    }

    /**
     * Loads one committed fixture.
     *
     * @param list Fixture identifier.
     * @param packageRoot AGTree package root.
     *
     * @returns Split lines and corpus metadata.
     */
    public static load(list: BenchmarkList, packageRoot: string): LoadedCorpus {
        if (list !== BenchmarkList.AdGuardBase) {
            throw new PerformanceUnavailableError(`List ${list} requires the frozen dataset store`);
        }
        const fixture = path.join(packageRoot, 'test', 'fixtures', 'ag-base.txt');
        const body = readFileSync(fixture);
        const text = body.toString('utf8');
        return {
            metadata: {
                name: list,
                sha256: createHash('sha256').update(body).digest('hex'),
                lines: LineSplitter.split(text).length,
            },
            lines: LineSplitter.split(text),
        };
    }

    /**
     * Loads each requested list once and creates full-list and family cells.
     *
     * @param lists Fixture identifiers.
     * @param families Family identifiers.
     * @param packageRoot AGTree package root.
     *
     * @returns Corpus metadata and workloads.
     */
    public static createSelection(
        lists: BenchmarkList[],
        families: BenchmarkFamily[],
        packageRoot: string,
    ): PerformanceDatasetSelection {
        const corpus = new Map<string, CorpusMetadata>();
        const workloads: WorkloadDataset[] = [];
        let frozen: FrozenDatasetStore | undefined;
        for (const list of lists) {
            if (list === BenchmarkList.Frozen) {
                frozen ??= new FrozenDatasetStore(packageRoot);
                for (const metadata of frozen.corpusMetadata()) {
                    corpus.set(metadata.name, metadata);
                }
                for (const family of families) {
                    workloads.push({
                        family,
                        list,
                        lines: family === BenchmarkFamily.All
                            ? frozen.suite('comprehensive')
                            : frozen.family(family),
                    });
                }
            } else {
                const loaded = PerformanceDatasets.load(list, packageRoot);
                corpus.set(loaded.metadata.name, loaded.metadata);
                for (const family of families) {
                    workloads.push({
                        family,
                        list,
                        lines: PerformanceDatasets.select(loaded.lines, family),
                    });
                }
            }
        }
        return {
            corpus: [...corpus.values()].sort(PerformanceDatasets.compareCorpus),
            workloads,
        };
    }

    /**
     * Compares corpus metadata by code-unit name order.
     *
     * @param left Left corpus metadata.
     * @param right Right corpus metadata.
     *
     * @returns Negative, zero, or positive ordering value.
     */
    private static compareCorpus(left: CorpusMetadata, right: CorpusMetadata): number {
        if (left.name === right.name) {
            return 0;
        }
        return left.name < right.name ? -1 : 1;
    }

    /**
     * Tests for an ordinary comment rather than metadata or a directive.
     *
     * @param line Source line.
     *
     * @returns Whether the line is an ordinary comment.
     */
    private static isOrdinaryComment(line: string): boolean {
        if (!line.startsWith('!') || line.startsWith('!#') || line.startsWith('!+')) {
            return false;
        }
        const commonMetadata = /^!\s*(?:title|description|version|last modified|expires|homepage)\s*:/i;
        const otherMetadata = /^!\s*(?:licen[cs]e|url|checksum|diff-path)\s*:/i;
        return !commonMetadata.test(line) && !otherMetadata.test(line);
    }
}
