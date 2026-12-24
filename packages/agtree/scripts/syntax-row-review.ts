import { ValidationPlatform, ValidationVerdict } from '../test/cases/_schema';

/**
 * Reviewed generated-row defects from the pinned documentation probe.
 */
export const GENERATED_DEFECTIVE_ROWS = new Set([
    'SCRIPTLET-ubo-close-window',
    'MOD-adg-app',
    'MOD-adg-permissions',
    'MOD-ubo-ipaddress',
    'MOD-ubo-permissions',
    'SCRIPTLET-ubo-addEventListener-logger',
    'SCRIPTLET-ubo-trusted-create-HTML',
    'SCRIPTLET-ubo-trusted-replace-node-text',
    'SCRIPTLET-ubo-trusted-replace-outbound-text',
    'SCRIPTLET-ubo-spoof-css',
    'SCRIPTLET-ubo-disable-newtab-links',
    'SCRIPTLET-ubo-noeval-silent',
    'SCRIPTLET-ubo-no-floc',
    'SCRIPTLET-ubo-prevent-refresh',
    'SCRIPTLET-ubo-ampproject_v0',
    'SCRIPTLET-ubo-fingerprint3',
    'SCRIPTLET-ubo-nobab2',
    'SCRIPTLET-ubo-nofab',
    'SCRIPTLET-ubo-prebid-ads',
    'REDIRECT-ubo-none',
    'REDIRECT-ubo-doubleclick_instream_ad_status',
    'SNIPPET-abp-prevent-element-src-loading',
    'SNIPPET-abp-prevent-window-open',
]);

/**
 * Rows whose documented name is absent from current product data.
 */
export const SUPPORT_DEFECT_ROWS = new Set([
    'SCRIPTLET-ubo-close-window',
    'SCRIPTLET-ubo-addEventListener-logger',
    'SCRIPTLET-ubo-trusted-create-HTML',
    'SCRIPTLET-ubo-trusted-replace-node-text',
    'SCRIPTLET-ubo-trusted-replace-outbound-text',
    'SCRIPTLET-ubo-spoof-css',
    'SCRIPTLET-ubo-disable-newtab-links',
    'SCRIPTLET-ubo-noeval-silent',
    'SCRIPTLET-ubo-no-floc',
    'SCRIPTLET-ubo-prevent-refresh',
    'SCRIPTLET-ubo-ampproject_v0',
    'SCRIPTLET-ubo-fingerprint3',
    'SCRIPTLET-ubo-nobab2',
    'SCRIPTLET-ubo-nofab',
    'SCRIPTLET-ubo-prebid-ads',
    'REDIRECT-ubo-none',
    'REDIRECT-ubo-doubleclick_instream_ad_status',
    'SNIPPET-abp-prevent-element-src-loading',
    'SNIPPET-abp-prevent-window-open',
]);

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
