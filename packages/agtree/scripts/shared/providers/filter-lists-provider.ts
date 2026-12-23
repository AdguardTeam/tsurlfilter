import { type CorpusFileRequest, CorpusFileRole } from '../lock';

/**
 * Repositories of the public filter lists. The values are the repository keys of the lock.
 */
export enum FilterListRepository {
    FiltersRegistry = 'FiltersRegistry',
    AdguardFilters = 'AdguardFilters',
    UAssets = 'uAssets',
}

/**
 * Rule that selects the lists of one repository.
 */
interface FilterListPattern {
    /**
     * Repository-relative path of a list.
     */
    readonly path: RegExp;

    /**
     * Role of the selected files.
     */
    readonly role: CorpusFileRole;
}

/**
 * List locations: the compiled lists of FiltersRegistry, the authored sections of AdguardFilters, and the uAssets
 * lists.
 */
const PATTERNS: Readonly<Record<FilterListRepository, readonly FilterListPattern[]>> = {
    [FilterListRepository.FiltersRegistry]: [
        { path: /^filters\/filter_\d+_[^/]+\/filter\.txt$/, role: CorpusFileRole.AdGuardIntermediate },
        { path: /^filters\/ThirdParty\/filter_\d+_[^/]+\/filter\.txt$/, role: CorpusFileRole.AdGuardThirdParty },
    ],
    [FilterListRepository.AdguardFilters]: [
        { path: /\/(?:common-)?sections\/(?:[^/]+\/)*[^/]+\.txt$/, role: CorpusFileRole.AdGuardAuthored },
    ],
    [FilterListRepository.UAssets]: [
        // `badlists.txt` contains the addresses of lists that uBO refuses, not filter rules.
        { path: /^filters\/(?!badlists\.txt$)[^/]+\.txt$/, role: CorpusFileRole.UboList },
        { path: /^thirdparties\/(?:[^/]+\/)+[^/]+\.txt$/, role: CorpusFileRole.UboList },
    ],
};

/**
 * Selection of the public filter lists for the list differential.
 */
export class FilterListsProvider {
    /**
     * Selects the filter lists of one repository.
     *
     * @param repository Repository key of the lock.
     * @param paths Repository-relative paths of all files.
     *
     * @returns File requests ordered by path.
     *
     * @throws Error when the repository has no list pattern.
     */
    public static select(repository: string, paths: readonly string[]): CorpusFileRequest[] {
        if (!Object.hasOwn(PATTERNS, repository)) {
            throw new Error(`Unknown filter list repository: ${repository}`);
        }
        const patterns = PATTERNS[repository as FilterListRepository];
        return [...paths].sort().flatMap((path) => {
            const pattern = patterns.find((candidate) => candidate.path.test(path));
            return pattern ? [{ repository, path, role: pattern.role }] : [];
        });
    }
}
