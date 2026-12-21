import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-basic-001',
    input: 'example.com##.ad',
    spec: ['COS-1'],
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
    spec: ['ubo:scriptlet-injection'],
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
            known: 'AG-63806',
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: 'AG-63806',
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: 'AG-63806',
        },
    },
}, {
    id: 'cos-whitespace-001',
    input: "example.com##+js(set-constant,  'a  b',  /x  y/)",
    spec: ['SCRG-WS'],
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
            known: 'AG-63806',
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: 'AG-63806',
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: 'AG-63806',
        },
    },
}, {
    id: 'cos-scriptlet-adg-001',
    input: "example.org#%#//scriptlet('set-constant', 'a', '1')",
    spec: ['kb:scriptlets'],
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
}] satisfies Case[];

export default defineCases('cosmetic/basic', cases);
