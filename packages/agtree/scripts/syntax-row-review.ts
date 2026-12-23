import { ValidationPlatform, ValidationVerdict } from '../test/cases/_schema';

/**
 * Reviewed generated-row defects from the pinned documentation probe.
 */
export const GENERATED_DEFECTIVE_ROWS = new Set([
    'MOD-adg-denyallow',
    'MOD-adg-important',
    'MOD-adg-method',
    'MOD-adg-popup',
    'MOD-adg-strict-first-party',
    'MOD-adg-strict-third-party',
    'MOD-adg-object',
    'MOD-adg-other',
    'MOD-adg-subdocument',
    'MOD-adg-content',
    'MOD-adg-stealth',
    'MOD-adg-urlblock',
    'MOD-adg-specifichide',
    'MOD-adg-xmlprune',
    'MOD-adg-permissions',
    'MOD-adg-redirect-rule',
    'MOD-adg-reason',
]);

/**
 * Rows whose documented name is absent from current product data.
 */
export const SUPPORT_DEFECT_ROWS = new Set([
    'MOD-adg-strict-first-party',
    'MOD-adg-strict-third-party',
    'MOD-adg-xmlprune',
    'MOD-adg-reason',
]);

/**
 * Product cells whose documented support differs from current product data.
 */
export const PRODUCT_MISMATCHES: Readonly<
Record<
string,
readonly {
    platform: ValidationPlatform;
    verdict: ValidationVerdict;
}[]
>
> = {
    'MOD-adg-denyallow': [{ platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error }],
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
    'MOD-adg-specifichide': [
        { platform: ValidationPlatform.AdgCbIos, verdict: ValidationVerdict.Error },
        { platform: ValidationPlatform.AdgCbSafari, verdict: ValidationVerdict.Error },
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
    'MOD-adg-reason': [
        { platform: ValidationPlatform.AdgOsWindows, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsMac, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgOsAndroid, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChrome, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtChromeMv3, verdict: ValidationVerdict.Ok },
        { platform: ValidationPlatform.AdgExtFirefox, verdict: ValidationVerdict.Ok },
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
    'abp modifier addheader',
    'abp modifier header',
    'abp modifier sitekey',
    'abp modifier webbundle',
    'ubo modifier permissions',
    'ubo modifier top',
    'ubo modifier uritransform',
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
