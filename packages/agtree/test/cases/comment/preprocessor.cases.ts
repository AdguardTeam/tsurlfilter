import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cmt-directive-001',
    input: '!#endif',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-directive-002',
    input: '!#include ../sections/ads.txt',
    spec: ['PRE-01'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-directive-003',
    input: '!#if      (adguard)',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '!#if (adguard)',
}, {
    id: 'cmt-directive-004',
    input: '!#safari_cb_affinity(content_blockers)',
    spec: ['PRE-06'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'AdGuard',
    },
}, {
    id: 'cmt-directive-005',
    input: '!#include adguard || other',
    spec: ['PRE-01'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-directive-006',
    input: '!#safari_cb_affinity is AdGuard-only',
    spec: ['PRE-06'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'AdGuard',
    },
    roundTripKnown: KnownIssue.LibraryDefect,
}, {
    id: 'cmt-condition-001',
    input: '!#if adguard',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-condition-002',
    input: '!#if !adguard',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-condition-003',
    input: '!#if adguard && !adguard_ext_safari',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-condition-004',
    input: '!#if adguard || adguard_ext_android',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}, {
    id: 'cmt-condition-005',
    input: '!#if (adguard && !adguard_ext_safari) && (adguard_ext_android || adguard_ext_chromium)',
    spec: ['PRE-03'],
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'Common',
    },
}] satisfies Case[];

export default defineCases('comment/preprocessor', cases);
