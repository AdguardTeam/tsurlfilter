import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cmt-hint-001',
    input: '!+NOT_OPTIMIZED',
    spec: ['HINT-01'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '!+ NOT_OPTIMIZED',
}, {
    id: 'cmt-hint-002',
    input: '!+ HINT_NAME1 HINT_NAME2',
    spec: ['HINT-01'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
}, {
    id: 'cmt-hint-003',
    input: '!+ HINT_NAME1()',
    spec: ['HINT-02'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
    roundTripKnown: KnownIssue.LibraryDefect,
}, {
    id: 'cmt-hint-004',
    input: '!+ HINT_NAME1() HINT_NAME2()',
    spec: ['HINT-02'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
    roundTripKnown: KnownIssue.LibraryDefect,
}, {
    id: 'cmt-hint-005',
    input: '!+ HINT_NAME1(param0, param1)',
    spec: ['HINT-02'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
}, {
    id: 'cmt-hint-006',
    input: '!+ HINT_NAME1(param0, param1) HINT_NAME2(param0)',
    spec: ['HINT-02'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
}, {
    id: 'cmt-hint-007',
    input: '!+ HINT_NAME(param0, , param1)',
    spec: ['HINT-02'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
}, {
    id: 'cmt-hint-008',
    input: '!+ HINT_NAME(,,,)',
    spec: ['HINT-02'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '!+ HINT_NAME(, , , )',
}, {
    id: 'cmt-hint-009',
    input: '!+',
    spec: ['HINT-01'],
    facts: {
        kind: 'Comment',
        type: 'HintCommentRule',
        syntax: 'AdGuard',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '!+ ',
}] satisfies Case[];

export default defineCases('comment/hint', cases);
