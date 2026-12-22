/* eslint-disable max-len */
import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-scriptlet-call-001',
    input: "example.com#%#//scriptlet('foo')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['foo'],
    },
}, {
    id: 'cos-scriptlet-call-002',
    input: "[$app=com.test]example.com#%#//scriptlet('bar')",
    spec: ['SCRG-01', 'COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['bar'],
    },
}, {
    id: 'cos-scriptlet-call-003',
    input: "example.com#%#//scriptlet('scriptlet0', 'arg0')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['scriptlet0', 'arg0'],
    },
}, {
    id: 'cos-scriptlet-call-004',
    input: "example.com#@%#//scriptlet('foo')",
    spec: ['SCRG-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com'],
        args: ['foo'],
    },
}, {
    id: 'cos-scriptlet-call-005',
    input: 'example.com#%#//scriptlet()',
    spec: ['SCRG-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: [],
    },
}, {
    id: 'cos-scriptlet-call-006',
    input: 'example.com#%#//scriptlet( )',
    spec: ['SCRG-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com#%#//scriptlet()',
}, {
    id: 'cos-scriptlet-call-007',
    input: 'example.com#%#//scriptlet("foo", "bar")',
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['foo', 'bar'],
    },
}, {
    id: 'cos-scriptlet-call-008',
    input: "example.com#%#//scriptlet('a\\'b')",
    spec: ['SCRG-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ["a'b"],
    },
}, {
    id: 'cos-scriptlet-call-009',
    input: "example.com#%#//scriptlet('scriptlet0', 'arg0', 'arg1')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['scriptlet0', 'arg0', 'arg1'],
    },
}, {
    id: 'cos-scriptlet-call-010',
    input: "#%#//scriptlet('foo')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
        args: ['foo'],
    },
}, {
    id: 'cos-scriptlet-call-011',
    input: "example.com,example.org#%#//scriptlet('foo')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', 'example.org'],
        args: ['foo'],
    },
}, {
    id: 'cos-scriptlet-call-012',
    input: "example.com#%# //scriptlet('foo')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['foo'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: "example.com#%#//scriptlet('foo')",
}, {
    id: 'cos-js-call-001',
    input: 'example.com##+js(foo)',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['foo'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-002',
    input: 'example.com##script:inject(foo)',
    spec: ['SCRG-11'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['foo'],
    },
    roundTrip: 'normalized',
    roundTripOutput: 'example.com##+js(foo)',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: 'script:inject' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: 'script:inject' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: 'script:inject' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-003',
    input: '[$domain=example.com]example.org##+js(foo)',
    spec: ['SCRG-06', 'COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.org'],
        args: ['foo'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-004',
    input: 'example.com##+js(foo, bar)',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['foo', 'bar'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-005',
    input: 'example.com#@#+js(foo)',
    spec: ['SCRG-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: true,
        domains: ['example.com'],
        args: ['foo'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-006',
    input: 'example.com##+js()',
    spec: ['SCRG-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: [],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-007',
    input: 'example.com##+js( )',
    spec: ['SCRG-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js()',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-008',
    input: 'example.com##+js(a,,c)',
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['a', '', 'c'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(a, , c)',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-009',
    input: 'example.com##+js(a,)',
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['a', ''],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(a, )',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-010',
    input: 'example.com##+js(scriptlet0, arg00\\,arg01, arg1)',
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['scriptlet0', 'arg00\\,arg01', 'arg1'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-011',
    input: "example.com##+js('scriptlet0', 'arg0')",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['scriptlet0', 'arg0'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-012',
    input: 'example.com## +js(foo)',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['foo'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(foo)',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-013',
    input: "example.com##+js(foo, 'bar, 'baz)",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['foo', "'bar", "'baz"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-014',
    input: 'example.com##+js(foo, `bar`)',
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['foo', 'bar'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-015',
    input: 'example.com##+js (foo)',
    spec: ['SCRG-10'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-js-call-016',
    input: "a.com##+js(acs, Math, '\\x)",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['a.com'],
        args: ['acs', 'Math', "'\\x"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-017',
    input: "lnk2.cc##+js(aeld, , '\\')",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['lnk2.cc'],
        args: ['aeld', '', "'\\'"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-018',
    input: "ashemaletube.*##+js(rpnt, script, /vastURL:.*?'\\,/, vastURL: ''\\,)",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['ashemaletube.*'],
        args: ['rpnt', 'script', "/vastURL:.*?'\\,/", "vastURL: ''\\,"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-js-call-019',
    input: "tribunnews.com##+js(acs, Math, ='\\x)",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['tribunnews.com'],
        args: ['acs', 'Math', "='\\x"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-001',
    input: 'example.com#$#snippet0',
    spec: ['SCRG-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['snippet0'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-002',
    input: 'example.com#$#snippet0 arg0',
    spec: ['SCRG-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['snippet0', 'arg0'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-003',
    input: 'example.com#@$#snippet0 arg0',
    spec: ['SCRG-15'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: true,
        domains: ['example.com'],
        args: ['snippet0', 'arg0'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#@$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#@$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#@$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-004',
    input: 'example.com#$#snippet0 arg0; snippet1',
    spec: ['SCRG-13'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['snippet0', 'arg0', 'snippet1'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-005',
    input: 'example.com#$#snippet0 arg0 arg1 arg2',
    spec: ['SCRG-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['snippet0', 'arg0', 'arg1', 'arg2'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-006',
    input: '#$#snippet0 arg0',
    spec: ['SCRG-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['snippet0', 'arg0'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-007',
    input: 'example.com#$#log {}',
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['log', '{}'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-008',
    input: 'example.com#$#x /a{1,2}/; y z',
    spec: ['SCRG-13'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['x', '/a{1,2}/', 'y', 'z'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-009',
    input: 'example.com#$#x /[a-z]{5,11}$/',
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['x', '/[a-z]{5,11}$/'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-010',
    input: 'example.com#$#abort-on-property-read a; json-prune {b} c',
    spec: ['SCRG-13'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
        args: ['abort-on-property-read', 'a', 'json-prune', '{b}', 'c'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-011',
    input: "a.com#$#x /[^\\\\/]+/ '#'",
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['a.com'],
        args: ['x', '/[^\\\\/]+/', '#'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-012',
    input: 'a.com#$#x /a\\\\/b/ next',
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['a.com'],
        args: ['x', '/a\\\\/b/', 'next'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-013',
    input: "pdftoshokan.com#$#replace-outbound-value atob /^https?:\\/\\/[^\\\\/]+\\/v1\\/link\\.php\\?.*idzone=.*$/ '#'",
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['pdftoshokan.com'],
        args: ['replace-outbound-value', 'atob', '/^https?:\\/\\/[^\\\\/]+\\/v1\\/link\\.php\\?.*idzone=.*$/', '#'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-014',
    input: 'open.spotify.com#$#replace-argument RegExp.prototype.test 0 /^data:audio\\\\/mpeg.*/ https://',
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['open.spotify.com'],
        args: ['replace-argument', 'RegExp.prototype.test', '0', '/^data:audio\\\\/mpeg.*/', 'https://'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-015',
    input: 'a.com#$#x /\\\\/ next',
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['a.com'],
        args: ['x', '/\\\\/ next'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-snippet-016',
    input: 'a.com#$#x \\\\ next',
    spec: ['SCRG-14'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['a.com'],
        args: ['x', '\\\\', 'next'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}] satisfies Case[];

export default defineCases('cosmetic/scriptlets', cases);
