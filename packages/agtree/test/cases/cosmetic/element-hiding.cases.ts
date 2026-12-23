import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-hiding-001',
    input: 'example.com##.ads',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-002',
    input: 'example.com#@#.ads',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-003',
    input: 'example.com,~example.org##.banner',
    spec: ['COS-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com', '~example.org'],
    },
}, {
    id: 'cos-hiding-004',
    input: '##.popup',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-hiding-005',
    input: 'example.com#?#div:has(> .ad)',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-006',
    input: 'example.com#@?#div:has(> .ad)',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-007',
    input: 'example.com ## .ads',
    spec: ['COS-13'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##.ads',
}, {
    id: 'cos-hiding-008',
    input: 'example.com##div[id="foo,bar"]',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-009',
    input: 'example.com##.class1,.class2',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-010',
    input: 'example.com##.ads   ',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##.ads',
}, {
    id: 'cos-hiding-011',
    input: 'example.com##.класс',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-012',
    input: '/example\\.com/,test.com##.ads',
    spec: ['COS-09'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['/example\\.com/', 'test.com'],
    },
}, {
    id: 'cos-hiding-013',
    input: 'example.com#?#.ads',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-014',
    input: 'example.com#@?#.ads',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-015',
    input: 'example.com##.banner',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-hiding-016',
    input: 'example.com##+jsnotascriptlet',
    spec: ['SCRG-10'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}] satisfies Case[];

export default defineCases('cosmetic/element-hiding', cases);
