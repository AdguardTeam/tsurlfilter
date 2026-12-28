import { describe, expect, it } from 'vitest';

import { matchMetadataHeaderEnd } from '../../../src/structural/comment/metadata';
import { matchDirectiveEnd, PreprocessorCommentParser } from '../../../src/structural/comment/preprocessor';
import { outlineRule } from '../../helpers/outline';
import { createTokenizedContext } from '../../helpers/tokenized-context';

describe('metadata headers', () => {
    it.each([
        ['Diff-Path: a', 9],
        ['Diff-Name: a', 9],
        ['Diff  Path: a', 10],
        ['diff path', 9],
        ['Last-Modified: a', 13],
        ['DiffPath: a', -1],
        ['Diff_Path: a', -1],
        ['Diff\tPath: a', -1],
        ['Diff--Path: a', -1],
        ['Diff- Path: a', -1],
        ['Diff', -1],
    ])('finds the end of the name in %j', (text, expected) => {
        expect(matchMetadataHeaderEnd(text, 0)).toBe(expected);
    });

    it.each([
        'Checksum',
        'Description',
        'Diff Expires',
        'Diff Name',
        'Diff Path',
        'Expires',
        'Homepage',
        'Last Modified',
        'LastModified',
        'Licence',
        'License',
        'Redirect',
        'Time Updated',
        'TimeUpdated',
        'Title',
        'Version',
    ])('knows the name %s', (name) => {
        expect(matchMetadataHeaderEnd(`${name}: a`, 0)).toBe(name.length);
    });
});

describe('preprocessor directives', () => {
    it('finds the end of a name only in the given range', () => {
        expect(matchDirectiveEnd('include', 0, 7)).toBe(7);
        expect(matchDirectiveEnd('include', 0, 4)).toBe(-1);
        expect(matchDirectiveEnd('includes', 0, 7)).toBe(7);
        expect(matchDirectiveEnd('includes', 0, 8)).toBe(-1);
        expect(matchDirectiveEnd('ifx', 0, 2)).toBe(2);
        expect(matchDirectiveEnd('include(', 0, 8)).toBe(7);
        expect(matchDirectiveEnd('include\ta', 0, 9)).toBe(7);
    });

    it('rejects an unknown name if the caller did not check it', () => {
        expect(() => PreprocessorCommentParser.parse(createTokenizedContext('!#unknown a')))
            .toThrow('Unknown preprocessor directive');
    });

    it('accepts a tab after the name', () => {
        expect(outlineRule('!#include\ta.txt'))
            .toEqual({ type: 'PreProcessorCommentRule', name: 'include', params: 'a.txt' });
    });

    it('reports a missing parenthesis at the end of the condition', () => {
        const parse = (rule: string) => () => PreprocessorCommentParser.parse(createTokenizedContext(rule));

        expect(parse('!#if (a')).toThrow(expect.objectContaining({ start: 7, end: 7 }));
        expect(parse('!#if (a b')).toThrow(expect.objectContaining({ start: 8, end: 9 }));
    });
});

describe('hint names', () => {
    it.each(['!+ a', '!+ [', '!+ `', '!+ @'])('rejects %s', (rule) => {
        expect(outlineRule(rule)).toBe(`Invalid hint name: "${rule.slice(3)}"`);
    });

    it.each(['A', 'Z', 'A_Z'])('accepts %s', (name) => {
        expect(outlineRule(`!+ ${name}`)).toMatchObject({ children: [{ name }] });
    });
});
