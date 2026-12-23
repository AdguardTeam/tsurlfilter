import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cmt-simple-001',
    input: '!',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-simple-002',
    input: '!!',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-simple-003',
    input: '!comment',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-simple-004',
    input: '! This is just a comment',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-simple-005',
    input: '! #########################',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-simple-006',
    input: '! hello   ',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '! hello',
}, {
    id: 'cmt-simple-007',
    input: '! AdGuard comment',
    spec: ['CMT-01'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-hash-001',
    input: '# #',
    spec: ['CMT-02'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '#',
    },
    loc: {
        marker: ['#', 1],
    },
}, {
    id: 'cmt-hash-002',
    input: '##########################',
    spec: ['CMT-02'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '#',
    },
    loc: {
        marker: ['#', 1],
    },
}, {
    id: 'cmt-hash-003',
    input: '# This is just a comment',
    spec: ['CMT-02'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '#',
    },
    loc: {
        marker: ['#', 1],
    },
}, {
    id: 'cmt-hash-004',
    input: '# some comment',
    spec: ['CMT-02'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '#',
    },
    loc: {
        marker: ['#', 1],
    },
}, {
    id: 'cmt-decorative-001',
    input: '!###',
    spec: ['PRE-07'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-decorative-002',
    input: '!######################################################',
    spec: ['PRE-07'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-decorative-003',
    input: '!######### Block useless widgets #######################',
    spec: ['PRE-07'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-decorative-004',
    input: '!##div[data-google-av-itpl]',
    spec: ['PRE-07'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-aglint-003',
    input: '# aglint-enable a, b',
    spec: ['CMT-05'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '#',
    },
}, {
    id: 'cmt-aglint-004',
    input: '!aglint-disable-next-line',
    spec: ['CMT-05'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-aglint-005',
    input: '! aglint "rule-1": "off"',
    spec: ['CMT-05'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
}] satisfies Case[];

export default defineCases('comment/simple', cases);
