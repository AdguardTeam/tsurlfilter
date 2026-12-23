import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-basic-001',
    input: 'example.com##.ad',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-scriptlet-ubo-001',
    input: 'example.com##+js(set-constant, a, 1)',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['set-constant', 'a', '1'],
    },
    loc: { 'args[2]': ['1', -1] },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(set-constant, a, 1)',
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
    id: 'cos-whitespace-001',
    input: "example.com##+js(set-constant,  'a  b',  /x  y/)",
    spec: ['SCRG-08'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['set-constant', 'a  b', '/x  y/'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: "example.com##+js(set-constant, 'a  b', /x  y/)",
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
    id: 'cos-scriptlet-adg-001',
    input: "example.org#%#//scriptlet('set-constant', 'a', '1')",
    spec: ['SCRG-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
        args: ['set-constant', 'a', '1'],
    },
    loc: { 'args[2]': ["'1'", -1] },
    roundTrip: 'whitespace',
    roundTripOutput: "example.org#%#//scriptlet('set-constant', 'a', '1')",
}, {
    id: 'cos-scriptlet-adg-002',
    input: "example.com#%#//scriptlet(\"set-constant\", 'a\\\\b')",
    spec: [],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        args: ['set-constant', 'a\\\\b'],
    },
    loc: { 'args[1]': ["'a\\\\b'", 1] } as Case['loc'],
    known: KnownIssue.V6Architecture,
    origin: 'fuzz:seed=1,case=14',
}] satisfies Case[];

export default defineCases('cosmetic/basic', cases);
