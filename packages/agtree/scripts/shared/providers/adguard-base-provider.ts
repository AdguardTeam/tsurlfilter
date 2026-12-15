import { createHash } from 'node:crypto';

import { type PlatformEntry, platformsConfig } from '@adguard/filters-compiler';

import { LineSplitter, type ResolvedLineRecord } from '../lines';
import { type CorpusFileRequest, CorpusFileRole, type CorpusLock } from '../lock';
import { OperationStatus } from '../status';

import { AdGuardPlatformResolver } from './adguard-platform-resolver';

/**
 * FiltersRegistry metadata needed for the generated header.
 */
export interface AdGuardFilterMetadata {
    name: string;
    description: string;
    expires?: string;
}

/**
 * FiltersRegistry revision needed for the generated header.
 */
export interface AdGuardFilterRevision {
    version: string;
    timeUpdated: number;
}

/**
 * Input for AdGuard Base generation.
 */
export interface AdGuardGenerateInput {
    /**
     * Intermediate list text.
     */
    intermediate: string;

    /**
     * Filter metadata used by the generated header.
     */
    metadata: AdGuardFilterMetadata;

    /**
     * Filter revision used by the generated header.
     */
    revision: AdGuardFilterRevision;

    /**
     * Complete optional Diff-Path header line.
     */
    diffPath?: string;

    /**
     * Locked include sources keyed by repository-relative path.
     */
    sources?: Readonly<Record<string, string>>;

    /**
     * Repository-relative intermediate path used for provenance.
     */
    sourcePath?: string;

    /**
     * Exact FiltersCompiler platform configuration.
     */
    platformConfiguration?: PlatformEntry;
}

/**
 * Generated AdGuard Base output.
 */
export interface AdGuardGenerateResult {
    text: string;
    records: ResolvedLineRecord[];
}

/**
 * Full-output verification result.
 */
export interface AdGuardVerifyResult extends AdGuardGenerateResult {
    status: OperationStatus.Passed | OperationStatus.Failed;
    bytes: number;
    lines: number;
    firstDifference: number | null;
    generatedSha256: string;
    referenceSha256: string;
}

/**
 * AdGuard Base and windows provider.
 */
export class AdGuardBaseProvider {
    /**
     * Files needed to generate and verify this provider output.
     */
    public static readonly lockRequests: CorpusFileRequest[] = [
        {
            repository: 'FiltersRegistry',
            path: 'filters/filter_2_Base/filter.txt',
            role: CorpusFileRole.AdGuardIntermediate,
        },
        {
            repository: 'FiltersRegistry',
            path: 'filters/filter_2_Base/metadata.json',
            role: CorpusFileRole.AdGuardMetadata,
        },
        {
            repository: 'FiltersRegistry',
            path: 'filters/filter_2_Base/revision.json',
            role: CorpusFileRole.AdGuardRevision,
        },
        {
            repository: 'FiltersRegistry',
            path: 'platforms/windows/filters/2.txt',
            role: CorpusFileRole.AdGuardPlatform,
        },
    ];

    /**
     * Repository-relative intermediate path used for include provenance.
     */
    private static readonly sourcePath = AdGuardBaseProvider.lockRequests[0].path;

    /**
     * Reads independent Base generation configuration from a lock.
     *
     * @param lock Corpus lock.
     *
     * @returns Provider-owned generation configuration.
     */
    public static getGenerateConfiguration(lock: CorpusLock): Pick<AdGuardGenerateInput, 'diffPath'> {
        const configuration = lock.providers['adguard-base-windows'];
        if (!configuration) {
            throw new Error('AdGuard Base windows provider configuration is missing');
        }
        return { diffPath: configuration.diffPath };
    }

