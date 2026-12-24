/* eslint-disable max-len -- a rule text cannot be wrapped. */
import { ExampleCheck } from './doc-example-types';

/**
 * Exact documentation examples and the checks that currently fail for them because of library defects.
 * The rule texts come from the pinned documentation revision.
 */
export const DOCUMENTATION_DEFECTS: Readonly<Record<string, readonly ExampleCheck[]>> = {
    '#@#+js(no-floc)': [ExampleCheck.Validator],
    '*##+js(no-floc)': [ExampleCheck.Validator],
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
    '||example.com##.advert': [ExampleCheck.Parse],
    '||example.org/path$specifichide': [ExampleCheck.Validator],
    '||example.org^$specifichide': [ExampleCheck.Validator],
};
