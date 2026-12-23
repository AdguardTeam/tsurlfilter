/**
 * @file Mapping of legacy platform bitmasks.
 */

import { Platform } from './platform';
import { GenericPlatform, SpecificPlatform } from './platform-compat';

/**
 * Maps legacy platform bitmasks onto {@link Platform} queries.
 */
export class LegacyPlatformMapper {
    /**
     * Maps a legacy v4 platform bitmask onto equivalent v5 {@link Platform}
     * queries. Combined masks without an exact v5 wildcard, such as
     * `AdgOsWindows | AdgOsMac`, are expanded into their concrete members, so
     * the platform restriction is preserved rather than approximated by name
     * existence. A feature exists for a combined mask when it exists for any
     * of its members, as in 4.x.
     *
     * @param bitmask Legacy `GenericPlatform` / `SpecificPlatform` value.
     *
     * @returns Equivalent `Platform` queries, or an empty array when no
     *   mapping exists.
     */
    public static map(bitmask: number): Platform[] {
        switch (bitmask) {
            // Specific platforms — map 1:1 onto concrete v5 platforms.
            case SpecificPlatform.AdgOsWindows: return [Platform.AdgOsWindows];
            case SpecificPlatform.AdgOsMac: return [Platform.AdgOsMac];
            case SpecificPlatform.AdgOsAndroid: return [Platform.AdgOsAndroid];
            case SpecificPlatform.AdgExtChrome: return [Platform.AdgExtChrome];
            case SpecificPlatform.AdgExtOpera: return [Platform.AdgExtOpera];
            case SpecificPlatform.AdgExtEdge: return [Platform.AdgExtEdge];
            case SpecificPlatform.AdgExtFirefox: return [Platform.AdgExtFirefox];
            case SpecificPlatform.AdgCbAndroid: return [Platform.AdgCbAndroid];
            case SpecificPlatform.AdgCbIos: return [Platform.AdgCbIos];
            case SpecificPlatform.AdgCbSafari: return [Platform.AdgCbSafari];
            case SpecificPlatform.UboExtChrome: return [Platform.UboExtChrome];
            case SpecificPlatform.UboExtOpera: return [Platform.UboExtOpera];
            case SpecificPlatform.UboExtEdge: return [Platform.UboExtEdge];
            case SpecificPlatform.UboExtFirefox: return [Platform.UboExtFirefox];
            case SpecificPlatform.AbpExtChrome: return [Platform.AbpExtChrome];
            case SpecificPlatform.AbpExtOpera: return [Platform.AbpExtOpera];
            case SpecificPlatform.AbpExtEdge: return [Platform.AbpExtEdge];
            case SpecificPlatform.AbpExtFirefox: return [Platform.AbpExtFirefox];

            // Generic masks with an exact v5 wildcard.
            case GenericPlatform.AdgAny: return [Platform.AdgAny];
            case GenericPlatform.AdgOsAny: return [Platform.AdgOsAny];
            case GenericPlatform.AdgExtAny: return [Platform.AdgExtAny];
            // UboAny === UboExtAny, AbpAny === AbpExtAny in the legacy layout.
            case GenericPlatform.UboAny: return [Platform.UboAny];
            case GenericPlatform.AbpAny: return [Platform.AbpAny];

            // Chromium-only masks have no exact v5 wildcard — expand to members.
            case GenericPlatform.AdgExtChromium:
                return [Platform.AdgExtChrome, Platform.AdgExtOpera, Platform.AdgExtEdge];
            case GenericPlatform.UboExtChromium:
                return [Platform.UboExtChrome, Platform.UboExtOpera, Platform.UboExtEdge];
            case GenericPlatform.AbpExtChromium:
                return [Platform.AbpExtChrome, Platform.AbpExtOpera, Platform.AbpExtEdge];

            // AdgSafariAny combines the Safari/iOS content-blocker platforms;
            // v5 stores those under the `cb` type, not a `safari` wildcard.
            case GenericPlatform.AdgSafariAny:
                return [Platform.AdgCbSafari, Platform.AdgCbIos];

            // Any product — query each product wildcard (the v5 trie has no
            // 'any' path for the single-platform `supports` lookup).
            case GenericPlatform.Any:
                return [Platform.AdgAny, Platform.UboAny, Platform.AbpAny];

            default:
                return LegacyPlatformMapper.expand(bitmask);
        }
    }

    /**
     * Expands a combination of legacy specific platform bits, e.g.
     * `SpecificPlatform.AdgOsWindows | SpecificPlatform.AdgOsMac`, into the
     * concrete platforms of the set bits. A bit that is not a known specific
     * platform makes the whole mask unmappable.
     *
     * @param bitmask Legacy bitmask.
     *
     * @returns Concrete platforms of the set bits, or an empty array when the
     *   mask is empty or has an unknown bit.
     */
    private static expand(bitmask: number): Platform[] {
        // eslint-disable-next-line no-bitwise
        if (!Number.isInteger(bitmask) || bitmask <= 0 || (bitmask & ~GenericPlatform.Any) !== 0) {
            return [];
        }

        return Object.values(SpecificPlatform)
            // eslint-disable-next-line no-bitwise
            .filter((bit) => (bitmask & bit) !== 0)
            .flatMap((bit) => LegacyPlatformMapper.map(bit));
    }
}
