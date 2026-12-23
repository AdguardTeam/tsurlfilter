/* eslint-disable max-len -- a rule text cannot be wrapped. */
import { ExampleCheck } from './doc-example-types';

/**
 * Exact documentation examples and the checks that currently fail for them because of library defects.
 * The rule texts come from the pinned documentation revision.
 */
export const DOCUMENTATION_DEFECTS: Readonly<Record<string, readonly ExampleCheck[]>> = {
    '#@#+js(no-floc)': [ExampleCheck.Validator],
    '$header=x-http-header': [ExampleCheck.Validator],
    '$header=x-http-header=some text': [ExampleCheck.Validator],
    '*##+js(no-floc)': [ExampleCheck.Validator],
    '*$permissions=oversized-images=()|unsized-media=()': [ExampleCheck.Validator],
    '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|pct':
        [ExampleCheck.Validator],
    '@@||example.com/*.js$1p,script,redirect-rule': [ExampleCheck.Validator],
    '@@||example.com^$extension="AdGuard Assistant"': [ExampleCheck.Validator],
    '@@||example.com^$extension="AdGuard \\"Assistant\\""': [ExampleCheck.Validator],
    "@@||example.com^$extension='AdGuard Assistant'|'AdGuard Popup Blocker'": [ExampleCheck.Validator],
    '@@||example.com^$extension=MyUserscript': [ExampleCheck.Validator],
    '@@||example.com^$extension=~"AdGuard Assistant"': [ExampleCheck.Validator],
    '@@||example.com^$extension=~"AdGuard Assistant"|~"AdGuard Popup Blocker"': [ExampleCheck.Validator],
    '@@||example.org^$xmlprune': [ExampleCheck.Validator],
    'example.com###target-1 > .target-2:matches-media((min-width: 800px))': [ExampleCheck.RoundTrip],
    'example.com###target-3 > .target-4:matches-media((min-width: 1920px) and (min-height: 930px)):style(color: red !important)':
        [ExampleCheck.RoundTrip],
    'example.com##+js(spoof-css, \'a[href="x.com"], .ads, .bottom\', clip-path, none)': [ExampleCheck.Validator],
    'example.com##+js(spoof-css, .ad, _debug, 1)': [ExampleCheck.Validator],
    'example.com##+js(spoof-css, .ad, clip-path, none)': [ExampleCheck.Validator],
    'example.com##+js(spoof-css, .ad, clip-path, none, display, block)': [ExampleCheck.Validator],
    'example.org#@#body { remove: true; }': [ExampleCheck.Type],
    'example.org#@#body{remove:true;}': [ExampleCheck.Type, ExampleCheck.RoundTrip],
    'example.org##body { remove: true; }': [ExampleCheck.Type],
    'github.com##pre:matches-media(print):style(white-space:pre-line !important;)': [ExampleCheck.RoundTrip],
    'there.to##+js(disable-newtab-links)': [ExampleCheck.Validator],
    '||ads.example.com^$document,reason="This site contains tracking scripts"': [ExampleCheck.Validator],
    '||analytics.example.com^$document,reason=tracker': [ExampleCheck.Validator],
    '||domain.com^$strict-third-party': [ExampleCheck.Validator],
    '||example.com##.advert': [ExampleCheck.Parse],
    '||example.com/path/to/tracker$urlskip=?url': [ExampleCheck.Validator],
    '||example.com/path/to/tracker$urlskip=?url ?to': [ExampleCheck.Validator],
    '||example.com^$addheader=response:x-some-header:some text': [ExampleCheck.Validator],
    '||example.com^$document,reason="Malicious site blocked by security filter"': [ExampleCheck.Validator],
    '||example.com^$document,reason="Tracker"': [ExampleCheck.Validator],
    '||example.com^$header=x-http-header=some text\\\\x2c and more': [ExampleCheck.Validator],
    '||example.com^$header=x-http-header=some text\\x2c and more': [ExampleCheck.Validator],
    '||example.com^$permissions=browsing-topics=()': [ExampleCheck.Validator],
    '||example.org/path$specifichide': [ExampleCheck.Validator],
    '||example.org^$specifichide': [ExampleCheck.Validator],
    '||example.org^$xmlprune=//*/@*': [ExampleCheck.Validator],
    '||example.org^$xmlprune=/bookstore/book[position() mod 2 = 1]': [ExampleCheck.Validator],
    '||example.org^$xmlprune=/bookstore/book[year = 2003]': [ExampleCheck.Validator],
    '||malware.example.com^$document,reason="Site blocked: \\"Known malware distributor\\""': [ExampleCheck.Validator],
    '||rdr.btrck.com/aff_c?$urlskip=?aff_sub3 +https': [ExampleCheck.Validator],
    '||shrinkearn.com/full?$urlskip=?url -base64': [ExampleCheck.Validator],
    '||tracking.example.com^$document,reason=disreputable': [ExampleCheck.Validator],
    '||youtube.com/embed/$frame,third-party,redirect=click2load.html': [ExampleCheck.Validator],
    'UBO:||example.org^$removeparam': [ExampleCheck.Validator],
};
