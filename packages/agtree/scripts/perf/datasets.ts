import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { LineSplitter } from '../shared/lines';
import type { CorpusMetadata } from '../shared/report-metadata';

import { PerformanceUnavailableError } from './artifacts';

/**
 * Minimal family set available before the dataset manifest lands.
 */
export enum BenchmarkFamily {
    All = 'all',
    Comment = 'comment',
    NetworkPlain = 'net.plain',
}

/**
 * Committed fixture lists.
 */
export enum BenchmarkList {
    AdGuardBase = 'ag-base',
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
 * Loads fixtures and selects the minimal benchmark families.
 */
export class PerformanceDatasets {
    /**
     * Selects one supported family without consulting the build under test.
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
            return lines.filter((line) => /^\|{1,2}[^\s$#]+$/.test(line) && !line.startsWith('@@'));
        }
        throw new PerformanceUnavailableError(`Family ${family} is unavailable in the minimal dataset`);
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
            throw new PerformanceUnavailableError(`List ${list} is unavailable in the minimal dataset`);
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
        const corpus: CorpusMetadata[] = [];
        const workloads: WorkloadDataset[] = [];
        for (const list of lists) {
            const loaded = PerformanceDatasets.load(list, packageRoot);
            corpus.push(loaded.metadata);
            workloads.push({ family: BenchmarkFamily.All, list, lines: loaded.lines });
            for (const family of families) {
                if (family !== BenchmarkFamily.All) {
                    workloads.push({ family, list, lines: PerformanceDatasets.select(loaded.lines, family) });
                }
            }
        }
        return { corpus, workloads };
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
