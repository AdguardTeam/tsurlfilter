/**
 * @file Syntax with a marker at a fixed place. Without its dialect, the marker is an error, except
 * for `#$#` and `#@$#` with a CSS body.
 */

import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

import { DialectSets } from './_sets';

const cases = [{
    id: 'dia-marker-001',
    input: 'example.com##+js(set-constant, a, 1, )',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['set-constant', 'a', '1', ''],
    },
    dialects: DialectSets.withoutUbo({
        error: { code: 'DialectNotAccepted', at: '+js(' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-002',
    input: 'example.com##^script:has-text(ads)',
    spec: ['HTML-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    dialects: DialectSets.withoutUbo({
        error: { code: 'DialectNotAccepted', at: '^' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-003',
    input: 'example.com##script:inject(abort-on-property-read.js, a)',
    spec: ['SCRG-11'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['abort-on-property-read.js', 'a'],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: DialectSets.withoutUbo({
        error: { code: 'DialectNotAccepted', at: 'script:inject(' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-004',
    input: 'example.com##+js(set-constant, a, 1):matches-path(/page)',
    spec: ['SCRG-06', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['set-constant', 'a', '1'],
    },
    dialects: DialectSets.withoutUbo({
        error: { code: 'DialectNotAccepted', at: '+js(' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-005',
    input: 'example.com#$#abort-on-property-read adsShown',
    spec: ['SCRG-12', 'SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['abort-on-property-read', 'adsShown'],
    },
    dialects: DialectSets.withoutAbp({
        error: { code: 'DialectNotAccepted', at: '#$#' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-006',
    input: 'example.com#%#window.adsShown = true;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: 'window.adsShown = true;',
    },
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '#%#' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-007',
    input: "example.com#%#//scriptlet('set-constant', 'adsShown', 'true')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['set-constant', 'adsShown', 'true'],
    },
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '#%#' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-008',
    input: 'example.com$$script[data-ads]',
    spec: ['HTML-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '$$' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-009',
    input: 'example.com#$?#.ad:contains(ads) { display: none !important; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '#$?#' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-010',
    input: '[$path=/a]example.com##.ad:contains(ads)',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '[$' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-marker-011',
    input: 'example.com#@$#abort-on-property-read adsShown',
    spec: ['SCRG-12', 'SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: true,
        domains: ['example.com'],
        args: ['abort-on-property-read', 'adsShown'],
    },
    dialects: DialectSets.withoutAbp({
        error: { code: 'DialectNotAccepted', at: '#@$#' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    // The brace belongs to an argument, so this is a valid snippet.
    id: 'dia-marker-012',
    input: 'example.com#$#hide-if-contains /[{]/ .ad',
    spec: ['SCRG-14', 'SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['hide-if-contains', '/[{]/', '.ad'],
    },
    dialects: DialectSets.withoutAbp({
        error: { code: 'DialectNotAccepted', at: '#$#' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    // Damaged CSS: the error is the same in every set of dialects.
    id: 'dia-marker-013',
    input: 'example.com#$#.ad { color: red',
    spec: ['COS-03', 'SCRG-17'],
    error: { code: 'UnexpectedEnd', at: ' color: red' },
    known: KnownIssue.V6Architecture,
}, {
    id: 'dia-marker-014',
    input: 'example.com#@$#trace {}',
    spec: ['COS-03', 'SCRG-17'],
    error: { code: 'EmptyBody', at: '{}' },
    known: KnownIssue.V6Architecture,
}, {
    id: 'dia-marker-015',
    input: 'example.com#$#@font-face { font-family: ads; }',
    spec: ['COS-03', 'SCRG-17'],
    error: { code: 'UnexpectedToken', at: '@font-face' },
    known: KnownIssue.V6Architecture,
}, {
    // Without a brace this is no CSS, so it needs Adblock Plus.
    id: 'dia-marker-016',
    input: 'example.com#@$#;',
    spec: ['SCRG-17'],
    error: { code: 'EmptyScriptletCall', at: ';' },
    known: KnownIssue.V6Architecture,
    dialects: DialectSets.withoutAbp({
        error: { code: 'DialectNotAccepted', at: '#@$#' },
        known: KnownIssue.V6Architecture,
    }),
}] satisfies readonly Case[];

export default defineCases('dialects/markers', cases);
