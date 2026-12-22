import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-separator-001',
    input: 'example.com#@#.ad',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-separator-002',
    input: 'example.com#?#.ad',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-separator-003',
    input: 'example.com#@?#.ad',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-separator-004',
    input: 'example.com$$script',
    spec: ['HTML-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-separator-005',
    input: 'example.com$@$script',
    spec: ['HTML-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-separator-006',
    input: 'example.com##.ad-banner',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-separator-007',
    input: 'example.com#%#let a = 2;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: 'let a = 2;',
    },
}, {
    id: 'cos-separator-008',
    input: 'example.com#%#var a = 1;',
    spec: ['JS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'JsInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
        body: 'var a = 1;',
    },
}] satisfies Case[];

export default defineCases('cosmetic/separators', cases);
