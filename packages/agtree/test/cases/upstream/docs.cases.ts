/* eslint-disable max-len */
import { KnownIssue } from '../../known-issues';
import {
    type Case,
    ConversionTarget,
    defineCases,
    ValidationKind,
    ValidationPlatform,
    ValidationVerdict,
} from '../_schema';

/**
 * Generated reviewed edge cases. Run scripts/build-syntax-matrix.ts to update.
 */
const cases: Case[] = [
    {
        id: 'doc-network-001',
        input: '/affiliates/banner$image',
        spec: ['NET-05', 'MODG-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/affiliates/banner',
            modifiers: ['image'],
        },
    },
    {
        id: 'doc-network-002',
        input: '/cdn-cgi/trace$xhr',
        spec: ['NET-05', 'MODG-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/cdn-cgi/trace',
            modifiers: ['xhr'],
        },
    },
    {
        id: 'doc-network-003',
        input: '/\\/static\\/[0-9a-z]+\\/[0-9a-z]+\\.js$/$script',
        spec: ['NET-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/\\/static\\/[0-9a-z]+\\/[0-9a-z]+\\.js$/',
            modifiers: ['script'],
        },
    },
    {
        id: 'doc-network-004',
        input: '/^https://[a-z]{40,}\\.pages\\.dev\\//$doc',
        spec: ['NET-05', 'ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/^https://[a-z]{40,}\\.pages\\.dev\\//',
            modifiers: ['doc'],
        },
    },
    {
        id: 'doc-network-005',
        input: '/^.+$/$~third-party,domain=example.org',
        spec: ['NET-05', 'MODG-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/^.+$/',
            modifiers: ['~third-party', 'domain=example.org'],
        },
    },
    {
        id: 'doc-network-006',
        input: '||example.com^$script,replace=/\\[/[/,domain=example.org|example.net',
        spec: ['MODG-01', 'MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
            modifiers: ['script', 'replace=/\\[/[/', 'domain=example.org|example.net'],
        },
    },
    {
        id: 'doc-network-007',
        input: '$removeparam=/^(a|b),c,d$/',
        spec: ['NET-09', 'MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '',
            modifiers: ['removeparam=/^(a|b),c,d$/'],
        },
    },
    {
        id: 'doc-network-008',
        input: '$removeparam=/x$script/',
        spec: ['NET-09', 'MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '',
            modifiers: ['removeparam=/x$script/'],
        },
    },
    {
        id: 'doc-network-009',
        input: '@@/stream/*.m3u8$stealth=referrer,domain=/x\\d+\\.site$/',
        spec: ['NET-06', 'MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/stream/*.m3u8',
            modifiers: ['stealth=referrer', 'domain=/x\\d+\\.site$/'],
            exception: true,
        },
    },
    {
        id: 'doc-network-011',
        input: '||example.org^$removeparam=/^a$$/',
        spec: ['NET-12', 'MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.org^',
            modifiers: ['removeparam=/^a$$/'],
        },
    },
    {
        id: 'doc-network-012',
        input: '||example.com/$WS/ws-logo.gif',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/$WS/ws-logo.gif',
        },
    },
    {
        id: 'doc-network-013',
        input: '||example.com/some$/ttt',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/some$/ttt',
        },
    },
    {
        id: 'doc-network-014',
        input: '/.jpg$/',
        spec: ['NET-05', 'NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/.jpg$/',
        },
    },
    {
        id: 'doc-network-015',
        input: '||example.com/path$file.js',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/path$file.js',
        },
    },
    {
        id: 'doc-network-016',
        input: 'example.com$replace=/$replace=/page$/',
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: 'example.com',
            modifiers: ['replace=/$replace=/page$/'],
        },
    },
    {
        id: 'doc-network-017',
        input: '/example\\.com/$unknown',
        spec: ['NET-05', 'MODG-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '/example\\.com/',
            modifiers: ['unknown'],
        },
    },
    {
        id: 'doc-network-018',
        input: 'example.com|$unknown',
        spec: ['NET-02', 'MODG-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: 'example.com|',
            modifiers: ['unknown'],
        },
    },
    {
        id: 'doc-network-020',
        input: '$script, third-party',
        spec: ['NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-021',
        input: '$script ,third-party',
        spec: ['NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-022',
        input: '$ script',
        spec: ['NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-023',
        input: '$redirect= noopjs',
        spec: ['NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-024',
        input: '||example.com^ $script',
        spec: ['NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-025',
        input: '||ex ample.com^',
        spec: ['NET-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||ex ample.com^',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Warning,
                message: 'whitespace',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Warning,
                message: 'whitespace',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Warning,
                message: 'whitespace',
            },
        ],
    },
    {
        id: 'doc-network-026',
        input: '||example.com​^',
        spec: ['NET-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com​^',
        },
    },
    {
        id: 'doc-network-027',
        input: '$domain=a.com|b.com,,script',
        spec: ['MODG-08'],
        error: {
            code: 'AdblockSyntaxError',
            at: ',',
            occurrence: 2,
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-028',
        input: '$script,,image',
        spec: ['MODG-08'],
        error: {
            code: 'AdblockSyntaxError',
            at: ',',
            occurrence: 2,
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-029',
        input: '$,script',
        spec: ['MODG-08'],
        error: {
            code: 'AdblockSyntaxError',
            at: ',',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-031',
        input: '@@||example.com^$',
        spec: ['MODG-08'],
        error: {
            code: 'AdblockSyntaxError',
            at: '$',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-032',
        input: '||example.com^$script,',
        spec: ['MODG-08'],
        error: {
            code: 'AdblockSyntaxError',
            at: ',',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-033',
        input: '||example.com/a\\\\$script',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/a\\\\$script',
        },
    },
    {
        id: 'doc-network-034',
        input: '||example.com/a\\$script',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/a\\$script',
        },
    },
    {
        id: 'doc-network-035',
        input: '||example.com/a\\\\\\$script',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/a\\\\\\$script',
        },
    },
    {
        id: 'doc-network-037',
        input: 'localhost',
        spec: ['NET-07', 'NET-08'],
        facts: {
            kind: 'Network',
            type: 'HostRule',
            syntax: 'Common',
        },
        options: {
            hostRules: true,
        },
        roundTrip: 'normalized',
        roundTripOutput: '0.0.0.0 localhost',
    },
    {
        id: 'doc-network-038',
        input: 'fe80::1%lo0 localhost',
        spec: ['NET-08'],
        facts: {
            kind: 'Network',
            type: 'HostRule',
            syntax: 'Common',
        },
        options: {
            hostRules: true,
        },
    },
    {
        id: 'doc-network-039',
        input: '_200x250.png',
        spec: ['NET-07', 'NET-08'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '_200x250.png',
        },
        options: {
            hostRules: true,
        },
    },
    {
        id: 'doc-network-040',
        input: '   $unknown',
        spec: ['NET-09', 'LIST-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '',
            modifiers: ['unknown'],
        },
        roundTrip: 'whitespace',
        roundTripOutput: '$unknown',
    },
    {
        id: 'doc-network-041',
        input: '@@',
        spec: ['NET-06'],
        error: {
            code: 'AdblockSyntaxError',
            at: '@@',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-042',
        input: '||example.com/*/$doc,to=click.example.com|track.example.com,urlskip=/\\.example\\.com\\/[23][a-z]{0,2}\\/([^\\/?#]+)/ -uricomponent +https',
        spec: ['DIA-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com/*/',
            modifiers: [
                'doc',
                'to=click.example.com|track.example.com',
                'urlskip=/\\.example\\.com\\/[23][a-z]{0,2}\\/([^\\/?#]+)/ -uricomponent +https',
            ],
        },
    },
    {
        id: 'doc-network-043',
        input: '0.0.0.0 example.com#comment',
        spec: ['NET-08'],
        facts: {
            kind: 'Network',
            type: 'HostRule',
            syntax: 'Common',
        },
        options: {
            hostRules: true,
        },
        roundTrip: 'whitespace',
        roundTripOutput: '0.0.0.0 example.com # comment',
    },
    {
        id: 'doc-cosmetic-002',
        input: '#$#body { color: red;',
        spec: ['SCRG-17'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'body',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-003',
        input: "#$#@import 'https://example.com/x.css'; {}",
        spec: ['COS-03', 'SCRG-17'],
        error: {
            code: 'AdblockSyntaxError',
            at: '@import',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-004',
        input: '#$#@font-face { … }',
        spec: ['COS-03', 'SCRG-17'],
        error: {
            code: 'AdblockSyntaxError',
            at: '@font-face',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-005',
        input: '#$#@supports (x) { .ad { … } }',
        spec: ['COS-03', 'SCRG-17'],
        error: {
            code: 'AdblockSyntaxError',
            at: '@supports',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-006',
        input: 'example.com#$#;',
        spec: ['SCRG-17'],
        error: {
            code: 'AdblockSyntaxError',
            at: ';',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-007',
        input: '#$#abort-on-property-read 1',
        spec: ['SCRG-12', 'SCRG-17'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: [],
            args: ['abort-on-property-read', '1'],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-008',
        input: 'example.org#$#ul:has(li)',
        spec: ['SCRG-12'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.org'],
            args: ['ul:has(li)'],
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Error,
            },
        ],
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-009',
        input: '#@$#abort-on-property-read a',
        spec: ['SCRG-15'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: [],
            args: ['abort-on-property-read', 'a'],
            exception: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#@$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#@$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#@$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-010',
        input: 'example.org##+js(aopr, a):matches-path(/page)',
        spec: ['SCRG-06', 'UACT-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['example.org'],
            args: ['aopr', 'a'],
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Warning,
            },
        ],
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ["[$path=/page]example.org#%#//scriptlet('ubo-aopr', 'a')"],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-012',
        input: '#@# .ad',
        spec: ['COS-01', 'COS-13'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: [],
            exception: true,
        },
        roundTrip: 'whitespace',
        roundTripOutput: '#@#.ad',
    },
    {
        id: 'doc-cosmetic-013',
        input: 'example.org ##.ad',
        spec: ['COS-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-014',
        input: 'example.com, example.org##.ad',
        spec: ['COS-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-016',
        input: '~ example.com##.ad',
        spec: ['COS-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: '~ ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-017',
        input: '#%#//scriptlet()',
        spec: ['JS-02'],
        error: {
            code: 'AdblockSyntaxError',
            at: '()',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-018',
        input: '#%#//scriptletX',
        spec: ['JS-02'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'scriptletX',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-019',
        input: '#%#//scriptlet',
        spec: ['JS-02'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'scriptlet',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-020',
        input: "#%#//scriptlet('a', \"b\", 'c')",
        spec: ['SCRG-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: [],
            args: ['a', 'b', 'c'],
        },
        known: KnownIssue.LibraryDefect,
    },
    {
        id: 'doc-cosmetic-021',
        input: '#@%#//scriptlet()',
        spec: ['SCRG-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: [],
            args: [],
            exception: true,
        },
    },
    {
        id: 'doc-cosmetic-022',
        input: '##+js',
        spec: ['SCRG-10'],
        error: {
            code: 'AdblockSyntaxError',
            at: '+js',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-023',
        input: '##+js (a)',
        spec: ['SCRG-10'],
        error: {
            code: 'AdblockSyntaxError',
            at: '+js',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-024',
        input: 'example.com##.ad:remove(1)',
        spec: ['UACT-02', 'SCRG-10'],
        error: {
            code: 'AdblockSyntaxError',
            at: ':remove',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-025',
        input: '/a##b/##.ad',
        spec: ['COS-09'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['/a##b/'],
        },
    },
    {
        id: 'doc-cosmetic-026',
        input: '||example.com/path##anchor',
        spec: ['NET-11'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['||example.com/path'],
        },
    },
    {
        id: 'doc-cosmetic-027',
        input: '#@#^responseheader()',
        spec: ['HTML-07'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: [],
            exception: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-028',
        input: 'example.com##^responseheader()',
        spec: ['HTML-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: ')',
        },
        known: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-029',
        input: '##+js(x, b\\)',
        spec: ['SCRG-08'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: [],
            args: ['x', 'b\\'],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-030',
        input: '##+js(set-constant, a, it\\,s)',
        spec: ['SCRG-08'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: [],
            args: ['set-constant', 'a', 'it,s'],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-031',
        input: "##+js(a, 'a\\\\'b')",
        spec: ['SCRG-08'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: [],
            args: ['a', "'a\\\\'b'"],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-035',
        input: "#%#//scriptlet('set-constant', 'a', '')",
        spec: ['SCRG-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: [],
            args: ['set-constant', 'a', ''],
        },
        loc: {
            'args[2]': ["''", 1],
        },
    },
    {
        id: 'doc-cosmetic-036',
        input: 'example.com>>##+js(a)',
        spec: ['COS-11', 'SCRG-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['example.com>>'],
            args: ['a'],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-037',
        input: 'example.com/path##.x',
        spec: ['COS-11'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['example.com/path'],
        },
    },
    {
        id: 'doc-cosmetic-038',
        input: '##:matches-path(/x) .ad',
        spec: ['UACT-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
            domains: [],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-path',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-path',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-path',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-039',
        input: '##.ad:matches-media((min-width: 800px))',
        spec: ['UACT-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
            domains: [],
        },
        roundTripKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-042',
        input: '$$div[tag-content="""ad"""]',
        spec: ['HTML-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
            domains: [],
        },
    },
    {
        id: 'doc-cosmetic-043',
        input: '$$script[max-length="-1"]',
        spec: ['HTML-02'],
        error: {
            code: 'AdblockSyntaxError',
            at: '-1',
        },
        options: {
            bodies: {
                html: true,
            },
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-044',
        input: '$$script[max-length="x"]',
        spec: ['HTML-02'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'x',
        },
        options: {
            bodies: {
                html: true,
            },
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-045',
        input: '$$div:contains()',
        spec: ['HTML-03'],
        error: {
            code: 'AdblockSyntaxError',
            at: ':contains()',
        },
        options: {
            bodies: {
                html: true,
            },
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-046',
        input: 'example.org,/\\w{2\\,}\\.com/##.ad',
        spec: ['COS-09'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['example.org', '/\\w{2\\,}\\.com/'],
        },
    },
    {
        id: 'doc-cosmetic-047',
        input: '*##.ad',
        spec: ['COS-10'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['*'],
        },
    },
    {
        id: 'doc-cosmetic-048',
        input: 'example.org.##.ad',
        spec: ['COS-07'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['example.org.'],
        },
    },
    {
        id: 'doc-cosmetic-049',
        input: 'com##.ad',
        spec: ['COS-07'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['com'],
        },
    },
    {
        id: 'doc-cosmetic-050',
        input: '[$path]example.com##.ad',
        spec: ['COS-12'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: ['example.com'],
        },
    },
    {
        id: 'doc-cosmetic-051',
        input: '[$app=\\]app]example.com##.ad',
        spec: ['COS-12'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: ['example.com'],
        },
    },
    {
        id: 'doc-cosmetic-052',
        input: '[$domain=example.com, app=a]##.ad',
        spec: ['COS-12', 'NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' app',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-cosmetic-053',
        input: '#$#race start; snippet 1 2 3; race stop;',
        spec: ['SCRG-13'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: [],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-054',
        input: 'example.com#$#log a\\ b',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', 'a b'],
        },
        loc: {
            'args[1]': ['a\\ b', 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-055',
        input: 'example.com#$#log \\u0041',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', 'A'],
        },
        loc: {
            'args[1]': ['\\u0041', 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-056',
        input: 'example.com#$#log a\\rb',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', 'a\rb'],
        },
        loc: {
            'args[1]': ['a\\rb', 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-057',
        input: 'example.com#$#log a\\nb',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', 'a\nb'],
        },
        loc: {
            'args[1]': ['a\\nb', 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-058',
        input: 'example.com#$#log a\\tb',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', 'a\tb'],
        },
        loc: {
            'args[1]': ['a\\tb', 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-059',
        input: 'example.com#$#log a\\\\b',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', 'a\\b'],
        },
        loc: {
            'args[1]': ['a\\\\b', 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-060',
        input: "example.com#$#log it\\'s",
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', "it's"],
        },
        loc: {
            'args[1]': ["it\\'s", 1],
        },
        factsKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-062',
        input: "example.com#$#log ''",
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['log', ''],
        },
        loc: {
            'args[1]': ["''", 1],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-cosmetic-063',
        input: 'example.org$$div::before',
        spec: ['HTML-04'],
        error: {
            code: 'AdblockSyntaxError',
            at: '::',
        },
        known: KnownIssue.V6Architecture,
        options: {
            bodies: {
                html: true,
            },
        },
    },
    {
        id: 'doc-cosmetic-064',
        input: 'example.com#$?##ad { remove: true !important; }',
        spec: ['COS-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
            domains: ['example.com'],
        },
        roundTrip: 'normalized',
        roundTripOutput: 'example.com#$?##ad { remove: true; }',
    },
    {
        id: 'doc-cosmetic-065',
        input: 'example.com#$?#.ad { /* note */ remove: true; padding: 0; }',
        spec: ['COS-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
            domains: ['example.com'],
        },
        roundTrip: 'normalized',
        roundTripOutput: 'example.com#$?#.ad { remove: true; padding: 0; }',
    },
    {
        id: 'doc-cosmetic-066',
        input: 'example.com#$#hide-if-contains /[/{]/ .ad',
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
            args: ['hide-if-contains', '/[/{]/', '.ad'],
        },
        factsKnown: KnownIssue.LibraryDefect,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-comment-001',
        input: '! aglint-disable some-rule',
        spec: ['CMT-05'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-002',
        input: '! Diff-Path: …',
        spec: ['CMT-03'],
        facts: {
            kind: 'Comment',
            type: 'MetadataCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-003',
        input: '! Diff-Expires: …',
        spec: ['CMT-03'],
        facts: {
            kind: 'Comment',
            type: 'MetadataCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-005',
        input: '[uBlock Origin]',
        spec: ['CMT-04'],
        facts: {
            kind: 'Comment',
            type: 'AgentCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-006',
        input: '!#17ce.com',
        spec: ['PRE-07'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-009',
        input: '!#ifabc',
        spec: ['PRE-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'abc',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-010',
        input: '!#ifx',
        spec: ['PRE-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'x',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-011',
        input: '!#endifabc',
        spec: ['PRE-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'abc',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-012',
        input: '!#if(x)',
        spec: ['PRE-03'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '!#if (x)',
    },
    {
        id: 'doc-comment-013',
        input: '  !#if x',
        spec: ['PRE-03', 'LIST-01'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '!#if x',
    },
    {
        id: 'doc-comment-014',
        input: '!#if 1',
        spec: ['PRE-03'],
        error: {
            code: 'AdblockSyntaxError',
            at: '1',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-015',
        input: '!#safari_cb_affinity general',
        spec: ['PRE-06'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'general',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-017',
        input: '#',
        spec: ['CMT-02'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-018',
        input: '# text',
        spec: ['CMT-02'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-019',
        input: '##',
        spec: ['CMT-02'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-020',
        input: '####…',
        spec: ['CMT-02'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-021',
        input: '#comment',
        spec: ['CMT-02'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-022',
        input: 'abc',
        spec: ['NET-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: 'abc',
        },
    },
    {
        id: 'doc-comment-023',
        input: '!#include',
        spec: ['PRE-01'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'include',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-024',
        input: '!#if',
        spec: ['PRE-03'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'if',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-025',
        input: '!#if false',
        spec: ['PRE-05'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-026',
        input: '!#if cap_html_filtering',
        spec: ['PRE-05'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-comment-027',
        input: '!#endif//x',
        spec: ['PRE-03'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '!#endif //x',
    },
    {
        id: 'doc-comment-028',
        input: "!+ PLATFORM('a)",
        spec: ['HINT-02'],
        facts: {
            kind: 'Comment',
            type: 'HintCommentRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-list-001',
        input: '﻿||example.com^',
        spec: ['LIST-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-list-002',
        input: ' ||example.com^ ',
        spec: ['LIST-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-list-004',
        input: '\f||example.com^\f',
        spec: ['LIST-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-list-005',
        input: '\u000b||example.com^\u000b',
        spec: ['LIST-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-validation-001',
        input: "@@||example.com^$extension='Example Script'|'Example Script (Beta)'",
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-003',
        input: '@@||example.com^$extension=MyUserscript',
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-004',
        input: '@@||example.com^$extension=~"A"',
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-005',
        input: '@@||example.com^$extension',
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-006',
        input: '@@||example.com^$extension="A\\"B\\,C\\|D"',
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-007',
        input: '@@||example.com^$extension=~A|B',
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-008',
        input: "@@||example.com^$extension='A''B'",
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-009',
        input: '.mpd$xmlprune=//*[name()="Period"]',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-010',
        input: '@@||example.org^$xmlprune',
        spec: ['RES-02', 'RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-011',
        input: '||example.org^$xmlprune',
        spec: ['RES-02', 'RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-012',
        input: '||example.com^$hls',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-013',
        input: '||example.com^$jsonprune',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-014',
        input: '@@||example.com^$hls',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-015',
        input: '@@||example.com^$jsonprune',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-016',
        input: '$permissions=storage-access=()|camera=()',
        spec: ['MODG-05', 'RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-017',
        input: '$permissions=camera=()\\, geolocation=()',
        spec: ['MODG-03', 'RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-018',
        input: '$permissions=camera=self',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-019',
        input: '||example.com^$document,reason="Tracker"',
        spec: ['MODG-06', 'RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-020',
        input: '||baddomain.com^$app=org.example.*',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsLinux,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-021',
        input: '||baddomain.com^$app=com.*.music',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsLinux,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-023',
        input: '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|b64|/[?&]ref=[^&]*//',
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-025',
        input: '||example.com^$popunder',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-026',
        input: '@@||example.com^$popunder,domain=example.org',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-027',
        input: '$method=post|~get',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-028',
        input: '$method=GET',
        spec: ['MODG-09'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-029',
        input: '||example.com^$~1p',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-030',
        input: '||example.com^$~first-party',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-031',
        input: '$denyallow=~x.com',
        spec: ['RES-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-032',
        input: '$denyallow=x.*',
        spec: ['RES-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-033',
        input: '$denyallow=/\\.(com|org)/',
        spec: ['RES-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-034',
        input: '||example.com^$1p',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-035',
        input: '||example.com^$from=example.org',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
        ],
    },
    {
        id: 'doc-validation-036',
        input: '||example.com^$client=example',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
        ],
    },
    {
        id: 'doc-validation-037',
        input: '||example.com^$dnsrewrite=example',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
        ],
    },
    {
        id: 'doc-validation-038',
        input: '||example.com^$dnstype=example',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
        ],
    },
    {
        id: 'doc-validation-039',
        input: '||example.com^$ctag=example',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'does not support',
            },
        ],
    },
    {
        id: 'doc-validation-040',
        input: '||example.com^$redirect=noopjs:100',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-041',
        input: '||example.com^$redirect=%noopjs',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-042',
        input: '||example.com^$redirect=none',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-043',
        input: '*$script,redirect-rule=noopjs',
        spec: ['MODG-07', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-044',
        input: '@@||example.com/ads.js$xhr,redirect-rule',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-046',
        input: '||pixiv.net/jump.php?$urlskip=&1',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-047',
        input: '||rdr.btrck.com/aff_c?$urlskip=?aff_sub3 +https',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-048',
        input: '@@||example.com^$urlskip',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-049',
        input: '*$all,ipaddress=::,domain=~[::1]|~[::]',
        spec: ['NET-16', 'RES-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-050',
        input: '||example.net/d/*/*?$removeparam',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-051',
        input: '||example.com^$uritransform=/^\\/impf\\/+//',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-052',
        input: '||example.com^$top=example.org',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-053',
        input: '||example.com^$requestheader=Cookie:*example*',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-054',
        input: '||example.com^$reason=malicious',
        spec: ['ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-055',
        input: '*$permissions=compute-pressure=()',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-056',
        input: '||example.com^$rewrite=abp-resource:blank-mp4',
        spec: ['DIA-03', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-057',
        input: '||example.com^$csp=script-src',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-098',
        input: '||example.com^$csp=upgrade-insecure-requests',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-099',
        input: '||example.com^$app=Example App (x64).exe',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-100',
        input: '||example.com^$method=POST',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-101',
        input: '||example.com^$third-party,domain=~[::1]',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-059',
        input: '||example.com^$replace=/a/b/gs',
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboExtChrome,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-060',
        input: "||example.com^$replace='/^/x/i'",
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboExtChrome,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-061',
        input: '||example.com^$replace=/a/b/g',
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-062',
        input: '@@*$script,header',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-064',
        input: '||example.com^$webbundle',
        spec: ['MOD-abp-webbundle'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-067',
        input: '||example.com^$header=x-http-header=some text\\x2c and more',
        spec: ['DIA-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
    {
        id: 'doc-validation-068',
        input: '$cookie=/a,b/',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
                message: 'escape',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
                message: 'escape',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
                message: 'escape',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Warning,
                message: 'escape',
            },
        ],
    },
    {
        id: 'doc-validation-069',
        input: '$removeparam=/a,b/',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
                message: 'escape',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
                message: 'escape',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
                message: 'escape',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Warning,
                message: 'escape',
            },
        ],
    },
    {
        id: 'doc-validation-071',
        input: '||1.2.3.4^$network',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-072',
        input: '||example.com^$network',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-073',
        input: 'example.com$network',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-074',
        input: '1.2.3.4$network,third-party',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-075',
        input: '1.2.3.4$network',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-076',
        input: '|1.2.3.4:80^$network',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-077',
        input: '[2001:db8::1]:443^$network',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-078',
        input: '/1\\.2\\.3\\.[0-9]/$network',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-079',
        input: '@@1.2.3.4$network',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-080',
        input: '1.2.3.4$network,important',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-081',
        input: '1.2.3.4$network,app=example',
        spec: ['RES-02', 'NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-082',
        input: '$Third-Party',
        spec: ['MODG-09'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Warning,
                message: 'lower case',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Warning,
                message: 'lower case',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Warning,
                message: 'lower case',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                message: 'case-sensitive',
            },
        ],
    },
    {
        id: 'doc-validation-083',
        input: '||example.com/ad$script.js',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Warning,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Warning,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Warning,
            },
        ],
    },
    {
        id: 'doc-validation-085',
        input: '$$div:contains(ad) > p',
        spec: ['HTML-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
            domains: [],
        },
    },
    {
        id: 'doc-validation-086',
        input: '||example.com^$domain=a.com,domain=b.com',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-087',
        input: '||example.com^$from=a.com,from=b.com',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-070',
        input: '$csp=frame-src a, b',
        spec: ['RES-03'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
            occurrence: 2,
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-validation-088',
        input: '||example.com^$csp=report-uri /csp,report-to /csp',
        spec: ['RES-03'],
        error: {
            code: 'UnexpectedText',
            at: '/csp',
            occurrence: 2,
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-validation-096',
        input: '$csp=frame-src a,b',
        spec: ['RES-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-097',
        input: '||example.com^$csp=report-uri /csp,report-to',
        spec: ['RES-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-089',
        input: '||example.com^$removeparam=/x/g',
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-090',
        input: '/example\\.com/$denyallow=example.com',
        spec: ['RES-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-091',
        input: '@@||example.org^$genericblock,generichide',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-validation-092',
        input: "||example.com^$csp=frame-src 'none',script",
        spec: ['RES-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-validation-093',
        input: '||example.com^$~domain=example.org',
        spec: ['MODG-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
                message: 'Non-negatable',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Error,
                message: 'Non-negatable',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Error,
                message: 'Non-negatable',
            },
        ],
    },
    {
        id: 'doc-validation-094',
        input: '||example.com^$_x',
        spec: ['MODG-10'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
                message: 'Invalid noop modifier',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Error,
                message: 'Invalid noop modifier',
            },
        ],
    },
    {
        id: 'doc-validation-095',
        input: '||example.com^$___,image',
        spec: ['MODG-10'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-conversion-001',
        input: 'example.com##.ad:matches-media((min-width: 800px))',
        spec: ['UACT-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com#$#@media (min-width: 800px) { .ad { display: none !important; } }'],
            isConverted: true,
        },
        roundTripKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-003',
        input: 'example.com##.ad:not(:matches-media((min-width: 800px)))',
        spec: ['UACT-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com#$#@media not (min-width: 800px) { .ad { display: none !important; } }'],
            isConverted: true,
        },
        roundTripKnown: KnownIssue.V6Architecture,
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':matches-media',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-004',
        input: 'example.com##+js(unknownname)',
        spec: ['SCRG-06', 'ALIAS-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-005',
        input: 'example.com#$#unknown-snippet a',
        spec: ['SCRG-12', 'ALIAS-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '#$#',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-006',
        input: '||example.com^$script,redirect=noop-vast2.xml',
        spec: ['REDIRECT-ubo-noop-vast2.xml', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$script,redirect=noopvast-2.0'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-007',
        input: '||example.com^$script,redirect=noop-vast3.xml',
        spec: ['REDIRECT-ubo-noop-vast3.xml', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$script,redirect=noopvast-3.0'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-008',
        input: '||example.com^$script,redirect=noop-vast4.xml',
        spec: ['REDIRECT-ubo-noop-vast4.xml', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$script,redirect=noopvast-4.0'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-009',
        input: '||example.com^$script,redirect=noop-vmap1.xml',
        spec: ['REDIRECT-ubo-noop-vmap1.xml', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$script,redirect=noopvmap-1.0'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-010',
        input: '||example.com^$script,redirect=google-ima-dai.js',
        spec: ['REDIRECT-ubo-google-ima-dai.js', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$script,redirect=google-ima3-dai'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-011',
        input: '||example.com^$3p,popunder',
        spec: ['ALIAS-01', 'RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$third-party,popunder'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-012',
        input: 'example.org$$script[min-length="9000"][max-length="1000"]',
        spec: ['HTML-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
            domains: ['example.org'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
    },
    {
        id: 'doc-conversion-013',
        input: "example.com##+js(set-constant, a, '')",
        spec: ['SCRG-08', 'ALIAS-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ["example.com#%#//scriptlet('ubo-set-constant', 'a', '')"],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '+js',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-014',
        input: 'example.com##^script:has-text(x)',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com$$script:contains(/x/i)'],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-015',
        input: 'example.com##^script:has-text("x")',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com$$script:contains(/x/i)'],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-016',
        input: 'example.com##^script:has-text( x )',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com$$script:contains(/ x /i)'],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-017',
        input: 'example.com##^script:contains(x)',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com$$script:contains(/x/i)'],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-018',
        input: 'example.com##^script:has-text("x"y)',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-019',
        input: 'example.com##^script:has-text(x):has-text(/y/)',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-020',
        input: 'example.com##^script:has-text(x):has-text(/(y)\\1/)',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-021',
        input: '[$path=/x]a.com$$script[tag-content="x"]',
        spec: ['COS-12', 'HTML-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
            domains: ['a.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['[$path=/x]a.com$$script:contains(x)'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-022',
        input: '~a.com##^responseheader(x)',
        spec: ['HTML-07'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['~a.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-023',
        input: 'a.com/p##^responseheader(x)',
        spec: ['HTML-07', 'COS-11'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['a.com/p'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-024',
        input: "example.com#?#div:xpath(//div[contains(text(),')]):style(content:'x')",
        spec: ['UACT-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':style',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':style',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':style',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-025',
        input: '||example.com^$~inline-script',
        spec: ['RES-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            error: true,
        },
    },
    {
        id: 'doc-conversion-026',
        input: '@@||example.com^$csp,inline-script',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['@@||example.com^$csp'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-027',
        input: 'example.com##div[-ext-abp-has=".ad"]',
        spec: ['COS-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com#?#div:has(.ad)'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-028',
        input: '||example.com^$redirect=noop.js , 3p',
        spec: ['ALIAS-01', 'ALIAS-03'],
        error: {
            code: 'AdblockSyntaxError',
            at: ' ',
        },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-conversion-038',
        input: '||example.com^$redirect=noop.js,3p',
        spec: ['ALIAS-01', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$redirect=noopjs,third-party'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-029',
        input: 'example.com##^script:-abp-contains(x)',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com$$script:contains(/x/i)'],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: '^',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-030',
        input: '||example.com^$from=example.org|~a.example.org',
        spec: ['RES-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$domain=example.org|~a.example.org'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-039',
        input: 'example.com##::selection:style(color: red)',
        spec: ['UACT-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['example.com#$#::selection { color: red }'],
            isConverted: true,
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':style',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':style',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':style',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-conversion-031',
        input: '||example.com^$beacon',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            known: KnownIssue.LibraryDefect,
            output: ['||example.com^$ping'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-032',
        input: '||example.com^$responseheader=x:y',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            known: KnownIssue.LibraryDefect,
            output: ['||example.com^$header=x:y'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-033',
        input: '||example.com^$background',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            known: KnownIssue.LibraryDefect,
            output: ['||example.com^$image'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-034',
        input: '||example.com^$xbl',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            known: KnownIssue.LibraryDefect,
            output: ['||example.com^$other'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-035',
        input: '||example.com^$dtd',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            known: KnownIssue.LibraryDefect,
            output: ['||example.com^$other'],
            isConverted: true,
        },
    },
    {
        id: 'doc-conversion-036',
        input: '||example.com^$strict1p',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$strict1p'],
            isConverted: false,
        },
    },
    {
        id: 'doc-conversion-037',
        input: '||example.com^$strict3p',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ['||example.com^$strict3p'],
            isConverted: false,
        },
    },
];

export default defineCases('upstream/docs', cases);
