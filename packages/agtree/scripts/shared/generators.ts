/* eslint-disable no-await-in-loop -- Adapters and documents are wrapped sequentially in stable source order. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * Available generated corpus sizes.
 */
export enum GeneratorSuite {
    Small = 'small',
    Full = 'full',
}

/**
 * Synthetic rule families that are absent or rare in acquired lists.
 */
export enum SyntheticSet {
    Invalid = 'invalid',
    Host = 'host',
    AglintComment = 'aglint-comment',
    Agent = 'agent',
    RegexDomain = 'regex-domain',
    EscapedDelimiter = 'escaped-delimiter',
    ScriptletException = 'scriptlet-exception',
    Metadata = 'metadata',
    LineEndings = 'line-endings',
}

/**
 * Worst-case shapes calibrated from acquired-list maxima.
 */
export enum WorstCaseShape {
    LongLine = 'long-line',
    CosmeticDomains = 'cosmetic-domains',
    ModifierDomains = 'modifier-domains',
    Modifiers = 'modifiers',
    ScriptletArguments = 'scriptlet-arguments',
    Backslashes = 'backslashes',
}

/**
 * Multipliers applied to the acquired-list maxima.
 */
export enum WorstCaseScale {
    Real = 1,
    Four = 4,
    Sixteen = 16,
}

/**
 * External generator kinds supplied by AG-63810.
 */
export enum CorpusAdapterKind {
    Mutation = 'mutation',
    Padding = 'padding',
    Adversarial = 'adversarial',
}

/**
 * Physical line ending used by a generated document.
 */
export enum GeneratedLineEnding {
    Lf = '\n',
    Crlf = '\r\n',
}

/**
 * Deterministic source identity for one generated document.
 */
export interface GeneratedCorpusProvenance {
    /**
     * Owning issue or integrated source project.
     */
    source: string;

    /**
     * Stable generator or external adapter identifier.
     */
    generator: string;

    /**
     * Synthetic family, worst-case shape, or external corpus kind.
     */
    kind: SyntheticSet | WorstCaseShape | CorpusAdapterKind;

    /**
     * Exact generation seed.
     */
    seed: string;

    /**
     * Zero-based document index within the complete generation invocation.
     */
    index: number;

    /**
     * Maximum multiplier, or null outside worst-case generation.
     */
    scale: WorstCaseScale | null;

    /**
     * Original source identity, or null for local synthetic documents.
     */
    origin: string | null;
}

/**
 * Trusted file identity available without reading generated contents.
 */
export interface GeneratedCorpusCatalogEntry {
    /**
     * POSIX-style cache-relative file name.
     */
    name: string;

    /**
     * Deterministic generation identity.
     */
    provenance: GeneratedCorpusProvenance;
}

/**
 * One complete generated corpus document.
 */
export interface GeneratedCorpusDocument extends GeneratedCorpusCatalogEntry {
    /**
     * Exact UTF-8 source text, including line endings and any BOM.
     */
    text: string;
}

/**
 * Options for local synthetic and worst-case generation.
 */
export interface SeededGeneratorOptions {
    /**
     * Seed recorded in provenance and used for local variation.
     */
    seed?: string;

    /**
     * Small synthetic-only suite or the full worst-case suite.
     */
    suite?: GeneratorSuite;
}

/**
 * Inputs passed through to an external corpus adapter.
 */
export interface CorpusAdapterContext {
    /**
     * Exact generation seed.
     */
    seed: string;
}

/**
 * One content-free catalog entry supplied by an AG-63810 generator.
 */
export interface ExternalCorpusCatalogEntry {
    /**
     * Adapter-local POSIX-style file name.
     */
    name: string;

    /**
     * Adapter-local source identity.
     */
    origin: string;
}

/**
 * One document supplied by an integrated AG-63810 generator.
 */
export interface ExternalCorpusDocument extends ExternalCorpusCatalogEntry {
    /**
     * Exact source text without any wrapper changes.
     */
    text: string;
}

/**
 * Streaming boundary for an AG-63810 corpus implementation.
 */
export interface CorpusAdapter {
    /**
     * Stable adapter identifier.
     */
    id: string;

    /**
     * Wrapped corpus kind.
     */
    kind: CorpusAdapterKind;

    /**
     * Source implementation revision used for cache identity.
     */
    revision: string;

