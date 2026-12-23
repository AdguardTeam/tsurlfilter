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
 * Generated documentation-matrix cases. Run scripts/build-syntax-matrix.ts to update.
 */
const cases: Case[] = [
    {
        id: 'doc-matrix-001',
        input: '||d1.example.com^$app',
        spec: ['MOD-adg-app'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d1.example.com^',
            modifiers: ['app'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'app',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-002',
        input: '||d2.example.com^$denyallow',
        spec: ['MOD-adg-denyallow'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d2.example.com^',
            modifiers: ['denyallow'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'denyallow',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'denyallow',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-003',
        input: '||d3.example.com^$domain',
        spec: ['MOD-adg-domain'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d3.example.com^',
            modifiers: ['domain'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'domain',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-004',
        input: '||d4.example.com^$header',
        spec: ['MOD-adg-header'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d4.example.com^',
            modifiers: ['header'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'header',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-005',
        input: '||d5.example.com^$important',
        spec: ['MOD-adg-important'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d5.example.com^',
            modifiers: ['important'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'important',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'important',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-006',
        input: '||d6.example.com^$match-case',
        spec: ['MOD-adg-match-case'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d6.example.com^',
            modifiers: ['match-case'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'match-case',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-007',
        input: '||d7.example.com^$method',
        spec: ['MOD-adg-method'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d7.example.com^',
            modifiers: ['method'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'method',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'method',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'method',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-008',
        input: '||d8.example.com^$popup',
        spec: ['MOD-adg-popup'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d8.example.com^',
            modifiers: ['popup'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'popup',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'popup',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-009',
        input: '||d9.example.com^$strict-first-party',
        spec: ['MOD-adg-strict-first-party'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d9.example.com^',
            modifiers: ['strict-first-party'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-first-party',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-010',
        input: '||d10.example.com^$strict-third-party',
        spec: ['MOD-adg-strict-third-party'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d10.example.com^',
            modifiers: ['strict-third-party'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'strict-third-party',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-011',
        input: '||d11.example.com^$third-party',
        spec: ['MOD-adg-third-party'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d11.example.com^',
            modifiers: ['third-party'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'third-party',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-012',
        input: '||d12.example.com^$to',
        spec: ['MOD-adg-to'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d12.example.com^',
            modifiers: ['to'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'to',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-013',
        input: '||d13.example.com^$document',
        spec: ['MOD-adg-document'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d13.example.com^',
            modifiers: ['document'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'document',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-014',
        input: '||d14.example.com^$font',
        spec: ['MOD-adg-font'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d14.example.com^',
            modifiers: ['font'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'font',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-015',
        input: '||d15.example.com^$image',
        spec: ['MOD-adg-image'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d15.example.com^',
            modifiers: ['image'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'image',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-016',
        input: '||d16.example.com^$media',
        spec: ['MOD-adg-media'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d16.example.com^',
            modifiers: ['media'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'media',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-017',
        input: '||d17.example.com^$object',
        spec: ['MOD-adg-object'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d17.example.com^',
            modifiers: ['object'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'object',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'object',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'object',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-018',
        input: '||d18.example.com^$other',
        spec: ['MOD-adg-other'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d18.example.com^',
            modifiers: ['other'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'other',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'other',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-019',
        input: '||d19.example.com^$ping',
        spec: ['MOD-adg-ping'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d19.example.com^',
            modifiers: ['ping'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'ping',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-020',
        input: '||d20.example.com^$script',
        spec: ['MOD-adg-script'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d20.example.com^',
            modifiers: ['script'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'script',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-021',
        input: '||d21.example.com^$stylesheet',
        spec: ['MOD-adg-stylesheet'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d21.example.com^',
            modifiers: ['stylesheet'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'stylesheet',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-022',
        input: '||d22.example.com^$subdocument',
        spec: ['MOD-adg-subdocument'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d22.example.com^',
            modifiers: ['subdocument'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'subdocument',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'subdocument',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-023',
        input: '||d23.example.com^$websocket',
        spec: ['MOD-adg-websocket'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d23.example.com^',
            modifiers: ['websocket'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'websocket',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-024',
        input: '||d24.example.com^$xmlhttprequest',
        spec: ['MOD-adg-xmlhttprequest'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d24.example.com^',
            modifiers: ['xmlhttprequest'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'xmlhttprequest',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-025',
        input: '||d25.example.com^$object-subrequest',
        spec: ['MOD-adg-object-subrequest'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d25.example.com^',
            modifiers: ['object-subrequest'],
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
        id: 'doc-matrix-026',
        input: '||d26.example.com^$webrtc',
        spec: ['MOD-adg-webrtc'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d26.example.com^',
            modifiers: ['webrtc'],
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
        id: 'doc-matrix-027',
        input: '||d27.example.com^$content',
        spec: ['MOD-adg-content'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d27.example.com^',
            modifiers: ['content'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'content',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'content',
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-028',
        input: '||d28.example.com^$elemhide',
        spec: ['MOD-adg-elemhide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d28.example.com^',
            modifiers: ['elemhide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'elemhide',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-029',
        input: '||d29.example.com^$extension',
        spec: ['MOD-adg-extension'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d29.example.com^',
            modifiers: ['extension'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'extension',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-030',
        input: '||d30.example.com^$jsinject',
        spec: ['MOD-adg-jsinject'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d30.example.com^',
            modifiers: ['jsinject'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'jsinject',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-031',
        input: '||d31.example.com^$stealth',
        spec: ['MOD-adg-stealth'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d31.example.com^',
            modifiers: ['stealth'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'stealth',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'stealth',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-032',
        input: '||d32.example.com^$urlblock',
        spec: ['MOD-adg-urlblock'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d32.example.com^',
            modifiers: ['urlblock'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'urlblock',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'urlblock',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'urlblock',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-033',
        input: '||d33.example.com^$genericblock',
        spec: ['MOD-adg-genericblock'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d33.example.com^',
            modifiers: ['genericblock'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'genericblock',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-034',
        input: '||d34.example.com^$generichide',
        spec: ['MOD-adg-generichide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d34.example.com^',
            modifiers: ['generichide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'generichide',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-035',
        input: '||d35.example.com^$specifichide',
        spec: ['MOD-adg-specifichide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d35.example.com^',
            modifiers: ['specifichide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'specifichide',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'specifichide',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'specifichide',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'specifichide',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-036',
        input: '||d36.example.com^$all',
        spec: ['MOD-adg-all'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d36.example.com^',
            modifiers: ['all'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'all',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-037',
        input: '||d37.example.com^$badfilter',
        spec: ['MOD-adg-badfilter'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d37.example.com^',
            modifiers: ['badfilter'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'badfilter',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-038',
        input: '||d38.example.com^$cookie',
        spec: ['MOD-adg-cookie'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d38.example.com^',
            modifiers: ['cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'cookie',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-039',
        input: '||d39.example.com^$csp',
        spec: ['MOD-adg-csp'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d39.example.com^',
            modifiers: ['csp'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'csp',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-040',
        input: '||d40.example.com^$hls',
        spec: ['MOD-adg-hls'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d40.example.com^',
            modifiers: ['hls'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'hls',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-041',
        input: '||d41.example.com^$inline-script',
        spec: ['MOD-adg-inline-script'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d41.example.com^',
            modifiers: ['inline-script'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'inline-script',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-042',
        input: '||d42.example.com^$inline-font',
        spec: ['MOD-adg-inline-font'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d42.example.com^',
            modifiers: ['inline-font'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'inline-font',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-043',
        input: '||d43.example.com^$jsonprune',
        spec: ['MOD-adg-jsonprune'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d43.example.com^',
            modifiers: ['jsonprune'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'jsonprune',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-044',
        input: '||d44.example.com^$xmlprune',
        spec: ['MOD-adg-xmlprune'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d44.example.com^',
            modifiers: ['xmlprune'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'xmlprune',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-045',
        input: '||d45.example.com^$network',
        spec: ['MOD-adg-network'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d45.example.com^',
            modifiers: ['network'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'network',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-046',
        input: '||d46.example.com^$permissions',
        spec: ['MOD-adg-permissions'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d46.example.com^',
            modifiers: ['permissions'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'permissions',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'permissions',
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'permissions',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'permissions',
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-047',
        input: '||d47.example.com^$redirect',
        spec: ['MOD-adg-redirect'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d47.example.com^',
            modifiers: ['redirect'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'redirect',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-048',
        input: '||d48.example.com^$redirect-rule',
        spec: ['MOD-adg-redirect-rule'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d48.example.com^',
            modifiers: ['redirect-rule'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'redirect-rule',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'redirect-rule',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-049',
        input: '||d49.example.com^$referrerpolicy',
        spec: ['MOD-adg-referrerpolicy'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d49.example.com^',
            modifiers: ['referrerpolicy'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'referrerpolicy',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-050',
        input: '||d50.example.com^$removeheader',
        spec: ['MOD-adg-removeheader'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d50.example.com^',
            modifiers: ['removeheader'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'removeheader',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-051',
        input: '||d51.example.com^$removeparam',
        spec: ['MOD-adg-removeparam'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d51.example.com^',
            modifiers: ['removeparam'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'removeparam',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-052',
        input: '||d52.example.com^$replace',
        spec: ['MOD-adg-replace'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d52.example.com^',
            modifiers: ['replace'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'replace',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-053',
        input: '||d53.example.com^$urltransform',
        spec: ['MOD-adg-urltransform'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d53.example.com^',
            modifiers: ['urltransform'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'urltransform',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-054',
        input: '||d54.example.com^$reason',
        spec: ['MOD-adg-reason'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d54.example.com^',
            modifiers: ['reason'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgExtChromeMv3,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgExtFirefox,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgCbIos,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgCbSafari,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Modifier,
                name: 'reason',
                platform: ValidationPlatform.AdgCbAndroid,
                verdict: ValidationVerdict.Error,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-055',
        input: '||d55.example.com^$_',
        spec: ['MOD-adg-_'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d55.example.com^',
            modifiers: ['_'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: '_',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-056',
        input: '||d56.example.com^$empty',
        spec: ['MOD-adg-empty'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d56.example.com^',
            modifiers: ['empty'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'empty',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-057',
        input: '||d57.example.com^$mp4',
        spec: ['MOD-adg-mp4'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d57.example.com^',
            modifiers: ['mp4'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'mp4',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-058',
        input: '[$app=example]d58.example.com##.ad',
        spec: ['CMOD-adg-app'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: ['d58.example.com'],
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-059',
        input: '[$domain=example]d59.example.com##.ad',
        spec: ['CMOD-adg-domain'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: ['d59.example.com'],
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-060',
        input: '[$path=example]d60.example.com##.ad',
        spec: ['CMOD-adg-path'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: ['d60.example.com'],
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-061',
        input: '[$url=example]d61.example.com##.ad',
        spec: ['CMOD-adg-url'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
            domains: ['d61.example.com'],
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-062',
        input: '||d62.example.com^$document',
        spec: ['MOD-ubo-document-not-supported'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d62.example.com^',
            modifiers: ['document'],
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-063',
        input: '||d63.example.com^$genericblock',
        spec: ['MOD-ubo-genericblock-not-supported'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d63.example.com^',
            modifiers: ['genericblock'],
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
        id: 'doc-matrix-064',
        input: '||d64.example.com^$elemhide',
        spec: ['MOD-ubo-elemhide-not-supported'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d64.example.com^',
            modifiers: ['elemhide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'elemhide',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-065',
        input: '||d65.example.com^$_',
        spec: ['MOD-ubo-_'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d65.example.com^',
            modifiers: ['_'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: '_',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-066',
        input: '||d66.example.com^$1p',
        spec: ['MOD-ubo-1p'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d66.example.com^',
            modifiers: ['1p'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: '1p',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-067',
        input: '||d67.example.com^$3p',
        spec: ['MOD-ubo-3p'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d67.example.com^',
            modifiers: ['3p'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: '3p',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-068',
        input: '||d68.example.com^$all',
        spec: ['MOD-ubo-all'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d68.example.com^',
            modifiers: ['all'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'all',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-069',
        input: '||d69.example.com^$badfilter',
        spec: ['MOD-ubo-badfilter'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d69.example.com^',
            modifiers: ['badfilter'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'badfilter',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-070',
        input: '||d70.example.com^$css',
        spec: ['MOD-ubo-css'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d70.example.com^',
            modifiers: ['css'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'css',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-071',
        input: '||d71.example.com^$cname',
        spec: ['MOD-ubo-cname'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d71.example.com^',
            modifiers: ['cname'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'cname',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-072',
        input: '||d72.example.com^$denyallow',
        spec: ['MOD-ubo-denyallow'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d72.example.com^',
            modifiers: ['denyallow'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'denyallow',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-073',
        input: '||d73.example.com^$document',
        spec: ['MOD-ubo-document'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d73.example.com^',
            modifiers: ['document'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'document',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-074',
        input: '||d74.example.com^$domain',
        spec: ['MOD-ubo-domain'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d74.example.com^',
            modifiers: ['domain'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'domain',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-075',
        input: '||d75.example.com^$elemhide',
        spec: ['MOD-ubo-elemhide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d75.example.com^',
            modifiers: ['elemhide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'elemhide',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-076',
        input: '||d76.example.com^$first-party',
        spec: ['MOD-ubo-first-party'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d76.example.com^',
            modifiers: ['first-party'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'first-party',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-077',
        input: '||d77.example.com^$frame',
        spec: ['MOD-ubo-frame'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d77.example.com^',
            modifiers: ['frame'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'frame',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-078',
        input: '||d78.example.com^$from',
        spec: ['MOD-ubo-from'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d78.example.com^',
            modifiers: ['from'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'from',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-079',
        input: '||d79.example.com^$generichide',
        spec: ['MOD-ubo-generichide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d79.example.com^',
            modifiers: ['generichide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'generichide',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-080',
        input: '||d80.example.com^$header',
        spec: ['MOD-ubo-header'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d80.example.com^',
            modifiers: ['header'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'header',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-081',
        input: '||d81.example.com^$important',
        spec: ['MOD-ubo-important'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d81.example.com^',
            modifiers: ['important'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'important',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-082',
        input: '||d82.example.com^$inline-script',
        spec: ['MOD-ubo-inline-script'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d82.example.com^',
            modifiers: ['inline-script'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'inline-script',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-083',
        input: '||d83.example.com^$inline-font',
        spec: ['MOD-ubo-inline-font'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d83.example.com^',
            modifiers: ['inline-font'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'inline-font',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-084',
        input: '||d84.example.com^$ipaddress',
        spec: ['MOD-ubo-ipaddress'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d84.example.com^',
            modifiers: ['ipaddress'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'ipaddress',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-085',
        input: '||d85.example.com^$match-case',
        spec: ['MOD-ubo-match-case'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d85.example.com^',
            modifiers: ['match-case'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'match-case',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-086',
        input: '||d86.example.com^$method',
        spec: ['MOD-ubo-method'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d86.example.com^',
            modifiers: ['method'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'method',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-087',
        input: '||d87.example.com^$permissions',
        spec: ['MOD-ubo-permissions'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d87.example.com^',
            modifiers: ['permissions'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'permissions',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-088',
        input: '||d88.example.com^$ping',
        spec: ['MOD-ubo-ping'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d88.example.com^',
            modifiers: ['ping'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'ping',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-089',
        input: '||d89.example.com^$popunder',
        spec: ['MOD-ubo-popunder'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d89.example.com^',
            modifiers: ['popunder'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'popunder',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-090',
        input: '||d90.example.com^$specifichide',
        spec: ['MOD-ubo-specifichide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d90.example.com^',
            modifiers: ['specifichide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'specifichide',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-091',
        input: '||d91.example.com^$strict1p',
        spec: ['MOD-ubo-strict1p'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d91.example.com^',
            modifiers: ['strict1p'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'strict1p',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-092',
        input: '||d92.example.com^$strict3p',
        spec: ['MOD-ubo-strict3p'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d92.example.com^',
            modifiers: ['strict3p'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'strict3p',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-093',
        input: '||d93.example.com^$to',
        spec: ['MOD-ubo-to'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d93.example.com^',
            modifiers: ['to'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'to',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-094',
        input: '||d94.example.com^$top',
        spec: ['MOD-ubo-top'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d94.example.com^',
            modifiers: ['top'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'top',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-095',
        input: '||d95.example.com^$xhr',
        spec: ['MOD-ubo-xhr'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d95.example.com^',
            modifiers: ['xhr'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'xhr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-096',
        input: '||d96.example.com^$csp',
        spec: ['MOD-ubo-csp'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d96.example.com^',
            modifiers: ['csp'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'csp',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-097',
        input: '||d97.example.com^$empty',
        spec: ['MOD-ubo-empty'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d97.example.com^',
            modifiers: ['empty'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'empty',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-098',
        input: '||d98.example.com^$mp4',
        spec: ['MOD-ubo-mp4'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d98.example.com^',
            modifiers: ['mp4'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'mp4',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-099',
        input: '||d99.example.com^$redirect',
        spec: ['MOD-ubo-redirect'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d99.example.com^',
            modifiers: ['redirect'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'redirect',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-100',
        input: '||d100.example.com^$redirect-rule',
        spec: ['MOD-ubo-redirect-rule'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d100.example.com^',
            modifiers: ['redirect-rule'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'redirect-rule',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-101',
        input: '||d101.example.com^$removeparam',
        spec: ['MOD-ubo-removeparam'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d101.example.com^',
            modifiers: ['removeparam'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'removeparam',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-102',
        input: '||d102.example.com^$replace',
        spec: ['MOD-ubo-replace'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d102.example.com^',
            modifiers: ['replace'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'replace',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-103',
        input: '||d103.example.com^$uritransform',
        spec: ['MOD-ubo-uritransform'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d103.example.com^',
            modifiers: ['uritransform'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'uritransform',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-104',
        input: '||d104.example.com^$urlskip',
        spec: ['MOD-ubo-urlskip'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d104.example.com^',
            modifiers: ['urlskip'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'urlskip',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-105',
        input: '||d105.example.com^$script',
        spec: ['MOD-abp-script'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d105.example.com^',
            modifiers: ['script'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'script',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-106',
        input: '||d106.example.com^$image',
        spec: ['MOD-abp-image'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d106.example.com^',
            modifiers: ['image'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'image',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-107',
        input: '||d107.example.com^$stylesheet',
        spec: ['MOD-abp-stylesheet'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d107.example.com^',
            modifiers: ['stylesheet'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'stylesheet',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-108',
        input: '||d108.example.com^$object',
        spec: ['MOD-abp-object'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d108.example.com^',
            modifiers: ['object'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'object',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-109',
        input: '||d109.example.com^$xmlhttprequest',
        spec: ['MOD-abp-xmlhttprequest'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d109.example.com^',
            modifiers: ['xmlhttprequest'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'xmlhttprequest',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-110',
        input: '||d110.example.com^$subdocument',
        spec: ['MOD-abp-subdocument'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d110.example.com^',
            modifiers: ['subdocument'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'subdocument',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-111',
        input: '||d111.example.com^$ping',
        spec: ['MOD-abp-ping'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d111.example.com^',
            modifiers: ['ping'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'ping',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-112',
        input: '||d112.example.com^$websocket',
        spec: ['MOD-abp-websocket'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d112.example.com^',
            modifiers: ['websocket'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'websocket',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-113',
        input: '||d113.example.com^$webrtc',
        spec: ['MOD-abp-webrtc'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d113.example.com^',
            modifiers: ['webrtc'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'webrtc',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-114',
        input: '||d114.example.com^$font',
        spec: ['MOD-abp-font'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d114.example.com^',
            modifiers: ['font'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'font',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-115',
        input: '||d115.example.com^$media',
        spec: ['MOD-abp-media'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d115.example.com^',
            modifiers: ['media'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'media',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-116',
        input: '||d116.example.com^$popup',
        spec: ['MOD-abp-popup'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d116.example.com^',
            modifiers: ['popup'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'popup',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-117',
        input: '||d117.example.com^$other',
        spec: ['MOD-abp-other'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d117.example.com^',
            modifiers: ['other'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'other',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-118',
        input: '||d118.example.com^$webbundle',
        spec: ['MOD-abp-webbundle'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d118.example.com^',
            modifiers: ['webbundle'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'webbundle',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-119',
        input: '||d119.example.com^$document',
        spec: ['MOD-abp-document'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d119.example.com^',
            modifiers: ['document'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'document',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-120',
        input: '||d120.example.com^$elemhide',
        spec: ['MOD-abp-elemhide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d120.example.com^',
            modifiers: ['elemhide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'elemhide',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-121',
        input: '||d121.example.com^$generichide',
        spec: ['MOD-abp-generichide'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d121.example.com^',
            modifiers: ['generichide'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'generichide',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-122',
        input: '||d122.example.com^$genericblock',
        spec: ['MOD-abp-genericblock'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d122.example.com^',
            modifiers: ['genericblock'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'genericblock',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-123',
        input: '||d123.example.com^$third-party',
        spec: ['MOD-abp-third-party'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d123.example.com^',
            modifiers: ['third-party'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'third-party',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-124',
        input: '||d124.example.com^$match-case',
        spec: ['MOD-abp-match-case'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d124.example.com^',
            modifiers: ['match-case'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'match-case',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-125',
        input: '||d125.example.com^$domain',
        spec: ['MOD-abp-domain'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d125.example.com^',
            modifiers: ['domain'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'domain',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-126',
        input: '||d126.example.com^$sitekey',
        spec: ['MOD-abp-sitekey'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d126.example.com^',
            modifiers: ['sitekey'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'sitekey',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-127',
        input: '||d127.example.com^$csp',
        spec: ['MOD-abp-csp'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d127.example.com^',
            modifiers: ['csp'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'csp',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-128',
        input: '||d128.example.com^$rewrite',
        spec: ['MOD-abp-rewrite'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d128.example.com^',
            modifiers: ['rewrite'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'rewrite',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-129',
        input: '||d129.example.com^$header',
        spec: ['MOD-abp-header'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d129.example.com^',
            modifiers: ['header'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'header',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-130',
        input: '||d130.example.com^$addheader',
        spec: ['MOD-abp-addheader'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d130.example.com^',
            modifiers: ['addheader'],
        },
        validation: [
            {
                kind: ValidationKind.Modifier,
                name: 'addheader',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-131',
        input: 'd131.example.com#?#div:has(x)',
        spec: ['PSEUDO-adg-has'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d131.example.com'],
        },
    },
    {
        id: 'doc-matrix-132',
        input: 'd132.example.com#?#div:contains(x)',
        spec: ['PSEUDO-adg-contains'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d132.example.com'],
        },
    },
    {
        id: 'doc-matrix-133',
        input: 'd133.example.com#?#div:matches-css(x)',
        spec: ['PSEUDO-adg-matches-css'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d133.example.com'],
        },
    },
    {
        id: 'doc-matrix-134',
        input: 'd134.example.com#?#div:matches-attr(x)',
        spec: ['PSEUDO-adg-matches-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d134.example.com'],
        },
    },
    {
        id: 'doc-matrix-135',
        input: 'd135.example.com#?#div:matches-property(x)',
        spec: ['PSEUDO-adg-matches-property'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d135.example.com'],
        },
    },
    {
        id: 'doc-matrix-136',
        input: 'd136.example.com#?#div:xpath(x)',
        spec: ['PSEUDO-adg-xpath'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d136.example.com'],
        },
    },
    {
        id: 'doc-matrix-137',
        input: 'd137.example.com#?#div:nth-ancestor(x)',
        spec: ['PSEUDO-adg-nth-ancestor'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d137.example.com'],
        },
    },
    {
        id: 'doc-matrix-138',
        input: 'd138.example.com#?#div:upward(x)',
        spec: ['PSEUDO-adg-upward'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d138.example.com'],
        },
    },
    {
        id: 'doc-matrix-139',
        input: 'd139.example.com#?#div:is(x)',
        spec: ['PSEUDO-adg-is'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d139.example.com'],
        },
    },
    {
        id: 'doc-matrix-140',
        input: 'd140.example.com#?#div:not(x)',
        spec: ['PSEUDO-adg-not'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d140.example.com'],
        },
    },
    {
        id: 'doc-matrix-141',
        input: 'd141.example.com#?#div:empty-trimmed',
        spec: ['PSEUDO-adg-empty-trimmed'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d141.example.com'],
        },
    },
    {
        id: 'doc-matrix-142',
        input: 'd142.example.com#?#div:if-not(x)',
        spec: ['PSEUDO-adg-if-not'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d142.example.com'],
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-143',
        input: 'd143.example.com#?#div:remove()',
        spec: ['PSEUDO-adg-remove'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d143.example.com'],
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':remove',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':remove',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':remove',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-matrix-144',
        input: 'd144.example.com##div:has(x)',
        spec: ['PSEUDO-ubo-has'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d144.example.com'],
        },
    },
    {
        id: 'doc-matrix-145',
        input: 'd145.example.com##div:has-text(x)',
        spec: ['PSEUDO-ubo-has-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d145.example.com'],
        },
    },
    {
        id: 'doc-matrix-146',
        input: 'd146.example.com##div:matches-attr(x)',
        spec: ['PSEUDO-ubo-matches-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d146.example.com'],
        },
    },
    {
        id: 'doc-matrix-147',
        input: 'd147.example.com##div:matches-css(x)',
        spec: ['PSEUDO-ubo-matches-css'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d147.example.com'],
        },
    },
    {
        id: 'doc-matrix-148',
        input: 'd148.example.com##div:matches-css-before(x)',
        spec: ['PSEUDO-ubo-matches-css-before'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d148.example.com'],
        },
    },
    {
        id: 'doc-matrix-149',
        input: 'd149.example.com##div:matches-css-after(x)',
        spec: ['PSEUDO-ubo-matches-css-after'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d149.example.com'],
        },
    },
    {
        id: 'doc-matrix-150',
        input: 'd150.example.com##div:matches-media(x)',
        spec: ['PSEUDO-ubo-matches-media'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
            domains: ['d150.example.com'],
        },
        roundTripKnown: KnownIssue.LibraryDefect,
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
        id: 'doc-matrix-151',
        input: 'd151.example.com##div:matches-path(x)',
        spec: ['PSEUDO-ubo-matches-path'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
            domains: ['d151.example.com'],
        },
        roundTripKnown: KnownIssue.LibraryDefect,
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
        id: 'doc-matrix-152',
        input: 'd152.example.com##div:matches-prop(x)',
        spec: ['PSEUDO-ubo-matches-prop'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d152.example.com'],
        },
    },
    {
        id: 'doc-matrix-153',
        input: 'd153.example.com##div:min-text-length(x)',
        spec: ['PSEUDO-ubo-min-text-length'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d153.example.com'],
        },
    },
    {
        id: 'doc-matrix-154',
        input: 'd154.example.com##div:not(x)',
        spec: ['PSEUDO-ubo-not'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d154.example.com'],
        },
    },
    {
        id: 'doc-matrix-155',
        input: 'd155.example.com##div:others(x)',
        spec: ['PSEUDO-ubo-others'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d155.example.com'],
        },
    },
    {
        id: 'doc-matrix-156',
        input: 'd156.example.com##div:upward(x)',
        spec: ['PSEUDO-ubo-upward'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d156.example.com'],
        },
    },
    {
        id: 'doc-matrix-157',
        input: 'd157.example.com##div:watch-attr(x)',
        spec: ['PSEUDO-ubo-watch-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d157.example.com'],
        },
    },
    {
        id: 'doc-matrix-158',
        input: 'd158.example.com##div:xpath(x)',
        spec: ['PSEUDO-ubo-xpath'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d158.example.com'],
        },
    },
    {
        id: 'doc-matrix-159',
        input: 'd159.example.com#?#div:-abp-has(x)',
        spec: ['PSEUDO-abp--abp-has'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d159.example.com'],
        },
    },
    {
        id: 'doc-matrix-160',
        input: 'd160.example.com#?#div:-abp-contains(x)',
        spec: ['PSEUDO-abp--abp-contains'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d160.example.com'],
        },
    },
    {
        id: 'doc-matrix-161',
        input: 'd161.example.com#?#div:-abp-properties(x)',
        spec: ['PSEUDO-abp--abp-properties'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d161.example.com'],
        },
    },
    {
        id: 'doc-matrix-162',
        input: 'd162.example.com#?#div:has(x)',
        spec: ['PSEUDO-abp-has'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d162.example.com'],
        },
    },
    {
        id: 'doc-matrix-163',
        input: 'd163.example.com#?#div:has-text(x)',
        spec: ['PSEUDO-abp-has-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d163.example.com'],
        },
    },
    {
        id: 'doc-matrix-164',
        input: 'd164.example.com#?#div:not(x)',
        spec: ['PSEUDO-abp-not'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d164.example.com'],
        },
    },
    {
        id: 'doc-matrix-165',
        input: 'd165.example.com#?#div:xpath(x)',
        spec: ['PSEUDO-abp-xpath'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['d165.example.com'],
        },
    },
    {
        id: 'doc-matrix-166',
        input: "d166.example.com#%#//scriptlet('abort-current-inline-script')",
        spec: ['SCRIPTLET-adg-abort-current-inline-script'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d166.example.com'],
            args: ['abort-current-inline-script'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-current-inline-script',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-167',
        input: "d167.example.com#%#//scriptlet('abort-on-property-read')",
        spec: ['SCRIPTLET-adg-abort-on-property-read'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d167.example.com'],
            args: ['abort-on-property-read'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-property-read',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-168',
        input: "d168.example.com#%#//scriptlet('abort-on-property-write')",
        spec: ['SCRIPTLET-adg-abort-on-property-write'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d168.example.com'],
            args: ['abort-on-property-write'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-property-write',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-169',
        input: "d169.example.com#%#//scriptlet('abort-on-stack-trace')",
        spec: ['SCRIPTLET-adg-abort-on-stack-trace'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d169.example.com'],
            args: ['abort-on-stack-trace'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-stack-trace',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-170',
        input: "d170.example.com#%#//scriptlet('adjust-setInterval')",
        spec: ['SCRIPTLET-adg-adjust-setInterval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d170.example.com'],
            args: ['adjust-setInterval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'adjust-setInterval',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-171',
        input: "d171.example.com#%#//scriptlet('adjust-setTimeout')",
        spec: ['SCRIPTLET-adg-adjust-setTimeout'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d171.example.com'],
            args: ['adjust-setTimeout'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'adjust-setTimeout',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-172',
        input: "d172.example.com#%#//scriptlet('amazon-apstag')",
        spec: ['SCRIPTLET-adg-amazon-apstag'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d172.example.com'],
            args: ['amazon-apstag'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'amazon-apstag',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-173',
        input: "d173.example.com#%#//scriptlet('call-nothrow')",
        spec: ['SCRIPTLET-adg-call-nothrow'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d173.example.com'],
            args: ['call-nothrow'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'call-nothrow',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-174',
        input: "d174.example.com#%#//scriptlet('close-window')",
        spec: ['SCRIPTLET-adg-close-window'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d174.example.com'],
            args: ['close-window'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'close-window',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-175',
        input: "d175.example.com#%#//scriptlet('debug-current-inline-script')",
        spec: ['SCRIPTLET-adg-debug-current-inline-script'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d175.example.com'],
            args: ['debug-current-inline-script'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'debug-current-inline-script',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-176',
        input: "d176.example.com#%#//scriptlet('debug-on-property-read')",
        spec: ['SCRIPTLET-adg-debug-on-property-read'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d176.example.com'],
            args: ['debug-on-property-read'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'debug-on-property-read',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-177',
        input: "d177.example.com#%#//scriptlet('debug-on-property-write')",
        spec: ['SCRIPTLET-adg-debug-on-property-write'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d177.example.com'],
            args: ['debug-on-property-write'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'debug-on-property-write',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-178',
        input: "d178.example.com#%#//scriptlet('didomi-loader')",
        spec: ['SCRIPTLET-adg-didomi-loader'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d178.example.com'],
            args: ['didomi-loader'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'didomi-loader',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-179',
        input: "d179.example.com#%#//scriptlet('dir-string')",
        spec: ['SCRIPTLET-adg-dir-string'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d179.example.com'],
            args: ['dir-string'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'dir-string',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-180',
        input: "d180.example.com#%#//scriptlet('disable-newtab-links')",
        spec: ['SCRIPTLET-adg-disable-newtab-links'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d180.example.com'],
            args: ['disable-newtab-links'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'disable-newtab-links',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-181',
        input: "d181.example.com#%#//scriptlet('evaldata-prune')",
        spec: ['SCRIPTLET-adg-evaldata-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d181.example.com'],
            args: ['evaldata-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'evaldata-prune',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-182',
        input: "d182.example.com#%#//scriptlet('fingerprintjs2')",
        spec: ['SCRIPTLET-adg-fingerprintjs2'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d182.example.com'],
            args: ['fingerprintjs2'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'fingerprintjs2',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-183',
        input: "d183.example.com#%#//scriptlet('fingerprintjs3')",
        spec: ['SCRIPTLET-adg-fingerprintjs3'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d183.example.com'],
            args: ['fingerprintjs3'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'fingerprintjs3',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-184',
        input: "d184.example.com#%#//scriptlet('freewheel-admanager')",
        spec: ['SCRIPTLET-adg-freewheel-admanager'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d184.example.com'],
            args: ['freewheel-admanager'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'freewheel-admanager',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-185',
        input: "d185.example.com#%#//scriptlet('gemius')",
        spec: ['SCRIPTLET-adg-gemius'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d185.example.com'],
            args: ['gemius'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'gemius',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-186',
        input: "d186.example.com#%#//scriptlet('google-analytics-ga')",
        spec: ['SCRIPTLET-adg-google-analytics-ga'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d186.example.com'],
            args: ['google-analytics-ga'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-analytics-ga',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-187',
        input: "d187.example.com#%#//scriptlet('google-analytics')",
        spec: ['SCRIPTLET-adg-google-analytics'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d187.example.com'],
            args: ['google-analytics'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-analytics',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-188',
        input: "d188.example.com#%#//scriptlet('google-ima3-dai')",
        spec: ['SCRIPTLET-adg-google-ima3-dai'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d188.example.com'],
            args: ['google-ima3-dai'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-ima3-dai',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-189',
        input: "d189.example.com#%#//scriptlet('google-ima3')",
        spec: ['SCRIPTLET-adg-google-ima3'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d189.example.com'],
            args: ['google-ima3'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-ima3',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-190',
        input: "d190.example.com#%#//scriptlet('googlesyndication-adsbygoogle')",
        spec: ['SCRIPTLET-adg-googlesyndication-adsbygoogle'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d190.example.com'],
            args: ['googlesyndication-adsbygoogle'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'googlesyndication-adsbygoogle',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-191',
        input: "d191.example.com#%#//scriptlet('googletagservices-gpt')",
        spec: ['SCRIPTLET-adg-googletagservices-gpt'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d191.example.com'],
            args: ['googletagservices-gpt'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'googletagservices-gpt',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-192',
        input: "d192.example.com#%#//scriptlet('hide-in-shadow-dom')",
        spec: ['SCRIPTLET-adg-hide-in-shadow-dom'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d192.example.com'],
            args: ['hide-in-shadow-dom'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-in-shadow-dom',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-193',
        input: "d193.example.com#%#//scriptlet('href-sanitizer')",
        spec: ['SCRIPTLET-adg-href-sanitizer'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d193.example.com'],
            args: ['href-sanitizer'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'href-sanitizer',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-194',
        input: "d194.example.com#%#//scriptlet('inject-css-in-shadow-dom')",
        spec: ['SCRIPTLET-adg-inject-css-in-shadow-dom'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d194.example.com'],
            args: ['inject-css-in-shadow-dom'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'inject-css-in-shadow-dom',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-195',
        input: "d195.example.com#%#//scriptlet('json-prune-fetch-response')",
        spec: ['SCRIPTLET-adg-json-prune-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d195.example.com'],
            args: ['json-prune-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune-fetch-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-196',
        input: "d196.example.com#%#//scriptlet('json-prune-xhr-response')",
        spec: ['SCRIPTLET-adg-json-prune-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d196.example.com'],
            args: ['json-prune-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune-xhr-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-197',
        input: "d197.example.com#%#//scriptlet('json-prune')",
        spec: ['SCRIPTLET-adg-json-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d197.example.com'],
            args: ['json-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-198',
        input: "d198.example.com#%#//scriptlet('log-addEventListener')",
        spec: ['SCRIPTLET-adg-log-addEventListener'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d198.example.com'],
            args: ['log-addEventListener'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'log-addEventListener',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-199',
        input: "d199.example.com#%#//scriptlet('log-eval')",
        spec: ['SCRIPTLET-adg-log-eval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d199.example.com'],
            args: ['log-eval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'log-eval',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-200',
        input: "d200.example.com#%#//scriptlet('log-on-stack-trace')",
        spec: ['SCRIPTLET-adg-log-on-stack-trace'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d200.example.com'],
            args: ['log-on-stack-trace'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'log-on-stack-trace',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-201',
        input: "d201.example.com#%#//scriptlet('log')",
        spec: ['SCRIPTLET-adg-log'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d201.example.com'],
            args: ['log'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'log',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-202',
        input: "d202.example.com#%#//scriptlet('m3u-prune')",
        spec: ['SCRIPTLET-adg-m3u-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d202.example.com'],
            args: ['m3u-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'm3u-prune',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-203',
        input: "d203.example.com#%#//scriptlet('matomo')",
        spec: ['SCRIPTLET-adg-matomo'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d203.example.com'],
            args: ['matomo'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'matomo',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-204',
        input: "d204.example.com#%#//scriptlet('metrika-yandex-tag')",
        spec: ['SCRIPTLET-adg-metrika-yandex-tag'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d204.example.com'],
            args: ['metrika-yandex-tag'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'metrika-yandex-tag',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-205',
        input: "d205.example.com#%#//scriptlet('metrika-yandex-watch')",
        spec: ['SCRIPTLET-adg-metrika-yandex-watch'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d205.example.com'],
            args: ['metrika-yandex-watch'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'metrika-yandex-watch',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-206',
        input: "d206.example.com#%#//scriptlet('naver-wcslog')",
        spec: ['SCRIPTLET-adg-naver-wcslog'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d206.example.com'],
            args: ['naver-wcslog'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'naver-wcslog',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-207',
        input: "d207.example.com#%#//scriptlet('no-protected-audience')",
        spec: ['SCRIPTLET-adg-no-protected-audience'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d207.example.com'],
            args: ['no-protected-audience'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-protected-audience',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-208',
        input: "d208.example.com#%#//scriptlet('no-topics')",
        spec: ['SCRIPTLET-adg-no-topics'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d208.example.com'],
            args: ['no-topics'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-topics',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-209',
        input: "d209.example.com#%#//scriptlet('noeval')",
        spec: ['SCRIPTLET-adg-noeval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d209.example.com'],
            args: ['noeval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'noeval',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-210',
        input: "d210.example.com#%#//scriptlet('nowebrtc')",
        spec: ['SCRIPTLET-adg-nowebrtc'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d210.example.com'],
            args: ['nowebrtc'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'nowebrtc',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-211',
        input: "d211.example.com#%#//scriptlet('pardot-1.0')",
        spec: ['SCRIPTLET-adg-pardot-1.0'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d211.example.com'],
            args: ['pardot-1.0'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'pardot-1.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-212',
        input: "d212.example.com#%#//scriptlet('prebid')",
        spec: ['SCRIPTLET-adg-prebid'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d212.example.com'],
            args: ['prebid'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prebid',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-213',
        input: "d213.example.com#%#//scriptlet('prevent-addEventListener')",
        spec: ['SCRIPTLET-adg-prevent-addEventListener'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d213.example.com'],
            args: ['prevent-addEventListener'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-addEventListener',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-214',
        input: "d214.example.com#%#//scriptlet('prevent-adfly')",
        spec: ['SCRIPTLET-adg-prevent-adfly'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d214.example.com'],
            args: ['prevent-adfly'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-adfly',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-215',
        input: "d215.example.com#%#//scriptlet('prevent-bab')",
        spec: ['SCRIPTLET-adg-prevent-bab'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d215.example.com'],
            args: ['prevent-bab'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-bab',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-216',
        input: "d216.example.com#%#//scriptlet('prevent-canvas')",
        spec: ['SCRIPTLET-adg-prevent-canvas'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d216.example.com'],
            args: ['prevent-canvas'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-canvas',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-217',
        input: "d217.example.com#%#//scriptlet('prevent-constructor')",
        spec: ['SCRIPTLET-adg-prevent-constructor'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d217.example.com'],
            args: ['prevent-constructor'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-constructor',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-218',
        input: "d218.example.com#%#//scriptlet('prevent-element-src-loading')",
        spec: ['SCRIPTLET-adg-prevent-element-src-loading'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d218.example.com'],
            args: ['prevent-element-src-loading'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-element-src-loading',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-219',
        input: "d219.example.com#%#//scriptlet('prevent-eval-if')",
        spec: ['SCRIPTLET-adg-prevent-eval-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d219.example.com'],
            args: ['prevent-eval-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-eval-if',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-220',
        input: "d220.example.com#%#//scriptlet('prevent-fab-3.2.0')",
        spec: ['SCRIPTLET-adg-prevent-fab-3.2.0'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d220.example.com'],
            args: ['prevent-fab-3.2.0'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-fab-3.2.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-221',
        input: "d221.example.com#%#//scriptlet('prevent-fetch')",
        spec: ['SCRIPTLET-adg-prevent-fetch'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d221.example.com'],
            args: ['prevent-fetch'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-fetch',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-222',
        input: "d222.example.com#%#//scriptlet('prevent-innerHTML')",
        spec: ['SCRIPTLET-adg-prevent-innerHTML'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d222.example.com'],
            args: ['prevent-innerHTML'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-innerHTML',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-223',
        input: "d223.example.com#%#//scriptlet('prevent-navigation')",
        spec: ['SCRIPTLET-adg-prevent-navigation'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d223.example.com'],
            args: ['prevent-navigation'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-navigation',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-224',
        input: "d224.example.com#%#//scriptlet('prevent-popads-net')",
        spec: ['SCRIPTLET-adg-prevent-popads-net'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d224.example.com'],
            args: ['prevent-popads-net'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-popads-net',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-225',
        input: "d225.example.com#%#//scriptlet('prevent-refresh')",
        spec: ['SCRIPTLET-adg-prevent-refresh'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d225.example.com'],
            args: ['prevent-refresh'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-refresh',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-226',
        input: "d226.example.com#%#//scriptlet('prevent-requestAnimationFrame')",
        spec: ['SCRIPTLET-adg-prevent-requestAnimationFrame'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d226.example.com'],
            args: ['prevent-requestAnimationFrame'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-requestAnimationFrame',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-227',
        input: "d227.example.com#%#//scriptlet('prevent-setInterval')",
        spec: ['SCRIPTLET-adg-prevent-setInterval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d227.example.com'],
            args: ['prevent-setInterval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-setInterval',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-228',
        input: "d228.example.com#%#//scriptlet('prevent-setTimeout')",
        spec: ['SCRIPTLET-adg-prevent-setTimeout'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d228.example.com'],
            args: ['prevent-setTimeout'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-setTimeout',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-229',
        input: "d229.example.com#%#//scriptlet('prevent-window-open')",
        spec: ['SCRIPTLET-adg-prevent-window-open'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d229.example.com'],
            args: ['prevent-window-open'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-window-open',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-230',
        input: "d230.example.com#%#//scriptlet('prevent-xhr')",
        spec: ['SCRIPTLET-adg-prevent-xhr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d230.example.com'],
            args: ['prevent-xhr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-xhr',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-231',
        input: "d231.example.com#%#//scriptlet('remove-attr')",
        spec: ['SCRIPTLET-adg-remove-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d231.example.com'],
            args: ['remove-attr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-attr',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-232',
        input: "d232.example.com#%#//scriptlet('remove-class')",
        spec: ['SCRIPTLET-adg-remove-class'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d232.example.com'],
            args: ['remove-class'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-class',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-233',
        input: "d233.example.com#%#//scriptlet('remove-cookie')",
        spec: ['SCRIPTLET-adg-remove-cookie'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d233.example.com'],
            args: ['remove-cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-cookie',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-234',
        input: "d234.example.com#%#//scriptlet('remove-in-shadow-dom')",
        spec: ['SCRIPTLET-adg-remove-in-shadow-dom'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d234.example.com'],
            args: ['remove-in-shadow-dom'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-in-shadow-dom',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-235',
        input: "d235.example.com#%#//scriptlet('remove-node-text')",
        spec: ['SCRIPTLET-adg-remove-node-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d235.example.com'],
            args: ['remove-node-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-node-text',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-236',
        input: "d236.example.com#%#//scriptlet('remove-request-query-parameter')",
        spec: ['SCRIPTLET-adg-remove-request-query-parameter'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d236.example.com'],
            args: ['remove-request-query-parameter'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-request-query-parameter',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-237',
        input: "d237.example.com#%#//scriptlet('scorecardresearch-beacon')",
        spec: ['SCRIPTLET-adg-scorecardresearch-beacon'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d237.example.com'],
            args: ['scorecardresearch-beacon'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'scorecardresearch-beacon',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-238',
        input: "d238.example.com#%#//scriptlet('set-attr')",
        spec: ['SCRIPTLET-adg-set-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d238.example.com'],
            args: ['set-attr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-attr',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-239',
        input: "d239.example.com#%#//scriptlet('set-constant')",
        spec: ['SCRIPTLET-adg-set-constant'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d239.example.com'],
            args: ['set-constant'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-constant',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-240',
        input: "d240.example.com#%#//scriptlet('set-cookie-reload')",
        spec: ['SCRIPTLET-adg-set-cookie-reload'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d240.example.com'],
            args: ['set-cookie-reload'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-cookie-reload',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-241',
        input: "d241.example.com#%#//scriptlet('set-cookie')",
        spec: ['SCRIPTLET-adg-set-cookie'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d241.example.com'],
            args: ['set-cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-cookie',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-242',
        input: "d242.example.com#%#//scriptlet('set-local-storage-item')",
        spec: ['SCRIPTLET-adg-set-local-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d242.example.com'],
            args: ['set-local-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-local-storage-item',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-243',
        input: "d243.example.com#%#//scriptlet('set-popads-dummy')",
        spec: ['SCRIPTLET-adg-set-popads-dummy'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d243.example.com'],
            args: ['set-popads-dummy'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-popads-dummy',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-244',
        input: "d244.example.com#%#//scriptlet('set-session-storage-item')",
        spec: ['SCRIPTLET-adg-set-session-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d244.example.com'],
            args: ['set-session-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-session-storage-item',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-245',
        input: "d245.example.com#%#//scriptlet('spoof-css')",
        spec: ['SCRIPTLET-adg-spoof-css'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d245.example.com'],
            args: ['spoof-css'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'spoof-css',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-246',
        input: "d246.example.com#%#//scriptlet('xml-prune')",
        spec: ['SCRIPTLET-adg-xml-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d246.example.com'],
            args: ['xml-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'xml-prune',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-247',
        input: "d247.example.com#%#//scriptlet('trusted-click-element')",
        spec: ['SCRIPTLET-adg-trusted-click-element'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d247.example.com'],
            args: ['trusted-click-element'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-click-element',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-248',
        input: "d248.example.com#%#//scriptlet('trusted-create-element')",
        spec: ['SCRIPTLET-adg-trusted-create-element'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d248.example.com'],
            args: ['trusted-create-element'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-create-element',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-249',
        input: "d249.example.com#%#//scriptlet('trusted-dispatch-event')",
        spec: ['SCRIPTLET-adg-trusted-dispatch-event'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d249.example.com'],
            args: ['trusted-dispatch-event'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-dispatch-event',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-250',
        input: "d250.example.com#%#//scriptlet('trusted-json-set-fetch-response')",
        spec: ['SCRIPTLET-adg-trusted-json-set-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d250.example.com'],
            args: ['trusted-json-set-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-json-set-fetch-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-251',
        input: "d251.example.com#%#//scriptlet('trusted-json-set-xhr-response')",
        spec: ['SCRIPTLET-adg-trusted-json-set-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d251.example.com'],
            args: ['trusted-json-set-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-json-set-xhr-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-252',
        input: "d252.example.com#%#//scriptlet('trusted-json-set')",
        spec: ['SCRIPTLET-adg-trusted-json-set'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d252.example.com'],
            args: ['trusted-json-set'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-json-set',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-253',
        input: "d253.example.com#%#//scriptlet('trusted-prevent-xhr')",
        spec: ['SCRIPTLET-adg-trusted-prevent-xhr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d253.example.com'],
            args: ['trusted-prevent-xhr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prevent-xhr',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-254',
        input: "d254.example.com#%#//scriptlet('trusted-prune-inbound-object')",
        spec: ['SCRIPTLET-adg-trusted-prune-inbound-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d254.example.com'],
            args: ['trusted-prune-inbound-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prune-inbound-object',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-255',
        input: "d255.example.com#%#//scriptlet('trusted-replace-argument')",
        spec: ['SCRIPTLET-adg-trusted-replace-argument'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d255.example.com'],
            args: ['trusted-replace-argument'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-argument',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-256',
        input: "d256.example.com#%#//scriptlet('trusted-replace-fetch-response')",
        spec: ['SCRIPTLET-adg-trusted-replace-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d256.example.com'],
            args: ['trusted-replace-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-fetch-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-257',
        input: "d257.example.com#%#//scriptlet('trusted-replace-node-text')",
        spec: ['SCRIPTLET-adg-trusted-replace-node-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d257.example.com'],
            args: ['trusted-replace-node-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-node-text',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-258',
        input: "d258.example.com#%#//scriptlet('trusted-replace-outbound-text')",
        spec: ['SCRIPTLET-adg-trusted-replace-outbound-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d258.example.com'],
            args: ['trusted-replace-outbound-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-outbound-text',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-259',
        input: "d259.example.com#%#//scriptlet('trusted-replace-xhr-response')",
        spec: ['SCRIPTLET-adg-trusted-replace-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d259.example.com'],
            args: ['trusted-replace-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-xhr-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-260',
        input: "d260.example.com#%#//scriptlet('trusted-set-attr')",
        spec: ['SCRIPTLET-adg-trusted-set-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d260.example.com'],
            args: ['trusted-set-attr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-attr',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-261',
        input: "d261.example.com#%#//scriptlet('trusted-set-constant')",
        spec: ['SCRIPTLET-adg-trusted-set-constant'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d261.example.com'],
            args: ['trusted-set-constant'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-constant',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-262',
        input: "d262.example.com#%#//scriptlet('trusted-set-cookie-reload')",
        spec: ['SCRIPTLET-adg-trusted-set-cookie-reload'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d262.example.com'],
            args: ['trusted-set-cookie-reload'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-cookie-reload',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-263',
        input: "d263.example.com#%#//scriptlet('trusted-set-cookie')",
        spec: ['SCRIPTLET-adg-trusted-set-cookie'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d263.example.com'],
            args: ['trusted-set-cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-cookie',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-264',
        input: "d264.example.com#%#//scriptlet('trusted-set-local-storage-item')",
        spec: ['SCRIPTLET-adg-trusted-set-local-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d264.example.com'],
            args: ['trusted-set-local-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-local-storage-item',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-265',
        input: "d265.example.com#%#//scriptlet('trusted-set-session-storage-item')",
        spec: ['SCRIPTLET-adg-trusted-set-session-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d265.example.com'],
            args: ['trusted-set-session-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-session-storage-item',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-266',
        input: "d266.example.com#%#//scriptlet('trusted-suppress-native-method')",
        spec: ['SCRIPTLET-adg-trusted-suppress-native-method'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d266.example.com'],
            args: ['trusted-suppress-native-method'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-suppress-native-method',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-267',
        input: 'd267.example.com##+js(abort-current-script)',
        spec: ['SCRIPTLET-ubo-abort-current-script'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d267.example.com'],
            args: ['abort-current-script'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-current-script',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'acs',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-current-inline-script',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'acis',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-268',
        input: 'd268.example.com##+js(abort-on-property-read)',
        spec: ['SCRIPTLET-ubo-abort-on-property-read'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d268.example.com'],
            args: ['abort-on-property-read'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-property-read',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'aopr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-269',
        input: 'd269.example.com##+js(abort-on-property-write)',
        spec: ['SCRIPTLET-ubo-abort-on-property-write'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d269.example.com'],
            args: ['abort-on-property-write'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-property-write',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'aopw',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-270',
        input: 'd270.example.com##+js(abort-on-stack-trace)',
        spec: ['SCRIPTLET-ubo-abort-on-stack-trace'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d270.example.com'],
            args: ['abort-on-stack-trace'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-stack-trace',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'aost',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-271',
        input: 'd271.example.com##+js(addEventListener-defuser)',
        spec: ['SCRIPTLET-ubo-addEventListener-defuser'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d271.example.com'],
            args: ['addEventListener-defuser'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'addEventListener-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'aeld',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-addEventListener',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-272',
        input: 'd272.example.com##+js(addEventListener-logger)',
        spec: ['SCRIPTLET-ubo-addEventListener-logger'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d272.example.com'],
            args: ['addEventListener-logger'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'addEventListener-logger',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'aell',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-273',
        input: 'd273.example.com##+js(trusted-click-element)',
        spec: ['SCRIPTLET-ubo-trusted-click-element'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d273.example.com'],
            args: ['trusted-click-element'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-click-element',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-274',
        input: 'd274.example.com##+js(set-constant)',
        spec: ['SCRIPTLET-ubo-set-constant'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d274.example.com'],
            args: ['set-constant'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-constant',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'set',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-275',
        input: 'd275.example.com##+js(trusted-set-constant)',
        spec: ['SCRIPTLET-ubo-trusted-set-constant'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d275.example.com'],
            args: ['trusted-set-constant'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-constant',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-276',
        input: 'd276.example.com##+js(trusted-suppress-native-method)',
        spec: ['SCRIPTLET-ubo-trusted-suppress-native-method'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d276.example.com'],
            args: ['trusted-suppress-native-method'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-suppress-native-method',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-277',
        input: 'd277.example.com##+js(trusted-override-element-method)',
        spec: ['SCRIPTLET-ubo-trusted-override-element-method'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d277.example.com'],
            args: ['trusted-override-element-method'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-override-element-method',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-278',
        input: 'd278.example.com##+js(trusted-prevent-dom-bypass)',
        spec: ['SCRIPTLET-ubo-trusted-prevent-dom-bypass'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d278.example.com'],
            args: ['trusted-prevent-dom-bypass'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prevent-dom-bypass',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-279',
        input: 'd279.example.com##+js(set-cookie)',
        spec: ['SCRIPTLET-ubo-set-cookie'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d279.example.com'],
            args: ['set-cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-cookie',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-280',
        input: 'd280.example.com##+js(set-cookie-reload)',
        spec: ['SCRIPTLET-ubo-set-cookie-reload'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d280.example.com'],
            args: ['set-cookie-reload'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-cookie-reload',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-281',
        input: 'd281.example.com##+js(trusted-set-cookie)',
        spec: ['SCRIPTLET-ubo-trusted-set-cookie'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d281.example.com'],
            args: ['trusted-set-cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-cookie',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-282',
        input: 'd282.example.com##+js(trusted-set-cookie-reload)',
        spec: ['SCRIPTLET-ubo-trusted-set-cookie-reload'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d282.example.com'],
            args: ['trusted-set-cookie-reload'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-cookie-reload',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-283',
        input: 'd283.example.com##+js(remove-cookie)',
        spec: ['SCRIPTLET-ubo-remove-cookie'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d283.example.com'],
            args: ['remove-cookie'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-cookie',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'cookie-remover',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-284',
        input: 'd284.example.com##+js(set-local-storage-item)',
        spec: ['SCRIPTLET-ubo-set-local-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d284.example.com'],
            args: ['set-local-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-local-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-285',
        input: 'd285.example.com##+js(trusted-set-local-storage-item)',
        spec: ['SCRIPTLET-ubo-trusted-set-local-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d285.example.com'],
            args: ['trusted-set-local-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-local-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-286',
        input: 'd286.example.com##+js(call-nothrow)',
        spec: ['SCRIPTLET-ubo-call-nothrow'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d286.example.com'],
            args: ['call-nothrow'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'call-nothrow',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-287',
        input: 'd287.example.com##+js(prevent-setInterval)',
        spec: ['SCRIPTLET-ubo-prevent-setInterval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d287.example.com'],
            args: ['prevent-setInterval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-setInterval',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-setInterval-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nosiif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'setInterval-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-288',
        input: 'd288.example.com##+js(prevent-setTimeout)',
        spec: ['SCRIPTLET-ubo-prevent-setTimeout'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d288.example.com'],
            args: ['prevent-setTimeout'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-setTimeout',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-setTimeout-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nostif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'setTimeout-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-289',
        input: 'd289.example.com##+js(adjust-setInterval)',
        spec: ['SCRIPTLET-ubo-adjust-setInterval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d289.example.com'],
            args: ['adjust-setInterval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'adjust-setInterval',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nano-setInterval-booster',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nano-sib',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-290',
        input: 'd290.example.com##+js(adjust-setTimeout)',
        spec: ['SCRIPTLET-ubo-adjust-setTimeout'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d290.example.com'],
            args: ['adjust-setTimeout'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'adjust-setTimeout',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nano-setTimeout-booster',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nano-stb',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-291',
        input: 'd291.example.com##+js(trusted-create-HTML)',
        spec: ['SCRIPTLET-ubo-trusted-create-HTML'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d291.example.com'],
            args: ['trusted-create-HTML'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-create-HTML',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-292',
        input: 'd292.example.com##+js(prevent-innerHTML)',
        spec: ['SCRIPTLET-ubo-prevent-innerHTML'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d292.example.com'],
            args: ['prevent-innerHTML'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-innerHTML',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-293',
        input: 'd293.example.com##+js(prevent-xhr)',
        spec: ['SCRIPTLET-ubo-prevent-xhr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d293.example.com'],
            args: ['prevent-xhr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-xhr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-xhr-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-294',
        input: 'd294.example.com##+js(trusted-prevent-xhr)',
        spec: ['SCRIPTLET-ubo-trusted-prevent-xhr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d294.example.com'],
            args: ['trusted-prevent-xhr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prevent-xhr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-295',
        input: 'd295.example.com##+js(prevent-fetch)',
        spec: ['SCRIPTLET-ubo-prevent-fetch'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d295.example.com'],
            args: ['prevent-fetch'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-fetch',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-fetch-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-296',
        input: 'd296.example.com##+js(trusted-prevent-fetch)',
        spec: ['SCRIPTLET-ubo-trusted-prevent-fetch'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d296.example.com'],
            args: ['trusted-prevent-fetch'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prevent-fetch',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-297',
        input: 'd297.example.com##+js(trusted-replace-xhr-response)',
        spec: ['SCRIPTLET-ubo-trusted-replace-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d297.example.com'],
            args: ['trusted-replace-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-xhr-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-298',
        input: 'd298.example.com##+js(trusted-replace-fetch-response)',
        spec: ['SCRIPTLET-ubo-trusted-replace-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d298.example.com'],
            args: ['trusted-replace-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-fetch-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-rpfr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-299',
        input: 'd299.example.com##+js(trusted-replace-argument)',
        spec: ['SCRIPTLET-ubo-trusted-replace-argument'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d299.example.com'],
            args: ['trusted-replace-argument'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-argument',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-300',
        input: 'd300.example.com##+js(set-attr)',
        spec: ['SCRIPTLET-ubo-set-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d300.example.com'],
            args: ['set-attr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-attr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-301',
        input: 'd301.example.com##+js(trusted-set-attr)',
        spec: ['SCRIPTLET-ubo-trusted-set-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d301.example.com'],
            args: ['trusted-set-attr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-attr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-302',
        input: 'd302.example.com##+js(remove-attr)',
        spec: ['SCRIPTLET-ubo-remove-attr'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d302.example.com'],
            args: ['remove-attr'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-attr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'ra',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-303',
        input: 'd303.example.com##+js(remove-class)',
        spec: ['SCRIPTLET-ubo-remove-class'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d303.example.com'],
            args: ['remove-class'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-class',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'rc',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-304',
        input: 'd304.example.com##+js(remove-node-text)',
        spec: ['SCRIPTLET-ubo-remove-node-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d304.example.com'],
            args: ['remove-node-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-node-text',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'rmnt',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-305',
        input: 'd305.example.com##+js(trusted-replace-node-text)',
        spec: ['SCRIPTLET-ubo-trusted-replace-node-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d305.example.com'],
            args: ['trusted-replace-node-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-node-text',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-rpnt',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-node-text',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'rpnt',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-306',
        input: 'd306.example.com##+js(trusted-replace-outbound-text)',
        spec: ['SCRIPTLET-ubo-trusted-replace-outbound-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d306.example.com'],
            args: ['trusted-replace-outbound-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-replace-outbound-text',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-rpot',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-307',
        input: 'd307.example.com##+js(spoof-css)',
        spec: ['SCRIPTLET-ubo-spoof-css'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d307.example.com'],
            args: ['spoof-css'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'spoof-css',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-308',
        input: 'd308.example.com##+js(prevent-canvas)',
        spec: ['SCRIPTLET-ubo-prevent-canvas'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d308.example.com'],
            args: ['prevent-canvas'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-canvas',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-309',
        input: 'd309.example.com##+js(prevent-dialog)',
        spec: ['SCRIPTLET-ubo-prevent-dialog'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d309.example.com'],
            args: ['prevent-dialog'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-dialog',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-310',
        input: 'd310.example.com##+js(href-sanitizer)',
        spec: ['SCRIPTLET-ubo-href-sanitizer'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d310.example.com'],
            args: ['href-sanitizer'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'href-sanitizer',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-311',
        input: 'd311.example.com##+js(disable-newtab-links)',
        spec: ['SCRIPTLET-ubo-disable-newtab-links'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d311.example.com'],
            args: ['disable-newtab-links'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'disable-newtab-links',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-312',
        input: 'd312.example.com##+js(close-window)',
        spec: ['SCRIPTLET-ubo-close-window'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d312.example.com'],
            args: ['close-window'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'close-window',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'window-close-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-313',
        input: 'd313.example.com##+js(prevent-window-open)',
        spec: ['SCRIPTLET-ubo-prevent-window-open'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d313.example.com'],
            args: ['prevent-window-open'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-window-open',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nowoif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-window-open-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'window.open-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-314',
        input: 'd314.example.com##+js(trusted-prune-inbound-object)',
        spec: ['SCRIPTLET-ubo-trusted-prune-inbound-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d314.example.com'],
            args: ['trusted-prune-inbound-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prune-inbound-object',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-315',
        input: 'd315.example.com##+js(trusted-prune-outbound-object)',
        spec: ['SCRIPTLET-ubo-trusted-prune-outbound-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d315.example.com'],
            args: ['trusted-prune-outbound-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-prune-outbound-object',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-316',
        input: 'd316.example.com##+js(json-prune)',
        spec: ['SCRIPTLET-ubo-json-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d316.example.com'],
            args: ['json-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-317',
        input: 'd317.example.com##+js(json-prune-fetch-response)',
        spec: ['SCRIPTLET-ubo-json-prune-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d317.example.com'],
            args: ['json-prune-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune-fetch-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-318',
        input: 'd318.example.com##+js(json-prune-xhr-response)',
        spec: ['SCRIPTLET-ubo-json-prune-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d318.example.com'],
            args: ['json-prune-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune-xhr-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-319',
        input: 'd319.example.com##+js(evaldata-prune)',
        spec: ['SCRIPTLET-ubo-evaldata-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d319.example.com'],
            args: ['evaldata-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'evaldata-prune',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-320',
        input: 'd320.example.com##+js(xml-prune)',
        spec: ['SCRIPTLET-ubo-xml-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d320.example.com'],
            args: ['xml-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'xml-prune',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-321',
        input: 'd321.example.com##+js(m3u-prune)',
        spec: ['SCRIPTLET-ubo-m3u-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d321.example.com'],
            args: ['m3u-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'm3u-prune',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-322',
        input: 'd322.example.com##+js(noeval)',
        spec: ['SCRIPTLET-ubo-noeval'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d322.example.com'],
            args: ['noeval'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'noeval',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-323',
        input: 'd323.example.com##+js(noeval-silent)',
        spec: ['SCRIPTLET-ubo-noeval-silent'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d323.example.com'],
            args: ['noeval-silent'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'noeval-silent',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-324',
        input: 'd324.example.com##+js(noeval-if)',
        spec: ['SCRIPTLET-ubo-noeval-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d324.example.com'],
            args: ['noeval-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'noeval-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-eval-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-325',
        input: 'd325.example.com##+js(no-floc)',
        spec: ['SCRIPTLET-ubo-no-floc'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d325.example.com'],
            args: ['no-floc'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-floc',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-326',
        input: 'd326.example.com##+js(prevent-requestAnimationFrame)',
        spec: ['SCRIPTLET-ubo-prevent-requestAnimationFrame'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d326.example.com'],
            args: ['prevent-requestAnimationFrame'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-requestAnimationFrame',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-requestAnimationFrame-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'norafif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-327',
        input: 'd327.example.com##+js(nowebrtc)',
        spec: ['SCRIPTLET-ubo-nowebrtc'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d327.example.com'],
            args: ['nowebrtc'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'nowebrtc',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-328',
        input: 'd328.example.com##+js(webrtc-if)',
        spec: ['SCRIPTLET-ubo-webrtc-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d328.example.com'],
            args: ['webrtc-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'webrtc-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-329',
        input: 'd329.example.com##+js(window.name-defuser)',
        spec: ['SCRIPTLET-ubo-window.name-defuser'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d329.example.com'],
            args: ['window.name-defuser'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'window.name-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-330',
        input: 'd330.example.com##+js(prevent-refresh)',
        spec: ['SCRIPTLET-ubo-prevent-refresh'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d330.example.com'],
            args: ['prevent-refresh'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-refresh',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'refresh-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-331',
        input: 'd331.example.com##+js(overlay-buster)',
        spec: ['SCRIPTLET-ubo-overlay-buster'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d331.example.com'],
            args: ['overlay-buster'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'overlay-buster',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-332',
        input: 'd332.example.com##+js(alert-buster)',
        spec: ['SCRIPTLET-ubo-alert-buster'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d332.example.com'],
            args: ['alert-buster'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'alert-buster',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-333',
        input: 'd333.example.com##+js(json-edit)',
        spec: ['SCRIPTLET-ubo-json-edit'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d333.example.com'],
            args: ['json-edit'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-334',
        input: 'd334.example.com##+js(json-edit-xhr-response)',
        spec: ['SCRIPTLET-ubo-json-edit-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d334.example.com'],
            args: ['json-edit-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit-xhr-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-335',
        input: 'd335.example.com##+js(json-edit-xhr-request)',
        spec: ['SCRIPTLET-ubo-json-edit-xhr-request'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d335.example.com'],
            args: ['json-edit-xhr-request'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit-xhr-request',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-336',
        input: 'd336.example.com##+js(json-edit-fetch-response)',
        spec: ['SCRIPTLET-ubo-json-edit-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d336.example.com'],
            args: ['json-edit-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit-fetch-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-337',
        input: 'd337.example.com##+js(json-edit-fetch-request)',
        spec: ['SCRIPTLET-ubo-json-edit-fetch-request'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d337.example.com'],
            args: ['json-edit-fetch-request'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit-fetch-request',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-338',
        input: 'd338.example.com##+js(ampproject_v0)',
        spec: ['SCRIPTLET-ubo-ampproject_v0'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d338.example.com'],
            args: ['ampproject_v0'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'ampproject_v0',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-339',
        input: 'd339.example.com##+js(fingerprint2)',
        spec: ['SCRIPTLET-ubo-fingerprint2'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d339.example.com'],
            args: ['fingerprint2'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'fingerprint2',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-340',
        input: 'd340.example.com##+js(fingerprint3)',
        spec: ['SCRIPTLET-ubo-fingerprint3'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d340.example.com'],
            args: ['fingerprint3'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'fingerprint3',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-341',
        input: 'd341.example.com##+js(nobab)',
        spec: ['SCRIPTLET-ubo-nobab'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d341.example.com'],
            args: ['nobab'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'nobab',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-342',
        input: 'd342.example.com##+js(nobab2)',
        spec: ['SCRIPTLET-ubo-nobab2'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d342.example.com'],
            args: ['nobab2'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'nobab2',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-343',
        input: 'd343.example.com##+js(nofab)',
        spec: ['SCRIPTLET-ubo-nofab'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d343.example.com'],
            args: ['nofab'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'nofab',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-344',
        input: 'd344.example.com##+js(popads-dummy)',
        spec: ['SCRIPTLET-ubo-popads-dummy'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d344.example.com'],
            args: ['popads-dummy'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'popads-dummy',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-345',
        input: 'd345.example.com##+js(popads)',
        spec: ['SCRIPTLET-ubo-popads'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d345.example.com'],
            args: ['popads'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'popads',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-346',
        input: 'd346.example.com##+js(prebid-ads)',
        spec: ['SCRIPTLET-ubo-prebid-ads'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d346.example.com'],
            args: ['prebid-ads'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prebid-ads',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-347',
        input: '||d347.example.com^$redirect=1x1.gif',
        spec: ['REDIRECT-ubo-1x1.gif'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d347.example.com^',
            modifiers: ['redirect=1x1.gif'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '1x1.gif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-348',
        input: '||d348.example.com^$redirect=2x2.png',
        spec: ['REDIRECT-ubo-2x2.png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d348.example.com^',
            modifiers: ['redirect=2x2.png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '2x2.png',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-349',
        input: '||d349.example.com^$redirect=3x2.png',
        spec: ['REDIRECT-ubo-3x2.png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d349.example.com^',
            modifiers: ['redirect=3x2.png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '3x2.png',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-350',
        input: '||d350.example.com^$redirect=32x32.png',
        spec: ['REDIRECT-ubo-32x32.png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d350.example.com^',
            modifiers: ['redirect=32x32.png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '32x32.png',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-351',
        input: '||d351.example.com^$redirect=noop.css',
        spec: ['REDIRECT-ubo-noop.css'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d351.example.com^',
            modifiers: ['redirect=noop.css'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop.css',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-352',
        input: '||d352.example.com^$redirect=noop.html',
        spec: ['REDIRECT-ubo-noop.html'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d352.example.com^',
            modifiers: ['redirect=noop.html'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop.html',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Redirect,
                name: 'noopframe',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-353',
        input: '||d353.example.com^$redirect=noop.js',
        spec: ['REDIRECT-ubo-noop.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d353.example.com^',
            modifiers: ['redirect=noop.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-354',
        input: '||d354.example.com^$redirect=noop.json',
        spec: ['REDIRECT-ubo-noop.json'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d354.example.com^',
            modifiers: ['redirect=noop.json'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop.json',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-355',
        input: '||d355.example.com^$redirect=noop.txt',
        spec: ['REDIRECT-ubo-noop.txt'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d355.example.com^',
            modifiers: ['redirect=noop.txt'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop.txt',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-356',
        input: '||d356.example.com^$redirect=noop-0.1s.mp3',
        spec: ['REDIRECT-ubo-noop-0.1s.mp3'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d356.example.com^',
            modifiers: ['redirect=noop-0.1s.mp3'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-0.1s.mp3',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-357',
        input: '||d357.example.com^$redirect=noop-0.5s.mp3',
        spec: ['REDIRECT-ubo-noop-0.5s.mp3'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d357.example.com^',
            modifiers: ['redirect=noop-0.5s.mp3'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-0.5s.mp3',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-358',
        input: '||d358.example.com^$redirect=noop-1s.mp4',
        spec: ['REDIRECT-ubo-noop-1s.mp4'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d358.example.com^',
            modifiers: ['redirect=noop-1s.mp4'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-1s.mp4',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-359',
        input: '||d359.example.com^$redirect=noop-vast2.xml',
        spec: ['REDIRECT-ubo-noop-vast2.xml'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d359.example.com^',
            modifiers: ['redirect=noop-vast2.xml'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-vast2.xml',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-360',
        input: '||d360.example.com^$redirect=noop-vast3.xml',
        spec: ['REDIRECT-ubo-noop-vast3.xml'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d360.example.com^',
            modifiers: ['redirect=noop-vast3.xml'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-vast3.xml',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-361',
        input: '||d361.example.com^$redirect=noop-vast4.xml',
        spec: ['REDIRECT-ubo-noop-vast4.xml'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d361.example.com^',
            modifiers: ['redirect=noop-vast4.xml'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-vast4.xml',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-362',
        input: '||d362.example.com^$redirect=noop-vmap1.xml',
        spec: ['REDIRECT-ubo-noop-vmap1.xml'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d362.example.com^',
            modifiers: ['redirect=noop-vmap1.xml'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noop-vmap1.xml',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-363',
        input: '||d363.example.com^$redirect=none',
        spec: ['REDIRECT-ubo-none'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d363.example.com^',
            modifiers: ['redirect=none'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'none',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-364',
        input: '||d364.example.com^$redirect=click2load.html',
        spec: ['REDIRECT-ubo-click2load.html'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d364.example.com^',
            modifiers: ['redirect=click2load.html'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'click2load.html',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-365',
        input: '||d365.example.com^$redirect=amazon_ads.js',
        spec: ['REDIRECT-ubo-amazon_ads.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d365.example.com^',
            modifiers: ['redirect=amazon_ads.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'amazon_ads.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-366',
        input: '||d366.example.com^$redirect=amazon_apstag.js',
        spec: ['REDIRECT-ubo-amazon_apstag.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d366.example.com^',
            modifiers: ['redirect=amazon_apstag.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'amazon_apstag.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-367',
        input: '||d367.example.com^$redirect=doubleclick_instream_ad_status',
        spec: ['REDIRECT-ubo-doubleclick_instream_ad_status'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d367.example.com^',
            modifiers: ['redirect=doubleclick_instream_ad_status'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'doubleclick_instream_ad_status',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-368',
        input: '||d368.example.com^$redirect=google-analytics_ga.js',
        spec: ['REDIRECT-ubo-google-analytics_ga.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d368.example.com^',
            modifiers: ['redirect=google-analytics_ga.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-analytics_ga.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-369',
        input: '||d369.example.com^$redirect=google-analytics_analytics.js',
        spec: ['REDIRECT-ubo-google-analytics_analytics.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d369.example.com^',
            modifiers: ['redirect=google-analytics_analytics.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-analytics_analytics.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-370',
        input: '||d370.example.com^$redirect=google-analytics_inpage_linkid.js',
        spec: ['REDIRECT-ubo-google-analytics_inpage_linkid.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d370.example.com^',
            modifiers: ['redirect=google-analytics_inpage_linkid.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-analytics_inpage_linkid.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-371',
        input: '||d371.example.com^$redirect=google-analytics_cx_api.js',
        spec: ['REDIRECT-ubo-google-analytics_cx_api.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d371.example.com^',
            modifiers: ['redirect=google-analytics_cx_api.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-analytics_cx_api.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-372',
        input: '||d372.example.com^$redirect=google-ima.js',
        spec: ['REDIRECT-ubo-google-ima.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d372.example.com^',
            modifiers: ['redirect=google-ima.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-ima.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-373',
        input: '||d373.example.com^$redirect=googletagservices_gpt.js',
        spec: ['REDIRECT-ubo-googletagservices_gpt.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d373.example.com^',
            modifiers: ['redirect=googletagservices_gpt.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'googletagservices_gpt.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-374',
        input: '||d374.example.com^$redirect=googletagmanager_gtm.js',
        spec: ['REDIRECT-ubo-googletagmanager_gtm.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d374.example.com^',
            modifiers: ['redirect=googletagmanager_gtm.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'googletagmanager_gtm.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-375',
        input: '||d375.example.com^$redirect=googlesyndication_adsbygoogle.js',
        spec: ['REDIRECT-ubo-googlesyndication_adsbygoogle.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d375.example.com^',
            modifiers: ['redirect=googlesyndication_adsbygoogle.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'googlesyndication_adsbygoogle.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-376',
        input: '||d376.example.com^$redirect=scorecardresearch_beacon.js',
        spec: ['REDIRECT-ubo-scorecardresearch_beacon.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d376.example.com^',
            modifiers: ['redirect=scorecardresearch_beacon.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'scorecardresearch_beacon.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-377',
        input: '||d377.example.com^$redirect=outbrain-widget.js',
        spec: ['REDIRECT-ubo-outbrain-widget.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d377.example.com^',
            modifiers: ['redirect=outbrain-widget.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'outbrain-widget.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-378',
        input: '||d378.example.com^$redirect=hd-main.js',
        spec: ['REDIRECT-ubo-hd-main.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d378.example.com^',
            modifiers: ['redirect=hd-main.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'hd-main.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-379',
        input: 'd379.example.com##+js(edit-outbound-object)',
        spec: ['SCRIPTLET-ubo-edit-outbound-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d379.example.com'],
            args: ['edit-outbound-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'edit-outbound-object',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-380',
        input: 'd380.example.com##+js(edit-inbound-object)',
        spec: ['SCRIPTLET-ubo-edit-inbound-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d380.example.com'],
            args: ['edit-inbound-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'edit-inbound-object',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-381',
        input: 'd381.example.com##+js(edit-this-object)',
        spec: ['SCRIPTLET-ubo-edit-this-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d381.example.com'],
            args: ['edit-this-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'edit-this-object',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-382',
        input: 'd382.example.com##+js(edit-element-object)',
        spec: ['SCRIPTLET-ubo-edit-element-object'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d382.example.com'],
            args: ['edit-element-object'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'edit-element-object',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-383',
        input: 'd383.example.com##+js(jsonl-edit-xhr-response)',
        spec: ['SCRIPTLET-ubo-jsonl-edit-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d383.example.com'],
            args: ['jsonl-edit-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'jsonl-edit-xhr-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-384',
        input: 'd384.example.com##+js(jsonl-edit-fetch-response)',
        spec: ['SCRIPTLET-ubo-jsonl-edit-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d384.example.com'],
            args: ['jsonl-edit-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'jsonl-edit-fetch-response',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-385',
        input: '||d385.example.com^$redirect=1x1-transparent.gif',
        spec: ['REDIRECT-adg-1x1-transparent.gif'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d385.example.com^',
            modifiers: ['redirect=1x1-transparent.gif'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '1x1-transparent.gif',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-386',
        input: '||d386.example.com^$redirect=2x2-transparent.png',
        spec: ['REDIRECT-adg-2x2-transparent.png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d386.example.com^',
            modifiers: ['redirect=2x2-transparent.png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '2x2-transparent.png',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-387',
        input: '||d387.example.com^$redirect=3x2-transparent.png',
        spec: ['REDIRECT-adg-3x2-transparent.png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d387.example.com^',
            modifiers: ['redirect=3x2-transparent.png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '3x2-transparent.png',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-388',
        input: '||d388.example.com^$redirect=32x32-transparent.png',
        spec: ['REDIRECT-adg-32x32-transparent.png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d388.example.com^',
            modifiers: ['redirect=32x32-transparent.png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '32x32-transparent.png',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-389',
        input: '||d389.example.com^$redirect=noopframe',
        spec: ['REDIRECT-adg-noopframe'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d389.example.com^',
            modifiers: ['redirect=noopframe'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopframe',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-390',
        input: '||d390.example.com^$redirect=noopcss',
        spec: ['REDIRECT-adg-noopcss'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d390.example.com^',
            modifiers: ['redirect=noopcss'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopcss',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-391',
        input: '||d391.example.com^$redirect=noopjs',
        spec: ['REDIRECT-adg-noopjs'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d391.example.com^',
            modifiers: ['redirect=noopjs'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopjs',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-392',
        input: '||d392.example.com^$redirect=noopjson',
        spec: ['REDIRECT-adg-noopjson'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d392.example.com^',
            modifiers: ['redirect=noopjson'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopjson',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-393',
        input: '||d393.example.com^$redirect=nooptext',
        spec: ['REDIRECT-adg-nooptext'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d393.example.com^',
            modifiers: ['redirect=nooptext'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'nooptext',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-394',
        input: '||d394.example.com^$redirect=empty',
        spec: ['REDIRECT-adg-empty'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d394.example.com^',
            modifiers: ['redirect=empty'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'empty',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-395',
        input: '||d395.example.com^$redirect=noopvmap-1.0',
        spec: ['REDIRECT-adg-noopvmap-1.0'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d395.example.com^',
            modifiers: ['redirect=noopvmap-1.0'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopvmap-1.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-396',
        input: '||d396.example.com^$redirect=noopvast-2.0',
        spec: ['REDIRECT-adg-noopvast-2.0'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d396.example.com^',
            modifiers: ['redirect=noopvast-2.0'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopvast-2.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-397',
        input: '||d397.example.com^$redirect=noopvast-3.0',
        spec: ['REDIRECT-adg-noopvast-3.0'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d397.example.com^',
            modifiers: ['redirect=noopvast-3.0'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopvast-3.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-398',
        input: '||d398.example.com^$redirect=noopvast-4.0',
        spec: ['REDIRECT-adg-noopvast-4.0'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d398.example.com^',
            modifiers: ['redirect=noopvast-4.0'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopvast-4.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-399',
        input: '||d399.example.com^$redirect=noopmp3-0.1s',
        spec: ['REDIRECT-adg-noopmp3-0.1s'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d399.example.com^',
            modifiers: ['redirect=noopmp3-0.1s'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopmp3-0.1s',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-400',
        input: '||d400.example.com^$redirect=noopmp4-1s',
        spec: ['REDIRECT-adg-noopmp4-1s'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d400.example.com^',
            modifiers: ['redirect=noopmp4-1s'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noopmp4-1s',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-401',
        input: '||d401.example.com^$redirect=amazon-apstag',
        spec: ['REDIRECT-adg-amazon-apstag'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d401.example.com^',
            modifiers: ['redirect=amazon-apstag'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'amazon-apstag',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-402',
        input: '||d402.example.com^$redirect=ati-smarttag',
        spec: ['REDIRECT-adg-ati-smarttag'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d402.example.com^',
            modifiers: ['redirect=ati-smarttag'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'ati-smarttag',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-403',
        input: '||d403.example.com^$redirect=didomi-loader',
        spec: ['REDIRECT-adg-didomi-loader'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d403.example.com^',
            modifiers: ['redirect=didomi-loader'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'didomi-loader',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-404',
        input: '||d404.example.com^$redirect=fingerprintjs2',
        spec: ['REDIRECT-adg-fingerprintjs2'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d404.example.com^',
            modifiers: ['redirect=fingerprintjs2'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'fingerprintjs2',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-405',
        input: '||d405.example.com^$redirect=fingerprintjs3',
        spec: ['REDIRECT-adg-fingerprintjs3'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d405.example.com^',
            modifiers: ['redirect=fingerprintjs3'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'fingerprintjs3',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-406',
        input: '||d406.example.com^$redirect=freewheel-admanager',
        spec: ['REDIRECT-adg-freewheel-admanager'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d406.example.com^',
            modifiers: ['redirect=freewheel-admanager'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'freewheel-admanager',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-407',
        input: '||d407.example.com^$redirect=gemius',
        spec: ['REDIRECT-adg-gemius'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d407.example.com^',
            modifiers: ['redirect=gemius'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'gemius',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-408',
        input: '||d408.example.com^$redirect=google-analytics-ga',
        spec: ['REDIRECT-adg-google-analytics-ga'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d408.example.com^',
            modifiers: ['redirect=google-analytics-ga'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-analytics-ga',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-409',
        input: '||d409.example.com^$redirect=google-analytics',
        spec: ['REDIRECT-adg-google-analytics'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d409.example.com^',
            modifiers: ['redirect=google-analytics'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-analytics',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-410',
        input: '||d410.example.com^$redirect=google-ima3-dai',
        spec: ['REDIRECT-adg-google-ima3-dai'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d410.example.com^',
            modifiers: ['redirect=google-ima3-dai'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-ima3-dai',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-411',
        input: '||d411.example.com^$redirect=google-ima3',
        spec: ['REDIRECT-adg-google-ima3'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d411.example.com^',
            modifiers: ['redirect=google-ima3'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-ima3',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-412',
        input: '||d412.example.com^$redirect=googlesyndication-adsbygoogle',
        spec: ['REDIRECT-adg-googlesyndication-adsbygoogle'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d412.example.com^',
            modifiers: ['redirect=googlesyndication-adsbygoogle'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'googlesyndication-adsbygoogle',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-413',
        input: '||d413.example.com^$redirect=googletagservices-gpt',
        spec: ['REDIRECT-adg-googletagservices-gpt'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d413.example.com^',
            modifiers: ['redirect=googletagservices-gpt'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'googletagservices-gpt',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-414',
        input: '||d414.example.com^$redirect=matomo',
        spec: ['REDIRECT-adg-matomo'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d414.example.com^',
            modifiers: ['redirect=matomo'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'matomo',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-415',
        input: '||d415.example.com^$redirect=metrika-yandex-tag',
        spec: ['REDIRECT-adg-metrika-yandex-tag'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d415.example.com^',
            modifiers: ['redirect=metrika-yandex-tag'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'metrika-yandex-tag',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-416',
        input: '||d416.example.com^$redirect=metrika-yandex-watch',
        spec: ['REDIRECT-adg-metrika-yandex-watch'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d416.example.com^',
            modifiers: ['redirect=metrika-yandex-watch'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'metrika-yandex-watch',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-417',
        input: '||d417.example.com^$redirect=naver-wcslog',
        spec: ['REDIRECT-adg-naver-wcslog'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d417.example.com^',
            modifiers: ['redirect=naver-wcslog'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'naver-wcslog',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-418',
        input: '||d418.example.com^$redirect=noeval',
        spec: ['REDIRECT-adg-noeval'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d418.example.com^',
            modifiers: ['redirect=noeval'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noeval',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-419',
        input: '||d419.example.com^$redirect=pardot-1.0',
        spec: ['REDIRECT-adg-pardot-1.0'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d419.example.com^',
            modifiers: ['redirect=pardot-1.0'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'pardot-1.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-420',
        input: '||d420.example.com^$redirect=prebid-ads',
        spec: ['REDIRECT-adg-prebid-ads'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d420.example.com^',
            modifiers: ['redirect=prebid-ads'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prebid-ads',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-421',
        input: '||d421.example.com^$redirect=prebid',
        spec: ['REDIRECT-adg-prebid'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d421.example.com^',
            modifiers: ['redirect=prebid'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prebid',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-422',
        input: '||d422.example.com^$redirect=prevent-bab',
        spec: ['REDIRECT-adg-prevent-bab'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d422.example.com^',
            modifiers: ['redirect=prevent-bab'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prevent-bab',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-423',
        input: '||d423.example.com^$redirect=prevent-bab2',
        spec: ['REDIRECT-adg-prevent-bab2'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d423.example.com^',
            modifiers: ['redirect=prevent-bab2'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prevent-bab2',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-424',
        input: '||d424.example.com^$redirect=prevent-fab-3.2.0',
        spec: ['REDIRECT-adg-prevent-fab-3.2.0'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d424.example.com^',
            modifiers: ['redirect=prevent-fab-3.2.0'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prevent-fab-3.2.0',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-425',
        input: '||d425.example.com^$redirect=prevent-popads-net',
        spec: ['REDIRECT-adg-prevent-popads-net'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d425.example.com^',
            modifiers: ['redirect=prevent-popads-net'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prevent-popads-net',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-426',
        input: '||d426.example.com^$redirect=scorecardresearch-beacon',
        spec: ['REDIRECT-adg-scorecardresearch-beacon'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d426.example.com^',
            modifiers: ['redirect=scorecardresearch-beacon'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'scorecardresearch-beacon',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-427',
        input: '||d427.example.com^$redirect=set-popads-dummy',
        spec: ['REDIRECT-adg-set-popads-dummy'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d427.example.com^',
            modifiers: ['redirect=set-popads-dummy'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'set-popads-dummy',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-428',
        input: '||d428.example.com^$redirect=click2load.html',
        spec: ['REDIRECT-adg-click2load.html'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d428.example.com^',
            modifiers: ['redirect=click2load.html'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'click2load.html',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-429',
        input: '||d429.example.com^$rewrite=abp-resource:blank-text',
        spec: ['REDIRECT-abp-blank-text'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d429.example.com^',
            modifiers: ['rewrite=abp-resource:blank-text'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'blank-text',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-430',
        input: '||d430.example.com^$rewrite=abp-resource:blank-css',
        spec: ['REDIRECT-abp-blank-css'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d430.example.com^',
            modifiers: ['rewrite=abp-resource:blank-css'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'blank-css',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-431',
        input: '||d431.example.com^$rewrite=abp-resource:blank-js',
        spec: ['REDIRECT-abp-blank-js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d431.example.com^',
            modifiers: ['rewrite=abp-resource:blank-js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'blank-js',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-432',
        input: '||d432.example.com^$rewrite=abp-resource:blank-html',
        spec: ['REDIRECT-abp-blank-html'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d432.example.com^',
            modifiers: ['rewrite=abp-resource:blank-html'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'blank-html',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-433',
        input: '||d433.example.com^$rewrite=abp-resource:blank-mp3',
        spec: ['REDIRECT-abp-blank-mp3'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d433.example.com^',
            modifiers: ['rewrite=abp-resource:blank-mp3'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'blank-mp3',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-434',
        input: '||d434.example.com^$rewrite=abp-resource:blank-mp4',
        spec: ['REDIRECT-abp-blank-mp4'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d434.example.com^',
            modifiers: ['rewrite=abp-resource:blank-mp4'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'blank-mp4',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-435',
        input: '||d435.example.com^$rewrite=abp-resource:1x1-transparent-gif',
        spec: ['REDIRECT-abp-1x1-transparent-gif'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d435.example.com^',
            modifiers: ['rewrite=abp-resource:1x1-transparent-gif'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '1x1-transparent-gif',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-436',
        input: '||d436.example.com^$rewrite=abp-resource:2x2-transparent-png',
        spec: ['REDIRECT-abp-2x2-transparent-png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d436.example.com^',
            modifiers: ['rewrite=abp-resource:2x2-transparent-png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '2x2-transparent-png',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-437',
        input: '||d437.example.com^$rewrite=abp-resource:3x2-transparent-png',
        spec: ['REDIRECT-abp-3x2-transparent-png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d437.example.com^',
            modifiers: ['rewrite=abp-resource:3x2-transparent-png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '3x2-transparent-png',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-438',
        input: '||d438.example.com^$rewrite=abp-resource:32x32-transparent-png',
        spec: ['REDIRECT-abp-32x32-transparent-png'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d438.example.com^',
            modifiers: ['rewrite=abp-resource:32x32-transparent-png'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: '32x32-transparent-png',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-439',
        input: 'd439.example.com#$#debug',
        spec: ['SNIPPET-abp-debug'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d439.example.com'],
            args: ['debug'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'debug',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-440',
        input: 'd440.example.com#$#log',
        spec: ['SNIPPET-abp-log'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d440.example.com'],
            args: ['log'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'log',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-441',
        input: 'd441.example.com#$#profile',
        spec: ['SNIPPET-abp-profile'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d441.example.com'],
            args: ['profile'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'profile',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-442',
        input: 'd442.example.com#$#trace',
        spec: ['SNIPPET-abp-trace'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d442.example.com'],
            args: ['trace'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trace',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-443',
        input: 'd443.example.com#$#race',
        spec: ['SNIPPET-abp-race'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d443.example.com'],
            args: ['race'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'race',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-444',
        input: 'd444.example.com#$#abort-current-inline-script',
        spec: ['SNIPPET-abp-abort-current-inline-script'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d444.example.com'],
            args: ['abort-current-inline-script'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-current-inline-script',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-445',
        input: 'd445.example.com#$#abort-on-property-read',
        spec: ['SNIPPET-abp-abort-on-property-read'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d445.example.com'],
            args: ['abort-on-property-read'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-property-read',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-446',
        input: 'd446.example.com#$#abort-on-property-write',
        spec: ['SNIPPET-abp-abort-on-property-write'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d446.example.com'],
            args: ['abort-on-property-write'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-property-write',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-447',
        input: 'd447.example.com#$#abort-on-iframe-property-read',
        spec: ['SNIPPET-abp-abort-on-iframe-property-read'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d447.example.com'],
            args: ['abort-on-iframe-property-read'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-iframe-property-read',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-448',
        input: 'd448.example.com#$#abort-on-iframe-property-write',
        spec: ['SNIPPET-abp-abort-on-iframe-property-write'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d448.example.com'],
            args: ['abort-on-iframe-property-write'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'abort-on-iframe-property-write',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-449',
        input: 'd449.example.com#$#array-override',
        spec: ['SNIPPET-abp-array-override'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d449.example.com'],
            args: ['array-override'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'array-override',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-450',
        input: 'd450.example.com#$#blob-override',
        spec: ['SNIPPET-abp-blob-override'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d450.example.com'],
            args: ['blob-override'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'blob-override',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-451',
        input: 'd451.example.com#$#cookie-remover',
        spec: ['SNIPPET-abp-cookie-remover'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d451.example.com'],
            args: ['cookie-remover'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'cookie-remover',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-452',
        input: 'd452.example.com#$#event-override',
        spec: ['SNIPPET-abp-event-override'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d452.example.com'],
            args: ['event-override'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'event-override',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-453',
        input: 'd453.example.com#$#freeze-element',
        spec: ['SNIPPET-abp-freeze-element'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d453.example.com'],
            args: ['freeze-element'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'freeze-element',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-454',
        input: 'd454.example.com#$#json-override',
        spec: ['SNIPPET-abp-json-override'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d454.example.com'],
            args: ['json-override'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-override',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-455',
        input: 'd455.example.com#$#json-prune',
        spec: ['SNIPPET-abp-json-prune'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d455.example.com'],
            args: ['json-prune'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-prune',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-456',
        input: 'd456.example.com#$#map-override',
        spec: ['SNIPPET-abp-map-override'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d456.example.com'],
            args: ['map-override'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'map-override',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-457',
        input: 'd457.example.com#$#override-property-read',
        spec: ['SNIPPET-abp-override-property-read'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d457.example.com'],
            args: ['override-property-read'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'override-property-read',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-458',
        input: 'd458.example.com#$#prevent-listener',
        spec: ['SNIPPET-abp-prevent-listener'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d458.example.com'],
            args: ['prevent-listener'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-listener',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-459',
        input: 'd459.example.com#$#replace-fetch-response',
        spec: ['SNIPPET-abp-replace-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d459.example.com'],
            args: ['replace-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-fetch-response',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-460',
        input: 'd460.example.com#$#replace-outbound-value',
        spec: ['SNIPPET-abp-replace-outbound-value'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d460.example.com'],
            args: ['replace-outbound-value'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-outbound-value',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-461',
        input: 'd461.example.com#$#replace-xhr-response',
        spec: ['SNIPPET-abp-replace-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d461.example.com'],
            args: ['replace-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-xhr-response',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-462',
        input: 'd462.example.com#$#prevent-element-src-loading',
        spec: ['SNIPPET-abp-prevent-element-src-loading'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d462.example.com'],
            args: ['prevent-element-src-loading'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-element-src-loading',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-463',
        input: 'd463.example.com#$#timer-override',
        spec: ['SNIPPET-abp-timer-override'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d463.example.com'],
            args: ['timer-override'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'timer-override',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-464',
        input: 'd464.example.com#$#replace-xhr-request',
        spec: ['SNIPPET-abp-replace-xhr-request'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d464.example.com'],
            args: ['replace-xhr-request'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-xhr-request',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-465',
        input: 'd465.example.com#$#simulate-mouse-event',
        spec: ['SNIPPET-abp-simulate-mouse-event'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d465.example.com'],
            args: ['simulate-mouse-event'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'simulate-mouse-event',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-466',
        input: 'd466.example.com#$#skip-video',
        spec: ['SNIPPET-abp-skip-video'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d466.example.com'],
            args: ['skip-video'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'skip-video',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-467',
        input: 'd467.example.com#$#strip-fetch-query-parameter',
        spec: ['SNIPPET-abp-strip-fetch-query-parameter'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d467.example.com'],
            args: ['strip-fetch-query-parameter'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'strip-fetch-query-parameter',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-468',
        input: 'd468.example.com#$#prevent-window-open',
        spec: ['SNIPPET-abp-prevent-window-open'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d468.example.com'],
            args: ['prevent-window-open'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-window-open',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-469',
        input: 'd469.example.com#$#replace-argument',
        spec: ['SNIPPET-abp-replace-argument'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d469.example.com'],
            args: ['replace-argument'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-argument',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-470',
        input: 'd470.example.com#$#replace-fetch-request',
        spec: ['SNIPPET-abp-replace-fetch-request'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d470.example.com'],
            args: ['replace-fetch-request'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'replace-fetch-request',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-471',
        input: 'd471.example.com#$#hide-if-canvas-contains',
        spec: ['SNIPPET-abp-hide-if-canvas-contains'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d471.example.com'],
            args: ['hide-if-canvas-contains'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-canvas-contains',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-472',
        input: 'd472.example.com#$#hide-if-contains',
        spec: ['SNIPPET-abp-hide-if-contains'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d472.example.com'],
            args: ['hide-if-contains'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-contains',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-473',
        input: 'd473.example.com#$#hide-if-contains-image',
        spec: ['SNIPPET-abp-hide-if-contains-image'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d473.example.com'],
            args: ['hide-if-contains-image'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-contains-image',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-474',
        input: 'd474.example.com#$#hide-if-contains-similar-text',
        spec: ['SNIPPET-abp-hide-if-contains-similar-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d474.example.com'],
            args: ['hide-if-contains-similar-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-contains-similar-text',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-475',
        input: 'd475.example.com#$#hide-if-contains-visible-text',
        spec: ['SNIPPET-abp-hide-if-contains-visible-text'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d475.example.com'],
            args: ['hide-if-contains-visible-text'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-contains-visible-text',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-476',
        input: 'd476.example.com#$#hide-if-contains-and-matches-style',
        spec: ['SNIPPET-abp-hide-if-contains-and-matches-style'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d476.example.com'],
            args: ['hide-if-contains-and-matches-style'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-contains-and-matches-style',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-477',
        input: 'd477.example.com#$#hide-if-has-and-matches-style',
        spec: ['SNIPPET-abp-hide-if-has-and-matches-style'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d477.example.com'],
            args: ['hide-if-has-and-matches-style'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-has-and-matches-style',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-478',
        input: 'd478.example.com#$#hide-if-labelled-by',
        spec: ['SNIPPET-abp-hide-if-labelled-by'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d478.example.com'],
            args: ['hide-if-labelled-by'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-labelled-by',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-479',
        input: 'd479.example.com#$#hide-if-matches-computed-xpath',
        spec: ['SNIPPET-abp-hide-if-matches-computed-xpath'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d479.example.com'],
            args: ['hide-if-matches-computed-xpath'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-matches-computed-xpath',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-480',
        input: 'd480.example.com#$#hide-if-matches-xpath',
        spec: ['SNIPPET-abp-hide-if-matches-xpath'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d480.example.com'],
            args: ['hide-if-matches-xpath'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-matches-xpath',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-481',
        input: 'd481.example.com#$#hide-if-matches-xpath3',
        spec: ['SNIPPET-abp-hide-if-matches-xpath3'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d481.example.com'],
            args: ['hide-if-matches-xpath3'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-matches-xpath3',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-482',
        input: 'd482.example.com#$#hide-if-shadow-contains',
        spec: ['SNIPPET-abp-hide-if-shadow-contains'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d482.example.com'],
            args: ['hide-if-shadow-contains'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-shadow-contains',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-483',
        input: 'd483.example.com#$#hide-if-svg-contains',
        spec: ['SNIPPET-abp-hide-if-svg-contains'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d483.example.com'],
            args: ['hide-if-svg-contains'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-svg-contains',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-484',
        input: 'd484.example.com##+js(amazon-apstag)',
        spec: ['SCRIPTLET-ubo-amazon-apstag'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d484.example.com'],
            args: ['amazon-apstag'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'amazon-apstag',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'amazon-apstag',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-485',
        input: 'd485.example.com##+js(fingerprintjs3)',
        spec: ['SCRIPTLET-ubo-fingerprintjs3'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d485.example.com'],
            args: ['fingerprintjs3'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'fingerprintjs3',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'fingerprintjs3',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-486',
        input: 'd486.example.com##+js(google-analytics_analytics)',
        spec: ['SCRIPTLET-ubo-google-analytics_analytics'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d486.example.com'],
            args: ['google-analytics_analytics'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-analytics_analytics',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-analytics_analytics',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-487',
        input: 'd487.example.com##+js(google-analytics-ga)',
        spec: ['SCRIPTLET-ubo-google-analytics-ga'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d487.example.com'],
            args: ['google-analytics-ga'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-analytics-ga',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'google-analytics-ga',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-488',
        input: 'd488.example.com##+js(googletagservices_gpt)',
        spec: ['SCRIPTLET-ubo-googletagservices_gpt'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d488.example.com'],
            args: ['googletagservices_gpt'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'googletagservices_gpt',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'ubo-googletagservices_gpt.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'ubo-googletagservices_gpt',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-489',
        input: "d489.example.com#%#//scriptlet('json-edit')",
        spec: ['SCRIPTLET-adg-json-edit'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d489.example.com'],
            args: ['json-edit'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-490',
        input: 'd490.example.com##+js(no-xhr-if)',
        spec: ['SCRIPTLET-ubo-no-xhr-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d490.example.com'],
            args: ['no-xhr-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-xhr-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-xhr-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-xhr',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-xhr.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-491',
        input: 'd491.example.com##+js(no-requestAnimationFrame-if)',
        spec: ['SCRIPTLET-ubo-no-requestAnimationFrame-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d491.example.com'],
            args: ['no-requestAnimationFrame-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-requestAnimationFrame-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-requestAnimationFrame-if.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-requestAnimationFrame-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'norafif.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'norafif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-492',
        input: 'd492.example.com##+js(no-setTimeout-if)',
        spec: ['SCRIPTLET-ubo-no-setTimeout-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d492.example.com'],
            args: ['no-setTimeout-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-setTimeout-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-setTimeout-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nostif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nostif.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-setTimeout',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-setTimeout.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'setTimeout-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'setTimeout-defuser.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-493',
        input: 'd493.example.com##+js(no-window-open-if)',
        spec: ['SCRIPTLET-ubo-no-window-open-if'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d493.example.com'],
            args: ['no-window-open-if'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-window-open-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'no-window-open-if',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nowoif',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'nowoif.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-window-open',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'prevent-window-open.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'window.open-defuser',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'window.open-defuser.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-494',
        input: 'd494.example.com##+js(set-session-storage-item)',
        spec: ['SCRIPTLET-ubo-set-session-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d494.example.com'],
            args: ['set-session-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-session-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'set-session-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-495',
        input: 'd495.example.com#$#hide-if-contains-image-hash',
        spec: ['SNIPPET-abp-hide-if-contains-image-hash'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d495.example.com'],
            args: ['hide-if-contains-image-hash'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-contains-image-hash',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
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
        id: 'doc-matrix-496',
        input: 'd496.example.com#$#hide-if-graph-matches',
        spec: ['SNIPPET-abp-hide-if-graph-matches'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            domains: ['d496.example.com'],
            args: ['hide-if-graph-matches'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'hide-if-graph-matches',
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-497',
        input: "d497.example.com#%#//scriptlet('json-edit-fetch-response')",
        spec: ['SCRIPTLET-adg-json-edit-fetch-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d497.example.com'],
            args: ['json-edit-fetch-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit-fetch-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-498',
        input: "d498.example.com#%#//scriptlet('json-edit-xhr-response')",
        spec: ['SCRIPTLET-adg-json-edit-xhr-response'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            domains: ['d498.example.com'],
            args: ['json-edit-xhr-response'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'json-edit-xhr-response',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-499',
        input: 'd499.example.com##+js(multiup)',
        spec: ['SCRIPTLET-ubo-multiup'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d499.example.com'],
            args: ['multiup'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'multiup',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-500',
        input: 'd500.example.com##+js(trusted-set-session-storage-item)',
        spec: ['SCRIPTLET-ubo-trusted-set-session-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d500.example.com'],
            args: ['trusted-set-session-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-session-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-set-session-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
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
        id: 'doc-matrix-501',
        input: 'd501.example.com##+js(remove-cache-storage-item)',
        spec: ['SCRIPTLET-ubo-remove-cache-storage-item'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            domains: ['d501.example.com'],
            args: ['remove-cache-storage-item'],
        },
        validation: [
            {
                kind: ValidationKind.Scriptlet,
                name: 'remove-cache-storage-item',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-502',
        input: '||d502.example.com^$redirect=fingerprint2.js',
        spec: ['REDIRECT-ubo-fingerprint2.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d502.example.com^',
            modifiers: ['redirect=fingerprint2.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'fingerprint2.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-503',
        input: '||d503.example.com^$redirect=fingerprint3.js',
        spec: ['REDIRECT-ubo-fingerprint3.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d503.example.com^',
            modifiers: ['redirect=fingerprint3.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'fingerprint3.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-504',
        input: '||d504.example.com^$redirect=google-ima-dai.js',
        spec: ['REDIRECT-ubo-google-ima-dai.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d504.example.com^',
            modifiers: ['redirect=google-ima-dai.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'google-ima-dai.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-505',
        input: '||d505.example.com^$redirect=noeval-silent.js',
        spec: ['REDIRECT-ubo-noeval-silent.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d505.example.com^',
            modifiers: ['redirect=noeval-silent.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noeval-silent.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-506',
        input: '||d506.example.com^$redirect=prebid-ads.js',
        spec: ['REDIRECT-ubo-prebid-ads.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d506.example.com^',
            modifiers: ['redirect=prebid-ads.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'prebid-ads.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-507',
        input: '||d507.example.com^$redirect=nobab2.js',
        spec: ['REDIRECT-ubo-nobab2.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d507.example.com^',
            modifiers: ['redirect=nobab2.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'nobab2.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-508',
        input: '||d508.example.com^$redirect=nofab.js',
        spec: ['REDIRECT-ubo-nofab.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d508.example.com^',
            modifiers: ['redirect=nofab.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'nofab.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-509',
        input: '||d509.example.com^$redirect=popads.js',
        spec: ['REDIRECT-ubo-popads.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d509.example.com^',
            modifiers: ['redirect=popads.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'popads.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-510',
        input: '||d510.example.com^$redirect=popads-dummy.js',
        spec: ['REDIRECT-ubo-popads-dummy.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d510.example.com^',
            modifiers: ['redirect=popads-dummy.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'popads-dummy.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-511',
        input: '||d511.example.com^$redirect=ampproject_v0.js',
        spec: ['REDIRECT-ubo-ampproject_v0.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d511.example.com^',
            modifiers: ['redirect=ampproject_v0.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'ampproject_v0.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-512',
        input: '||d512.example.com^$redirect=chartbeat.js',
        spec: ['REDIRECT-ubo-chartbeat.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d512.example.com^',
            modifiers: ['redirect=chartbeat.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'chartbeat.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-513',
        input: '||d513.example.com^$redirect=doubleclick_instream_ad_status.js',
        spec: ['REDIRECT-ubo-doubleclick_instream_ad_status.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d513.example.com^',
            modifiers: ['redirect=doubleclick_instream_ad_status.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'doubleclick_instream_ad_status.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-514',
        input: '||d514.example.com^$redirect=empty',
        spec: ['REDIRECT-ubo-empty'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d514.example.com^',
            modifiers: ['redirect=empty'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'empty',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-515',
        input: '||d515.example.com^$redirect=noeval.js',
        spec: ['REDIRECT-ubo-noeval.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d515.example.com^',
            modifiers: ['redirect=noeval.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'noeval.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-516',
        input: '||d516.example.com^$redirect=sensors-analytics.js',
        spec: ['REDIRECT-ubo-sensors-analytics.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d516.example.com^',
            modifiers: ['redirect=sensors-analytics.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'sensors-analytics.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-517',
        input: '||d517.example.com^$redirect=nitropay_ads.js',
        spec: ['REDIRECT-ubo-nitropay_ads.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d517.example.com^',
            modifiers: ['redirect=nitropay_ads.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'nitropay_ads.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-518',
        input: '||d518.example.com^$redirect=adthrive_abd.js',
        spec: ['REDIRECT-ubo-adthrive_abd.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d518.example.com^',
            modifiers: ['redirect=adthrive_abd.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'adthrive_abd.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-519',
        input: '||d519.example.com^$redirect=piano-analytics.js',
        spec: ['REDIRECT-ubo-piano-analytics.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d519.example.com^',
            modifiers: ['redirect=piano-analytics.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'piano-analytics.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-520',
        input: '||d520.example.com^$redirect=freestar_pubfig.js',
        spec: ['REDIRECT-ubo-freestar_pubfig.js'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||d520.example.com^',
            modifiers: ['redirect=freestar_pubfig.js'],
        },
        validation: [
            {
                kind: ValidationKind.Redirect,
                name: 'freestar_pubfig.js',
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-521',
        input: '||example.org^',
        spec: ['NET-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-522',
        input: '|https://example.org',
        spec: ['NET-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-523',
        input: '^foo.bar^',
        spec: ['NET-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-524',
        input: '*$third-party',
        spec: ['NET-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-525',
        input: '/banner\\d+/$third-party',
        spec: ['NET-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-526',
        input: '@@||example.com/ads/banner.gif',
        spec: ['NET-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-527',
        input: 'ads.example.com',
        spec: ['NET-07', 'NET-08'],
        facts: {
            kind: 'Network',
            type: 'HostRule',
            syntax: 'Common',
        },
        factsKnown: KnownIssue.LibraryDefect,
        options: {
            hostRules: true,
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-528',
        input: '$denyallow=a.com|b.com',
        spec: ['NET-09'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-529',
        input: 'ad',
        spec: ['NET-10'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-530',
        input: '||example.com##.advert',
        spec: ['NET-11'],
        error: {
            code: 'AdblockSyntaxError',
            at: '|',
        },
        known: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-531',
        input: '||example.org^$replace=/price/$$5/',
        spec: ['NET-12'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.org^',
            modifiers: ['replace=/price/$$5/'],
        },
        factsKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-532',
        input: '||example.com/a$b/c',
        spec: ['NET-13'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-533',
        input: '||example.com^$script, third-party',
        spec: ['NET-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: '|',
        },
        known: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-534',
        input: '[2001:4860:4860::8888]:443^$network',
        spec: ['NET-16'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-535',
        input: '/ads/*$script,match-case',
        spec: ['MODG-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-536',
        input: '||example.com/tracker^$~image',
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
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Ok,
            },
        ],
    },
    {
        id: 'doc-matrix-537',
        input: '$domain=example.org|example.com,permissions=storage-access=()\\, camera=()',
        spec: ['MODG-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-538',
        input: '||a.com^$removeparam=/^(a|b),c,d$/',
        spec: ['MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            modifiers: ['removeparam=/^(a|b),c,d$/'],
        },
        factsKnown: KnownIssue.LibraryDefect,
        roundTripKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-539',
        input: '||baddomain.com^$domain=example.org|~foo.example.org',
        spec: ['MODG-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-540',
        input: '@@||example.com^$extension="AdGuard Assistant"',
        spec: ['MODG-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-541',
        input: '@@||example.org^$csp',
        spec: ['MODG-07'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-542',
        input: '||example.com^$SCRIPT',
        spec: ['MODG-09'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
            modifiers: ['SCRIPT'],
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.UboAny,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AbpAny,
                verdict: ValidationVerdict.Error,
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsWindows,
                verdict: ValidationVerdict.Warning,
                known: KnownIssue.LibraryDefect,
                message: 'lower case',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsMac,
                verdict: ValidationVerdict.Warning,
                known: KnownIssue.LibraryDefect,
                message: 'lower case',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgOsAndroid,
                verdict: ValidationVerdict.Warning,
                known: KnownIssue.LibraryDefect,
                message: 'lower case',
            },
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgExtChrome,
                verdict: ValidationVerdict.Error,
                known: KnownIssue.LibraryDefect,
                message: 'case-sensitive',
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-543',
        input: '||example.com$_,removeparam=/^ss\\$/,_,image',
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
        id: 'doc-matrix-544',
        input: 'example.com##div.textad',
        spec: ['COS-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-545',
        input: 'example.org#?#div:has(> a[target="_blank"][rel="nofollow"])',
        spec: ['COS-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-546',
        input: 'example.com#$#body { background-color: #333!important; }',
        spec: ['COS-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-547',
        input: 'example.org#$#@media (min-width: 100px) { body { margin: 0; } }',
        spec: ['COS-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-548',
        input: 'example.org#$#body { remove: true; debug: true; }',
        spec: ['COS-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
        },
        roundTripKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-549',
        input: 'example.com##.banner { margin-bottom: 0 }',
        spec: ['COS-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdblockPlus',
        },
        dialects: {
            adguard: {
                facts: {
                    kind: 'Cosmetic',
                    type: 'CssInjectionRule',
                    syntax: 'AdblockPlus',
                },
                factsKnown: KnownIssue.LibraryDefect,
            },
            ubo: {
                error: {
                    code: 'DialectNotAccepted',
                    at: '{',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+ubo': {
                facts: {
                    kind: 'Cosmetic',
                    type: 'CssInjectionRule',
                    syntax: 'AdblockPlus',
                },
                factsKnown: KnownIssue.LibraryDefect,
            },
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-550',
        input: '~~example.com##.ad',
        spec: ['COS-07'],
        error: {
            code: 'AdblockSyntaxError',
            at: '~~',
        },
        known: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-551',
        input: 'example.*##.banner',
        spec: ['COS-08'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-552',
        input: '/img[a-z]{3,5}\\.buzz/##+js(nowoif)',
        spec: ['COS-09'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-553',
        input: '*##.selector',
        spec: ['COS-10'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-554',
        input: 'example.org/checkout##.promo-banner',
        spec: ['COS-11'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-555',
        input: '[$domain=example.com,app=test_app]##selector',
        spec: ['COS-12'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-556',
        input: '## .ad',
        spec: ['COS-13'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: [],
        },
        factsKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-557',
        input: 'example.org##.a[',
        spec: ['COS-14'],
        error: {
            code: 'AdblockSyntaxError',
            at: '[',
        },
        known: KnownIssue.LibraryDefect,
        options: {
            bodies: {
                selectors: true,
            },
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-558',
        input: 'example.org,~foo.example.org##.textad',
        spec: ['COS-16'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-559',
        input: 'example.org#$#body { background: url(http://example.org/a.png); }',
        spec: ['COS-17'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-560',
        input: '#$?#.banner { remove: true; debug: true; }',
        spec: ['COS-19'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'AdGuard',
        },
        roundTripKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-561',
        input: 'example.com##h1:style(background-color: blue !important)',
        spec: ['UACT-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-562',
        input: 'gorhill.github.io###pcf #a18 .fail:remove()',
        spec: ['UACT-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'UblockOrigin',
        },
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':remove',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':remove',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: ':remove',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-matrix-563',
        input: 'example.com##.ad:remove-attr(onclick)',
        spec: ['UACT-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            domains: ['example.com'],
        },
        conversion: {
            target: ConversionTarget.AdGuard,
            known: KnownIssue.LibraryDefect,
            error: true,
        },
    },
    {
        id: 'doc-matrix-564',
        input: 'example.com###target-1 > .target-2:matches-media((min-width: 800px))',
        spec: ['UACT-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'UblockOrigin',
        },
        roundTripKnown: KnownIssue.LibraryDefect,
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
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-565',
        input: '##h1:style(color: red)',
        spec: ['UACT-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'CssInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-566',
        input: 'example.org$$script[data-src="banner"]',
        spec: ['HTML-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-567',
        input: '$$script[tag-content="alert(""this is ad"")"]',
        spec: ['HTML-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-568',
        input: 'example.com$$script:contains(Adverts)',
        spec: ['HTML-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-569',
        input: 'example.org$$div.ad > script:not([src])',
        spec: ['HTML-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-570',
        input: 'example.org$$div:contains(ad) > span',
        spec: ['HTML-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-571',
        input: 'example.com##^.badstuff',
        spec: ['HTML-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-572',
        input: 'example.com##^responseheader(set-cookie)',
        spec: ['HTML-07'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-573',
        input: 'example.org#%#window.__gaq = undefined;',
        spec: ['JS-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'JsInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-574',
        input: 'example.org#%#//scriptlet()',
        spec: ['JS-02'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'e',
        },
        known: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-575',
        input: "example.org#%#//scriptlet('abort-on-property-read', 'alert')",
        spec: ['SCRG-01'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-576',
        input: 'example.com#@%#//scriptlet("abort-on-property-read", "alert")',
        spec: ['SCRG-02'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-577',
        input: "example.org#%#//scriptlet('prevent-setTimeout', 'it\\'s')",
        spec: ['SCRG-03'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-578',
        input: "example.org#%#//scriptlet('trusted-set-cookie', 'a', 'b')",
        spec: ['SCRG-04'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
            args: ['trusted-set-cookie', 'a', 'b'],
        },
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
            },
            {
                kind: ValidationKind.Scriptlet,
                name: 'trusted-unknown-name',
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Error,
            },
        ],
    },
    {
        id: 'doc-matrix-579',
        input: "example.org#%#//scriptlet('trusted-set-cookie', 'cmpconsent', '$now$', '1year')",
        spec: ['SCRG-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-580',
        input: 'example.com##+js(nobab)',
        spec: ['SCRG-06'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-581',
        input: 'example.com#@#+js()',
        spec: ['SCRG-07'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-582',
        input: 'example.com##+js(aeld, , preventDefault)',
        spec: ['SCRG-08'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-583',
        input: 'example.com##+js(aopr, a, debug, 1)',
        spec: ['SCRG-09'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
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
        id: 'doc-matrix-584',
        input: 'example.com##+js',
        spec: ['SCRG-10'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'e',
        },
        known: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-585',
        input: 'example.com##script:inject(nobab.js)',
        spec: ['SCRG-11'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'UblockOrigin',
            args: ['nobab.js'],
        },
        roundTrip: 'normalized',
        roundTripOutput: 'example.com##+js(nobab.js)',
        dialects: {
            adguard: {
                error: {
                    code: 'DialectNotAccepted',
                    at: 'script:inject',
                },
                known: KnownIssue.V6Architecture,
            },
            abp: {
                error: {
                    code: 'DialectNotAccepted',
                    at: 'script:inject',
                },
                known: KnownIssue.V6Architecture,
            },
            'adguard+abp': {
                error: {
                    code: 'DialectNotAccepted',
                    at: 'script:inject',
                },
                known: KnownIssue.V6Architecture,
            },
        },
    },
    {
        id: 'doc-matrix-586',
        input: 'example.com#$#log Hello',
        spec: ['SCRG-12'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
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
        id: 'doc-matrix-587',
        input: 'example.com#$#race start; snippet 1 2 3; race stop;',
        spec: ['SCRG-13'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
        },
        roundTripKnown: KnownIssue.LibraryDefect,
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
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-588',
        input: "example.com#$#log 'a'b'c'",
        spec: ['SCRG-14'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            args: ['log', 'abc'],
            domains: ['example.com'],
        },
        factsKnown: KnownIssue.LibraryDefect,
        roundTripKnown: KnownIssue.LibraryDefect,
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
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-589',
        input: 'example.com#@$#hide-if-contains "Sponsored" div',
        spec: ['SCRG-15'],
        facts: {
            kind: 'Cosmetic',
            type: 'ScriptletInjectionRule',
            syntax: 'AdblockPlus',
            args: ['hide-if-contains', 'Sponsored', 'div'],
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
        id: 'doc-matrix-590',
        input: '#$#body{',
        spec: ['SCRG-17'],
        error: {
            code: 'AdblockSyntaxError',
            at: 'body',
        },
        known: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-591',
        input: '! This is the comment. Below this line, there is an actual filtering rule.',
        spec: ['CMT-01'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-592',
        input: '# comment',
        spec: ['CMT-02'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-593',
        input: '! Redirect: http://example.com/list.txt',
        spec: ['CMT-03'],
        facts: {
            kind: 'Comment',
            type: 'MetadataCommentRule',
            syntax: 'Common',
        },
        factsKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-594',
        input: '[Adblock Plus 2.0]',
        spec: ['CMT-04'],
        facts: {
            kind: 'Comment',
            type: 'AgentCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-595',
        input: '! aglint-disable-next-line',
        spec: ['CMT-05'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-596',
        input: '127.0.0.1 example.com # comment',
        spec: ['CMT-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-597',
        input: '!#include https://example.org/path/includedfile.txt',
        spec: ['PRE-01'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-598',
        input: '!#include user:pass@example.org/path/includedfile.txt',
        spec: ['PRE-02'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-599',
        input: '!#if (adguard)',
        spec: ['PRE-03'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-600',
        input: '!# if (adguard)',
        spec: ['PRE-04', 'PRE-07'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
        factsKnown: KnownIssue.LibraryDefect,
        roundTripKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-601',
        input: '!#if env_firefox',
        spec: ['PRE-05'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-602',
        input: '!#safari_cb_affinity(general)',
        spec: ['PRE-06'],
        facts: {
            kind: 'Comment',
            type: 'PreProcessorCommentRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-603',
        input: '!#-----------',
        spec: ['PRE-07'],
        facts: {
            kind: 'Comment',
            type: 'CommentRule',
            syntax: 'Common',
        },
        factsKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-604',
        input: '!+ NOT_OPTIMIZED',
        spec: ['HINT-01'],
        facts: {
            kind: 'Comment',
            type: 'HintCommentRule',
            syntax: 'AdGuard',
        },
    },
    {
        id: 'doc-matrix-605',
        input: '!+ PLATFORM()',
        spec: ['HINT-02'],
        facts: {
            kind: 'Comment',
            type: 'HintCommentRule',
            syntax: 'AdGuard',
        },
        roundTripKnown: KnownIssue.LibraryDefect,
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-606',
        input: '﻿[Adblock Plus 2.0]',
        spec: ['LIST-01'],
        facts: {
            kind: 'Comment',
            type: 'AgentCommentRule',
            syntax: 'Common',
        },
        roundTrip: 'whitespace',
        roundTripOutput: '[Adblock Plus 2.0]',
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-607',
        input: '*$script,denyallow=example.com,to=example.org',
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
                known: KnownIssue.LibraryDefect,
            },
        ],
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-608',
        input: '@@||example.org^$stealth,removeparam,cookie',
        spec: ['RES-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-609',
        input: '@@||example.org^$all',
        spec: ['RES-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-610',
        input: '||example.com/tracker.js^$rewrite=abp-resource:blank-js,domain=example.com',
        spec: ['RES-08'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
    },
    {
        id: 'doc-matrix-611',
        input: '||example.com^$addheader=response:x-some-header:some text',
        spec: ['RES-09'],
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
        id: 'doc-matrix-612',
        input: '$header=x-http-header=some text',
        spec: ['DIA-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-613',
        input: '@@$document,sitekey=abcdsitekeydcba',
        spec: ['DIA-02'],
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
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-614',
        input: '||example.com^$doc',
        spec: ['ALIAS-01'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-615',
        input: '*$queryprune=utm_source',
        spec: ['ALIAS-02'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Warning,
                known: KnownIssue.LibraryDefect,
                message: 'deprecated',
            },
        ],
    },
    {
        id: 'doc-matrix-616',
        input: '$domain=example.org|example.com,permissions=storage-access=()|camera=()',
        spec: ['DIA-05'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-617',
        input: '||example.com/*.js$1p,script,redirect=noopjs:100',
        spec: ['DIA-06'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
    },
    {
        id: 'doc-matrix-618',
        input: '||example.com/path/to/tracker$urlskip=?url',
        spec: ['DIA-07', 'ALIAS-03'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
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
        id: 'doc-matrix-619',
        input: '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|pct',
        spec: ['DIA-08', 'MODG-04'],
        facts: {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        },
        refs: [KnownIssue.LibraryDefect],
        validation: [
            {
                kind: ValidationKind.Rule,
                platform: ValidationPlatform.AdgAny,
                verdict: ValidationVerdict.Ok,
                known: KnownIssue.LibraryDefect,
            },
        ],
    },
];

export default defineCases('upstream/matrix', cases);
