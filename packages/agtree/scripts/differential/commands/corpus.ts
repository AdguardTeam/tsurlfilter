import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LineSplitter } from '../../shared/lines';
import { ConversionStressGenerator } from '../conversion-stress';

import { OfflineCorpusError } from './corpus-error';
import { OfflineMutationAdapter } from './corpus-mutation';
import { OfflinePaddingAdapter } from './corpus-padding';
import { CorpusRevision } from './revision';

export { OfflineCorpusError };

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURE_DIRECTORY = path.join('test', 'fixtures');

/**
 * Exact seed shared by every deterministic offline corpus derivation.
 */
export const OFFLINE_CORPUS_SEED = 'ag-63808-offline/1';

/**
 * Maximum number of cosmetic source rules used by the conversion-stress suite.
 */
export const OFFLINE_CONVERSION_SOURCE_LIMIT = 512;

const CONVERTER_GENERATOR_REVISION = 'conversion-stress/1';

/**
 * Committed real-corpus fixture descriptors and their reviewed line counts.
 */
export interface OfflineCorpusFixtureDescriptor {
    /**
     * File name below `test/fixtures`.
     */
    readonly name: string;

    /**
     * Stable corpus name used in reports.
     */
    readonly corpusName: string;

    /**
     * Reviewed source line count.
     */
    readonly expectedLines: number;
}

/**
 * Committed real-corpus fixtures compared by the offline command.
 */
export const OFFLINE_CORPUS_FIXTURES: readonly OfflineCorpusFixtureDescriptor[] = [
    {
        name: 'ag-base.txt',
        corpusName: 'fixtures/ag-base.txt',
        expectedLines: 164_324,
    },
    {
        name: 'ubo-filters.txt',
        corpusName: 'fixtures/ubo-filters.txt',
        expectedLines: 10_880,
    },
];

/**
 * Offline corpus suites compared by command-line tests.
 */
export enum OfflineSuite {
    Fixtures = 'fixtures',
    Mutants = 'mutants',
    Padding = 'padding',
    Conversion = 'conversion',
}

/**
 * Committed fixture input used to derive deterministic variants.
 */
export interface OfflineFixture {
    /**
     * Stable fixture path with a fixtures/ prefix.
     */
    readonly name: string;

    /**
     * Exact fixture source text.
     */
    readonly text: string;
}

/**
 * Stable provenance for one compared document.
 */
export interface OfflineDocumentProvenance {
    /**
     * Owning issue or source project.
     */
    readonly source: string;

    /**
     * Stable fixture, adapter, or generator identifier.
     */
    readonly generator: string;

    /**
     * Committed fixture, mutation, padding, or conversion kind.
     */
    readonly kind: string;

    /**
     * Exact deterministic generation seed.
     */
    readonly seed: string;

    /**
     * Zero-based document index within the loaded corpus.
     */
    readonly index: number;

    /**
     * Source content and generator identity, or null for committed fixtures.
     */
    readonly origin: string | null;

    /**
     * Full SHA-256 digest of the original committed fixture contents.
     */
    readonly sourceSha256: string;
}

/**
 * One offline document and its stable provenance.
 */
export interface OfflineDocument {
    /**
     * Stable document name used in reports.
     */
    readonly name: string;

    /**
     * Provenance file identifier.
     */
    readonly file: string;

    /**
     * Corpus revision key used in registry counts. It names the complete document, also after a line limit.
     */
    readonly revision: string;

    /**
     * Whether the document is a committed fixture.
     */
    readonly fixture: boolean;

    /**
     * Selected corpus suite.
     */
    readonly suite: OfflineSuite;

    /**
     * Exact document text.
     */
    readonly text: string;

    /**
     * Split source lines without terminators.
     */
    readonly lines: readonly string[];

    /**
     * Full SHA-256 digest of the exact document text.
     */
    readonly contentSha256: string;

    /**
     * Deterministic source identity for registry and report evidence.
     */
    readonly provenance: OfflineDocumentProvenance;
}

/**
 * Corpus loading options.
 */
export interface OfflineCorpusOptions {
    /**
     * AGTree package root. Defaults to this package.
     */
    readonly packageRoot?: string;

    /**
     * Selected offline suites.
     */
    readonly suites: readonly OfflineSuite[];

    /**
     * File names of the committed fixtures to read. Defaults to all of them.
     */
    readonly fixtures?: readonly string[];

    /**
     * Optional total line limit across all selected documents.
     */
    readonly limit?: number;

    /**
     * Exact generation seed for derived suites.
     */
    readonly seed?: string;
}

/**
 * In-memory corpus construction options.
 */
export interface OfflineCorpusBuildOptions {
    /**
     * Exact generation seed for derived suites.
     */
    readonly seed?: string;
}