    /**
     * Returns trusted file identities without reading source document contents.
     *
     * @param context Generation inputs shared with local generators.
     *
     * @returns Catalog entries in deterministic adapter order.
     */
    catalog(
        context: CorpusAdapterContext,
    ): Iterable<ExternalCorpusCatalogEntry> | AsyncIterable<ExternalCorpusCatalogEntry>;

    /**
     * Generates source documents without copying them into this implementation.
     *
     * @param context Generation inputs shared with local generators.
     *
     * @returns Source documents in deterministic adapter order.
     */
    generate(context: CorpusAdapterContext): Iterable<ExternalCorpusDocument> | AsyncIterable<ExternalCorpusDocument>;
}

/**
 * Seed used when a caller does not select one.
 */
export const DEFAULT_GENERATOR_SEED = '20261211';

/**
 * Source identity recorded in the provenance and in the cache key of local documents.
 */
export const GENERATOR_SOURCE = 'AG-63808';

const SYNTHETIC_SETS = [
    SyntheticSet.Invalid,
    SyntheticSet.Host,
    SyntheticSet.AglintComment,
    SyntheticSet.Agent,
    SyntheticSet.RegexDomain,
    SyntheticSet.EscapedDelimiter,
    SyntheticSet.ScriptletException,
    SyntheticSet.Metadata,
] as const;
const WORST_CASE_SHAPES = [
    WorstCaseShape.LongLine,
    WorstCaseShape.CosmeticDomains,
    WorstCaseShape.ModifierDomains,
    WorstCaseShape.Modifiers,
    WorstCaseShape.ScriptletArguments,
    WorstCaseShape.Backslashes,
] as const;
const WORST_CASE_SCALES = [WorstCaseScale.Real, WorstCaseScale.Four, WorstCaseScale.Sixteen] as const;

/**
 * Seeded synthetic documents and streaming wrappers for integrated corpora.
 */
export class SeededGenerators {
    /**
     * Gets the implementation revision used in the cache key of generated documents.
     *
     * The revision is the hash of this module, which has no local imports. Every generator change therefore
     * selects a new cache directory, and nobody has to update a version constant.
     *
     * @returns Implementation revision.
     */
    public static revision(): string {
        const source = readFileSync(new URL(import.meta.url));
        return `seeded-generators/${createHash('sha256').update(source).digest('hex')}`;
    }

    /**
     * Generates local documents in stable suite order.
     *
     * @param options Seed and suite selection.
     *
     * @returns Lazy documents without cache or network access.
     *
     * @yields One local generated document.
     */
    public static* generate(options: SeededGeneratorOptions = {}): Generator<GeneratedCorpusDocument> {
        for (const entry of SeededGenerators.catalog(options)) {
            yield { ...entry, text: SeededGenerators.documentText(entry) };
        }
    }

    /**
     * Returns trusted local file identities without creating document contents.
     *
     * @param options Seed and suite selection.
     *
     * @returns Lazy content-free catalog entries.
     *
     * @yields One local catalog entry.
     */
    public static* catalog(options: SeededGeneratorOptions = {}): Generator<GeneratedCorpusCatalogEntry> {
        const seed = options.seed ?? DEFAULT_GENERATOR_SEED;
        const suite = options.suite ?? GeneratorSuite.Small;
        let index = 0;
        for (const entry of SeededGenerators.syntheticCatalog(seed)) {
            entry.provenance.index = index;
            index += 1;
            yield entry;
        }
        if (suite === GeneratorSuite.Full) {
            for (const scale of WORST_CASE_SCALES) {
                for (const entry of SeededGenerators.worstCaseCatalog(seed, scale)) {
                    entry.provenance.index = index;
                    index += 1;
                    yield entry;
                }
            }
        }
    }

    /**
     * Generates all six calibrated shapes at one exact multiplier.
     *
     * @param seed Exact generation seed.
     * @param scale Maximum multiplier.
     *
     * @returns One single-line document per shape.
     *
     * @yields One single-line worst-case document.
     */
    public static* worstCase(seed: string, scale: WorstCaseScale): Generator<GeneratedCorpusDocument> {
        for (const entry of SeededGenerators.worstCaseCatalog(seed, scale)) {
            yield { ...entry, text: SeededGenerators.documentText(entry) };
        }
    }

