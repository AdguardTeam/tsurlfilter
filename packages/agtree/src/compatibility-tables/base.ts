/**
 * @file New compatibility table base class with Platform-based queries.
 */

import { type Node } from '../nodes';
import { type AdblockProduct } from '../vocabulary/dialects';

import { LegacyPlatformMapper } from './legacy-platform-mapper';
import {
    getValidAdblockProducts,
    getValidProductCodes,
    Platform,
    WILDCARD_ANY,
} from './platform';
import { type BaseCompatibilityDataSchema } from './schemas';
import { type CompatibilityTable, type HybridCompatibilityTableRow } from './types';
import { type ValidationContext } from './validators/types';

/**
 * Name transformer function type.
 *
 * @param name Compatibility data name.
 * @param platform Platform of the lookup, if the lookup has one.
 *
 * @returns Normalized name.
 */
type NameTransformer = (name: string, platform?: Platform) => string;

/**
 * Base compatibility table class with hierarchical platform queries.
 *
 * @template T Compatibility data schema.
 */
export abstract class CompatibilityTableBase<T extends BaseCompatibilityDataSchema> {
    /**
     * Compatibility table data.
     */
    private data: CompatibilityTable<T>;

    /**
     * Optional name transformer function.
     */
    protected readonly nameTransformer: NameTransformer | null;

    /**
     * Creates a new compatibility table.
     *
     * @param data Compatibility table data.
     * @param nameTransformer Optional name transformer.
     */
    constructor(data: CompatibilityTable<T>, nameTransformer: NameTransformer | null = null) {
        this.data = data;
        this.nameTransformer = nameTransformer;
    }

    /**
     * Normalizes a feature name using the transformer if available.
     *
     * @param name Feature name.
     * @param platform Platform of the lookup, if the lookup has one.
     *
     * @returns Normalized name.
     */
    private normalizeName(name: string, platform?: Platform): string {
        return this.nameTransformer ? this.nameTransformer(name, platform) : name;
    }

    /**
     * Gets the compatibility rows for a feature name.
     *
     * @param normalizedName Normalized feature name.
     *
     * @returns Compatibility rows that declare the name.
     */
    private getRows(normalizedName: string): HybridCompatibilityTableRow<T>[] {
        return this.data.rows.get(normalizedName) ?? [];
    }

    /**
     * Checks if a feature exists for any platform.
     *
     * @param name Feature name.
     *
     * @returns True if feature exists.
     */
    public has(name: string): boolean {
        return this.getRows(this.normalizeName(name)).length > 0;
    }

    /**
     * Backwards-compatible feature existence check.
     *
     * AGTree v4 consumers (e.g. `@adguard/scriptlets` v2.x) call
     * `exists(name, GenericPlatform.X)` with a bitmask platform. AGTree v6
     * exposes {@link Platform} instead, so this method maps legacy bitmask
     * platforms onto equivalent `Platform` queries and delegates to
     * {@link supports}.
     *
     * @param name Feature name.
     * @param platform Platform query, or a legacy `GenericPlatform` /
     *   `SpecificPlatform` bitmask.
     *
     * @returns True if the feature exists for the platform.
     *
     * @throws Error when a numeric platform bitmask cannot be mapped to a v6
     *   platform, i.e. it is empty or has a bit that is not a known platform.
     *   Unmapped masks are rejected instead of being approximated by name
     *   existence, so callers get an explicit signal during migration.
     */
    public exists(name: string, platform: Platform | number): boolean {
        if (typeof platform !== 'number') {
            return this.supports(name, platform);
        }

        const mapped = LegacyPlatformMapper.map(platform);
        if (mapped.length === 0) {
            throw new Error(`Unsupported legacy platform bitmask: ${platform}`);
        }

        return mapped.some((mappedPlatform) => this.supports(name, mappedPlatform));
    }

    /**
     * Checks whether the compatibility data declares the given name, i.e. the
     * name is either its canonical name or one of its aliases.
     *
     * A row is shared by every name and alias of the feature across all
     * products, so a name declared only for one product resolves to the whole
     * row. This check pins the name to the entry of the platform being asked.
     *
     * @param data Compatibility data of a single platform entry.
     * @param name Normalized feature name.
     *
     * @returns True if the entry declares the name.
     */
    private static declaresName(data: BaseCompatibilityDataSchema, name: string): boolean {
        return data.name === name || (data.aliases?.includes(name) ?? false);
    }

    /**
     * Results of the wildcard queries of each row, by platform. The rows never
     * change, and there are only a few wildcards.
     */
    private static readonly wildcardMatches = new WeakMap<object, Map<string, readonly unknown[]>>();

