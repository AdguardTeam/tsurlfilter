import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cmt-header-001',
    input: '! Title: FilterList Title',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-002',
    input: '# Title: FilterList Title',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '#',
    },
    loc: {
        marker: ['#', 1],
    },
}, {
    id: 'cmt-header-003',
    input: '! title: FilterList Title',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-004',
    input: '!    title:    Filter   ',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '! title: Filter',
}, {
    id: 'cmt-header-005',
    input: '! Homepage: https://example.com',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-006',
    input: '! Homepage: https://github.com/AdguardTeam/some-repo/wiki',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-007',
    input: '! Version: 2.0.0',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-008',
    input: '! Expires: 4 days (update frequency)',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-009',
    input: '! Last Modified: 2024-03-12',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-010',
    input: '! last modified: 2024-03-12',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-011',
    input: '! Time Updated: 15:30:00',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: {
        marker: ['!', 1],
    },
}, {
    id: 'cmt-header-012',
    input: '! aaa: bbb',
    spec: ['CMT-03'],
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
    id: 'cmt-header-013',
    input: '!aaa:bbb',
    spec: ['CMT-03'],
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
    id: 'cmt-header-diff-001',
    input: '! Diff-Path: ../patches/1.patch',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-header-diff-003',
    input: '! Diff-Name: patch-1',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-header-hyphen-001',
    input: '! Last-Modified: 2024-01-01',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-header-hyphen-002',
    input: '! Last  modified: 2024-01-01',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-header-hyphen-003',
    input: '! Last--Modified: 2024-01-01',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-header-diff-002',
    input: '! Diff-Expires: 1 hours',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'cmt-header-redirect-001',
    input: '! Redirect: https://example.com/list.txt',
    spec: ['CMT-03'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
}] satisfies Case[];

export default defineCases('comment/metadata', cases);