    /**
     * Wraps external AG-63810 documents without generating replacements.
     *
     * @param seed Exact generation seed passed to every adapter.
     * @param adapters Integrated sources in required output order.
     *
     * @returns Lazy wrapped documents in adapter and source order.
     *
     * @yields One wrapped external document.
     */
    public static async* wrap(
        seed: string,
        adapters: readonly CorpusAdapter[],
    ): AsyncGenerator<GeneratedCorpusDocument> {
        let index = 0;
        for (const adapter of adapters) {
            for await (const document of adapter.generate({ seed })) {
                yield {
                    ...SeededGenerators.wrappedEntry(seed, adapter, document, index),
                    text: document.text,
                };
                index += 1;
            }
        }
    }

    /**
     * Wraps content-free external catalogs without invoking document generators.
     *
     * @param seed Exact generation seed passed to every adapter.
     * @param adapters Integrated sources in required output order.
     *
     * @returns Lazy wrapped catalog entries in adapter and source order.
     *
     * @yields One wrapped external catalog entry.
     */
    public static async* wrapCatalog(
        seed: string,
        adapters: readonly CorpusAdapter[],
    ): AsyncGenerator<GeneratedCorpusCatalogEntry> {
        let index = 0;
        for (const adapter of adapters) {
            for await (const entry of adapter.catalog({ seed })) {
                yield SeededGenerators.wrappedEntry(seed, adapter, entry, index);
                index += 1;
            }
        }
    }

    /**
     * Combines local generation and integrated external sources.
     *
     * @param options Local generation options.
     * @param adapters Integrated sources in required output order.
     *
     * @returns Local documents followed by wrapped external documents.
     *
     * @yields One local or wrapped external document.
     */
    public static async* generateWithAdapters(
        options: SeededGeneratorOptions,
        adapters: readonly CorpusAdapter[],
    ): AsyncGenerator<GeneratedCorpusDocument> {
        let index = 0;
        for (const entry of SeededGenerators.catalog(options)) {
            entry.provenance.index = index;
            index += 1;
            yield { ...entry, text: SeededGenerators.documentText(entry) };
        }
        for await (const document of SeededGenerators.wrap(options.seed ?? DEFAULT_GENERATOR_SEED, adapters)) {
            document.provenance.index = index;
            index += 1;
            yield document;
        }
    }

    /**
     * Combines local and external catalogs without reading document contents.
     *
     * @param options Local generation options.
     * @param adapters Integrated sources in required output order.
     *
     * @returns Local catalog entries followed by wrapped external entries.
     *
     * @yields One local or wrapped external catalog entry.
     */
    public static async* catalogWithAdapters(
        options: SeededGeneratorOptions,
        adapters: readonly CorpusAdapter[],
    ): AsyncGenerator<GeneratedCorpusCatalogEntry> {
        let index = 0;
        for (const entry of SeededGenerators.catalog(options)) {
            entry.provenance.index = index;
            index += 1;
            yield entry;
        }
        for await (const entry of SeededGenerators.wrapCatalog(options.seed ?? DEFAULT_GENERATOR_SEED, adapters)) {
            entry.provenance.index = index;
            index += 1;
            yield entry;
        }
    }

    /**
     * Returns content-free worst-case identities at one multiplier.
     *
     * @param seed Exact generation seed.
     * @param scale Maximum multiplier.
     *
     * @returns Worst-case catalog entries in stable shape order.
     *
     * @yields One worst-case catalog entry.
     */
    private static* worstCaseCatalog(seed: string, scale: WorstCaseScale): Generator<GeneratedCorpusCatalogEntry> {
        for (let index = 0; index < WORST_CASE_SHAPES.length; index += 1) {
            const shape = WORST_CASE_SHAPES[index];
            yield {
                name: `worst-case/${shape}-${scale}x.txt`,
                provenance: {
                    source: GENERATOR_SOURCE,
                    generator: shape,
                    kind: shape,
                    seed,
                    index,
                    scale,
                    origin: null,
                },
            };
        }
    }

    /**
     * Creates exact text for a local catalog entry.
     *
     * @param entry Local content-free catalog entry.
     *
     * @returns Exact source text, including its final line ending.
     */
    private static documentText(entry: GeneratedCorpusCatalogEntry): string {
        const { kind, scale, seed } = entry.provenance;
        if (Object.values(WorstCaseShape).includes(kind as WorstCaseShape)) {
            return `${SeededGenerators.worstCaseText(seed, kind as WorstCaseShape, scale!)}\n`;
        }
        if (kind === SyntheticSet.LineEndings) {
            const lines = [
                `! Title: Seeded line endings ${SeededGenerators.token(seed, 'line-ending-title')}`,
                `||${SeededGenerators.domain(seed, 'line-ending-network', 0)}^`,
                `${SeededGenerators.domain(seed, 'line-ending-cosmetic', 0)}##.advert`,
            ];
            const ending = entry.name.endsWith('-lf.txt') ? GeneratedLineEnding.Lf : GeneratedLineEnding.Crlf;
            const bom = entry.name.endsWith('-bom.txt') ? '\uFEFF' : '';
            return `${bom}${lines.join(ending)}${ending}`;
        }
        const lines = SeededGenerators.syntheticLines(seed, kind as Exclude<SyntheticSet, SyntheticSet.LineEndings>);
        return `${lines.join(GeneratedLineEnding.Lf)}${GeneratedLineEnding.Lf}`;
    }

