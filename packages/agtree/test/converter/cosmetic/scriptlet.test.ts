import {
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { Platform, scriptletsCompatibilityTable } from '../../../src/compatibility-tables';
import { ScriptletRuleConverter } from '../../../src/converter/cosmetic/scriptlet';
import { RuleConverter } from '../../../src/converter/rule';
import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { RuleConversionError } from '../../../src/errors/rule-conversion-error';
import { type ScriptletInjectionRule } from '../../../src/nodes';
import { type ConversionErrorRow, type ConversionRow, expectConversionError } from '../conversion-table';

const parser = new RuleParserPipeline();

const TO_ADG_ROWS: ConversionRow[] = [
    // ABP to ADG
    // braces in snippet arguments are argument text, not CSS (F-023)
    {
        actual: 'example.com#$#log /{}/',
        expected: [
            "example.com#%#//scriptlet('abp-log', '/{}/')",
        ],
    },
    {
        actual: 'example.com#$#log /a{1,2}/; json-prune z',
        expected: [
            "example.com#%#//scriptlet('abp-log', '/a{1,2}/')",
            "example.com#%#//scriptlet('abp-json-prune', 'z')",
        ],
    },
    // an escaped slash inside a regex argument does not eat the next
    // argument (F-024)
    {
        actual: String.raw`example.com#$#abort-current-inline-script atob /^https?:\\/\\/[^\\\\/]+\\/a\\.php.*$/ '#'`,
        expected: [
            // eslint-disable-next-line max-len
            String.raw`example.com#%#//scriptlet('abp-abort-current-inline-script', 'atob', '/^https?:\\/\\/[^\\\\/]+\\/a\\.php.*$/', '#')`,
        ],
    },
    // single scriptlet
    {
        actual: '#$#abort-current-inline-script',
        expected: [
            '#%#//scriptlet(\'abp-abort-current-inline-script\')',
        ],
    },
    // exception status should be kept
    {
        actual: '#@$#abort-current-inline-script',
        expected: [
            '#@%#//scriptlet(\'abp-abort-current-inline-script\')',
        ],
    },
    // don't add prefix again if it's already there
    {
        actual: '#$#abp-abort-current-inline-script',
        expected: [
            '#%#//scriptlet(\'abp-abort-current-inline-script\')',
        ],
    },
    // single scriptlet with parameters
    {
        actual: '#$#override-property-read testProp false',
        expected: [
            '#%#//scriptlet(\'abp-override-property-read\', \'testProp\', \'false\')',
        ],
    },
    // redundant semicolon at the end of the rule
    {
        actual: '#$#override-property-read testProp false;',
        expected: [
            '#%#//scriptlet(\'abp-override-property-read\', \'testProp\', \'false\')',
        ],
    },
    // multiple scriptlets (ABP supports this, but ADG and uBO doesn't)
    {
        actual: '#$#log; abort-current-inline-script; override-property-read testProp false',
        expected: [
            '#%#//scriptlet(\'abp-log\')',
            '#%#//scriptlet(\'abp-abort-current-inline-script\')',
            '#%#//scriptlet(\'abp-override-property-read\', \'testProp\', \'false\')',
        ],
    },
    // Escaped separator
    // https://help.adblockplus.org/hc/en-us/articles/1500002338501-Snippet-filters-tutorial#h_01EXQ3RP7NBM57GBZE52QQ8T2N
    {
        actual: String.raw`example.net,example.com#$#log Hello\ no\ quotes`,
        expected: [
            String.raw`example.net,example.com#%#//scriptlet('abp-log', 'Hello no quotes')`,
        ],
    },

    // uBO to ADG
    // an escape before the closing parenthesis is one escaped
    // character, not an escaped `)` (F-022)
    {
        actual: String.raw`a.com##+js(acs, Math, '\x)`,
        expected: [
            String.raw`a.com#%#//scriptlet('ubo-acs', 'Math', '\'\x')`,
        ],
    },
    {
        actual: String.raw`tribunnews.com##+js(acs, Math, ='\x)`,
        expected: [
            String.raw`tribunnews.com#%#//scriptlet('ubo-acs', 'Math', '=\'\x')`,
        ],
    },
    {
        actual: String.raw`ashemaletube.*##+js(acs, script, /vastURL:.*?'\,/, vastURL: ''\,)`,
        expected: [
            String.raw`ashemaletube.*#%#//scriptlet('ubo-acs', 'script', '/vastURL:.*?\',/', 'vastURL: \'\',')`,
        ],
    },
    // empty scriptlet
    {
        actual: 'example.org#@#+js()',
        expected: [
            'example.org#@%#//scriptlet()',
        ],
    },
    // regular scriptlet
    {
        actual: 'example.org##+js(aopr, foo)',
        expected: [
            'example.org#%#//scriptlet(\'ubo-aopr\', \'foo\')',
        ],
    },
    // exception status should be kept
    {
        actual: 'example.org#@#+js(aopr, foo)',
        expected: [
            'example.org#@%#//scriptlet(\'ubo-aopr\', \'foo\')',
        ],
    },
    // don't add prefix again if it's already there
    {
        actual: 'example.org##+js(ubo-aopr, foo)',
        expected: [
            'example.org#%#//scriptlet(\'ubo-aopr\', \'foo\')',
        ],
    },
    {
        actual: 'example.org##+js(abort-current-inline-script, $, popup)',
        expected: [
            'example.org#%#//scriptlet(\'ubo-abort-current-inline-script\', \'$\', \'popup\')',
        ],
    },
    {
        actual: 'example.com##+js(remove-class, blur, , stay)',
        expected: [
            "example.com#%#//scriptlet('ubo-remove-class', 'blur', '', 'stay')",
        ],
    },
    {
        actual: String.raw`example.com##+js(spoof-css, .adsbygoogle\, #ads\, .adTest, visibility, visible)`,
        expected: [
            // eslint-disable-next-line max-len
            String.raw`example.com#%#//scriptlet('ubo-spoof-css', '.adsbygoogle, #ads, .adTest', 'visibility', 'visible')`,
        ],
    },
    {
        // specified selectors and applying for remove-attr/class
        actual: 'memo-book.pl##+js(rc, .locked, body\\, html, stay)',
        expected: [
            "memo-book.pl#%#//scriptlet('ubo-rc', '.locked', 'body, html', 'stay')",
        ],
    },
    {
        // specified selectors and applying for remove-attr/class - one backslash
        // eslint-disable-next-line no-useless-escape
        actual: 'memo-book.pl##+js(rc, .locked, body\, html, stay)',
        expected: [
            "memo-book.pl#%#//scriptlet('ubo-rc', '.locked', 'body, html', 'stay')",
        ],
    },
    {
        actual: 'bokepgemoy.com##+js(nobab)',
        expected: [
            "bokepgemoy.com#%#//scriptlet('ubo-nobab')",
        ],
    },
    {
        actual: "example.org##+js(prevent-canvas, '2d')",
        expected: [
            "example.org#%#//scriptlet('ubo-prevent-canvas', '2d')",
        ],
    },
    // https://github.com/AdguardTeam/FiltersCompiler/issues/274
    {
        actual: 'example.org##+js(google-ima)',
        expected: [
            "example.org#%#//scriptlet('ubo-google-ima')",
        ],
    },
    // https://github.com/AdguardTeam/FiltersCompiler/issues/274 (exception)
    {
        actual: 'example.org#@#+js(google-ima)',
        expected: [
            "example.org#@%#//scriptlet('ubo-google-ima')",
        ],
    },
    // uBO's json-prune-fetch-response: propsToMatch is a key/value vararg, not positional.
    // https://github.com/AdguardTeam/FiltersCompiler/issues/250
    {
        actual: 'philo.com##+js(json-prune-fetch-response, periods.[-].eventStreams.0.id, , propsToMatch, /manifestv2)',
        expected: [
            "philo.com#%#//scriptlet('json-prune-fetch-response', 'periods.[-].eventStreams.0.id', '', '/manifestv2')",
        ],
    },
    // json-prune-xhr-response: same key/value vararg remap.
    {
        actual: 'philo.com##+js(json-prune-xhr-response, periods.[-].eventStreams.0.id, , propsToMatch, /manifestv2)',
        expected: [
            "philo.com#%#//scriptlet('json-prune-xhr-response', 'periods.[-].eventStreams.0.id', '', '/manifestv2')",
        ],
    },
    // both propsToMatch and stackToMatch as key/value pairs.
    {
        actual: 'example.com##+js(json-prune-fetch-response, a, b, propsToMatch, url:/foo, stackToMatch, /bar/)',
        expected: [
            "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', 'url:/foo', '/bar/')",
        ],
    },
    // only stackToMatch (no propsToMatch): empty propsToMatch placeholder before stack.
    {
        actual: 'example.com##+js(json-prune-fetch-response, a, b, stackToMatch, /bar/)',
        expected: [
            "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', '', '/bar/')",
        ],
    },
    // no varargs: native name, prune + needle only.
    {
        actual: 'example.com##+js(json-prune-fetch-response, a, b)',
        expected: [
            "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b')",
        ],
    },
    // exception rule keeps exception status.
    {
        actual: 'example.com#@#+js(json-prune-fetch-response, a, b, propsToMatch, /x)',
        expected: [
            "example.com#@%#//scriptlet('json-prune-fetch-response', 'a', 'b', '/x')",
        ],
    },
    // unknown extra args are dropped: only recognized keys
    // (propsToMatch, stackToMatch) are remapped to positional slots.
    {
        // eslint-disable-next-line max-len
        actual: 'example.com##+js(json-prune-fetch-response, a, b, propsToMatch, /foo, unknownKey, /baz, stackToMatch, /bar/)',
        expected: [
            "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', '/foo', '/bar/')",
        ],
    },
    // repeated recognized keys: last value wins (last-value-wins semantics).
    {
        actual: 'example.com##+js(json-prune-fetch-response, a, b, propsToMatch, /first, propsToMatch, /second)',
        expected: [
            "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', '/second')",
        ],
    },
    // Single positional arg (no obligatoryProps, no varargs): the output
    // must not gain a trailing empty arg the source never had.
    // https://github.com/AdguardTeam/FiltersCompiler/issues/250
    {
        actual: 'example.com##+js(json-prune-fetch-response, a)',
        expected: [
            "example.com#%#//scriptlet('json-prune-fetch-response', 'a')",
        ],
    },

    // ADG to ADG: rules stay as is
    // empty exception scriptlet
    {
        actual: 'example.org#@%#//scriptlet()',
        expected: [
            'example.org#@%#//scriptlet()',
        ],
        shouldConvert: false,
    },
    // regular scriptlet
    {
        actual: 'example.org#%#//scriptlet(\'abort-on-property-read\', \'foo\')',
        expected: [
            'example.org#%#//scriptlet(\'abort-on-property-read\', \'foo\')',
        ],
        shouldConvert: false,
    },
    // leave quotes as is
    {
        actual: 'example.org#%#//scriptlet("abort-on-property-read", "foo")',
        expected: [
            'example.org#%#//scriptlet("abort-on-property-read", "foo")',
        ],
        shouldConvert: false,
    },
    {
        actual: 'example.org#%#//scriptlet(\'abort-current-inline-script\', \'$\', \'popup\')',
        expected: [
            'example.org#%#//scriptlet(\'abort-current-inline-script\', \'$\', \'popup\')',
        ],
        shouldConvert: false,
    },
    {
        actual: "example.org#%#//scriptlet('prevent-canvas', '2d')",
        expected: [
            "example.org#%#//scriptlet('prevent-canvas', '2d')",
        ],
        shouldConvert: false,
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L386
    // leave ADG scriptlet injection rules as is
    {
        actual: "example.org#%#//scriptlet('abort-on-property-read', 'I10C')",
        expected: ["example.org#%#//scriptlet('abort-on-property-read', 'I10C')"],
        shouldConvert: false,
    },
    {
        actual: "example.org#@%#//scriptlet('abort-on-property-read', 'I10C')",
        expected: ["example.org#@%#//scriptlet('abort-on-property-read', 'I10C')"],
        shouldConvert: false,
    },

    // should convert uBO scriptlet injection rules
    {
        actual: 'example.org##+js(setTimeout-defuser.js, [native code], 8000)',
        expected: ['example.org#%#//scriptlet(\'ubo-setTimeout-defuser.js\', \'[native code]\', \'8000\')'],
    },
    {
        actual: 'example.org#@#+js(setTimeout-defuser.js, [native code], 8000)',
        expected: ['example.org#@%#//scriptlet(\'ubo-setTimeout-defuser.js\', \'[native code]\', \'8000\')'],
    },

    {
        actual: 'example.org#@#script:inject(abort-on-property-read.js, some.prop)',
        expected: ['example.org#@%#//scriptlet(\'ubo-abort-on-property-read.js\', \'some.prop\')'],
    },

    {
        actual: String.raw`example.org##+js(ra.js, href, a#promo\, div > .promo\, a[href*="target"])`,
        expected: [
            String.raw`example.org#%#//scriptlet('ubo-ra.js', 'href', 'a#promo, div > .promo, a[href*="target"]')`,
        ],
    },

    // should convert ABP snippet injection rules
    {
        actual: "example.org#$#json-prune ad 'vinfo'",
        expected: ["example.org#%#//scriptlet('abp-json-prune', 'ad', 'vinfo')"],
    },
    {
        actual: "example.org#$#json-prune ad 'vinfo'; abort-on-property-write aoipwb",
        expected: [
            "example.org#%#//scriptlet('abp-json-prune', 'ad', 'vinfo')",
            "example.org#%#//scriptlet('abp-abort-on-property-write', 'aoipwb')",
        ],
    },
];

// Tests migrated from:
// https://github.com/AdguardTeam/Scriptlets/blob/d8d25ec625406faeaa5669627f143c7bad1a0328/tests/api/index.spec.js#L276-L374
const TO_UBO_ROWS: ConversionRow[] = [
    // Quotes keep the white space and the quotes of a value
    {
        actual: "example.org#%#//scriptlet('remove-node-text', 'script', '\"a\"')",
        expected: ["example.org##+js(remove-node-text, script, '\"a\"')"],
    },
    {
        actual: "example.org#%#//scriptlet('adjust-setInterval', 'a ', '*', '0.02')",
        expected: ["example.org##+js(adjust-setInterval, 'a ', *, 0.02)"],
    },
    {
        actual: "example.org#%#//scriptlet('remove-node-text', 'script', ' a, b')",
        expected: ["example.org##+js(remove-node-text, script, ' a, b')"],
    },
    // Without quotes, uBO would read `"a, b"` as one argument
    {
        actual: "example.org#%#//scriptlet('remove-node-text', '\"a', 'b\"')",
        expected: ["example.org##+js(remove-node-text, '\"a', b\")"],
    },
    // The value has a backslash before the `'`, which would be lost in these quotes
    {
        actual: String.raw`example.org#%#//scriptlet("remove-node-text", "script", " \'a")`,
        expected: [String.raw`example.org##+js(remove-node-text, script, " \'a")`],
    },
    {
        actual: "example.org#%#//scriptlet('json-prune-fetch-response', 'a', 'b', ' c', '\"d\"')",
        expected: [
            "example.org##+js(json-prune-fetch-response, a, b, propsToMatch, ' c', stackToMatch, '\"d\"')",
        ],
    },
    {
        actual: 'example.org#@%#//scriptlet()',
        expected: ['example.org#@#+js()'],
    },
    {
        actual: "example.org#%#//scriptlet('prevent-setTimeout', '[native code]', '8000')",
        expected: [
            'example.org##+js(prevent-setTimeout, [native code], 8000)',
        ],
    },
    {
        actual: 'example.org#%#//scriptlet(\'set-constant\', \'config.ads.desktopAd\', \'\')',
        expected: [
            'example.org##+js(set-constant, config.ads.desktopAd, \'\')',
        ],
    },
    {
        actual: 'example.org#%#//scriptlet(\'remove-class\', \'promo\', \'a.class, div#id, div > #ad > .test\')',
        expected: [
            'example.org##+js(remove-class, promo, a.class\\, div#id\\, div > #ad > .test)',
        ],
    },
    {
        actual: 'example.org#@%#//scriptlet(\'prevent-setTimeout\', \'[native code]\', \'8000\')',
        expected: ['example.org#@#+js(prevent-setTimeout, [native code], 8000)'],
    },
    {
        actual: 'example.org#%#//scriptlet("ubo-abort-on-property-read.js", "alert")',
        expected: ['example.org##+js(abort-on-property-read, alert)'],
    },
    {
        actual: 'example.com#%#//scriptlet("abp-abort-current-inline-script", "console.log", "Hello")',
        expected: ['example.com##+js(abort-current-script, console.log, Hello)'],
    },
    {
        actual: 'example.com#%#//scriptlet(\'prevent-fetch\', \'*\')',
        expected: ['example.com##+js(prevent-fetch, /^/)'],
    },
    {
        actual: 'example.com#%#//scriptlet(\'close-window\')',
        expected: ['example.com##+js(close-window)'],
    },
    {
        actual: "example.com#%#//scriptlet('set-cookie', 'CookieConsent', 'true')",
        expected: ['example.com##+js(set-cookie, CookieConsent, true)'],
    },
    {
        actual: "example.com#%#//scriptlet('set-local-storage-item', 'gdpr_popup', 'true')",
        expected: ['example.com##+js(set-local-storage-item, gdpr_popup, true)'],
    },
    {
        actual: "example.com#%#//scriptlet('set-session-storage-item', 'acceptCookies', 'false')",
        expected: ['example.com##+js(set-session-storage-item, acceptCookies, false)'],
    },
    {
        actual: "example.com#%#//scriptlet('prevent-fab-3.2.0')",
        expected: ['example.com##+js(nofab)'],
    },
    {
        // emptyArr as set-constant parameter
        actual: "example.org#%#//scriptlet('set-constant', 'adUnits', 'emptyArr')",
        expected: ['example.org##+js(set-constant, adUnits, [])'],
    },
    {
        // emptyObj as set-constant parameter
        actual: "example.org#%#//scriptlet('set-constant', 'adUnits', 'emptyObj')",
        expected: ['example.org##+js(set-constant, adUnits, {})'],
    },
    {
        // Escapes commas in params
        actual: String.raw`example.com#%#//scriptlet('adjust-setInterval', ',dataType:_', '1000', '0.02')`,
        expected: [String.raw`example.com##+js(adjust-setInterval, \,dataType:_, 1000, 0.02)`],
    },
    {
        actual: "example.com#%#//scriptlet('spoof-css', '.advert', 'display', 'block')",
        expected: ['example.com##+js(spoof-css, .advert, display, block)'],
    },
    {
        actual: "example.com#%#//scriptlet('spoof-css', '.adsbygoogle, #ads, .adTest', 'visibility', 'visible')",
        expected: ['example.com##+js(spoof-css, .adsbygoogle\\, #ads\\, .adTest, visibility, visible)'],
    },
    {
        actual: "example.com#%#//scriptlet('set-cookie', 'consent', 'true')",
        expected: ['example.com##+js(set-cookie, consent, true)'],
    },
    // https://github.com/AdguardTeam/Scriptlets/issues/404
    {
        actual: "example.com#%#//scriptlet('set-local-storage-item', 'mode', '$remove$')",
        expected: ['example.com##+js(set-local-storage-item, mode, $remove$)'],
    },
    // https://github.com/AdguardTeam/FiltersCompiler/issues/274
    {
        actual: "example.org#%#//scriptlet('google-ima3')",
        expected: [
            'example.org##+js(google-ima)',
        ],
    },
    // https://github.com/AdguardTeam/FiltersCompiler/issues/274 (exception)
    {
        actual: "example.org#@%#//scriptlet('google-ima3')",
        expected: [
            'example.org#@#+js(google-ima)',
        ],
    },
    // Should not convert already uBO scriptlet
    {
        actual: 'example.org##+js(google-ima)',
        expected: [
            'example.org##+js(google-ima)',
        ],
        shouldConvert: false,
    },
    {
        actual: 'example.org##+js(googletagservices_gpt)',
        expected: [
            'example.org##+js(googletagservices_gpt)',
        ],
        shouldConvert: false,
    },
    {
        actual: String.raw`example.net,example.com#$#set-cookie Hello\ no\ quotes true`,
        expected: [
            String.raw`example.net,example.com##+js(set-cookie, Hello no quotes, true)`,
        ],
    },
    {
        actual: String.raw`[$domain=/^ads\[a-z\]*\.example\.org/]#%#//scriptlet('set-constant', 'foo', 'bar')`,
        expected: [String.raw`/^ads[a-z]*\.example\.org/##+js(set-constant, foo, bar)`],
    },
    {
        actual: "[$domain=/^example\\d+\\.xyz/]#%#//scriptlet('set-constant', 'foo', 'bar')",
        expected: [
            '/^example\\d+\\.xyz/##+js(set-constant, foo, bar)',
        ],
    },
    {
        actual: "[$domain=example.com|example.org]#%#//scriptlet('set-constant', 'form')",
        expected: [
            'example.com,example.org##+js(set-constant, form)',
        ],
    },
    {
        actual: String.raw`[$domain=/^example\.org$/|somesite.org|somesite2.*]#%#//scriptlet('set-constant', 'form')`,
        expected: [
            String.raw`/^example\.org$/,somesite.org,somesite2.*##+js(set-constant, form)`,
        ],
    },
    // Only backticks can enclose this value without changing it
    {
        actual: String.raw`example.com#$#abort-on-property-read \ \'\"`,
        expected: [
            'example.com##+js(abort-on-property-read, ` \\\'\\"`)',
        ],
    },
    // https://github.com/AdguardTeam/FiltersCompiler/issues/260
    {
        actual: "aceee.org#%#//scriptlet('prevent-canvas', '2d')",
        expected: [
            'aceee.org##+js(prevent-canvas, 2d)',
        ],
    },
    // ADG positional propsToMatch/stack must round-trip back to uBO
    // key/value pairs, otherwise uBO drops them as unknown keys.
    // https://github.com/AdguardTeam/FiltersCompiler/issues/250
    {
        actual: "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', '/foo', '/bar/')",
        expected: [
            'example.com##+js(json-prune-fetch-response, a, b, propsToMatch, /foo, stackToMatch, /bar/)',
        ],
    },
    // only the escapes of ABP are removed
    {
        actual: String.raw`example.com#%#//scriptlet('set-constant', 'a\ b', '1')`,
        expected: [String.raw`example.com##+js(set-constant, a\ b, 1)`],
    },
    // only propsToMatch (no stack).
    {
        actual: "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', '/foo')",
        expected: [
            'example.com##+js(json-prune-fetch-response, a, b, propsToMatch, /foo)',
        ],
    },
    // only stack (empty propsToMatch placeholder): re-emit only stackToMatch.
    {
        actual: "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b', '', '/bar/')",
        expected: [
            'example.com##+js(json-prune-fetch-response, a, b, stackToMatch, /bar/)',
        ],
    },
    // no propsToMatch/stack: preserved verbatim.
    {
        actual: "example.com#%#//scriptlet('json-prune-fetch-response', 'a', 'b')",
        expected: [
            'example.com##+js(json-prune-fetch-response, a, b)',
        ],
    },
    // single positional arg: preserved verbatim.
    {
        actual: "example.com#%#//scriptlet('json-prune-fetch-response', 'a')",
        expected: [
            'example.com##+js(json-prune-fetch-response, a)',
        ],
    },
    // xhr variant also remaps.
    {
        actual: "example.com#%#//scriptlet('json-prune-xhr-response', 'a', 'b', '/foo')",
        expected: [
            'example.com##+js(json-prune-xhr-response, a, b, propsToMatch, /foo)',
        ],
    },
];

const TO_UBO_ERRORS: ConversionErrorRow[] = [
    // These values start with white space, but no quotes can enclose them
    {
        actual: 'example.org#$#abort-on-property-read \\ a\\',
        error: 'Scriptlet parameter cannot be enclosed in quotes:  a\\',
    },
    {
        actual: 'example.org#$#abort-on-property-read \\ \\\'\\"\\`',
        error: 'Scriptlet parameter cannot be enclosed in quotes:  \\\'\\"\\`',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('inject-css-in-shadow-dom', '.block { display: none; }')`,
        error: 'Scriptlet "inject-css-in-shadow-dom" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('prevent-element-src-loading', 'img', '&adslot=')`,
        error: 'Scriptlet "prevent-element-src-loading" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('remove-in-shadow-dom', 'div[class^="bannerContainer"]')`,
        error: 'Scriptlet "remove-in-shadow-dom" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('hide-in-shadow-dom', '.ampAds')`,
        error: 'Scriptlet "hide-in-shadow-dom" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('trusted-set-local-storage-item', 'popupShow', '1')`,
        error: 'Scriptlet "trusted-set-local-storage-item" is not supported in uBlock Origin.',
    },
    {
        // The uBO name is a trusted one, the AdGuard name is not
        actual: String.raw`example.com#%#//scriptlet('ubo-trusted-set-cookie', 'showCookie', 'true')`,
        error: 'Scriptlet "ubo-trusted-set-cookie" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('trusted-set-cookie', 'showCookie', 'true')`,
        error: 'Scriptlet "trusted-set-cookie" is not supported in uBlock Origin.',
    },
    {
        // eslint-disable-next-line max-len
        actual: String.raw`example.org#%#//scriptlet('trusted-replace-argument', 'eval', '0', '"Replacement"', 'Foo bar')`,
        error: 'Scriptlet "trusted-replace-argument" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.org#%#//scriptlet('trusted-replace-node-text', 'div', 'some', 'text', 'other text')`,
        error: 'Scriptlet "trusted-replace-node-text" is not supported in uBlock Origin.',
    },
    {
        // eslint-disable-next-line max-len
        actual: String.raw`example.org#%#//scriptlet('trusted-suppress-native-method', 'Object.prototype.hasOwnProperty', '"test"')`,
        error: 'Scriptlet "trusted-suppress-native-method" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.org#%#//scriptlet('trusted-dispatch-event', 'submit', '.test')`,
        error: 'Scriptlet "trusted-dispatch-event" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.org#%#//scriptlet('trusted-replace-outbound-text', 'atob', 'foo', 'bar')`,
        error: 'Scriptlet "trusted-replace-outbound-text" is not supported in uBlock Origin.',
    },
    {
        actual: String.raw`example.com#%#//scriptlet('trusted-set-constant', 'foo', 'bar')`,
        error: 'Scriptlet "trusted-set-constant" is not supported in uBlock Origin.',
    },
    {
        actual: "[$path=/baz]example.com#%#//scriptlet('set-constant', 'foo', 'bar')",
        error: 'uBlock Origin scriptlet injection rules do not support cosmetic rule modifiers.',
    },
    {
        actual: String.raw`[$path=/m]example.com#%#//scriptlet('trusted-click-element', 'form')`,
        error: 'uBlock Origin scriptlet injection rules do not support cosmetic rule modifiers.',
    },
    {
        // eslint-disable-next-line max-len
        actual: "[$domain=example.com|~test.example.com,path=/page.html]#%#//scriptlet('trusted-click-element', 'form')",
        error: 'uBlock Origin scriptlet injection rules do not support cosmetic rule modifiers.',
    },
    {
        actual: "[$domain=example.org]example.com#%#//scriptlet('set-constant', 'foo', 'bar')",
        error: 'The $domain modifier cannot be used with other domains in uBO',
    },
    // non-valid domain syntax
    {
        actual: "[$domain=example.com| |example.org]#%#//scriptlet('set-constant', 'form')",
        error: 'Empty value specified in the list',
        errorClass: AdblockSyntaxError,
    },
    {
        actual: "[$domain=|example.com|example.org]#%#//scriptlet('set-constant', 'form')",
        error: 'Value list cannot start with a separator',
        errorClass: AdblockSyntaxError,
    },
    {
        // eslint-disable-next-line max-len
        actual: "[$domain=domain=exam[le.org|example.com|example,org|example or,]#%#//scriptlet('set-constant', 'form')",
        error: 'Unexpected text after the modifier name',
        errorClass: AdblockSyntaxError,
    },
];

describe('ScriptletRuleConverter', () => {
    describe('convertToAdg', () => {
        test.each(TO_ADG_ROWS)("should give '$expected' for '$actual'", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToAdg');
        });
    });

    describe('convertToUbo', () => {
        test.each(TO_UBO_ROWS)("should give '$expected' for '$actual'", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToUbo');
        });

        test.each(TO_UBO_ERRORS)("should throw '$error' on '$actual'", (row) => {
            expectConversionError(row, RuleConverter.convertToUbo);
        });
    });

    test('warns when unknown extra args are dropped', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const actual = 'example.com##+js(json-prune-fetch-response, a, b, propsToMatch, /foo, unknownKey, /baz)';

        RuleConverter.convertToAdg(parser.parse(actual));

        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('unknownKey'));
        warnSpy.mockRestore();
    });

    test.each([
        String.raw`##+js(set, a\)`,
        String.raw`##+js(set, a\ , b)`,
        String.raw`##+js(set, a\\\)`,
    ])('does not convert %s, because AdGuard quotes cannot enclose the argument', (actual) => {
        expect(() => RuleConverter.convertToAdg(parser.parse(actual))).toThrow(RuleConversionError);
    });

    test('does not convert a trusted scriptlet to one that is not trusted', () => {
        const setCookie = scriptletsCompatibilityTable.translate('set-cookie', Platform.UboAny);
        const translate = vi.spyOn(scriptletsCompatibilityTable, 'translate').mockReturnValue(setCookie);

        expect(() => RuleConverter.convertToUbo(parser.parse("#%#//scriptlet('trusted-set-cookie', 'a', 'b')")))
            .toThrow('Scriptlet "trusted-set-cookie" is not supported in uBlock Origin.');
        translate.mockRestore();
    });

    test('convertToAbp is not implemented', () => {
        // TODO: We should implement this later
        expect(() => ScriptletRuleConverter.convertToAbp(
            parser.parse('#%#//scriptlet(\'test\')') as ScriptletInjectionRule,
        )).toThrowError(
            'Not implemented',
        );
    });
});
