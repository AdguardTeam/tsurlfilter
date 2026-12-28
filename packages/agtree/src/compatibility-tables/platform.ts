/**
 * @file Platform class for hierarchical platform representation.
 * Replaces bitwise platform enums with a clean, hierarchical structure.
 */

import { AdblockProduct } from '../vocabulary/dialects';

/**
 * Product identifiers (short codes).
 */
export enum ProductCode {
    Adg = 'adg',
    Ubo = 'ubo',
    Abp = 'abp',
    Any = 'any',
}

/**
 * Specific (non-wildcard) product codes.
 */
export type SpecificProductCode = Exclude<ProductCode, ProductCode.Any>;

/**
 * Platform type identifiers.
 */
export enum PlatformType {
    Os = 'os',
    Cb = 'cb',
    Ext = 'ext',
    Safari = 'safari',
    Dns = 'dns',
    Any = 'any',
}

/**
 * Specific (non-wildcard) platform types.
 */
export type SpecificPlatformType = Exclude<PlatformType, PlatformType.Any>;

/**
 * Specific platform identifiers (e.g., 'windows', 'chrome', 'android').
 */
export enum PlatformSpecific {
    Windows = 'windows',
    Linux = 'linux',
    Mac = 'mac',
    Android = 'android',
    Ios = 'ios',
    Safari = 'safari',
    Chrome = 'chrome',
    Opera = 'opera',
    Edge = 'edge',
    Firefox = 'firefox',
    ChromeMv3 = 'chrome_mv3',
    OperaMv3 = 'opera_mv3',
    EdgeMv3 = 'edge_mv3',
    FirefoxMv3 = 'firefox_mv3',
    Home = 'home',
    Cloud = 'cloud',
    Apps = 'apps',
}

/**
 * Wildcard identifier for 'any' platform.
 */
export const WILDCARD_ANY = ProductCode.Any;

/**
 * Separator for platform string representation.
 */
const PLATFORM_SEPARATOR = '_';

/**
 * Mapping from product codes to AdblockProduct enum.
 */
const PRODUCT_CODE_TO_ENUM: Record<ProductCode, AdblockProduct | typeof WILDCARD_ANY> = {
    [ProductCode.Adg]: AdblockProduct.Adg,
    [ProductCode.Ubo]: AdblockProduct.Ubo,
    [ProductCode.Abp]: AdblockProduct.Abp,
    [ProductCode.Any]: WILDCARD_ANY,
};

/**
 * Cached valid product codes. Initialized lazily on first access.
 */
let validProductCodesCache: ReadonlySet<SpecificProductCode> | null = null;

/**
 * Valid (non-wildcard) product codes. Derived from PRODUCT_CODE_TO_ENUM.
 * Adding a new product only requires updating PRODUCT_CODE_TO_ENUM.
 * Lazily initialized on first call.
 *
 * @returns Set of valid product code strings.
 */
export function getValidProductCodes(): ReadonlySet<SpecificProductCode> {
    if (validProductCodesCache === null) {
        validProductCodesCache = new Set(
            (Object.keys(PRODUCT_CODE_TO_ENUM) as ProductCode[])
                .filter((code): code is SpecificProductCode => code !== ProductCode.Any),
        );
    }
    return validProductCodesCache;
}

/**
 * Cached valid platform specifics. Initialized lazily on first access.
 */
let validPlatformSpecificsCache: ReadonlySet<PlatformSpecific> | null = null;

/**
 * Valid platform specific values.
 * Lazily initialized on first call.
 *
 * @returns Set of valid platform specific strings.
 */
function getValidPlatformSpecifics(): ReadonlySet<PlatformSpecific> {
    if (validPlatformSpecificsCache === null) {
        validPlatformSpecificsCache = new Set(Object.values(PlatformSpecific));
    }
    return validPlatformSpecificsCache;
}

/**
 * Cached valid platform types. Initialized lazily on first access.
 */
let validPlatformTypesCache: ReadonlySet<SpecificPlatformType> | null = null;

/**
 * Valid (non-wildcard) platform types.
 * Lazily initialized on first call.
 *
 * @returns Set of valid platform type strings.
 */
function getValidPlatformTypes(): ReadonlySet<SpecificPlatformType> {
    if (validPlatformTypesCache === null) {
        validPlatformTypesCache = new Set(
            (Object.values(PlatformType) as PlatformType[])
                .filter((t): t is SpecificPlatformType => t !== PlatformType.Any),
        );
    }
    return validPlatformTypesCache;
}

