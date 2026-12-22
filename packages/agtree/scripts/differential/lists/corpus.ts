/* eslint-disable no-await-in-loop -- Lists are read one after the other to keep only one source text in memory. */

import { CorpusAcquisition } from '../../shared/acquisition';
import { LineSplitter } from '../../shared/lines';
import type { FilterListsLock } from '../../shared/lock';
import { FilterListRepository, type UboLineRecord, UboProvider } from '../../shared/providers';
import { OperationStatus } from '../../shared/status';
import type { UboSandboxEvaluator } from '../../shared/ubo-sandbox';
import { ValidatorProduct } from '../adapter';
import { DifferentialCliError } from '../cli-status';
import { FilterListDefectDetector } from '../filter-defects';
import type { FilterListDefect } from '../report';

import { type ListCorpus, UniqueLines } from './unique-lines';

/**
 * Corpus of all lists, corpus of the active uBO lines, and list errors.
 */
export interface ListCorpora {
    /**
     * Lines of all selected lists.
     */
    readonly all: ListCorpus;

    /**
     * Active lines of the selected uAssets lists, when the evaluator is given.
     */
    readonly ubo?: ListCorpus;

    /**
     * Known list errors, one per kind of error and rule text.
     */
    readonly defects: readonly FilterListDefect[];
}

/**
 * Corpus build options.
 */
export interface ListCorpusOptions {
    /**
     * Pinned lists.
     */
    readonly lock: FilterListsLock;

    /**
     * Shared corpus cache root.
     */
    readonly cacheRoot: string;

    /**
     * Existing private directory for the shards.
     */
    readonly directory: string;

    /**
     * Parts of list names. A list is selected when its name contains one of them. All lists are selected by default.
     */
    readonly names?: readonly string[];

    /**
     * Maximum number of unique lines, taken evenly from the whole corpus.
     */
    readonly limit?: number;

    /**
     * Maximum number of lines in one shard.
     */
    readonly shardLines: number;

    /**
     * UBO evaluator that finds the active lines. Without it, no uBO corpus is built.
     */
    readonly evaluator?: Pick<UboSandboxEvaluator, 'keptRanges'>;
}

/**
 * Reads the pinned lists and splits their unique lines into shards.
 */
export class FilterListCorpus {
    /**
     * Builds the corpora.
     *
     * Exact repeated lines are compared once. Their first source and the number of occurrences are kept.
     *
     * @param options Lists, cache, and selection.
     *
     * @returns Corpora and known list errors.
     *
     * @throws AcquisitionError when the cache has no verified copy of a list.
     * @throws DifferentialCliError when a list cannot be read completely.
     */
    public static async build(options: ListCorpusOptions): Promise<ListCorpora> {
        const {
            lock, cacheRoot, directory, names, limit, shardLines, evaluator,
        } = options;
        const isSelected = (name: string): boolean => names?.some((part) => name.includes(part)) ?? true;
        const all = new UniqueLines();
        const ubo = new UniqueLines();
        const defects = new Map<string, FilterListDefect>();
        const uboFiles: { file: string; sha256: string; text: string; records: UboLineRecord[] }[] = [];
        for (const [repository, { files }] of Object.entries(lock.repositories)) {
            const isUbo = repository === FilterListRepository.UAssets;
            for (const file of files) {
                const name = `${repository}/${file.path}`;
                // The include directives of an uAssets list decide about other lists, so all of them are read.
                if (!isSelected(name) && !(isUbo && evaluator)) {
                    continue;
                }
                const body = await CorpusAcquisition.readVerifiedFile({
                    lock, cacheRoot, repository, path: file.path,
                });
                const text = UboProvider.stripBom(body.toString('utf8'));
                const records = isUbo
                    ? await FilterListCorpus.uboRecords(file.path, text, evaluator)
                    : LineSplitter.split(text).map((line, index) => ({
                        line: index + 1, lineEnd: index + 1, text: line,
                    }));
                if (isUbo && evaluator) {
                    uboFiles.push({
                        file: file.path, sha256: file.sha256, text, records: records as UboLineRecord[],
                    });
                }
                if (!isSelected(name)) {
                    continue;
                }
                all.add({
                    name,
                    sha256: file.sha256,
                    product: isUbo ? ValidatorProduct.UboForFirefox : ValidatorProduct.AdguardForWindows,
                }, records.map((record) => ({ ...record, active: true })));
                for (const defect of FilterListDefectDetector.detectRecords(name, records)) {
                    const key = `${defect.explanation}\0${defect.text}`;
                    if (!defects.has(key)) {
                        defects.set(key, defect);
                    }
                }
            }
        }
        if (evaluator) {
            const isIncluded = UboProvider.includeActivity(uboFiles);
            for (const file of uboFiles) {
                const name = `${FilterListRepository.UAssets}/${file.file}`;
                if (isSelected(name)) {
                    const included = isIncluded(file.file);
                    ubo.add(
                        { name, sha256: file.sha256, product: ValidatorProduct.UboForFirefox },
                        file.records.map((record) => ({ ...record, active: included && record.active !== false })),
                    );
                }
            }
        }
        return {
            all: all.write(directory, 'all', shardLines, limit),
            ...(evaluator ? { ubo: ubo.write(directory, 'ubo', shardLines, limit) } : {}),
            defects: [...defects.values()],
        };
    }

    /**
     * Checks that every part of the `--lists` option selects a list.
     *
     * @param lock Pinned lists.
     * @param names Parts of list names.
     *
     * @throws DifferentialCliError when a part matches no list.
     */
    public static checkNames(lock: FilterListsLock, names: readonly string[]): void {
        const lists = Object.entries(lock.repositories).flatMap(([repository, { files }]) => (
            files.map((file) => `${repository}/${file.path}`)
        ));
        const unknown = names.filter((part) => !lists.some((name) => name.includes(part)));
        if (unknown.length > 0) {
            throw new DifferentialCliError(
                OperationStatus.Failed,
                `No list matches this part of the --lists option: ${unknown.join(', ')}`,
            );
        }
    }

    /**
     * Splits an uAssets list into the logical lines of uBO.
     *
     * @param file Repository-relative list path.
     * @param text List text without a leading BOM.
     * @param evaluator Evaluator that finds the active lines.
     *
     * @returns Logical lines.
     *
     * @throws DifferentialCliError when the evaluator does not complete.
     */
    private static async uboRecords(
        file: string,
        text: string,
        evaluator?: Pick<UboSandboxEvaluator, 'keptRanges'>,
    ): Promise<UboLineRecord[]> {
        const kept = await evaluator?.keptRanges(text);
        if (kept && (kept.status !== OperationStatus.Passed || !kept.keptRanges)) {
            throw new DifferentialCliError(
                kept.status === OperationStatus.Passed ? OperationStatus.Failed : kept.status,
                kept.error ?? `The uBO preparser returned no ranges for ${file}`,
            );
        }
        return UboProvider.logicalLines({ file, text, keptRanges: kept?.keptRanges });
    }
}