/**
 * Mutable remaining-line and document-index state for one corpus build.
 */
interface OfflineCorpusState {
    /**
     * Remaining total line budget.
     */
    remaining: number;

    /**
     * Next document index.
     */
    index: number;
}

/**
 * One document append request.
 */
interface OfflineAppendInput {
    /**
     * Selected suite.
     */
    readonly suite: OfflineSuite;

    /**
     * Stable document name.
     */
    readonly name: string;

    /**
     * Exact document text.
     */
    readonly text: string;

    /**
     * Whether this is a committed fixture.
     */
    readonly fixture: boolean;

    /**
     * Optional derived revision pin.
     */
    readonly pin?: string;

    /**
     * Stable provenance.
     */
    readonly provenance: OfflineDocumentProvenance;
}

/**
 * Deterministic committed fixtures and derived mutant, padding, and conversion documents.
 */
export class OfflineCorpus {
    /**
     * Reads the committed real-corpus fixtures from disk.
     *
     * @param options Package root, suites, seed, and optional total line limit.
     *
     * @returns Stable documents in suite and fixture name order.
     *
     * @throws OfflineCorpusError when a committed fixture is missing.
     */
    public static load(options: OfflineCorpusOptions): OfflineDocument[] {
        const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
        const descriptors = OFFLINE_CORPUS_FIXTURES.filter(({ name }) => options.fixtures?.includes(name) ?? true);
        const fixtures = descriptors.map((descriptor) => {
            const fixturePath = path.join(packageRoot, FIXTURE_DIRECTORY, descriptor.name);
            if (!existsSync(fixturePath)) {
                throw new OfflineCorpusError(
                    `Missing committed corpus fixture: test/fixtures/${descriptor.name}`,
                );
            }
            return {
                name: descriptor.corpusName,
                text: readFileSync(fixturePath, 'utf8'),
            };
        });
        return OfflineCorpus.fromFixtures(fixtures, options.suites, options.limit, {
            seed: options.seed,
        });
    }

    /**
     * Builds documents from in-memory fixtures without disk or network access.
     *
     * @param fixtures Committed fixture inputs.
     * @param suites Selected offline suites.
     * @param limit Optional total line limit across all selected documents.
     * @param options Seed for deterministic derived documents.
     *
     * @returns Stable fixture, mutant, padding, and conversion documents.
     */
    public static fromFixtures(
        fixtures: readonly OfflineFixture[],
        suites: readonly OfflineSuite[],
        limit?: number,
        options: OfflineCorpusBuildOptions = {},
    ): OfflineDocument[] {
        const seed = options.seed ?? OFFLINE_CORPUS_SEED;
        let state: OfflineCorpusState = {
            remaining: limit === undefined ? Number.POSITIVE_INFINITY : limit,
            index: 0,
        };
        const documents: OfflineDocument[] = [];
        for (const fixture of fixtures) {
            const sourceSha256 = CorpusRevision.sha256(fixture.text);
            const basename = path.posix.basename(fixture.name);
            if (suites.includes(OfflineSuite.Fixtures)) {
                state = OfflineCorpus.append(state, documents, {
                    suite: OfflineSuite.Fixtures,
                    name: fixture.name,
                    text: fixture.text,
                    fixture: true,
                    provenance: {
                        source: 'AG-63808',
                        generator: 'committed-fixture',
                        kind: 'fixture',
                        seed: 'committed',
                        index: state.index,
                        origin: `test/fixtures/${basename}`,
                        sourceSha256,
                    },
                });
            }
            state = OfflineCorpus.appendDerived(state, documents, {
                suite: OfflineSuite.Mutants,
                name: `mutants/${basename}`,
                fixture,
                sourceSha256,
                seed,
                suites,
                adapter: new OfflineMutationAdapter([{
                    name: basename,
                    text: fixture.text,
                    sha256: sourceSha256,
                }]),
            });
            state = OfflineCorpus.appendDerived(state, documents, {
                suite: OfflineSuite.Padding,
                name: `padding/${basename}`,
                fixture,
                sourceSha256,
                seed,
                suites,
                adapter: new OfflinePaddingAdapter([{
                    name: basename,
                    text: fixture.text,
                    sha256: sourceSha256,
                }]),
            });
            if (suites.includes(OfflineSuite.Conversion) && state.remaining > 0) {
                const generated = ConversionStressGenerator.generate(
                    OfflineCorpus.conversionSources(fixture.text),
                );
                if (generated.length > 0) {
                    const pin = CorpusRevision.derivedPin(
                        sourceSha256,
                        CONVERTER_GENERATOR_REVISION,
                        seed,
                    );
                    state = OfflineCorpus.append(state, documents, {
                        suite: OfflineSuite.Conversion,
                        name: `conversion/${basename}`,
                        text: `${generated.join('\n')}\n`,
                        fixture: false,
                        pin,
                        provenance: {
                            source: 'AG-63808',
                            generator: 'conversion-stress',
                            kind: OfflineSuite.Conversion,
                            seed,
                            index: state.index,
                            origin: `${pin}:${fixture.name}`,
                            sourceSha256,
                        },
                    });
                }
            }
        }
        return documents;
    }