/**
 * Cached valid adblock products. Initialized lazily on first access.
 */
let validAdblockProductsCache: readonly AdblockProduct[] | null = null;

/**
 * Pre-computed array of AdblockProduct enum values for all valid (non-wildcard) products.
 * Derived from PRODUCT_CODE_TO_ENUM. Useful for initializing per-product maps without
 * repeated Platform.parse() calls.
 * Lazily initialized on first call.
 *
 * @returns Array of AdblockProduct enum values.
 */
export function getValidAdblockProducts(): readonly AdblockProduct[] {
    if (validAdblockProductsCache === null) {
        validAdblockProductsCache = Object.entries(PRODUCT_CODE_TO_ENUM)
            .filter(([, value]) => value !== WILDCARD_ANY)
            .map(([, value]) => value as AdblockProduct);
    }
    return validAdblockProductsCache;
}

/**
 * Represents a hierarchical platform query.
 * Can be specific (e.g., AdGuard for Windows) or wildcard (e.g., any AdGuard product).
 */
export class Platform {
    /**
     * Cache for concrete platforms. Populated on first access.
     */
    private static concretePlatformsCache: Platform[] | null = null;

    /**
     * Cache for the string keys of the concrete platforms. Populated on first access.
     */
    private static concretePlatformKeysCache: Set<string> | null = null;

    /**
     * Product identifier (short code).
     */
    public readonly product: ProductCode;

    /**
     * Platform type (os, cb, ext, dns, or undefined for wildcard).
     */
    public readonly type?: PlatformType;

    /**
     * Specific platform identifier (e.g., 'windows', 'chrome', or undefined for wildcard).
     */
    public readonly specific?: PlatformSpecific;

    /**
     * Cached string representation (computed lazily).
     */
    private stringCache?: string;

    /**
     * Cached path array (computed lazily).
     */
    private pathCache?: string[];

    /**
     * Creates a platform query.
     *
     * @param product Product identifier.
     * @param type Platform type (optional for wildcard queries).
     * @param specific Specific platform (optional for wildcard queries).
     */
    constructor(product: ProductCode, type?: PlatformType, specific?: PlatformSpecific) {
        this.product = product;
        this.type = type;
        this.specific = specific;
    }

    /**
     * Gets the AdblockProduct enum for this platform.
     *
     * @returns AdblockProduct enum or 'any'.
     */
    public getProductEnum(): AdblockProduct | typeof WILDCARD_ANY {
        return PRODUCT_CODE_TO_ENUM[this.product];
    }

    /**
     * Checks if this is a wildcard query (matches multiple platforms).
     *
     * @returns True if this is a wildcard query.
     */
    public get isWildcard(): boolean {
        return this.product === ProductCode.Any || !this.type || !this.specific;
    }

    /**
     * Checks if this platform filters DNS requests. Such a platform has its own rules, so only wildcards with the type
     * `dns` match it.
     *
     * @returns True for a DNS product of AdGuard and for `adg_dns_any`.
     */
    public get isDns(): boolean {
        return this.type === PlatformType.Dns;
    }

    /**
     * Converts platform to string key format.
     * Result is cached for performance.
     *
     * @returns String key (e.g., 'adg_os_windows', 'adg_any').
     */
    public toString(): string {
        // Return cached value if available
        if (this.stringCache !== undefined) {
            return this.stringCache;
        }

        // Compute and cache the string representation
        let result: string;

        if (this.product === ProductCode.Any) {
            result = WILDCARD_ANY;
        } else {
            const parts: string[] = [this.product];

            if (this.type && this.type !== PlatformType.Any) {
                parts.push(this.type);
            } else if (!this.type) {
                result = `${this.product}${PLATFORM_SEPARATOR}${WILDCARD_ANY}`;
                this.stringCache = result;
                return this.stringCache;
            }

            if (this.specific) {
                parts.push(this.specific);
            } else if (this.type && !this.specific) {
                result = `${this.product}${PLATFORM_SEPARATOR}${this.type}${PLATFORM_SEPARATOR}${WILDCARD_ANY}`;
                this.stringCache = result;
                return this.stringCache;
            }

            result = parts.join(PLATFORM_SEPARATOR);
        }

        this.stringCache = result;
        return this.stringCache;
    }

