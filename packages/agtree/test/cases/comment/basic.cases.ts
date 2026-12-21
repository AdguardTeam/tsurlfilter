import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cmt-basic-001',
    input: '! comment',
    spec: ['CMT-1'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    loc: { marker: ['!', 1] },
}, {
    id: 'cmt-metadata-001',
    input: '! Title: Example list',
    spec: ['CMT-2'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '! Title: Example list',
}, {
    id: 'cmt-whitespace-001',
    input: '! Title:  Example   list',
    spec: ['CMT-WS'],
    facts: {
        kind: 'Comment',
        type: 'MetadataCommentRule',
        syntax: 'Common',
        marker: '!',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '! Title: Example   list',
}] satisfies Case[];

export default defineCases('comment/basic', cases);