    /**
     * Keeps the first lines of a document.
     *
     * The digest belongs to the remaining text, and the revision key still names the complete document. A cut
     * document can therefore be checked against the registered counts of the complete one.
     *
     * @param document Complete document.
     * @param count Maximum number of lines to keep.
     *
     * @returns The same document when it fits, otherwise its cut copy.
     */
    public static cut(document: OfflineDocument, count: number): OfflineDocument {
        if (document.lines.length <= count) {
            return document;
        }
        const lines = document.lines.slice(0, count);
        const text = `${lines.join('\n')}\n`;
        return {
            ...document,
            text,
            lines,
            contentSha256: CorpusRevision.sha256(text),
        };
    }

    /**
     * Appends one deterministic adapter document when its suite is selected.
     *
     * @param state Remaining-line and index state.
     * @param documents Destination documents.
     * @param input Suite, name, source fixture, and selected suites.
     * @param input.suite Derived suite.
     * @param input.name Stable document name.
     * @param input.fixture Source fixture.
     * @param input.sourceSha256 Full source content digest.
     * @param input.seed Exact generation seed.
     * @param input.suites Selected suites.
     * @param input.adapter Deterministic adapter.
     *
     * @returns Updated remaining-line and index state.
     */
    private static appendDerived(
        state: OfflineCorpusState,
        documents: OfflineDocument[],
        input: {
            suite: OfflineSuite.Mutants | OfflineSuite.Padding;
            name: string;
            fixture: OfflineFixture;
            sourceSha256: string;
            seed: string;
            suites: readonly OfflineSuite[];
            adapter: OfflineMutationAdapter | OfflinePaddingAdapter;
        },
    ): OfflineCorpusState {
        if (!input.suites.includes(input.suite) || state.remaining <= 0) {
            return state;
        }
        const [document] = [...input.adapter.generate({ seed: input.seed })];
        const pin = CorpusRevision.derivedPin(
            input.sourceSha256,
            input.adapter.revision,
            input.seed,
        );
        return OfflineCorpus.append(state, documents, {
            suite: input.suite,
            name: input.name,
            text: document.text,
            fixture: false,
            pin,
            provenance: {
                source: 'AG-63808',
                generator: input.adapter.id,
                kind: input.suite,
                seed: input.seed,
                index: state.index,
                origin: `${pin}:${input.fixture.name}`,
                sourceSha256: input.sourceSha256,
            },
        });
    }

    /**
     * Appends one document, cut to the remaining lines, while maintaining the total line budget.
     *
     * @param state Remaining-line and index state.
     * @param documents Destination documents.
     * @param input Document text, provenance, and optional derived pin.
     * @param input.suite Selected suite.
     * @param input.name Stable document name.
     * @param input.text Exact document text.
     * @param input.fixture Whether this is a committed fixture.
     * @param input.pin Optional derived revision pin.
     * @param input.provenance Stable provenance.
     *
     * @returns Updated remaining-line and index state.
     */
    private static append(
        state: OfflineCorpusState,
        documents: OfflineDocument[],
        input: OfflineAppendInput,
    ): OfflineCorpusState {
        if (state.remaining <= 0) {
            return state;
        }
        const lines = LineSplitter.split(input.text);
        if (lines.length === 0) {
            return state;
        }
        const contentSha256 = CorpusRevision.sha256(input.text);
        const document = OfflineCorpus.cut({
            suite: input.suite,
            name: input.name,
            file: input.name,
            fixture: input.fixture,
            text: input.text,
            lines,
            contentSha256,
            revision: CorpusRevision.key(input.suite, contentSha256, input.pin),
            provenance: { ...input.provenance, index: state.index },
        }, state.remaining);
        documents.push(document);
        return {
            index: state.index + 1,
            remaining: state.remaining - document.lines.length,
        };
    }

    /**
     * Selects cosmetic source rules for the conversion-stress generator.
     *
     * @param text Exact fixture text.
     *
     * @returns Bounded cosmetic-looking source lines.
     */
    private static conversionSources(text: string): string[] {
        return LineSplitter.split(text)
            .filter((line) => /(?:##|#@#|#\$#|#@\$#|\$\$|\$@\$)/u.test(line))
            .slice(0, OFFLINE_CONVERSION_SOURCE_LIMIT);
    }
}