    /**
     * Converts platform to path array for trie navigation. The DNS products are not below their product, so a query for
     * the whole product does not find them.
     * Result is cached for performance.
     *
     * @returns Path array (e.g., ['adg', 'os', 'windows'] or ['adg_dns', 'home']).
     */
    public toPath(): string[] {
        // Return cached value if available
        if (this.pathCache !== undefined) {
            return this.pathCache;
        }

        // Compute and cache the path
        const path: string[] = [];

        if (this.product === ProductCode.Any) {
            path.push(WILDCARD_ANY);
        } else {
            if (this.isDns) {
                path.push(`${this.product}${PLATFORM_SEPARATOR}${PlatformType.Dns}`);
            } else {
                path.push(this.product);

                if (this.type) {
                    path.push(this.type);
                }
            }

            if (this.specific) {
                path.push(this.specific);
            }
        }

        this.pathCache = path;
        return path;
    }

    /**
     * Checks if this platform matches another platform.
     * Wildcards match their children, but `any` and `adg_any` do not match the DNS products.
     *
     * @param target Platform to check against.
     *
     * @returns True if this platform matches the target.
     */
    public matches(target: Platform): boolean {
        // 'any' matches everything that filters web pages
        if (this.product === ProductCode.Any) {
            return !target.isDns;
        }

        // Product must match
        if (this.product !== target.product) {
            return false;
        }

        // `adg_safari_any` is the legacy name for the Safari content-blocker
        // family, documented as `adg_cb_ios` + `adg_cb_safari`. It parses to
        // `PlatformType.Safari`, which has no concrete instances of its own,
        // so match the two content-blocker platforms directly.
        if (this.type === PlatformType.Safari) {
            if (target.type !== PlatformType.Cb) {
                return false;
            }

            if (this.specific === PlatformSpecific.Ios || this.specific === PlatformSpecific.Safari) {
                return target.specific === this.specific;
            }

            return target.specific === PlatformSpecific.Ios || target.specific === PlatformSpecific.Safari;
        }

        // If we don't specify type, we match all types, except for DNS
        if (!this.type) {
            return !target.isDns;
        }

        // Type must match
        if (this.type !== target.type) {
            return false;
        }

        // If we don't specify specific, we match all specifics
        if (!this.specific) {
            return true;
        }

        // Specific must match
        return this.specific === target.specific;
    }

    /**
     * Checks if this platform is for a specific product.
     *
     * @param product Product code to check.
     *
     * @returns True if platform is for this product.
     */
    public isProduct(product: ProductCode): boolean {
        return this.product === product || this.product === ProductCode.Any;
    }

    /**
     * Gets a human-readable name for this platform.
     *
     * @returns Human-readable platform name.
     */
    public toHumanReadable(): string {
        if (this.product === ProductCode.Any) {
            return 'Any product';
        }

        // Map product code to human-readable name
        const productNames: Record<ProductCode, string> = {
            [ProductCode.Adg]: 'AdGuard',
            [ProductCode.Ubo]: 'uBlock Origin',
            [ProductCode.Abp]: 'Adblock Plus',
            [ProductCode.Any]: 'Any product',
        };

        const productName = productNames[this.product];

        if (!this.type) {
            return `Any ${productName} product`;
        }

        const typeNames: Record<PlatformType, string> = {
            [PlatformType.Os]: 'System-level App',
            [PlatformType.Cb]: 'Content Blocker',
            [PlatformType.Ext]: 'Browser Extension',
            [PlatformType.Safari]: 'Safari Content Blocker',
            [PlatformType.Dns]: 'DNS product',
            [PlatformType.Any]: 'Any platform',
        };

        const typeName = typeNames[this.type] || this.type;

        if (!this.specific) {
            return `Any ${productName} ${typeName}`;
        }

        const specificDisplayNames: Record<PlatformSpecific, string> = {
            [PlatformSpecific.Windows]: 'Windows',
            [PlatformSpecific.Linux]: 'Linux',
            [PlatformSpecific.Mac]: 'macOS',
            [PlatformSpecific.Android]: 'Android',
            [PlatformSpecific.Ios]: 'iOS',
            [PlatformSpecific.Safari]: 'Safari',
            [PlatformSpecific.Chrome]: 'Chrome',
            [PlatformSpecific.Opera]: 'Opera',
            [PlatformSpecific.Edge]: 'Edge',
            [PlatformSpecific.Firefox]: 'Firefox',
            [PlatformSpecific.ChromeMv3]: 'Chrome MV3',
            [PlatformSpecific.OperaMv3]: 'Opera MV3',
            [PlatformSpecific.EdgeMv3]: 'Edge MV3',
            [PlatformSpecific.FirefoxMv3]: 'Firefox MV3',
            [PlatformSpecific.Home]: 'AdGuard Home',
            [PlatformSpecific.Cloud]: 'AdGuard DNS',
            [PlatformSpecific.Apps]: 'DNS filtering of AdGuard apps',
        };
        const specificName = specificDisplayNames[this.specific];

        if (this.isDns) {
            return specificName;
        }

        return `${productName} ${typeName} for ${specificName}`;
    }