    /**
     * Collects the unique compatibility data of a row that match the platform
     * query. Does not look at names.
     *
     * Handles specific platforms (flat map), the global wildcard
     * {@link Platform.Any} (there is no `any` key in the data, so every
     * product path is queried) and the other wildcards (trie).
     *
     * @param row Compatibility row.
     * @param platform Platform query (can be wildcard).
     *
     * @returns Unique matching data in the order they are found.
     */
    private static collect<D>(row: HybridCompatibilityTableRow<D>, platform: Platform): readonly D[] {
        const platformName = platform.toString();

        if (!platform.isWildcard) {
            const data = row.flatMap.get(platformName);
            return data ? [data] : [];
        }

        let rowMatches = CompatibilityTableBase.wildcardMatches.get(row);
        if (!rowMatches) {
            rowMatches = new Map();
            CompatibilityTableBase.wildcardMatches.set(row, rowMatches);
        }

        const known = rowMatches.get(platformName);
        if (known) {
            return known as readonly D[];
        }

        const matches: D[] = [];

        if (platformName === WILDCARD_ANY) {
            for (const code of getValidProductCodes()) {
                matches.push(...row.trie.query([code]));
            }
        } else {
            matches.push(...row.trie.query(platform.toPath()));
        }

        // Deduplicate by object identity: one entry is stored once per
        // concrete platform it expands to.
        const uniqueMatches = Array.from(new Set(matches));
        rowMatches.set(platformName, uniqueMatches);

        return uniqueMatches;
    }

    /**
     * Collects the unique compatibility data of a row that match the platform
     * query and declare the given name in their own entry.
     *
     * @param row Compatibility row.
     * @param name Normalized feature name.
     * @param platform Platform query (can be wildcard).
     *
     * @returns Unique matching data whose entry declares the name.
     */
    private static collectDeclared<D extends BaseCompatibilityDataSchema>(
        row: HybridCompatibilityTableRow<D>,
        name: string,
        platform: Platform,
    ): D[] {
        return CompatibilityTableBase.collect(row, platform)
            .filter((data) => CompatibilityTableBase.declaresName(data, name));
    }

    /**
     * Checks if a feature is supported on the specified platform.
     *
     * The name must be declared (as a name or an alias) by the entry of the
     * platform itself: a name that exists only for another product is not
     * supported here. Use {@link translate} to resolve a name of another
     * product.
     *
     * @param name Feature name.
     * @param platform Platform to check.
     *
     * @returns True if supported on this platform.
     */
    public supports(name: string, platform: Platform): boolean {
        const normalizedName = this.normalizeName(name, platform);
        return this.getRows(normalizedName)
            .some((row) => CompatibilityTableBase.collectDeclared(row, normalizedName, platform).length > 0);
    }

    /**
     * Gets compatibility data for a specific platform.
     *
     * The name must be declared by the entry of the platform itself, see
     * {@link supports}.
     *
     * @param name Feature name.
     * @param platform Platform (must be specific, not wildcard).
     *
     * @returns Compatibility data or null.
     */
    public get(name: string, platform: Platform): T | null {
        // Only works with specific platforms
        if (platform.isWildcard) {
            throw new Error('get() requires a specific platform. Use queryAll() for wildcards.');
        }

        const normalizedName = this.normalizeName(name, platform);
        for (const row of this.getRows(normalizedName)) {
            const data = CompatibilityTableBase.collectDeclared(row, normalizedName, platform)[0];
            if (data) {
                return data;
            }
        }

        return null;
    }

    /**
     * Queries all compatibility data matching the platform query.
     * Supports wildcard platforms.
     *
     * The name must be declared by the entry of each returned platform, see
     * {@link supports}.
     *
     * @param name Feature name.
     * @param platform Platform query (can be wildcard).
     *
     * @returns Array of matching compatibility data.
     */
    public queryAll(name: string, platform: Platform): T[] {
        const normalizedName = this.normalizeName(name, platform);
        const matches: T[] = [];

        for (const row of this.getRows(normalizedName)) {
            matches.push(...CompatibilityTableBase.collectDeclared(row, normalizedName, platform));
        }

        return Array.from(new Set(matches));
    }

    /**
     * Gets all features supported by the platform.
     *
     * A feature is listed under every name and alias that the entry of the
     * platform declares.
     *
     * @param platform Platform query.
     *
     * @returns Map of feature names to their compatibility data.
     */
    public getAll(platform: Platform): Map<string, T[]> {
        const results = new Map<string, T[]>();

        for (const [name, rows] of this.data.rows.entries()) {
            const matches: T[] = [];
            for (const row of rows) {
                matches.push(...CompatibilityTableBase.collectDeclared(row, name, platform));
            }

            const uniqueMatches = Array.from(new Set(matches));
            if (uniqueMatches.length > 0) {
                results.set(name, uniqueMatches);
            }
        }

        return results;
    }

