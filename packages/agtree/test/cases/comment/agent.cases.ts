import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cmt-agent-001',
    input: '[AdBlock]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-002',
    input: '[AdGuard]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-003',
    input: '[Adblock Plus 2.0; AdGuard]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-004',
    input: '[Adblock Plus 3.1; AdGuard 1.4; uBlock Origin 1.0.15.0]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-005',
    input: '[uBlock Origin 1.0.0]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-006',
    input: '[Adblock Plus 2.0; AdGuard 1.0.1.10]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-007',
    input: '[Adblock Plus 3.1 ; AdGuard  1.4 ;   uBlock Origin    1.0.15.0    ]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '[Adblock Plus 3.1; AdGuard 1.4; uBlock Origin 1.0.15.0]',
}, {
    id: 'cmt-agent-008',
    input: '[uBlock]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-009',
    input: '[Adblock Plus 1.2 beta]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-010',
    input: '[Adblock PlusExtra 1.0 2.0]',
    spec: ['CMT-04'],
    error: { code: 'AdblockSyntaxError', at: '[' },
    known: KnownIssue.V6Architecture,
}, {
    id: 'cmt-agent-011',
    input: '[adblock]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-agent-012',
    input: '[Adblock Plus 2.0-beta.1+build.5]',
    spec: ['CMT-04'],
    facts: {
        kind: 'Comment',
        type: 'AgentCommentRule',
        syntax: 'Common',
    },
}] satisfies Case[];

export default defineCases('comment/agent', cases);