    /**
     * Parses a platform string into a Platform object.
     *
     * @param str Platform string (e.g., 'adg_os_windows', 'ubo_ext_chrome').
     *
     * @returns Platform object.
     *
     * @throws Error if platform string is invalid or names a platform that does not exist,
     *   e.g. `ubo_os_windows` (uBO has no OS platforms) or `adg_os_chrome`.
     */
    public static parse(str: string): Platform {
        const platformStr = str.trim();

        if (platformStr === WILDCARD_ANY) {
            return new Platform(ProductCode.Any);
        }

        const parts = platformStr.split(PLATFORM_SEPARATOR);

        if (parts.length < 1) {
            throw new Error(`Invalid platform string: ${str}`);
        }

        const product = parts[0] as SpecificProductCode;

        // Validate product code
        if (!getValidProductCodes().has(product)) {
            throw new Error(`Invalid product code: ${product}`);
        }

        if (parts.length === 1) {
            throw new Error(`Invalid platform string (missing parts): ${str}`);
        }

        // Handle generic platforms like 'adg_any'
        if (parts.length === 2 && parts[1] === WILDCARD_ANY) {
            return new Platform(product);
        }

        const type = parts[1] as SpecificPlatformType;

        // Validate platform type
        if (!getValidPlatformTypes().has(type)) {
            throw new Error(`Invalid platform type: ${type}`);
        }

        // Handle 'adg_os_any' style
        if (parts.length === 3 && parts[2] === WILDCARD_ANY) {
            return new Platform(product, type);
        }

        // Specific platform: join remaining parts (e.g., 'chrome_mv3')
        const specific = parts.slice(2).join(PLATFORM_SEPARATOR) as PlatformSpecific;

        // Validate specific platform
        if (!getValidPlatformSpecifics().has(specific)) {
            throw new Error(`Invalid platform specific: ${specific}`);
        }

        // Each part is valid, but their combination may not exist
        if (!Platform.getConcretePlatformKeys().has(platformStr)) {
            throw new Error(`Platform does not exist: ${platformStr}`);
        }

        return new Platform(product, type, specific);
    }

    /**
     * Gets all concrete (non-wildcard) platforms.
     * Used for wildcard expansion.
     *
     * @returns Array of all specific platform instances.
     */
    public static getAllConcretePlatforms(): Platform[] {
        if (Platform.concretePlatformsCache === null) {
            const platforms: Platform[] = [];

            // Iterate over all static properties of the Platform class
            for (const key of Object.getOwnPropertyNames(Platform)) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const value = (Platform as any)[key];

                // Check if it's a Platform instance and not a wildcard
                if (value instanceof Platform && !value.isWildcard) {
                    platforms.push(value);
                }
            }

            // Sort for consistent ordering. The first `localeCompare()` call is slow, and the keys do not need it
            Platform.concretePlatformsCache = platforms.sort(
                (a, b) => (a.toString() < b.toString() ? -1 : 1),
            );
        }

