import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import { allCases } from '../cases';
import fixtureJson from '../fixtures/doc-examples.json';
import { parseAst } from '../helpers/parse';
import { KnownIssue } from '../known-issues';

import sourcesJson from './sources.json';
import matrixJson from './syntax-matrix.json';

const DISPOSITIONS = [
    'supported-and-tested',
    'supported-missing-test',
    'supported-defective',
    'intentionally-unsupported',
    'outside-agtree-responsibility',
    'ambiguous-needs-investigation',
] as const;

const headingSchema = z.object({
    level: z.number().int().min(1).max(6),
    title: z.string().min(1),
    anchor: z.string().min(1),
}).strict();

const sourceSchema = z.object({
    id: z.enum(['KB', 'UBO', 'PCF', 'RES', 'SCR', 'TSCR', 'RED', 'SCT', 'ABP', 'ABPS', 'ABPO']),
    url: z.string().url(),
    revision: z.string().min(1),
    dialect: z.enum(['adg', 'ubo', 'abp']),
    licence: z.string().min(1),
    pinnedRawUrl: z.string().url(),
    latestRawUrl: z.string().url(),
    normalizedTextSha256: z.string().regex(/^[0-9a-f]{64}$/),
    headings: z.array(headingSchema),
}).strict();

const sources = z.object({
    format: z.literal('agtree-doc-sources/1'),
    sources: z.array(sourceSchema),
}).strict().parse(sourcesJson);

const matrix = z.object({
    format: z.literal('agtree-syntax-traceability/1'),
    sources: z.array(sourceSchema),
    dispositionDefinitions: z.record(z.enum(DISPOSITIONS), z.string().min(1)),
    responsibilitySplit: z.object({
        syntax: z.array(z.string().min(1)),
        semantic: z.array(z.string().min(1)),
        runtime: z.array(z.string().min(1)),
    }).strict(),
    aliases: z.record(z.string(), z.array(z.object({
        from: z.string().min(1),
        to: z.string().min(1),
        source: z.string().min(1),
    }).strict())),
    ignoredHeadings: z.record(z.string(), z.array(z.object({
        anchor: z.string().min(1),
        reason: z.string().min(1),
    }).strict())),
    rows: z.array(z.object({
        id: z.string().min(1),
        category: z.string().min(1),
        construct: z.string().min(1),
        dialects: z.array(z.enum(['adg', 'ubo', 'abp'])).min(1),
        responsibility: z.array(z.enum(['syntax', 'semantic', 'runtime'])).min(1),
        sources: z.array(z.object({
            doc: z.enum(['KB', 'UBO', 'PCF', 'RES', 'SCR', 'TSCR', 'RED', 'SCT', 'ABP', 'ABPS', 'ABPO']),
            url: z.string().url(),
            section: z.string().min(1),
            revision: z.string().min(1),
            anchorFound: z.literal(true),
        }).strict()),
        expected: z.object({
            tokenizer: z.string().nullable(),
            structure: z.string().nullable(),
            ast: z.string().nullable(),
            validation: z.string().nullable(),
            nodeType: z.string().nullable(),
        }).strict(),
        examples: z.object({
            input: z.array(z.string()),
            mustReject: z.array(z.string()),
            fixtureIds: z.array(z.string()),
        }).strict(),
        tests: z.array(z.string()),
        missingCoverage: z.string().nullable(),
        intentionalLimitation: z.string().nullable(),
        dialectDifferences: z.string().nullable(),
        gap: z.nativeEnum(KnownIssue).nullable(),
        disposition: z.enum(DISPOSITIONS),
        notes: z.string().nullable(),
        releaseNote: z.string().optional(),
    }).strict()),
    documentationErrors: z.array(z.object({
        id: z.string().min(1),
        source: z.string().min(1),
        summary: z.string().min(1),
        reportDraft: z.string().min(1),
        reportUrl: z.string().url().nullable(),
        filingStatus: z.literal('owner-pending'),
    }).strict()),
}).strict().parse(matrixJson);

const fixture = z.object({
    examples: z.array(z.object({
        id: z.string(),
        role: z.string(),
        known: z.record(z.string(), z.nativeEnum(KnownIssue)).optional(),
    }).passthrough()),
}).parse(fixtureJson);

const caseById = new Map(allCases.map((testCase) => [testCase.id, testCase]));
const fixtureById = new Map(fixture.examples.map((example) => [example.id, example]));
const ALLOWED_AMBIGUITIES = new Set(['RES-02', 'RES-03', 'RES-04', 'RES-05', 'RES-08', 'RES-09']);
const EXPECTED_GENERATED_ROWS = [
    ...[
        'has', 'contains', 'matches-css', 'matches-attr', 'matches-property', 'xpath',
        'nth-ancestor', 'upward', 'is', 'not', 'empty-trimmed', 'if-not',
    ].map((name) => `PSEUDO-adg-${name}`),
    ...[
        'edit-outbound-object', 'edit-inbound-object', 'edit-this-object', 'edit-element-object',
        'jsonl-edit-xhr-response', 'jsonl-edit-fetch-response',
    ].map((name) => `SCRIPTLET-ubo-${name}`),
];
/**
 * Tested rows with a semantic part that no validator or compatibility table covers.
 */
