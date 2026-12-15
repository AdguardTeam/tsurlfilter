/**
 * Syntax family whose references resolve a discrepancy.
 */
export enum ReferenceSyntax {
    AdGuard = 'adguard',
    Ubo = 'ubo',
    Abp = 'abp',
    Shared = 'shared',
}

/**
 * Kind of authority in a reference hierarchy.
 */
export enum ReferenceAuthority {
    Documentation = 'documentation',
    Behavior = 'behavior',
    Contract = 'contract',
}

/**
 * One source in a reference hierarchy.
 */
export interface ReferenceSource {
    /**
     * Authority kind.
     */
    readonly authority: ReferenceAuthority;

    /**
     * Human-readable source name.
     */
    readonly name: string;

    /**
     * Source URL or contract identifier.
     */
    readonly reference: string;
}

const ADGUARD_REFERENCES: readonly ReferenceSource[] = [
    {
        authority: ReferenceAuthority.Documentation,
        name: 'AdGuard Knowledge Base and Scriptlets documentation',
        reference: 'https://adguard.com/kb/general/ad-filtering/create-own-filters/',
    },
    {
        authority: ReferenceAuthority.Behavior,
        name: 'AdGuard CoreLibs behavior',
        reference: 'AdGuard CoreLibs parsing behavior',
    },
    {
        authority: ReferenceAuthority.Contract,
        name: 'AGTree contract',
        reference: 'AGTree written contract',
    },
];

const UBO_REFERENCES: readonly ReferenceSource[] = [
    {
        authority: ReferenceAuthority.Documentation,
        name: 'uBlock Origin wiki',
        reference: 'https://github.com/gorhill/uBlock/wiki/Static-filter-syntax',
    },
    {
        authority: ReferenceAuthority.Behavior,
        name: 'uBlock Origin parser behavior',
        reference: 'https://github.com/gorhill/uBlock/blob/master/src/js/static-filtering-parser.js',
    },
    {
        authority: ReferenceAuthority.Contract,
        name: 'AGTree contract',
        reference: 'AGTree written contract',
    },
];

/**
 * Ordered references used to resolve implementation differences.
 */
export const REFERENCE_HIERARCHY: Record<ReferenceSyntax, readonly ReferenceSource[]> = {
    [ReferenceSyntax.AdGuard]: ADGUARD_REFERENCES,
    [ReferenceSyntax.Ubo]: UBO_REFERENCES,
    [ReferenceSyntax.Abp]: [
        {
            authority: ReferenceAuthority.Documentation,
            name: 'Adblock Plus documentation',
            reference: 'https://help.adblockplus.org/hc/en-us/sections/360000116533-How-to-write-filters',
        },
    ],
    [ReferenceSyntax.Shared]: [
        ADGUARD_REFERENCES[0],
        ADGUARD_REFERENCES[1],
        ADGUARD_REFERENCES[2],
        UBO_REFERENCES[0],
        UBO_REFERENCES[1],
        UBO_REFERENCES[2],
    ],
};
