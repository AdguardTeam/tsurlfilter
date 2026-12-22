import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-js-001',
    input: 'example.com#%#alert(1)',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: 'alert(1)',
    },
}, {
    id: 'cos-js-002',
    input: 'example.com#@%#let a = 2;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com'],
        body: 'let a = 2;',
    },
}, {
    id: 'cos-js-003',
    input: "example.com#%#AG_onLoad(function() { alert('hi'); });",
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: "AG_onLoad(function() { alert('hi'); });",
    },
}, {
    id: 'cos-js-004',
    input: '#%#let x = 1;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
        body: 'let x = 1;',
    },
}, {
    id: 'cos-js-005',
    input: 'example.com,example.org#%#let x = 1;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', 'example.org'],
        body: 'let x = 1;',
    },
}, {
    id: 'cos-js-006',
    input: 'example.com#%# let a = 2;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: 'let a = 2;',
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com#%#let a = 2;',
}, {
    id: 'cos-js-007',
    input: 'example.com#%#var x = 1;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: 'var x = 1;',
    },
}, {
    id: 'cos-js-008',
    input: '[$domain=example.com]example.org#%#let x = 1;',
    spec: ['JS-01', 'COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
        body: 'let x = 1;',
    },
}] satisfies Case[];

export default defineCases('cosmetic/js-injection', cases);