const ROWS_WITHOUT_SEMANTIC_CHECK = new Set([
    // AGTree has no table of cosmetic modifier names, so the rows claim no name check.
    'CMOD-adg-app',
    'CMOD-adg-domain',
    'CMOD-adg-path',
    'CMOD-adg-url',
    // The parser rejects the pseudo-element, and a linked case checks that.
    'HTML-04',
    // The parser accepts any condition name, and the linked cases check that.
    'PRE-05',
]);
const CATCH_ALL_IGNORE_REASONS = new Set([
    'Narrative, product, or grouping section. Its construct rows carry the syntax references.',
    'Parameter, usage, example, or alias subsection of a mapped parent construct.',
]);

describe('syntax traceability matrix', () => {
    it('pins all eleven sources and repeats their complete heading lists', () => {
        expect(sources.sources.map((source) => source.id).sort()).toEqual([
            'ABP', 'ABPO', 'ABPS', 'KB', 'PCF', 'RED', 'RES', 'SCR', 'SCT', 'TSCR', 'UBO',
        ]);
        expect(matrix.sources).toEqual(sources.sources);
        for (const source of matrix.sources) {
            expect(source.headings.length, source.id).toBeGreaterThan(0);
            expect(new Set(source.headings.map((heading) => heading.anchor)).size, source.id)
                .toBe(source.headings.length);
            expect(source.revision.length, source.id).toBeGreaterThan(10);
            expect(source.licence.length, source.id).toBeGreaterThan(10);
        }
    });

    it('maps or explicitly ignores every heading and resolves every source anchor', () => {
        const mapped = new Set(matrix.rows.flatMap((row) => row.sources.map((source) => (
            `${source.doc}#${source.url.split('#').at(-1)}`
        ))));
        const sourceById = new Map(matrix.sources.map((source) => [source.id, source]));
        for (const source of matrix.sources) {
            const ignored = matrix.ignoredHeadings[source.id] ?? [];
            const ignoredAnchors = new Set(ignored.map((heading) => heading.anchor));
            expect(ignored.length, source.id).toBe(ignoredAnchors.size);
            for (const heading of source.headings) {
                const key = `${source.id}#${heading.anchor}`;
                expect(mapped.has(key) || ignoredAnchors.has(heading.anchor), key).toBe(true);
                if (ignoredAnchors.has(heading.anchor)) {
                    expect(ignored.find((item) => item.anchor === heading.anchor)?.reason, key).toBeTruthy();
                }
            }
        }
        for (const row of matrix.rows) {
            for (const reference of row.sources) {
                const source = sourceById.get(reference.doc);
                const anchor = reference.url.split('#').at(-1);
                expect(source, `${row.id}: ${reference.doc}`).toBeDefined();
                expect(
                    source?.headings.some((heading) => heading.anchor === anchor),
                    `${row.id}: ${reference.url}`,
                ).toBe(true);
                expect(reference.revision).toBe(source?.revision);
            }
        }
    });

    it('uses unique rows and complete disposition references', () => {
        expect(new Set(matrix.rows.map((row) => row.id)).size).toBe(matrix.rows.length);
        for (const row of matrix.rows) {
            // Only a row without a test names the missing test.
            expect(row.missingCoverage !== null, row.id).toBe(row.disposition === 'supported-missing-test');
            if (row.disposition === 'supported-and-tested') {
                expect(row.tests.length, row.id).toBeGreaterThan(0);
                for (const id of row.tests) {
                    expect(caseById.has(id), `${row.id}: ${id}`).toBe(true);
                }
            } else if (row.disposition === 'supported-missing-test') {
                expect(row.missingCoverage, row.id).toBeTruthy();
            } else if (row.disposition === 'supported-defective') {
                expect(row.gap, row.id).toBe(KnownIssue.LibraryDefect);
                expect(row.releaseNote, row.id).toBeTruthy();
                expect(row.tests.some((id) => {
                    const testCase = caseById.get(id);
                    return testCase?.known
                        || testCase?.factsKnown
                        || testCase?.roundTripKnown
                        || testCase?.validation?.some((expectation) => expectation.known)
                        || testCase?.conversion?.known
                        || fixtureById.get(id)?.known;
                }), row.id).toBe(true);
            } else if (row.disposition === 'intentionally-unsupported') {
                expect(row.intentionalLimitation, row.id).toBeTruthy();
            } else if (row.disposition === 'outside-agtree-responsibility') {
                expect(row.responsibility, row.id).toContain('runtime');
                expect(row.notes, row.id).toBeTruthy();
            } else {
                expect(ALLOWED_AMBIGUITIES.has(row.id), row.id).toBe(true);
                expect(row.notes, row.id).toContain('owner');
            }
        }
    });

    it('links a rejecting check to every tested row that lists invalid input', () => {
        for (const row of matrix.rows) {
            if (row.disposition === 'supported-and-tested' && row.examples.mustReject.length > 0) {
                expect(
                    row.tests.some((id) => caseById.get(id)?.error)
                    || row.examples.fixtureIds.some((id) => fixtureById.get(id)?.role === 'invalid-syntax'),
                    row.id,
                ).toBe(true);
            }
        }
    });

    it('rejects every invalid input of a tested row', () => {
        for (const row of matrix.rows) {
            if (row.disposition === 'supported-and-tested') {
                for (const input of row.examples.mustReject) {
                    expect(
                        () => parseAst(input, { bodies: { html: true, selectors: true } }),
                        `${row.id}: ${input}`,
                    ).toThrow();
                }
            }
        }
    });

    it('links a semantic check to every tested row that claims one', () => {
        const unchecked = matrix.rows.filter((row) => (
            row.disposition === 'supported-and-tested'
            && row.responsibility.includes('semantic')
            && !row.tests.some((id) => caseById.get(id)?.validation?.length || caseById.get(id)?.conversion)
        )).map((row) => row.id);

        expect(new Set(unchecked)).toEqual(ROWS_WITHOUT_SEMANTIC_CHECK);
    });

    it('includes every reviewed generated construct row', () => {
        const rowById = new Map(matrix.rows.map((row) => [row.id, row]));
        for (const id of EXPECTED_GENERATED_ROWS) {
            expect(rowById.has(id), id).toBe(true);
            expect(rowById.get(id)?.tests.length, id).toBeGreaterThan(0);
        }
    });

    it('never marks a linked behavior defect as supported and tested', () => {
        for (const row of matrix.rows) {
            if (row.disposition !== 'supported-and-tested') {
                continue;
            }
            for (const id of row.tests) {
                const testCase = caseById.get(id);
                const dialects = Object.values(testCase?.dialects ?? {});
                expect(testCase?.known, `${row.id}: ${id}`).not.toBe(KnownIssue.LibraryDefect);
                expect(testCase?.factsKnown, `${row.id}: ${id}`).not.toBe(KnownIssue.LibraryDefect);
                expect(testCase?.roundTripKnown, `${row.id}: ${id}`).not.toBe(KnownIssue.LibraryDefect);
                expect(
                    testCase?.validation?.some((expectation) => expectation.known === KnownIssue.LibraryDefect),
                    `${row.id}: ${id}`,
                ).not.toBe(true);
                expect(testCase?.conversion?.known, `${row.id}: ${id}`).not.toBe(KnownIssue.LibraryDefect);
                expect(dialects.some((dialect) => (
                    dialect.known === KnownIssue.LibraryDefect
                    || dialect.factsKnown === KnownIssue.LibraryDefect
                    || dialect.roundTripKnown === KnownIssue.LibraryDefect
                )), `${row.id}: ${id}`).toBe(false);
                expect(fixtureById.get(id)?.known, `${row.id}: ${id}`).toBeUndefined();
            }
        }
    });

    it('keeps the ABP trailing-semicolon generation defect independent of name validation', () => {
        const row = matrix.rows.find((candidate) => candidate.id === 'SCRG-13');
        expect(row?.disposition).toBe('supported-defective');
        expect(row?.tests.some((id) => caseById.get(id)?.roundTripKnown === KnownIssue.LibraryDefect)).toBe(true);
    });

    it('replaces catch-all heading ignores with reviewed reasons', () => {
        for (const ignored of Object.values(matrix.ignoredHeadings).flat()) {
            expect(CATCH_ALL_IGNORE_REASONS.has(ignored.reason), `${ignored.anchor}: ${ignored.reason}`).toBe(false);
        }
    });

    it('records aliases, responsibility, and owner-pending documentation reports', () => {
        expect(matrix.responsibilitySplit.syntax.length).toBeGreaterThan(0);
        expect(matrix.responsibilitySplit.semantic.length).toBeGreaterThan(0);
        expect(matrix.responsibilitySplit.runtime.length).toBeGreaterThan(0);
        expect(matrix.aliases.KB).toContainEqual(expect.objectContaining({ from: 'doc', to: 'document' }));
        expect(matrix.aliases.UBO).toContainEqual(expect.objectContaining({ from: 'frame', to: 'subdocument' }));
        expect(matrix.documentationErrors.length).toBeGreaterThanOrEqual(7);
        for (const error of matrix.documentationErrors) {
            expect(error.filingStatus).toBe('owner-pending');
            expect(error.reportDraft.length).toBeGreaterThan(20);
        }
    });
});
