/* eslint-disable max-len -- a rule text cannot be wrapped. */
import { ExampleCheck } from './doc-example-types';

/**
 * Exact documentation examples and the checks that currently fail for them because of library defects.
 * The rule texts come from the pinned documentation revision.
 */
export const DOCUMENTATION_DEFECTS: Readonly<Record<string, readonly ExampleCheck[]>> = {
    '#@#+js(no-floc)': [ExampleCheck.Validator],
    '$app=/com\\..*\\.music/': [ExampleCheck.Validator],
    '$domain=example.org|example.com,permissions=storage-access=()|camera=()': [ExampleCheck.Validator],
    '*##+js(no-floc)': [ExampleCheck.Validator],
    '*$all,ipaddress=::,domain=~0.0.0.0|~127.0.0.1|~[::1]|~[::]|~local|~localhost': [ExampleCheck.Validator],
    '*$permissions=oversized-images=()|unsized-media=()': [ExampleCheck.Validator],
    'example.com###target-1 > .target-2:matches-media((min-width: 800px))': [ExampleCheck.RoundTrip],
    'example.com###target-3 > .target-4:matches-media((min-width: 1920px) and (min-height: 930px)):style(color: red !important)':
        [ExampleCheck.RoundTrip],
    'example.com##+js(spoof-css, \'a[href="x.com"], .ads, .bottom\', clip-path, none)': [ExampleCheck.Validator],
    'example.com##+js(spoof-css, .ad, _debug, 1)': [ExampleCheck.Validator],
    'example.com##+js(spoof-css, .ad, clip-path, none)': [ExampleCheck.Validator],
    'example.com##+js(spoof-css, .ad, clip-path, none, display, block)': [ExampleCheck.Validator],
    "example.com#$#abort-on-property-read Object.prototype.loadImage; hide-if-contains-visible-text 'Sponsored'; prevent-listener beforeunload ();":
        [ExampleCheck.RoundTrip],
    'example.com#$#race start 2; first 1; second 2; third 3; fourth 4; race stop;': [ExampleCheck.RoundTrip],
    'example.com#$#race start; snippet 1 2 3; other 4 5 6; another 7 8 9; race stop;': [ExampleCheck.RoundTrip],
    'example.org#@#body { remove: true; }': [ExampleCheck.Type],
    'example.org#@#body{remove:true;}': [ExampleCheck.Type, ExampleCheck.RoundTrip],
    'example.org##body { remove: true; }': [ExampleCheck.Type],
    'github.com##pre:matches-media(print):style(white-space:pre-line !important;)': [ExampleCheck.RoundTrip],
    'there.to##+js(disable-newtab-links)': [ExampleCheck.Validator],
    '||baddomain.com^$app=/^org\\.example\\.app\\$\\|^org\\.example\\.[ab].*/': [ExampleCheck.Validator],
    '||baddomain.com^$app=/org\\.example\\.[a-z0-9_]+/': [ExampleCheck.Validator],
    '||baddomain.com^$app=org.example.*': [ExampleCheck.Validator],
    '||example.com##.advert': [ExampleCheck.Parse],
    '||example.com^$app=org.example.app|org.example.*|/org\\.example\\.[a-z]+/': [ExampleCheck.Validator],
    '||example.org/path$specifichide': [ExampleCheck.Validator],
    '||example.org^$specifichide': [ExampleCheck.Validator],
};