    /**
     * Wraps one external identity while preserving its source text identity.
     *
     * @param seed Exact generation seed.
     * @param adapter Source adapter.
     * @param entry External source identity.
     * @param index Whole-invocation document index.
     *
     * @returns Wrapped content-free catalog entry.
     */
    private static wrappedEntry(
        seed: string,
        adapter: CorpusAdapter,
        entry: ExternalCorpusCatalogEntry,
        index: number,
    ): GeneratedCorpusCatalogEntry {
        return {
            name: `ag-63810/${adapter.kind}/${adapter.id}/${entry.name}`,
            provenance: {
                source: 'AG-63810',
                generator: adapter.id,
                kind: adapter.kind,
                seed,
                index,
                scale: null,
                origin: `${adapter.revision}:${entry.origin}`,
            },
        };
    }

    /**
     * Generates content-free synthetic sets and physical line-ending variants.
     *
     * @param seed Exact generation seed.
     *
     * @returns Synthetic catalog entries in stable family order.
     *
     * @yields One synthetic catalog entry.
     */
    private static* syntheticCatalog(seed: string): Generator<GeneratedCorpusCatalogEntry> {
        let index = 0;
        for (const set of SYNTHETIC_SETS) {
            yield {
                name: `synthetic/${set}.txt`,
                provenance: {
                    source: GENERATOR_SOURCE,
                    generator: `synthetic/${set}`,
                    kind: set,
                    seed,
                    index,
                    scale: null,
                    origin: null,
                },
            };
            index += 1;
        }

        const variants = ['lf', 'crlf', 'crlf-bom'];
        for (const suffix of variants) {
            yield {
                name: `synthetic/line-endings-${suffix}.txt`,
                provenance: {
                    source: GENERATOR_SOURCE,
                    generator: `synthetic/${SyntheticSet.LineEndings}`,
                    kind: SyntheticSet.LineEndings,
                    seed,
                    index,
                    scale: null,
                    origin: null,
                },
            };
            index += 1;
        }
    }

    /**
     * Creates seeded lines for one small synthetic family.
     *
     * @param seed Exact generation seed.
     * @param set Synthetic family.
     *
     * @returns Source lines without line terminators.
     */
    private static syntheticLines(seed: string, set: Exclude<SyntheticSet, SyntheticSet.LineEndings>): string[] {
        const domain = (index: number): string => SeededGenerators.domain(seed, set, index);
        const token = SeededGenerators.token(seed, set);
        switch (set) {
            case SyntheticSet.Invalid:
                return [
                    `||${domain(0)}^$`,
                    `||${domain(1)}^$,`,
                    '@@',
                    `${domain(2)}#%#//scriptlet('abort-on-property-read', 'a`,
                    `${domain(3)}##`,
                    `${domain(4)}$$`,
                    '!#if (adguard && ',
                    `${domain(5)}##+js(`,
                    `||${domain(6)}^$domain=`,
                    `[$path=/x]${domain(7)}##`,
                ];
            case SyntheticSet.Host:
                return [
                    `0.0.0.0 ${domain(0)}`,
                    `127.0.0.1 ${domain(1)} ${domain(2)}`,
                    `::1 ${domain(3)}`,
                    `192.0.2.1 ${domain(4)} # seeded host ${token}`,
                ];
            case SyntheticSet.AglintComment:
                return [
                    `! aglint ${token}`,
                    `! aglint-disable seeded-rule-${token}`,
                    `! aglint-enable seeded-rule-${token}`,
                    `! aglint-disable-next-line seeded-rule-${token}`,
                ];
            case SyntheticSet.Agent:
                return [
                    '[Adblock Plus 2.0]',
                    '[AdGuard]',
                    '[uBlock Origin]',
                    '[AdGuard; uBlock Origin 1.50]',
                ];
            case SyntheticSet.RegexDomain:
                return [
                    String.raw`||${domain(0)}^$domain=/example\.(com|org)$/`,
                    String.raw`||${domain(1)}^$domain=/(^|\.)example\.org$/`,
                    String.raw`@@||${domain(2)}^$domain=~/example\.com$/`,
                    String.raw`||${domain(3)}^$script,domain=/example\.(com|org)$/`,
                ];
            case SyntheticSet.EscapedDelimiter:
                return [
                    String.raw`||${domain(0)}^$replace=/a\,b\/c\$/d/g`,
                    String.raw`||${domain(1)}^$removeparam=/^utm_\,/`,
                    String.raw`||${domain(2)}^$csp=script-src 'self' example.com`,
                    String.raw`||${domain(3)}^$replace=/x\,\/\$/y/g`,
                ];
            case SyntheticSet.ScriptletException:
                return [
                    `${domain(0)}#@%#//scriptlet('set-constant', 'seeded.${token}', 'true')`,
                    `${domain(1)}#@#+js(set-constant, seeded.${token}, true)`,
                    `${domain(2)}#@$#log '${token}'`,
                ];
            case SyntheticSet.Metadata:
                return [
                    `! Title: Seeded corpus ${token}`,
                    `! Description: Offline synthetic inputs ${token}`,
                    '! Version: 1',
                    `! Last modified: 2026-12-11T00:00:00Z ${token}`,
                    `! Homepage: https://example.com/${token}`,
                    `! Checksum: ${token}`,
                ];
            default:
                throw new Error(`Unsupported synthetic set: ${set}`);
        }
    }

