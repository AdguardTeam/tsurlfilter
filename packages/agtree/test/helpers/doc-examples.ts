/**
 * @file Reader of the committed documentation examples. The tests and the
 * scripts use it, so all of them reject an invalid fixture.
 */
import * as z from 'zod';

import {
    DocDialect,
    type DocExamplesFixture,
    ExampleCheck,
    ExampleRole,
    ParseVerdict,
    ReviewState,
    RoundTripMode,
    ValidatorVerdict,
} from '../../scripts/doc-example-types';
import { KnownIssue } from '../known-issues';

const exampleSchema = z.object({
    id: z.string().regex(/^[A-Z]+:[0-9a-f]{10}$/),
    source: z.enum(['KB', 'UBO', 'PCF', 'RES', 'SCR', 'TSCR', 'RED', 'SCT', 'ABP', 'ABPS', 'ABPO']),
    anchor: z.string().min(1),
    text: z.string().min(1),
    role: z.nativeEnum(ExampleRole),
    expect: z.object({
        parse: z.nativeEnum(ParseVerdict),
        type: z.string().min(1).optional(),
        roundTrip: z.nativeEnum(RoundTripMode).optional(),
        roundTripOutput: z.string().optional(),
        validator: z.nativeEnum(ValidatorVerdict).optional(),
    }).strict(),
    review: z.nativeEnum(ReviewState),
    reason: z.string().min(1),
    known: z.record(z.nativeEnum(ExampleCheck), z.literal(KnownIssue.LibraryDefect)).optional(),
    manual: z.literal(true).optional(),
}).strict();

const fixtureSchema = z.object({
    format: z.literal('agtree-doc-examples/1'),
    sources: z.record(z.string(), z.object({
        url: z.string().url(),
        revision: z.string().min(1),
        dialect: z.nativeEnum(DocDialect),
        licence: z.string().min(1),
    }).strict()),
    examples: z.array(exampleSchema),
}).strict();

/**
 * Reader of `fixtures/doc-examples.json`.
 */
export class DocExamplesReader {
    /**
     * Validates the parsed fixture file.
     *
     * @param json Parsed JSON.
     *
     * @returns Validated fixture.
     *
     * @throws If the fixture has an invalid value, such as an unknown issue name.
     */
    public static read(json: unknown): DocExamplesFixture {
        return fixtureSchema.parse(json);
    }
}
