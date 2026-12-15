import { type PlatformEntry, platformsConfig } from '@adguard/filters-compiler';

import { type ResolvedLineRecord } from '../lines';
import { type CorpusFileRequest, CorpusFileRole, type CorpusLock } from '../lock';

import {
    AdGuardBaseProvider,
    type AdGuardFilterMetadata,
    type AdGuardFilterRevision,
    type AdGuardGenerateResult,
} from './adguard-base-provider';

/**
 * FiltersRegistry platforms with directly reproducible text outputs.
 */
export enum AdGuardEnginePlatform {
    Windows = 'windows',
    Chromium = 'chromium',
    ChromiumMv3 = 'chromium-mv3',
    Firefox = 'firefox',
}

/**
 * One intermediate and platform output pair.
 */
export interface AdGuardPlatformPair {
    /**
     * Numeric FiltersRegistry filter identifier.
     */
    filterId: number;

    /**
     * FiltersRegistry filter directory.
     */
    filterDirectory: string;

    /**
     * Public platform name.
     */
    platform: AdGuardEnginePlatform;

    /**
     * Exact FiltersCompiler platform configuration.
     */
    configuration: PlatformEntry;

    /**
     * Intermediate source path.
     */
    intermediatePath: string;

    /**
     * Metadata source path.
     */
    metadataPath: string;

    /**
     * Revision source path.
     */
    revisionPath: string;

    /**
     * Generated platform output path.
     */
    outputPath: string;
}

/**
 * Input for one generated platform pair.
 */
export interface AdGuardEngineGenerateInput {
    /**
     * Matrix pair to generate.
     */
    pair: AdGuardPlatformPair;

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
}

const FILTER_DIRECTORIES: Readonly<Record<number, string>> = {
    1: 'filter_1_Russian',
    2: 'filter_2_Base',
    3: 'filter_3_Spyware',
    4: 'filter_4_Social',
    7: 'filter_7_Japanese',
    11: 'filter_11_Mobile',
    14: 'filter_14_Annoyances',
    17: 'filter_17_TrackParam',
    18: 'filter_18_Annoyances_Cookies',
    19: 'filter_19_Annoyances_Popups',
    21: 'filter_21_Annoyances_Other',
    22: 'filter_22_Annoyances_Widgets',
    224: 'filter_224_Chinese',
};

const ALL_FILTER_IDS = Object.keys(FILTER_DIRECTORIES).map(Number).sort((left, right) => left - right);
const WITHOUT_ANNOYANCE_PARTS = ALL_FILTER_IDS.filter((id) => ![18, 19, 21, 22].includes(id));
const WITHOUT_COMBINED_ANNOYANCES = ALL_FILTER_IDS.filter((id) => id !== 14);
const COMMON_PLATFORM_FILTER_IDS = ALL_FILTER_IDS.filter((id) => ![18, 19, 21, 22].includes(id));
const PLATFORM_DEFINITIONS: ReadonlyArray<{
    platform: AdGuardEnginePlatform;
    configuration: PlatformEntry;
    outputDirectory: string;
    filterIds: number[];
}> = [
    {
        platform: AdGuardEnginePlatform.Windows,
        configuration: platformsConfig.WINDOWS,
        outputDirectory: 'windows',
        filterIds: ALL_FILTER_IDS,
    },
    {
        platform: AdGuardEnginePlatform.Chromium,
        configuration: platformsConfig.EXTENSION_CHROMIUM,
        outputDirectory: 'extension/chromium',
        filterIds: ALL_FILTER_IDS,
    },
    {
        platform: AdGuardEnginePlatform.ChromiumMv3,
        configuration: platformsConfig.EXTENSION_CHROMIUM_MV3,
        outputDirectory: 'extension/chromium-mv3',
        filterIds: WITHOUT_COMBINED_ANNOYANCES.filter((id) => ![18, 19, 21, 22].includes(id)),
    },
    {
        platform: AdGuardEnginePlatform.Firefox,
        configuration: platformsConfig.EXTENSION_FIREFOX,
        outputDirectory: 'extension/firefox',
        filterIds: COMMON_PLATFORM_FILTER_IDS,
    },
];

/**
 * Generic AdGuard intermediate and platform output provider.
 */
export class AdGuardEngineProvider {
    /**
     * All 43 verified pairs. Suites select either list 14 or lists 18, 19, 21, and 22.
     */
    public static readonly pairs: readonly AdGuardPlatformPair[] = AdGuardEngineProvider.makePairs(ALL_FILTER_IDS);

    /**
     * Requests for the default suite, which selects list 14 and no annoyance parts.
     */
    public static readonly lockRequests: CorpusFileRequest[] = AdGuardEngineProvider.requestsForPairs(
        AdGuardEngineProvider.pairs.filter((pair) => ![18, 19, 21, 22].includes(pair.filterId)),
    );

