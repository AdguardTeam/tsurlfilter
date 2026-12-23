import type { CaseParseOptions } from '../helpers/parse';

/**
 * Committed-corpus option sets.
 */
export enum CorpusOption {
    Default = 'default',
    Locations = 'locations',
    Bodies = 'bodies',
    BodiesLocations = 'bodies-locations',
    HostRules = 'host-rules',
    Raws = 'raws',
}

/**
 * Planned parse options for each corpus option set.
 */
export const CORPUS_OPTIONS: Readonly<Record<CorpusOption, CaseParseOptions>> = {
    [CorpusOption.Default]: {},
    [CorpusOption.Locations]: { locations: true },
    [CorpusOption.Bodies]: {
        bodies: {
            selectors: true,
            declarations: true,
            html: true,
        },
    },
    [CorpusOption.BodiesLocations]: {
        locations: true,
        bodies: {
            selectors: true,
            declarations: true,
            html: true,
        },
    },
    [CorpusOption.HostRules]: { hostRules: true },
    [CorpusOption.Raws]: { raws: true },
};

/**
 * Four option sets used for every ordinary mutation case.
 */
export const PRIMARY_CORPUS_OPTIONS = [
    CorpusOption.Default,
    CorpusOption.Locations,
    CorpusOption.Bodies,
    CorpusOption.BodiesLocations,
] as const;

/**
 * All option sets, including host rules and raw-source retention.
 */
export const ALL_CORPUS_OPTIONS = [
    ...PRIMARY_CORPUS_OPTIONS,
    CorpusOption.HostRules,
    CorpusOption.Raws,
] as const;

/**
 * Tells whether locations are requested in an option set.
 *
 * @param option Corpus option set.
 *
 * @returns Whether locations are active.
 */
export function corpusLocations(option: CorpusOption): boolean {
    return option === CorpusOption.Locations || option === CorpusOption.BodiesLocations;
}

/**
 * Tells whether body parsing is active in an option set.
 *
 * @param option Corpus option set.
 *
 * @returns Whether body parsing is active.
 */
export function corpusBodyParsing(option: CorpusOption): boolean {
    return option === CorpusOption.Bodies || option === CorpusOption.BodiesLocations;
}

/**
 * Returns the paired option set used by the location-neutrality check.
 *
 * @param option Corpus option set.
 *
 * @returns Paired option set.
 */
export function corpusLocationPair(option: CorpusOption): CorpusOption | null {
    if (option === CorpusOption.Default) {
        return CorpusOption.Locations;
    }
    if (option === CorpusOption.Bodies) {
        return CorpusOption.BodiesLocations;
    }
    return null;
}
