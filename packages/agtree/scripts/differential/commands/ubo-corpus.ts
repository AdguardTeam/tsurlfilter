/* eslint-disable import/extensions -- The shared plain module is used by the sandbox child. */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LockFile, type UboDifferentialLock } from '../../shared/lock';
import { type UboLineRecord, UboProvider, type UboSuite } from '../../shared/providers/ubo-provider';
import { UboCanon } from '../../shared/ubo-sandbox/canon.mjs';

import { CorpusRevision } from './revision';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURE_FILE = path.join('test', 'fixtures', 'ubo-filters.txt');
const FIXTURE_NAME = 'fixtures/ubo-filters.txt';
const MUTANT_NAME = 'mutants/ubo-filters.txt';

/**
 * Suite names in the uBO corpus revision keys.
 */
enum UboCorpusSuite {
    Fixture = 'ubo-fixture',
    Mutants = 'ubo-mutants',
}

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
     * Corpus revision key used in registry counts. It names the complete document text, so it does not depend
     * on the line limit or on the conditions that the preparser evaluates.
     */
    readonly revision: string;

    /**
     * Whether the document is a committed fixture.
     */
    readonly fixture: boolean;

    /**
     * Compared logical lines: neither blank nor excluded by a preparser condition.
     */
    readonly records: readonly UboLineRecord[];
}

/**
 * Committed uBO fixture and deterministic mutant corpora.
 */
export class UboCorpus {
    /**
     * Reads the committed uBO fixture.
     *
     * @param packageRoot AGTree package root. Defaults to this package.
     *
     * @returns Fixture text without a leading BOM.
     */
    public static read(packageRoot = PACKAGE_ROOT): string {
        return UboProvider.stripBom(readFileSync(path.join(packageRoot, FIXTURE_FILE), 'utf8'));
    }

    /**
     * Builds the fixture document and its deterministic mutants.
     *
     * The fixture goes through the same logical line rules as the uAssets lists. A mutant keeps the location,
     * conditions and activity of its source line.
     *
     * @param text Fixture text without a leading BOM.
     * @param keptRanges Active ranges of the uBO preparser. Without them, every line counts as active.
     *
     * @returns Fixture and mutant documents in stable order.
     */
    public static fromText(text: string, keptRanges?: readonly number[]): UboCorpusDocument[] {
        const lines = UboProvider.logicalLines({ file: FIXTURE_NAME, text, keptRanges });
        const mutant = (name: string, mutate: (line: string) => string): UboCorpusDocument => {
            const file = `${MUTANT_NAME}#${name}`;
            const records = lines
                .map((line) => ({ ...line, file, text: mutate(line.text) }))
                .filter((line, index) => line.text !== lines[index].text);
            return UboCorpus.document(file, UboCorpusSuite.Mutants, UboCorpus.text(records), records);
        };
        return [
            UboCorpus.document(FIXTURE_NAME, UboCorpusSuite.Fixture, text, lines),
            mutant('suffix', UboCorpus.suffixMutant),
            mutant('exception', UboCorpus.exceptionMutant),
            mutant('domain', UboCorpus.domainMutant),
        ];
    }

    /**
     * Creates a document containing only the first selected lines.
     *
     * @param document Source document.
     * @param count Number of leading lines to keep.
     *
     * @returns Document with the same revision key and fewer lines.
     */
    public static slice(document: UboCorpusDocument, count: number): UboCorpusDocument {
        return { ...document, records: document.records.slice(0, Math.max(0, count)) };
    }

    /**
     * Joins the texts of logical lines.
     *
     * @param records Logical lines.
     *
     * @returns Text with one line per record.
     */
    public static text(records: readonly UboLineRecord[]): string {
        return records.map((record) => `${record.text}\n`).join('');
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
     * Creates one document from the complete text and its logical lines.
     *
     * @param name Stable document name.
     * @param suite Corpus suite.
     * @param text Complete document text, which identifies the corpus revision.
     * @param lines Logical lines of the text.
     *
     * @returns Document with the compared lines.
     */
    private static document(
        name: string,
        suite: UboCorpusSuite,
        text: string,
        lines: readonly UboLineRecord[],
    ): UboCorpusDocument {
        return {
            name,
            file: name,
            revision: CorpusRevision.key(suite, CorpusRevision.sha256(text)),
            fixture: suite === UboCorpusSuite.Fixture,
            records: lines.filter((line) => line.active !== false && line.text.trim() !== ''),
        };
    }
}
