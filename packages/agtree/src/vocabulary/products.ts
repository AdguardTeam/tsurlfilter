/**
 * @file Products that can load rules, and their groups.
 */

/**
 * Concrete products. The numbers do not change within a major version. Do not keep a set of products as bits of a
 * 32-bit number, because a later version can have more products.
 */
export const ProductCode = {
    AdgOsWindows: 1,
    AdgOsLinux: 2,
    AdgOsMac: 3,
    AdgOsAndroid: 4,
    AdgExtChrome: 5,
    AdgExtOpera: 6,
    AdgExtEdge: 7,
    AdgExtFirefox: 8,
    AdgExtChromeMv3: 9,
    AdgExtOperaMv3: 10,
    AdgExtEdgeMv3: 11,
    AdgExtFirefoxMv3: 12,
    AdgCbAndroid: 13,
    AdgCbIos: 14,
    AdgCbSafari: 15,
    UboExtChrome: 16,
    UboExtOpera: 17,
    UboExtEdge: 18,
    UboExtFirefox: 19,
    UboExtChromeMv3: 20,
    UboExtOperaMv3: 21,
    UboExtEdgeMv3: 22,
    UboExtFirefoxMv3: 23,
    AbpExtChrome: 24,
    AbpExtOpera: 25,
    AbpExtEdge: 26,
    AbpExtFirefox: 27,
    AbpExtChromeMv3: 28,
    AbpExtOperaMv3: 29,
    AbpExtEdgeMv3: 30,
    AbpExtFirefoxMv3: 31,

    /**
     * AdGuard Home.
     */
    AdgDnsHome: 32,

    /**
     * AdGuard DNS.
     */
    AdgDnsCloud: 33,

    /**
     * DNS filtering of the AdGuard apps.
     */
    AdgDnsApps: 34,
} as const;

/**
 * One of the products.
 */
// intentionally naming the variable the same as the type
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type ProductCode = typeof ProductCode[keyof typeof ProductCode];

/**
 * Groups of products, for queries of the compatibility tables.
 */
export const ProductGroup = {
    /**
     * Without the DNS products of AdGuard, which are in `AdgDnsAny`.
     */
    AdgAny: 'AdgAny',
    AdgOsAny: 'AdgOsAny',
    AdgExtAny: 'AdgExtAny',
    AdgCbAny: 'AdgCbAny',
    AdgDnsAny: 'AdgDnsAny',
    UboAny: 'UboAny',
    UboExtAny: 'UboExtAny',
    AbpAny: 'AbpAny',
    AbpExtAny: 'AbpExtAny',
} as const;

/**
 * One of the groups.
 */
// intentionally naming the variable the same as the type
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type ProductGroup = typeof ProductGroup[keyof typeof ProductGroup];

/**
 * Stable identifiers of the products, for configuration files.
 */
export const productNames: { readonly [P in ProductCode]: string } = {
    [ProductCode.AdgOsWindows]: 'adg_os_windows',
    [ProductCode.AdgOsLinux]: 'adg_os_linux',
    [ProductCode.AdgOsMac]: 'adg_os_mac',
    [ProductCode.AdgOsAndroid]: 'adg_os_android',
    [ProductCode.AdgExtChrome]: 'adg_ext_chrome',
    [ProductCode.AdgExtOpera]: 'adg_ext_opera',
    [ProductCode.AdgExtEdge]: 'adg_ext_edge',
    [ProductCode.AdgExtFirefox]: 'adg_ext_firefox',
    [ProductCode.AdgExtChromeMv3]: 'adg_ext_chrome_mv3',
    [ProductCode.AdgExtOperaMv3]: 'adg_ext_opera_mv3',
    [ProductCode.AdgExtEdgeMv3]: 'adg_ext_edge_mv3',
    [ProductCode.AdgExtFirefoxMv3]: 'adg_ext_firefox_mv3',
    [ProductCode.AdgCbAndroid]: 'adg_cb_android',
    [ProductCode.AdgCbIos]: 'adg_cb_ios',
    [ProductCode.AdgCbSafari]: 'adg_cb_safari',
    [ProductCode.UboExtChrome]: 'ubo_ext_chrome',
    [ProductCode.UboExtOpera]: 'ubo_ext_opera',
    [ProductCode.UboExtEdge]: 'ubo_ext_edge',
    [ProductCode.UboExtFirefox]: 'ubo_ext_firefox',
    [ProductCode.UboExtChromeMv3]: 'ubo_ext_chrome_mv3',
    [ProductCode.UboExtOperaMv3]: 'ubo_ext_opera_mv3',
    [ProductCode.UboExtEdgeMv3]: 'ubo_ext_edge_mv3',
    [ProductCode.UboExtFirefoxMv3]: 'ubo_ext_firefox_mv3',
    [ProductCode.AbpExtChrome]: 'abp_ext_chrome',
    [ProductCode.AbpExtOpera]: 'abp_ext_opera',
    [ProductCode.AbpExtEdge]: 'abp_ext_edge',
    [ProductCode.AbpExtFirefox]: 'abp_ext_firefox',
    [ProductCode.AbpExtChromeMv3]: 'abp_ext_chrome_mv3',
    [ProductCode.AbpExtOperaMv3]: 'abp_ext_opera_mv3',
    [ProductCode.AbpExtEdgeMv3]: 'abp_ext_edge_mv3',
    [ProductCode.AbpExtFirefoxMv3]: 'abp_ext_firefox_mv3',
    [ProductCode.AdgDnsHome]: 'adg_dns_home',
    [ProductCode.AdgDnsCloud]: 'adg_dns_cloud',
    [ProductCode.AdgDnsApps]: 'adg_dns_apps',
};