    /**
     * Generates the complete windows output, including its header.
     *
     * @param input Intermediate list and header inputs.
     *
     * @returns Generated text and resolved body records.
     */
    public static generate(input: AdGuardGenerateInput): AdGuardGenerateResult {
        const platformConfiguration = input.platformConfiguration ?? platformsConfig.WINDOWS;
        const records = AdGuardPlatformResolver.resolve(
            LineSplitter.withProvenance(input.sourcePath ?? AdGuardBaseProvider.sourcePath, input.intermediate),
            platformConfiguration,
            input.sources,
        );
        const rules = records.map((record) => record.out);
        const compilerHeader = AdGuardBaseProvider.makeHeader(
            input.metadata,
            input.revision,
            platformConfiguration,
        );
        if (input.diffPath !== undefined && !input.diffPath.startsWith('! Diff-Path: ')) {
            throw new Error('AdGuard Base Diff-Path must be a complete header line');
        }
        const header = input.diffPath ? [input.diffPath, ...compilerHeader] : compilerHeader;
        const checksum = AdGuardBaseProvider.calculateChecksum(header, rules);
        return {
            text: [checksum, ...header, ...rules].join('\r\n'),
            records,
        };
    }

    /**
     * Compares every generated byte with the pinned reference.
     *
     * @param input Generation inputs and pinned reference.
     *
     * @returns Verification status and the first differing byte.
     */
    public static verify(input: AdGuardGenerateInput & { reference: string }): AdGuardVerifyResult {
        const generated = AdGuardBaseProvider.generate(input);
        const generatedBuffer = Buffer.from(generated.text, 'utf8');
        const referenceBuffer = Buffer.from(input.reference, 'utf8');
        const commonLength = Math.min(generatedBuffer.length, referenceBuffer.length);
        let firstDifference: number | null = null;
        for (let index = 0; index < commonLength; index += 1) {
            if (generatedBuffer[index] !== referenceBuffer[index]) {
                firstDifference = index;
                break;
            }
        }
        if (firstDifference === null && generatedBuffer.length !== referenceBuffer.length) {
            firstDifference = commonLength;
        }
        return {
            ...generated,
            status: firstDifference === null ? OperationStatus.Passed : OperationStatus.Failed,
            bytes: generatedBuffer.length,
            lines: LineSplitter.split(generated.text).length,
            firstDifference,
            generatedSha256: createHash('sha256').update(generatedBuffer).digest('hex'),
            referenceSha256: createHash('sha256').update(referenceBuffer).digest('hex'),
        };
    }

    /**
     * Creates the same five metadata lines as FiltersCompiler.
     *
     * @param metadata Filter metadata.
     * @param revision Filter revision.
     * @param configuration Exact FiltersCompiler platform configuration.
     *
     * @returns Header lines without the checksum.
     */
    private static makeHeader(
        metadata: AdGuardFilterMetadata,
        revision: AdGuardFilterRevision,
        configuration: PlatformEntry,
    ): string[] {
        const expires = configuration.expires ?? metadata.expires;
        if (!expires) {
            throw new Error('AdGuard Base metadata has no expiration value');
        }
        const date = new Date(revision.timeUpdated);
        if (Number.isNaN(date.getTime())) {
            throw new Error('AdGuard Base revision has an invalid update time');
        }
        const timeUpdated = date.toISOString().replace(/\.\d{3}Z$/, '+00:00');
        return [
            `! Title: ${metadata.name}`,
            `! Description: ${metadata.description}`,
            `! Version: ${revision.version}`,
            `! TimeUpdated: ${timeUpdated}`,
            `! Expires: ${expires} (update frequency)`,
        ];
    }

    /**
     * Calculates the Adblock Plus checksum used by FiltersCompiler.
     *
     * @param header Header lines.
     * @param rules Resolved body lines.
     *
     * @returns Complete checksum line.
     */
    private static calculateChecksum(header: string[], rules: string[]): string {
        const content = [...header, ...rules].join('\n').replace(/\r/g, '').replace(/\n+/g, '\n');
        const checksum = createHash('md5').update(content).digest('base64').replace(/=+$/g, '');
        return `! Checksum: ${checksum}`;
    }
}
