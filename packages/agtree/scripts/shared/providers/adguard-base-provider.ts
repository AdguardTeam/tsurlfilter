import { createHash } from 'node:crypto';

import { platformsConfig } from '@adguard/filters-compiler';

import { LineSplitter, type ResolvedLineRecord } from '../lines';
import { type CorpusFileRequest, CorpusFileRole, type CorpusLock } from '../lock';
import { OperationStatus } from '../status';

import { AdGuardPlatformResolver } from './adguard-platform-resolver';

/**
 * FiltersRegistry metadata needed for the generated header.
 */
export interface AdGuardFilterMetadata {
    /**
     * Filter name written to the header.
     */
    name: string;

    /**
     * Filter description written to the header.
     */
    description: string;

    /**
     * Default update frequency, if the platform does not override it.
     */
    expires?: string;

    /**
     * Filter trust level used for include exclusions. Defaults to low.
     */
    trustLevel?: string;
}

/**
 * FiltersRegistry revision needed for the generated header.
 */
export interface AdGuardFilterRevision {
    /**
     * Filter version string.
     */
    version: string;

    /**
     * Update time in milliseconds since the Unix epoch.
     */
    timeUpdated: number;
}

/**
 * Input for AdGuard Base generation.
 */
export interface AdGuardGenerateInput {
    /**
     * Intermediate filter text.
     */
    intermediate: string;

    /**
     * Filter metadata used for the header.
     */
    metadata: AdGuardFilterMetadata;

    /**
     * Filter revision used for the header.
     */
    revision: AdGuardFilterRevision;

    /**
     * Complete Diff-Path header line, if required.
     */
    diffPath?: string;

    /**
     * Locked include texts keyed by repository-relative path.
     */
    sources?: Readonly<Record<string, string>>;
}

/**
 * Generated AdGuard Base output.
 */
export interface AdGuardGenerateResult {
    /**
     * Complete generated filter text.
     */
    text: string;

    /**
     * Resolved body records in output order.
     */
    records: ResolvedLineRecord[];
}

/**
 * Full-output verification result.
 */
export interface AdGuardVerifyResult extends AdGuardGenerateResult {
    /**
     * Full-output comparison status.
     */
    status: OperationStatus.Passed | OperationStatus.Failed;

    /**
     * Generated output size in bytes.
     */
    bytes: number;

    /**
     * Generated output line count.
     */
    lines: number;

    /**
     * Zero-based index of the first differing byte, or null for equality.
     */
    firstDifference: number | null;

    /**
     * SHA-256 of the generated output.
     */
    generatedSha256: string;

    /**
     * SHA-256 of the reference output.
     */
    referenceSha256: string;
}

/**
 * AdGuard Base and windows provider.
 */
export class AdGuardBaseProvider {
    /**
     * Lock provider configuration key owned by this provider.
     */
    public static readonly providerKey = 'adguard-base-windows';

    /**
     * Lock repository holding the intermediate and its include inputs.
     */
    public static readonly sourceRepository = 'FiltersRegistry';

    /**
     * Files needed to generate and verify this provider output.
     */
    public static readonly lockRequests: CorpusFileRequest[] = [
        {
            repository: AdGuardBaseProvider.sourceRepository,
            path: 'filters/filter_2_Base/filter.txt',
            role: CorpusFileRole.AdGuardIntermediate,
        },
        {
            repository: AdGuardBaseProvider.sourceRepository,
            path: 'filters/filter_2_Base/metadata.json',
            role: CorpusFileRole.AdGuardMetadata,
        },
        {
            repository: AdGuardBaseProvider.sourceRepository,
            path: 'filters/filter_2_Base/revision.json',
            role: CorpusFileRole.AdGuardRevision,
        },
        {
            repository: AdGuardBaseProvider.sourceRepository,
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
        const configuration = lock.providers[AdGuardBaseProvider.providerKey];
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
        const records = AdGuardPlatformResolver.resolve(
            LineSplitter.withProvenance(AdGuardBaseProvider.sourcePath, input.intermediate),
            platformsConfig.WINDOWS,
            input.sources,
            {
                trustLevel: input.metadata.trustLevel,
                filterName: input.metadata.name,
            },
        );
        const rules = records.map((record) => record.out);
        const compilerHeader = AdGuardBaseProvider.makeHeader(input.metadata, input.revision);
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
     *
     * @returns Header lines without the checksum.
     */
    private static makeHeader(metadata: AdGuardFilterMetadata, revision: AdGuardFilterRevision): string[] {
        const expires = platformsConfig.WINDOWS.expires ?? metadata.expires;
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