        return Platform.concretePlatformsCache;
    }

    /**
     * Gets the string keys of all concrete platforms.
     *
     * @returns Set of keys such as `adg_os_windows`.
     */
    private static getConcretePlatformKeys(): Set<string> {
        if (Platform.concretePlatformKeysCache === null) {
            Platform.concretePlatformKeysCache = new Set(
                Platform.getAllConcretePlatforms().map((platform) => platform.toString()),
            );
        }

        return Platform.concretePlatformKeysCache;
    }

    /**
     * AdGuard for Windows platform.
     */
    public static readonly AdgOsWindows = new Platform(ProductCode.Adg, PlatformType.Os, PlatformSpecific.Windows);

    /**
     * AdGuard for Linux platform.
     */
    public static readonly AdgOsLinux = new Platform(ProductCode.Adg, PlatformType.Os, PlatformSpecific.Linux);

    /**
     * AdGuard for Mac platform.
     */
    public static readonly AdgOsMac = new Platform(ProductCode.Adg, PlatformType.Os, PlatformSpecific.Mac);

    /**
     * AdGuard for Android platform.
     */
    public static readonly AdgOsAndroid = new Platform(ProductCode.Adg, PlatformType.Os, PlatformSpecific.Android);

    /**
     * AdGuard Browser Extension for Chrome platform.
     */
    public static readonly AdgExtChrome = new Platform(ProductCode.Adg, PlatformType.Ext, PlatformSpecific.Chrome);

    /**
     * AdGuard Browser Extension for Opera platform.
     */
    public static readonly AdgExtOpera = new Platform(ProductCode.Adg, PlatformType.Ext, PlatformSpecific.Opera);

    /**
     * AdGuard Browser Extension for Edge platform.
     */
    public static readonly AdgExtEdge = new Platform(ProductCode.Adg, PlatformType.Ext, PlatformSpecific.Edge);

    /**
     * AdGuard Browser Extension for Firefox platform.
     */
    public static readonly AdgExtFirefox = new Platform(ProductCode.Adg, PlatformType.Ext, PlatformSpecific.Firefox);

    /**
     * AdGuard Browser Extension for Chrome MV3 platform.
     */
    public static readonly AdgExtChromeMv3 = new Platform(
        ProductCode.Adg,
        PlatformType.Ext,
        PlatformSpecific.ChromeMv3,
    );

    /**
     * AdGuard Browser Extension for Opera MV3 platform.
     */
    public static readonly AdgExtOperaMv3 = new Platform(
        ProductCode.Adg,
        PlatformType.Ext,
        PlatformSpecific.OperaMv3,
    );

    /**
     * AdGuard Browser Extension for Edge MV3 platform.
     */
    public static readonly AdgExtEdgeMv3 = new Platform(
        ProductCode.Adg,
        PlatformType.Ext,
        PlatformSpecific.EdgeMv3,
    );

    /**
     * AdGuard Browser Extension for Firefox MV3 platform.
     */
    public static readonly AdgExtFirefoxMv3 = new Platform(
        ProductCode.Adg,
        PlatformType.Ext,
        PlatformSpecific.FirefoxMv3,
    );

    /**
     * AdGuard Content Blocker for Android platform.
     */
    public static readonly AdgCbAndroid = new Platform(ProductCode.Adg, PlatformType.Cb, PlatformSpecific.Android);

    /**
     * AdGuard Content Blocker for iOS platform.
     */
    public static readonly AdgCbIos = new Platform(ProductCode.Adg, PlatformType.Cb, PlatformSpecific.Ios);

    /**
     * AdGuard Content Blocker for Safari platform.
     */
    public static readonly AdgCbSafari = new Platform(ProductCode.Adg, PlatformType.Cb, PlatformSpecific.Safari);

    /**
     * AdGuard Home.
     */
    public static readonly AdgDnsHome = new Platform(ProductCode.Adg, PlatformType.Dns, PlatformSpecific.Home);

    /**
     * AdGuard DNS, public and private.
     */
    public static readonly AdgDnsCloud = new Platform(ProductCode.Adg, PlatformType.Dns, PlatformSpecific.Cloud);

    /**
     * DNS filtering of AdGuard apps, which does not use the engine for web pages.
     */
    public static readonly AdgDnsApps = new Platform(ProductCode.Adg, PlatformType.Dns, PlatformSpecific.Apps);

    /**
     * UBlock Origin for Chrome platform.
     */
    public static readonly UboExtChrome = new Platform(ProductCode.Ubo, PlatformType.Ext, PlatformSpecific.Chrome);

    /**
     * UBlock Origin for Opera platform.
     */
    public static readonly UboExtOpera = new Platform(ProductCode.Ubo, PlatformType.Ext, PlatformSpecific.Opera);

    /**
     * UBlock Origin for Edge platform.
     */
    public static readonly UboExtEdge = new Platform(ProductCode.Ubo, PlatformType.Ext, PlatformSpecific.Edge);

    /**
     * UBlock Origin for Firefox platform.
     */
    public static readonly UboExtFirefox = new Platform(ProductCode.Ubo, PlatformType.Ext, PlatformSpecific.Firefox);

    /**
     * UBlock Origin for Chrome MV3 platform.
     */
    public static readonly UboExtChromeMv3 = new Platform(
        ProductCode.Ubo,
        PlatformType.Ext,
        PlatformSpecific.ChromeMv3,
    );

    /**
     * UBlock Origin for Opera MV3 platform.
     */
    public static readonly UboExtOperaMv3 = new Platform(
        ProductCode.Ubo,
        PlatformType.Ext,
        PlatformSpecific.OperaMv3,
    );

    /**
     * UBlock Origin for Edge MV3 platform.
     */
    public static readonly UboExtEdgeMv3 = new Platform(
        ProductCode.Ubo,
        PlatformType.Ext,
        PlatformSpecific.EdgeMv3,
    );

    /**
     * UBlock Origin for Firefox MV3 platform.
     */
    public static readonly UboExtFirefoxMv3 = new Platform(
        ProductCode.Ubo,
        PlatformType.Ext,
        PlatformSpecific.FirefoxMv3,
    );

    /**
     * Adblock Plus for Chrome platform.
     */
    public static readonly AbpExtChrome = new Platform(ProductCode.Abp, PlatformType.Ext, PlatformSpecific.Chrome);

    /**
     * Adblock Plus for Opera platform.
     */
    public static readonly AbpExtOpera = new Platform(ProductCode.Abp, PlatformType.Ext, PlatformSpecific.Opera);

    /**
     * Adblock Plus for Edge platform.
     */
    public static readonly AbpExtEdge = new Platform(ProductCode.Abp, PlatformType.Ext, PlatformSpecific.Edge);

    /**
     * Adblock Plus for Firefox platform.
     */
    public static readonly AbpExtFirefox = new Platform(ProductCode.Abp, PlatformType.Ext, PlatformSpecific.Firefox);

    /**
     * Adblock Plus for Chrome MV3 platform.
     */
    public static readonly AbpExtChromeMv3 = new Platform(
        ProductCode.Abp,
        PlatformType.Ext,
        PlatformSpecific.ChromeMv3,
    );

    /**
     * Adblock Plus for Opera MV3 platform.
     */
    public static readonly AbpExtOperaMv3 = new Platform(
        ProductCode.Abp,
        PlatformType.Ext,
        PlatformSpecific.OperaMv3,
    );

    /**
     * Adblock Plus for Edge MV3 platform.
     */
    public static readonly AbpExtEdgeMv3 = new Platform(
        ProductCode.Abp,
        PlatformType.Ext,
        PlatformSpecific.EdgeMv3,
    );

    /**
     * Adblock Plus for Firefox MV3 platform.
     */
    static readonly AbpExtFirefoxMv3 = new Platform(
        ProductCode.Abp,
        PlatformType.Ext,
        PlatformSpecific.FirefoxMv3,
    );

    // ===== Generic Platforms (Wildcards) =====

    /**
     * AdGuard for any OS platform (wildcard).
     */
    static readonly AdgOsAny = new Platform(ProductCode.Adg, PlatformType.Os);

    /**
     * AdGuard Content Blocker for any platform (wildcard).
     */
    static readonly AdgCbAny = new Platform(ProductCode.Adg, PlatformType.Cb);

    /**
     * AdGuard Browser Extension for any platform (wildcard).
     */
    static readonly AdgExtAny = new Platform(ProductCode.Adg, PlatformType.Ext);

    /**
     * DNS products of AdGuard (wildcard), which {@link Platform.AdgAny} and {@link Platform.Any} do not match.
     */
    static readonly AdgDnsAny = new Platform(ProductCode.Adg, PlatformType.Dns);

    /**
     * AdGuard for any platform (wildcard), except for the DNS products.
     */
    static readonly AdgAny = new Platform(ProductCode.Adg);

    /**
     * UBlock Origin for any platform (wildcard).
     */
    static readonly UboExtAny = new Platform(ProductCode.Ubo, PlatformType.Ext);

    /**
     * UBlock Origin for any platform (wildcard).
     */
    static readonly UboAny = new Platform(ProductCode.Ubo);

    /**
     * Adblock Plus for any platform (wildcard).
     */
    static readonly AbpExtAny = new Platform(ProductCode.Abp, PlatformType.Ext);

    /**
     * Adblock Plus for any platform (wildcard).
     */
    static readonly AbpAny = new Platform(ProductCode.Abp);

    /**
     * Any product on any platform (wildcard), except for the DNS products.
     */
    static readonly Any = new Platform(ProductCode.Any);
}

/**
 * One wildcard for each product, e.g. `adg_any`. It replaces {@link Platform.Any} where every product needs its own
 * lookup.
 */
export const PRODUCT_PLATFORMS: readonly Platform[] = Object.freeze(
    Array.from(getValidProductCodes(), (product) => new Platform(product)),
);
