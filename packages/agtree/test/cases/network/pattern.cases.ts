import { type Case, defineCases } from '../_schema';

const cases: Case[] = [{
    id: 'net-pattern-001',
    input: '/ads/banner.js',
    spec: ['NET-07'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/ads/banner.js',
    },
}, {
    id: 'net-pattern-002',
    input: '*example*',
    spec: ['NET-04'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '*example*',
    },
}, {
    id: 'net-pattern-003',
    input: '/regex$/',
    spec: ['NET-05', 'NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/regex$/',
    },
}, {
    id: 'net-pattern-004',
    input: '/example\\.org\\/price[$~]/',
    spec: ['NET-05', 'NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/example\\.org\\/price[$~]/',
    },
}, {
    id: 'net-pattern-005',
    input: '/price[$,]/',
    spec: ['NET-05', 'NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/price[$,]/',
    },
}, {
    id: 'net-pattern-006',
    input: '/foo[$bar,baz]/',
    spec: ['NET-05', 'NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/foo[$bar,baz]/',
    },
}, {
    id: 'net-pattern-007',
    input: '/foo$bar,baz/',
    spec: ['NET-05', 'NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/foo$bar,baz/',
    },
}, {
    id: 'net-pattern-008',
    input: '/foo$bar=baz/',
    spec: ['NET-05', 'NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/foo$bar=baz/',
    },
}, {
    id: 'net-pattern-009',
    input: '$script,image',
    spec: ['NET-09', 'MODG-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '',
        modifiers: ['script', 'image'],
    },
}, {
    id: 'net-exception-002',
    input: '@@||example.org^',
    spec: ['NET-06'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '||example.org^',
    },
    loc: {
        pattern: ['||example.org^', 1],
    },
}, {
    id: 'net-exception-003',
    input: '@@||example.org^$third-party,script',
    spec: ['NET-06', 'MODG-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '||example.org^',
        modifiers: ['third-party', 'script'],
    },
    loc: {
        pattern: ['||example.org^', 1],
        'modifiers[0]': ['third-party', 1],
        'modifiers[1]': ['script', 1],
    },
}, {
    id: 'net-exception-004',
    input: '@@||example.org^$domain=example.com',
    spec: ['NET-06', 'MODG-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '||example.org^',
        modifiers: ['domain=example.com'],
    },
    loc: {
        pattern: ['||example.org^', 1],
        'modifiers[0]': ['domain=example.com', 1],
    },
}, {
    id: 'net-exception-005',
    input: '@@||second.org^$image',
    spec: ['NET-06'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '||second.org^',
        modifiers: ['image'],
    },
    loc: {
        pattern: ['||second.org^', 1],
        'modifiers[0]': ['image', 1],
    },
}, {
    id: 'net-exception-006',
    input: '@@$script',
    spec: ['NET-06', 'NET-09'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '',
        modifiers: ['script'],
    },
    loc: {
        'modifiers[0]': ['script', 1],
    },
}, {
    id: 'net-trim-001',
    input: '  ||example.org^',
    spec: ['NET-14'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.org^',
    },
    loc: {
        pattern: ['||example.org^', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.org^',
}, {
    id: 'net-trim-002',
    input: '||example.org^  ',
    spec: ['NET-14'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.org^',
    },
    loc: {
        pattern: ['||example.org^', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.org^',
}, {
    id: 'net-trim-003',
    input: '||example.org^\t',
    spec: ['NET-14'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.org^',
    },
    loc: {
        pattern: ['||example.org^', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.org^',
}, {
    id: 'net-trim-004',
    input: '||example.org^ $script',
    spec: ['NET-14'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.org^',
        modifiers: ['script'],
    },
    loc: {
        pattern: ['||example.org^', 1],
        'modifiers[0]': ['script', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.org^$script',
}, {
    id: 'net-trim-005',
    input: '/banner/ ',
    spec: ['NET-05', 'NET-14'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/banner/',
    },
    loc: {
        pattern: ['/banner/', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '/banner/',
}, {
    id: 'net-trim-006',
    input: '/banner/ $script',
    spec: ['NET-05', 'NET-14'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '/banner/',
        modifiers: ['script'],
    },
    loc: {
        pattern: ['/banner/', 1],
        'modifiers[0]': ['script', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '/banner/$script',
}];

export default defineCases('network/pattern', cases);
