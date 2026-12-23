import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

/**
 * Behavior that differs from the previous AGTree versions. Entries in
 * `test/differential/known-differences/` point to these cases.
 */
const cases = [{
    id: 'cmt-trailing-whitespace-001',
    input: '! comment \t',
    spec: [],
    origin: 'released-diff:comment-trailing-whitespace',
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '! comment',
}, {
    id: 'cmt-directive-trailing-whitespace-001',
    input: '!#safari_cb_affinity ',
    spec: [],
    origin: 'released-diff:comment-trailing-whitespace',
    facts: {
        kind: 'Comment',
        type: 'PreProcessorCommentRule',
        syntax: 'AdGuard',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '!#safari_cb_affinity',
}, {
    id: 'cmt-directive-text-001',
    input: '!#safari_cb_affinity(all) text',
    spec: [],
    origin: 'released-diff:directive-text',
    error: { code: 'UnexpectedText', at: 'text' },
    known: KnownIssue.LibraryDefect,
}, {
    id: 'cmt-hint-name-001',
    input: '!+ NOT_VALIDATE$third-party',
    spec: [],
    origin: 'released-diff:hint-name',
    error: { code: 'UnexpectedText', at: '$third-party' },
    known: KnownIssue.LibraryDefect,
}, {
    id: 'cmt-aglint-001',
    input: '! aglint-disable rule-name',
    spec: [],
    origin: 'released-diff:aglint-comment',
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '!',
    },
}, {
    id: 'net-trailing-whitespace-001',
    input: '||example.com^$redirect=noopjs ',
    spec: [],
    origin: 'released-diff:modifier-value-trailing-whitespace',
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['redirect=noopjs'],
    },
    loc: { 'modifiers[0]': ['redirect=noopjs', 1] },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.com^$redirect=noopjs',
    known: KnownIssue.LibraryDefect,
}, {
    id: 'net-replace-comma-001',
    input: '||example.com^$script,replace=/a{1,3}b//',
    spec: [],
    origin: 'released-diff:replace-comma',
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['script', 'replace=/a{1,3}b//'],
    },
}, {
    id: 'net-pattern-dollar-001',
    input: String.raw`||example.com^$script\,1p\,replace=/a/b/`,
    spec: [],
    origin: 'released-diff:pattern-dollar',
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: String.raw`||example.com^$script\,1p\,replace=/a/b/`,
    },
}, {
    id: 'net-modifier-text-001',
    input: '||example.com^$script,3}x',
    spec: [],
    origin: 'released-diff:modifier-text',
    error: { code: 'UnexpectedText', at: '}x' },
    known: KnownIssue.LibraryDefect,
}, {
    id: 'cos-scriptlet-quote-001',
    input: String.raw`example.com##+js(aeld, , '\')`,
    spec: [],
    origin: 'released-diff:scriptlet-quote',
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        domains: ['example.com'],
        exception: false,
        args: ['aeld', '', String.raw`'\'`],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}] satisfies Case[];

export default defineCases('upstream/released', cases);
