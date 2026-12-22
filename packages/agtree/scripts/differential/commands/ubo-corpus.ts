/* eslint-disable import/extensions -- The shared plain module is used by the sandbox child. */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LockFile, type UboDifferentialLock } from '../../shared/lock';
import type { UboSuite } from '../../shared/providers/ubo-provider';
import { UboCanon } from '../../shared/ubo-sandbox/canon.mjs';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURE_FILE = path.join('test', 'fixtures', 'ubo-filters.txt');

/**
 * One uBO fixture or deterministic mutant document.
 */
export interface UboCorpusDocument {
    /**
     * Stable document name used in reports.
     */
    readonly name: string;

    /**
     * Provenance file identifier.
     */
    readonly file: string;

    /**
     * Corpus revision key used in registry counts.
     */
    readonly revision: string;

    /**
     * Whether the document is a committed fixture.
     */
    readonly fixture: boolean;

    /**
     * Exact source text.
     */
    readonly text: string;

    /**
     * Split logical lines without terminators.
     */
    readonly lines: readonly string[];
}

/**
 * Loading options for the committed fixture and derived mutants.
 */
export interface UboCorpusOptions {
    /**
     * AGTree package root. Defaults to this package.
     */
    readonly packageRoot?: string;

    /**
     * Maximum total lines across fixture and mutant documents.
     */
    readonly limit?: number;
}

/**
 * Committed uBO fixture and deterministic mutant corpora.
 */
export class UboCorpus {
    /**
     * Corpus revision key for the committed uBO fixture.
     */
    public static readonly fixtureRevision = 'ubo-fixture@1';

    /**
     * Corpus revision key for derived uBO mutants.
     */
    public static readonly mutantRevision = 'ubo-mutants@4';

    /**
     * Reads the committed uBO fixture and derives deterministic mutants.
     *
     * @param options Package root and optional total line limit.
     *
     * @returns Fixture and mutant documents in stable order.
     */
    public static load(options: UboCorpusOptions = {}): UboCorpusDocument[] {
        const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
        const text = readFileSync(path.join(packageRoot, FIXTURE_FILE), 'utf8');
        return UboCorpus.fromText(text, options.limit);
    }

    /**
     * Builds documents from in-memory fixture text.
     *
     * @param text Exact fixture source text.
     * @param limit Optional total line limit.
     *
     * @returns Fixture and mutant documents in stable order.
     */
    public static fromText(text: string, limit?: number): UboCorpusDocument[] {
        const lines = UboCorpus.split(text);
        const mutants = UboCorpus.mutants(lines);
        const documents = [
            UboCorpus.document('fixtures/ubo-filters.txt', UboCorpus.fixtureRevision, true, lines),
            ...mutants,
        ];
        return limit === undefined ? documents : UboCorpus.applyLimit(documents, limit);
    }

    /**
     * Creates a document containing only the first selected lines.
     *
     * @param document Source document.
     * @param count Number of leading lines to keep.
     *
     * @returns Sliced document with recomputed text.
     */
    public static slice(document: UboCorpusDocument, count: number): UboCorpusDocument {
        if (count >= document.lines.length) {
            return document;
        }
        const lines = document.lines.slice(0, Math.max(0, count));
        return {
            ...document,
            lines,
            text: lines.length === 0 ? '' : `${lines.join('\n')}\n`,
        };
    }

    /**
     * Allocates one total line budget fairly across ordered capacities.
     *
     * Each round gives one line to every group that still has capacity, so
     * small limits reach every corpus instead of letting the first corpus
     * consume the whole budget.
     *
     * @param limit Maximum total lines.
     * @param capacities Available line counts in stable order.
     *
     * @returns Selected line count per capacity.
     */
    public static allocate(limit: number, capacities: readonly number[]): number[] {
        const counts = capacities.map(() => 0);
        let remaining = Math.max(0, limit);
        while (remaining > 0) {
            let progressed = false;
            for (let index = 0; index < capacities.length && remaining > 0; index += 1) {
                if (counts[index] < capacities[index]) {
                    counts[index] += 1;
                    remaining -= 1;
                    progressed = true;
                }
            }
            if (!progressed) {
                break;
            }
        }
        return counts;
    }

    /**
     * Builds the corpus revision key used by registry counts.
     *
     * @param lock Active full uBO lock.
     * @param suite Selected uBO suite.
     *
     * @returns Revision key derived from the complete lock and suite.
     */
    public static revision(lock: UboDifferentialLock, suite: UboSuite): string {
        return `ubo:${LockFile.sha256(lock).slice(0, 12)}:${suite}`;
    }

    /**
     * Splits source text into lines without trailing terminators.
     *
     * @param text Source text.
     *
     * @returns Source lines.
     */
    public static split(text: string): string[] {
        if (text === '') {
            return [];
        }
        return text.replaceAll('\r\n', '\n').replace(/\n$/u, '').split('\n');
    }

    /**
     * Derives suffix, exception, and domain mutant documents.
     *
     * @param lines Fixture lines.
     *
     * @returns Mutant documents in stable kind order.
     */
    private static mutants(lines: readonly string[]): UboCorpusDocument[] {
        const changed = (mutate: (line: string) => string): string[] => lines
            .map((line) => mutate(line))
            .filter((line, index) => line !== lines[index]);
        const suffix = changed((line) => UboCorpus.suffixMutant(line));
        const exception = changed((line) => UboCorpus.exceptionMutant(line));
        const domain = changed((line) => UboCorpus.domainMutant(line));
        return [
            UboCorpus.document('mutants/ubo-filters.txt#suffix', UboCorpus.mutantRevision, false, suffix),
            UboCorpus.document('mutants/ubo-filters.txt#exception', UboCorpus.mutantRevision, false, exception),
            UboCorpus.document('mutants/ubo-filters.txt#domain', UboCorpus.mutantRevision, false, domain),
        ];
    }

