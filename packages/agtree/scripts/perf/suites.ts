/**
 * Complete-list suite definitions. Lists are never deduplicated.
 */
export class SuiteDefinitions {
    /**
     * Six-list local smoke suite.
     */
    public static readonly small = [
        'ag-windows/URLTracking',
        'ag-windows/Social',
        'ag-windows/Widgets',
        'uassets/filters/filters',
        'uassets/filters/privacy-removeparam',
        'abp-anti-cv/english',
    ] as const;

    /**
     * Standard suite without overlapping list 14.
     */
    public static readonly standard = [
        'ag-windows/Base',
        'ag-inter/Base',
        'ag-windows/Cookies',
        'ag-windows/Japanese',
        'ag-windows/Russian',
        'ag-windows/Chinese',
        'ag-windows/URLTracking',
        'uassets/filters/filters',
        'uassets/filters/filters-general',
        'uassets/filters/annoyances-cookies',
        'uassets/filters/privacy-removeparam',
        'uassets/thirdparties/easylist/easylist',
        'uassets/thirdparties/easylist/easyprivacy',
        'abp-anti-cv/english',
    ] as const;

    /**
     * Comprehensive measured set without overlapping list 14.
     */
    public static readonly comprehensive = [
        'ag-inter/Base',
        'ag-windows/Russian',
        'ag-windows/Base',
        'ag-windows/TrackingProtection',
        'ag-windows/Social',
        'ag-windows/Japanese',
        'ag-windows/Mobile',
        'ag-windows/URLTracking',
        'ag-windows/Cookies',
        'ag-windows/Popups',
        'ag-windows/AnnoyancesOther',
        'ag-windows/Widgets',
        'ag-windows/Chinese',
        'uassets/filters/annoyances-cookies',
        'uassets/filters/annoyances-others',
        'uassets/filters/badware',
        'uassets/filters/filters-2020',
        'uassets/filters/filters-2021',
        'uassets/filters/filters-2022',
        'uassets/filters/filters-2023',
        'uassets/filters/filters-2024',
        'uassets/filters/filters-2025',
        'uassets/filters/filters-2026',
        'uassets/filters/filters-general',
        'uassets/filters/filters-mobile',
        'uassets/filters/filters',
        'uassets/filters/legacy',
        'uassets/filters/privacy-removeparam',
        'uassets/filters/privacy',
        'uassets/filters/quick-fixes',
        'uassets/filters/ubo-link-shorteners',
        'uassets/filters/ubol-filters',
        'uassets/filters/unbreak',
        'uassets/thirdparties/easylist/easylist-ai',
        'uassets/thirdparties/easylist/easylist-annoyances',
        'uassets/thirdparties/easylist/easylist-chat',
        'uassets/thirdparties/easylist/easylist-cookies',
        'uassets/thirdparties/easylist/easylist-newsletters',
        'uassets/thirdparties/easylist/easylist-notifications',
        'uassets/thirdparties/easylist/easylist-social',
        'uassets/thirdparties/easylist/easylist',
        'uassets/thirdparties/easylist/easyprivacy',
        'uassets/thirdparties/urlhaus-filter/urlhaus-filter-online',
        'abp-anti-cv/RM',
        'abp-anti-cv/english',
    ] as const;

    /**
     * Rejects overlapping aggregate and split annoyance lists.
     *
     * @param filterIds Numeric FiltersRegistry identifiers in one suite.
     *
     * @throws If list 14 occurs with list 18, 19, 21, or 22.
     */
    public static assertNoOverlap(filterIds: readonly number[]): void {
        const ids = new Set(filterIds);
        if (ids.has(14)) {
            const overlap = [18, 19, 21, 22].find((id) => ids.has(id));
            if (overlap !== undefined) {
                throw new Error(`List 14 cannot occur with list ${overlap} in one suite`);
            }
        }
    }

    /**
     * Returns the FiltersRegistry identifier for a known suite list.
     *
     * @param list Stable suite list identifier.
     *
     * @returns Numeric filter identifier, or null outside FiltersRegistry.
     */
    public static filterId(list: string): number | null {
        const intermediate = /^ag-inter\/(.+)$/.exec(list);
        const windows = /^ag-windows\/(.+)$/.exec(list);
        const name = intermediate?.[1] ?? windows?.[1];
        if (!name) {
            return null;
        }
        const ids: Record<string, number> = {
            Russian: 1,
            Base: 2,
            TrackingProtection: 3,
            Social: 4,
            Japanese: 7,
            Mobile: 11,
            Annoyances: 14,
            URLTracking: 17,
            Cookies: 18,
            Popups: 19,
            AnnoyancesOther: 21,
            Widgets: 22,
            Chinese: 224,
        };
        return ids[name] ?? null;
    }

    /**
     * Validates overlap rules for one list suite.
     *
     * @param lists Stable suite list identifiers.
     */
    public static assertLists(lists: readonly string[]): void {
        SuiteDefinitions.assertNoOverlap(
            lists.map((list) => SuiteDefinitions.filterId(list)).filter((id): id is number => id !== null),
        );
    }
}