/**
 * AdGuard apps.
 */
const ADG_OS_PRODUCTS: readonly ProductCode[] = [
    ProductCode.AdgOsWindows,
    ProductCode.AdgOsLinux,
    ProductCode.AdgOsMac,
    ProductCode.AdgOsAndroid,
];

/**
 * Browser extensions of AdGuard.
 */
const ADG_EXT_PRODUCTS: readonly ProductCode[] = [
    ProductCode.AdgExtChrome,
    ProductCode.AdgExtOpera,
    ProductCode.AdgExtEdge,
    ProductCode.AdgExtFirefox,
    ProductCode.AdgExtChromeMv3,
    ProductCode.AdgExtOperaMv3,
    ProductCode.AdgExtEdgeMv3,
    ProductCode.AdgExtFirefoxMv3,
];

/**
 * Content blockers of AdGuard.
 */
const ADG_CB_PRODUCTS: readonly ProductCode[] = [
    ProductCode.AdgCbAndroid,
    ProductCode.AdgCbIos,
    ProductCode.AdgCbSafari,
];

/**
 * Every version of uBlock Origin is a browser extension.
 */
const UBO_PRODUCTS: readonly ProductCode[] = [
    ProductCode.UboExtChrome,
    ProductCode.UboExtOpera,
    ProductCode.UboExtEdge,
    ProductCode.UboExtFirefox,
    ProductCode.UboExtChromeMv3,
    ProductCode.UboExtOperaMv3,
    ProductCode.UboExtEdgeMv3,
    ProductCode.UboExtFirefoxMv3,
];

/**
 * Every version of Adblock Plus is a browser extension.
 */
const ABP_PRODUCTS: readonly ProductCode[] = [
    ProductCode.AbpExtChrome,
    ProductCode.AbpExtOpera,
    ProductCode.AbpExtEdge,
    ProductCode.AbpExtFirefox,
    ProductCode.AbpExtChromeMv3,
    ProductCode.AbpExtOperaMv3,
    ProductCode.AbpExtEdgeMv3,
    ProductCode.AbpExtFirefoxMv3,
];

/**
 * Members of every group.
 */
export const productGroups: { readonly [G in ProductGroup]: readonly ProductCode[] } = {
    [ProductGroup.AdgAny]: [...ADG_OS_PRODUCTS, ...ADG_EXT_PRODUCTS, ...ADG_CB_PRODUCTS],
    [ProductGroup.AdgOsAny]: ADG_OS_PRODUCTS,
    [ProductGroup.AdgExtAny]: ADG_EXT_PRODUCTS,
    [ProductGroup.AdgCbAny]: ADG_CB_PRODUCTS,
    [ProductGroup.AdgDnsAny]: [ProductCode.AdgDnsHome, ProductCode.AdgDnsCloud, ProductCode.AdgDnsApps],
    [ProductGroup.UboAny]: UBO_PRODUCTS,
    [ProductGroup.UboExtAny]: UBO_PRODUCTS,
    [ProductGroup.AbpAny]: ABP_PRODUCTS,
    [ProductGroup.AbpExtAny]: ABP_PRODUCTS,
};
