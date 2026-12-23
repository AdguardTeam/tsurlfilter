import { type Case, defineCases } from '../_schema';

// A metadata comment needs a colon after a known header. A line that starts with
// `#` is a comment unless it contains a cosmetic separator without a space
// after the marker.
const cases = [{
    id: 'cmt-class-001',
    input: '! Title of the list',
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
    id: 'cmt-class-002',
    input: '! Version',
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
    id: 'cmt-class-003',
    input: '! Version 1.0',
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
    id: 'cmt-class-004',
    input: '! Last Modified 2026',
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
    id: 'cmt-class-005',
    input: '! Titles: x',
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
    id: 'cmt-class-006',
    input: '! Title: of the list',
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
    id: 'cmt-class-007',
    input: '! Last Modified: x',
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
    id: 'cmt-class-008',
    input: '# Title: x',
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
    id: 'cmt-class-009',
    input: '! Title:  x',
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
    roundTripOutput: '! Title: x',
}, {
    id: 'cmt-class-010',
    input: '! Title :x',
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
    roundTripOutput: '! Title: x',
}, {
    id: 'cmt-class-011',
    input: '# START HOSTS LIST ###',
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
    id: 'cmt-class-012',
    input: '# comment ## inside',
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
    id: 'cmt-class-013',
    input: '####',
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
    id: 'cmt-class-014',
    input: '#####',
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
    id: 'cmt-class-015',
    input: '##div',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        domains: [],
        exception: false,
    },
}, {
    id: 'cmt-class-016',
    input: '#@#.ad',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        domains: [],
        exception: true,
    },
}, {
    id: 'cmt-class-017',
    input: '#?#div',
    spec: ['COS-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        domains: [],
        exception: false,
    },
}, {
    id: 'cmt-class-018',
    input: '###selector',
    spec: ['COS-13'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        domains: [],
        exception: false,
    },
}, {
    id: 'cmt-class-019',
    input: '#comment##div',
    spec: ['COS-13'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        domains: ['#comment'],
        exception: false,
    },
}] satisfies Case[];

export default defineCases('comment/classification', cases);
