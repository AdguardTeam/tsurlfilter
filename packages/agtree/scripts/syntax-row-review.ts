import { ValidationPlatform, ValidationVerdict } from '../test/cases/_schema';

/**
 * Product cells of the modifier table that need their own expectation.
 * The verdict follows the behavior of the product where the documentation differs.
 */
export const PRODUCT_EXPECTATIONS: Readonly<
Record<
string,
readonly {
    platform: ValidationPlatform;
    verdict: ValidationVerdict;
}[]
>
> = {
    // The documentation excludes AdGuard for iOS, but the app supports the modifier.
    'MOD-adg-denyallow': [{ platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Ok }],
    // The KB overview excludes Android Content Blocker, which accepts $document in exceptions.
    'MOD-adg-document': [{ platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Ok }],
    // The KB overview lists MV3, but the modifier section and the extension both exclude it.
    'MOD-adg-genericblock': [{ platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error }],
    'MOD-adg-important': [{ platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error }],
    'MOD-adg-method': [
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Ok },
    ],
    'MOD-adg-popup': [{ platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error }],
    'MOD-adg-strict-first-party': [
        { platform: ValidationPlatform.AdgOsWindows, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsMac, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsAndroid, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChrome, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error },
    ],
    'MOD-adg-strict-third-party': [
        { platform: ValidationPlatform.AdgOsWindows, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsMac, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsAndroid, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChrome, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error },
    ],
    'MOD-adg-object': [
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Error },
    ],
    'MOD-adg-other': [{ platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error }],
    'MOD-adg-subdocument': [{ platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error }],
    'MOD-adg-content': [{ platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Ok }],
    'MOD-adg-stealth': [{ platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Ok }],
    'MOD-adg-urlblock': [
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error },
    ],
    // The documentation excludes the two Safari-based products, but they support the modifier.
    'MOD-adg-specifichide': [
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error },
    ],
    'MOD-adg-xmlprune': [
        { platform: ValidationPlatform.AdgOsWindows, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsMac, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsAndroid, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChrome, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error },
    ],
    'MOD-adg-permissions': [
        { platform: ValidationPlatform.AdgExtChrome, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Ok },
    ],
    'MOD-adg-redirect-rule': [{ platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error }],
    // The documentation includes AdGuard Browser Extension, but the extension does not know the modifier.
    'MOD-adg-reason': [
        { platform: ValidationPlatform.AdgOsWindows, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsMac, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsAndroid, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChrome, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbAndroid, verdict: ValidationVerdict.Error },
    ],
};

/**
 * Names whose verdict is wrong only because the compatibility data does not have
 * them, or has a name that the product never had. Remove an entry when the data
 * is updated.
 */
export const DATA_DEFECT_NAMES: ReadonlySet<string> = new Set([
    'ubo redirect doubleclick_instream_ad_status',
    'ubo redirect none',
    'abp scriptlet hide-if-graph-matches',
    'abp scriptlet prevent-element-src-loading',
    'abp scriptlet prevent-window-open',
    'ubo scriptlet addEventListener-logger',
    'ubo scriptlet aell',
    'ubo scriptlet amazon-apstag',
    'ubo scriptlet ampproject_v0',
    'ubo scriptlet close-window',
    'ubo scriptlet disable-newtab-links',
    'ubo scriptlet fingerprint3',
    'ubo scriptlet fingerprintjs3',
    'ubo scriptlet google-analytics-ga',
    'ubo scriptlet googletagservices_gpt',
    'ubo scriptlet no-floc',
    'ubo scriptlet nobab2',
    'ubo scriptlet noeval-silent',
    'ubo scriptlet nofab',
    'ubo scriptlet prebid-ads',
    'ubo scriptlet prevent-refresh',
    'ubo scriptlet refresh-defuser',
    'ubo scriptlet remove-cache-storage-item',
    'ubo scriptlet spoof-css',
    'ubo scriptlet trusted-create-HTML',
    'ubo scriptlet trusted-replace-node-text',
    'ubo scriptlet trusted-rpot',
    'ubo scriptlet ubo-googletagservices_gpt.js',
]);