    /**
     * Translates a feature name that may belong to any product into the entry
     * of the given platform.
     *
     * Unlike {@link query}, the name is not required to be declared by the
     * platform's own entry: the row of the feature is found by any of its
     * names or aliases (for example, an AdGuard scriptlet name or a uBO alias)
     * and the data of the requested platform is returned. This is what
     * converters need to map a name of one product onto another.
     *
     * When several features declare the same name for different products, the
     * entry that declares the name on the requested platform wins. This allows
     * one name to mean different features in different products.
     *
     * @param name Feature name of any product.
     * @param platform Platform whose entry is wanted (can be wildcard).
     *
     * @returns First matching data of the platform or null.
     */
    public translate(name: string, platform: Platform): T | null {
        const normalizedName = this.normalizeName(name, platform);
        const platformRows = this.getRows(normalizedName);
        // A name of another product can have a form that the platform does not know
        const rows = platformRows.length > 0 ? platformRows : this.getRows(this.normalizeName(name));

        for (const row of rows) {
            const data = CompatibilityTableBase.collectDeclared(row, normalizedName, platform)[0];
            if (data) {
                return data;
            }
        }

        for (const row of rows) {
            const data = CompatibilityTableBase.collect(row, platform)[0];
            if (data) {
                return data;
            }
        }

        return null;
    }

    /**
     * Queries the first matching compatibility data for the platform.
     * Supports wildcard platforms.
     *
     * @param name Feature name.
     * @param platform Platform query (can be wildcard).
     *
     * @returns First matching data or null.
     */
    public query(name: string, platform: Platform): T | null {
        const results = this.queryAll(name, platform);
        return results.length > 0 ? results[0] : null;
    }

    /**
     * Gets all platform variants of a feature.
     *
     * @param name Feature name.
     *
     * @returns Array of all variants across all platforms.
     */
    public getAllVariants(name: string): T[] {
        const rows = this.getRows(this.normalizeName(name));
        if (rows.length === 0) {
            return [];
        }
        if (rows.length === 1) {
            return rows[0].shared;
        }

        const variants: T[] = [];
        for (const row of rows) {
            variants.push(...row.shared);
        }

        return Object.freeze(Array.from(new Set(variants))) as T[];
    }

    /**
     * Groups all features by adblocker product. Entries of the DNS products are left out, use {@link getAll} with
     * {@link Platform.AdgDnsAny} for them.
     *
     * @returns Map of products to their feature maps.
     */
    public groupByProduct(): Map<AdblockProduct, Map<string, T[]>> {
        const productMap = new Map<AdblockProduct, Map<string, T[]>>();

        // Initialize maps for each product
        for (const product of getValidAdblockProducts()) {
            productMap.set(product, new Map());
        }

        // Track already-processed rows to avoid duplicates from aliases
        const processedRows = new Set<HybridCompatibilityTableRow<T>>();

        // Iterate through all features
        for (const [, rows] of this.data.rows.entries()) {
            for (const row of rows) {
                // Skip if we've already processed this row object (aliased entry)
                if (processedRows.has(row)) {
                    continue;
                }
                processedRows.add(row);

                // Get canonical feature name from first data entry
                const firstData = row.flatMap.values().next().value;
                if (!firstData) {
                    continue; // Empty row, skip
                }
                const canonicalName = firstData.name;

                // Group platforms by product
                for (const [platformStr, data] of row.flatMap.entries()) {
                    const platform = Platform.parse(platformStr);

                    const productEnum = platform.getProductEnum();
                    if (productEnum === WILDCARD_ANY || platform.isDns) {
                        continue; // Skip wildcard and DNS products
                    }
                    const product: AdblockProduct = productEnum;

                    const featureMap = productMap.get(product)!;
                    if (!featureMap.has(canonicalName)) {
                        featureMap.set(canonicalName, []);
                    }

                    // An entry is stored once per concrete platform it expands to,
                    // so the same object shows up for each of them. List it once.
                    const variants = featureMap.get(canonicalName)!;
                    if (!variants.includes(data)) {
                        variants.push(data);
                    }
                }
            }
        }

        return productMap;
    }

    /**
     * Validates data against the compatibility table.
     *
     * @param data Data to validate (Node or string).
     * @param ctx Validation context to collect issues into.
     * @param args Additional arguments specific to the implementation.
     */
    public abstract validate(
        data: Node | string,
        ctx: ValidationContext,
        ...args: unknown[]
    ): void;
}