    /**
     * Returns one matrix pair by its public identifiers.
     *
     * @param filterDirectory FiltersRegistry filter directory.
     * @param platform Public platform name.
     *
     * @returns Matching pair or undefined.
     */
    public static findPair(
        filterDirectory: string,
        platform: string,
    ): AdGuardPlatformPair | undefined {
        return AdGuardEngineProvider.pairs.find((pair) => (
            pair.filterDirectory === filterDirectory && pair.platform === platform
        ));
    }

    /**
     * Returns the provider-owned Diff-Path configuration key.
     *
     * @param pair Matrix pair.
     *
     * @returns Key in the corpus lock provider record.
     */
    public static configurationKey(pair: AdGuardPlatformPair): string {
        if (pair.filterId === 2 && pair.platform === AdGuardEnginePlatform.Windows) {
            return 'adguard-base-windows';
        }
        return `adguard-engine-${pair.platform}-${pair.filterId}`;
    }

    /**
     * Reads independent header configuration for one pair.
     *
     * @param lock Corpus lock.
     * @param pair Matrix pair.
     *
     * @returns Complete optional Diff-Path line.
     */
    public static getDiffPath(lock: CorpusLock, pair: AdGuardPlatformPair): string | undefined {
        const key = AdGuardEngineProvider.configurationKey(pair);
        const configuration = lock.providers[key];
        if (!configuration) {
            throw new Error(`AdGuard platform provider configuration is missing: ${key}`);
        }
        return configuration.diffPath;
    }

    /**
     * Generates one complete platform output with source provenance.
     *
     * @param input Pair and generation inputs.
     *
     * @returns Generated text and resolved body records.
     */
    public static generate(input: AdGuardEngineGenerateInput): AdGuardGenerateResult {
        return AdGuardBaseProvider.generate({
            intermediate: input.intermediate,
            metadata: input.metadata,
            revision: input.revision,
            diffPath: input.diffPath,
            sources: input.sources,
            sourcePath: input.pair.intermediatePath,
            platformConfiguration: input.pair.configuration,
        });
    }

    /**
     * Builds lock requests for a non-overlapping pair selection.
     *
     * @param pairs Pairs to acquire.
     *
     * @returns Unique requests in deterministic order.
     */
    public static requestsForPairs(pairs: readonly AdGuardPlatformPair[]): CorpusFileRequest[] {
        const requests = new Map<string, CorpusFileRequest>();
        const add = (path: string, role: CorpusFileRole): void => {
            requests.set(path, { repository: 'FiltersRegistry', path, role });
        };
        for (const pair of pairs) {
            add(pair.intermediatePath, CorpusFileRole.AdGuardIntermediate);
            add(pair.metadataPath, CorpusFileRole.AdGuardMetadata);
            add(pair.revisionPath, CorpusFileRole.AdGuardRevision);
            add(pair.outputPath, CorpusFileRole.AdGuardPlatform);
        }
        return [...requests.values()].sort((left, right) => left.path.localeCompare(right.path));
    }

    /**
     * Returns resolved records for callers that only need the body.
     *
     * @param input Pair and generation inputs.
     *
     * @returns Resolved body records.
     */
    public static records(input: AdGuardEngineGenerateInput): ResolvedLineRecord[] {
        return AdGuardEngineProvider.generate(input).records;
    }

    /**
     * Creates matrix entries in platform and filter order.
     *
     * @param allowedFilterIds Filters permitted in this matrix.
     *
     * @returns Complete matrix pairs.
     */
    private static makePairs(allowedFilterIds: number[]): AdGuardPlatformPair[] {
        const allowed = new Set(allowedFilterIds);
        const pairs: AdGuardPlatformPair[] = [];
        for (const definition of PLATFORM_DEFINITIONS) {
            for (const filterId of definition.filterIds) {
                if (!allowed.has(filterId)) {
                    continue;
                }
                const filterDirectory = FILTER_DIRECTORIES[filterId];
                pairs.push({
                    filterId,
                    filterDirectory,
                    platform: definition.platform,
                    configuration: definition.configuration,
                    intermediatePath: `filters/${filterDirectory}/filter.txt`,
                    metadataPath: `filters/${filterDirectory}/metadata.json`,
                    revisionPath: `filters/${filterDirectory}/revision.json`,
                    outputPath: `platforms/${definition.outputDirectory}/filters/${filterId}.txt`,
                });
            }
        }
        return pairs;
    }
}

/**
 * Filter identifiers available to a suite without overlapping annoyance lists.
 */
export const ADGUARD_SUITE_FILTER_IDS = {
    combined: WITHOUT_ANNOYANCE_PARTS,
    parts: WITHOUT_COMBINED_ANNOYANCES,
} as const;