    /**
     * Creates one calibrated worst-case line.
     *
     * @param seed Exact generation seed.
     * @param shape Worst-case shape.
     * @param scale Maximum multiplier.
     *
     * @returns Single-line source text.
     */
    private static worstCaseText(seed: string, shape: WorstCaseShape, scale: WorstCaseScale): string {
        if (shape === WorstCaseShape.LongLine) {
            const prefix = '||example.com/';
            const filler = SeededGenerators.token(seed, shape);
            const length = 30_388 * scale - prefix.length;
            return `${prefix}${filler.repeat(Math.ceil(length / filler.length)).slice(0, length)}`;
        }
        if (shape === WorstCaseShape.CosmeticDomains) {
            const domains = Array.from({ length: 1918 * scale }, (_, index) => (
                SeededGenerators.domain(seed, shape, index)
            ));
            return `${domains.join(',')}##.advert`;
        }
        if (shape === WorstCaseShape.ModifierDomains) {
            const domains = Array.from({ length: 1379 * scale }, (_, index) => (
                SeededGenerators.domain(seed, shape, index)
            ));
            return `||ads.example.com^$script,domain=${domains.join('|')}`;
        }
        if (shape === WorstCaseShape.Modifiers) {
            const modifiers = Array.from({ length: 10 * scale }, (_, index) => (
                `key${index}=value${SeededGenerators.token(seed, `${shape}:${index}`)}`
            ));
            return `||example.com^$${modifiers.join(',')}`;
        }
        if (shape === WorstCaseShape.ScriptletArguments) {
            const args = Array.from({ length: 11 * scale }, (_, index) => `'arg${index}'`);
            return `example.com#%#//scriptlet('log', ${args.join(', ')})`;
        }
        const backslashes = '\\,'.repeat(184 * scale);
        return `||example.com^$replace=/${backslashes}/x/g`;
    }

    /**
     * Creates a stable example.com or example.org subdomain.
     *
     * @param seed Exact generation seed.
     * @param generator Generator identity.
     * @param index Zero-based domain index.
     *
     * @returns Seeded local domain.
     */
    private static domain(seed: string, generator: string, index: number): string {
        const token = SeededGenerators.token(seed, `${generator}:${index}`);
        const suffix = index % 2 === 0 ? 'example.com' : 'example.org';
        return `d${index.toString(36)}-${token}.${suffix}`;
    }

    /**
     * Hashes arbitrary seed text into a stable eight-character token.
     *
     * @param seed Exact generation seed.
     * @param key Local value identity.
     *
     * @returns Lowercase FNV-1a token.
     */
    private static token(seed: string, key: string): string {
        const input = `${seed}\0${key}`;
        let hash = 0x811C9DC5;
        for (let index = 0; index < input.length; index += 1) {
            hash ^= input.charCodeAt(index);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash.toString(16).padStart(8, '0');
    }
}
