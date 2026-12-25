import { type Platform, PlatformSpecific } from '../platform';

/**
 * Browsers whose extensions have Manifest V3.
 */
const MV3_BROWSERS: ReadonlySet<PlatformSpecific | undefined> = new Set([
    PlatformSpecific.ChromeMv3,
    PlatformSpecific.OperaMv3,
    PlatformSpecific.EdgeMv3,
    PlatformSpecific.FirefoxMv3,
]);

/**
 * Checks whether a platform is a browser extension with Manifest V3, where the browser applies most network rules.
 *
 * @param platform Platform to check.
 *
 * @returns `true` if the platform has Manifest V3, `false` otherwise, e.g. for `Platform.AdgExtAny`.
 */
export const hasManifestV3 = (platform: Platform): boolean => MV3_BROWSERS.has(platform.specific);