    /**
     * Adds a third-party modifier to a plain network-like line.
     *
     * @param line Source line.
     *
     * @returns Mutated line.
     */
    private static suffixMutant(line: string): string {
        if (!UboCorpus.isNetworkLike(line) || line.includes('$') || line.startsWith('@@')) {
            return line;
        }
        return `${line}$third-party`;
    }

    /**
     * Marks a plain network-like line as an exception.
     *
     * @param line Source line.
     *
     * @returns Mutated line.
     */
    private static exceptionMutant(line: string): string {
        if (!UboCorpus.isNetworkLike(line) || line.startsWith('@@')) {
            return line;
        }
        return `@@${line}`;
    }

    /**
     * Adds a domain modifier to a plain network-like line without one already.
     *
     * @param line Source line.
     *
     * @returns Mutated line.
     */
    private static domainMutant(line: string): string {
        if (!UboCorpus.isNetworkLike(line) || UboCorpus.hasTopLevelDomainOption(line)) {
            return line;
        }
        const anchor = UboCorpus.optionsAnchor(UboCorpus.withoutException(line));
        return anchor === -1
            ? `${line}$domain=example.com|~static.example.org`
            : `${line},domain=example.com|~static.example.org`;
    }

    /**
     * Trims the line and removes an exception prefix for option scanning.
     *
     * @param line Source line.
     *
     * @returns Trimmed line without `@@`.
     */
    private static withoutException(line: string): string {
        const trimmed = line.trim();
        return trimmed.startsWith('@@') ? trimmed.slice(2) : trimmed;
    }

    /**
     * Tests whether a network line already has a top-level domain-family option.
     *
     * The uBO parser treats `domain` and `from` in the same option family, so either one
     * would make an appended `domain` option a duplicate error.
     *
     * @param line Source line.
     *
     * @returns Whether `domain` or `from` is present outside quotes, regexes, and escapes.
     */
    private static hasTopLevelDomainOption(line: string): boolean {
        const trimmed = UboCorpus.withoutException(line);
        const anchor = UboCorpus.optionsAnchor(trimmed);
        if (anchor === -1) {
            return false;
        }
        return UboCanon.splitList(trimmed.slice(anchor + 1))
            .some((raw) => {
                const name = UboCanon.modifier(raw).name.toLowerCase();
                return name === 'domain' || name === 'from';
            });
    }

    /**
     * Finds the top-level options anchor outside regex patterns and escapes.
     *
     * @param line Trimmed line without an exception prefix.
     *
     * @returns Anchor offset, or minus one when the line has no options.
     */
    private static optionsAnchor(line: string): number {
        let start = 0;
        if (line.startsWith('/')) {
            let index = 1;
            let escaped = false;
            for (; index < line.length; index += 1) {
                const character = line[index];
                if (escaped) {
                    escaped = false;
                } else if (character === '\\') {
                    escaped = true;
                } else if (character === '/') {
                    break;
                }
            }
            const after = index < line.length ? line[index + 1] : undefined;
            if (index < line.length
                && (after === undefined || after === '$' || /\s/.test(after))) {
                start = index + 1;
            }
        }
        let escaped = false;
        for (let index = start; index < line.length; index += 1) {
            const character = line[index];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                continue;
            }
            if (character === '$') {
                return index;
            }
        }
        return -1;
    }

    /**
     * Tests whether a line is a non-comment network-like rule.
     *
     * @param line Source line.
     *
     * @returns Whether a network modifier can be appended.
     */
    private static isNetworkLike(line: string): boolean {
        const trimmed = line.trim();
        if (trimmed === '' || trimmed.startsWith('!') || trimmed.startsWith('[') || trimmed.startsWith('#')) {
            return false;
        }
        if (trimmed.startsWith('@@')) {
            return true;
        }
        return !['##', '#@#', '#?#', '#@?#', '#$#', '#@$#', '#%#', '#@%#'].some((separator) => (
            trimmed.includes(separator)
        ));
    }

    /**
     * Creates one immutable document with split lines.
     *
     * @param name Stable document name.
     * @param revision Corpus revision key.
     * @param fixture Whether the document is a committed fixture.
     * @param lines Document lines.
     *
     * @returns Document with split source lines.
     */
    private static document(
        name: string,
        revision: string,
        fixture: boolean,
        lines: readonly string[],
    ): UboCorpusDocument {
        return {
            name,
            file: name,
            revision,
            fixture,
            text: `${lines.join('\n')}\n`,
            lines,
        };
    }

    /**
     * Truncates documents to one deterministic total line limit.
     *
     * @param documents Source documents in stable order.
     * @param limit Maximum total lines.
     *
     * @returns Truncated documents, dropping empty tails.
     */
    private static applyLimit(documents: readonly UboCorpusDocument[], limit: number): UboCorpusDocument[] {
        let remaining = limit;
        const result: UboCorpusDocument[] = [];
        for (const document of documents) {
            if (remaining <= 0) {
                break;
            }
            const take = Math.min(remaining, document.lines.length);
            if (take === 0) {
                continue;
            }
            if (take === document.lines.length) {
                result.push(document);
            } else {
                result.push(UboCorpus.document(
                    document.name,
                    document.revision,
                    document.fixture,
                    document.lines.slice(0, take),
                ));
            }
            remaining -= take;
        }
        return result;
    }
}
