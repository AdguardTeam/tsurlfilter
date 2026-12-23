import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

/**
 * Behavior that differs from uBlock Origin. Entries in
 * `test/differential/known-differences/ubo.json` point to these cases.
 */
const cases = [{
    id: 'net-exception-important-001',
    input: '@@||example.com^$script,important',
    spec: [],
    origin: 'ubo-diff:exception-important',
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '||example.com^',
        modifiers: ['script', 'important'],
    },
}, {
    id: 'net-removeheader-001',
    input: '||example.com^$removeheader=request:referer',
    spec: [],
    origin: 'ubo-diff:removeheader',
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['removeheader=request:referer'],
    },
}, {
    id: 'cos-scriptlet-escaped-comma-001',
    input: String.raw`example.com##+js(rpnt, script, /a\,b/)`,
    spec: [],
    origin: 'ubo-diff:scriptlet-escaped-comma',
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        domains: ['example.com'],
        exception: false,
        args: ['rpnt', 'script', String.raw`/a\,b/`],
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
}] satisfies Case[];

export default defineCases('upstream/ubo', cases);
