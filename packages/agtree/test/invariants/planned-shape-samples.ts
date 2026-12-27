/**
 * @file Rules for the shape check. `planned-shape.test.ts` adds the types that no single rule gives.
 */

/**
 * Texts of the rules.
 */
export const SHAPE_SAMPLES: readonly string[] = [
    '',
    '! comment',
    '#comment',
    '!   comment with more spaces',
    '! Title: My list',
    '[Adblock Plus 2.0; AdGuard]',
    '!+ NOT_OPTIMIZED PLATFORM(windows, mac)',
    '!#if (adguard && !adguard_ext_safari)',
    '!#include https://example.org/list.txt',
    '!#endif',
    '!#safari_cb_affinity(general,privacy)',
    '||example.com^',
    '/ads-\\d+/$script',
    '@@||example.com^$script,~third-party,domain=a.com|~b.com',
    '||example.com^$app=com.example.app,method=get|~post',
    '@@||example.com^$stealth=referrer',
    '127.0.0.1 example.org example.com # comment',
    'example.com,~a.example.com##.ad',
    'example.com##div#a.b > [name="value" i]:has(> a) + *',
    '#@#.ad',
    '[$path=/a]example.com##.ad',
    'example.com##.ad:matches-path(/page)',
    'example.com#$#.ad { display: none !important; color: red }',
    'example.com#$#@media (min-width: 800px) { .ad { display: none; } }',
    'example.com#$#.ad::before { content: "ad"; }',
    'example.com##.ad:style(color: red)',
    'example.com##div#a > .b:hover:style(color: red)',
    'example.com##.ad:remove()',
    'example.com#%#//scriptlet("set-constant", "a", "")',
    'example.com##+js(set-constant, a, 1)',
    'example.com#$#log a; log b;',
    'example.com$$script[tag-content="ad"]',
    'example.com#%#window.a = 1;',
];
