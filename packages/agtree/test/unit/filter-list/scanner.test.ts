import { describe, expect, test } from 'vitest';

import type { ParserCapacity } from '../../../src/ast-builder/capacity';
import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { FilterListScanner } from '../../../src/cursor/filter-list-scanner';
import { CapacityOverflowError } from '../../../src/errors/capacity-overflow-error';
import { MAX_TOKEN_CAPACITY } from '../../../src/limits';
import { RuleKind } from '../../../src/structural/rule';

/**
 * Scanner callbacks that the tests record.
 */
enum ScanEventType {
    Rule = 'rule',
    Empty = 'empty',
    Error = 'error',
}

/**
 * One recorded callback with the reported source range.
 */
type ScanEvent =
    | [type: ScanEventType.Rule, start: number, end: number, kind: RuleKind]
    | [type: ScanEventType.Empty, start: number, end: number]
    | [type: ScanEventType.Error, start: number, end: number, error: unknown];

/**
 * Records every callback of one scan.
 *
 * @param scanner Scanner to run.
 * @param source Filter list source.
 *
 * @returns Callbacks in the order of the calls.
 */
const scan = (scanner: FilterListScanner, source: string): ScanEvent[] => {
    const events: ScanEvent[] = [];
    scanner.scan(
        source,
        (kind, start, end) => events.push([ScanEventType.Rule, start, end, kind]),
        (start, end) => events.push([ScanEventType.Empty, start, end]),
        (error, start, end) => events.push([ScanEventType.Error, start, end, error]),
    );
    return events;
};

describe('FilterListScanner', () => {
    // One instance scans every source, so state must not leak between scans.
    const scanner = new FilterListScanner();

    test.each<[string, string, ScanEvent[]]>([
        ['one network rule', '||example.com^', [
            [ScanEventType.Rule, 0, 14, RuleKind.Network],
        ]],
        ['one network rule with a modifier', '||example.com^$script', [
            [ScanEventType.Rule, 0, 21, RuleKind.Network],
        ]],
        ['rules of every kind', '||example.com^\n! comment\nexample.org##.ad', [
            [ScanEventType.Rule, 0, 14, RuleKind.Network],
            [ScanEventType.Rule, 15, 24, RuleKind.Comment],
            [ScanEventType.Rule, 25, 41, RuleKind.Cosmetic],
        ]],
        ['a CRLF line break', '||a.com^\r\n||b.com^', [
            [ScanEventType.Rule, 0, 8, RuleKind.Network],
            [ScanEventType.Rule, 10, 18, RuleKind.Network],
        ]],
        ['a CR line break', '||a.com^\r||b.com^', [
            [ScanEventType.Rule, 0, 8, RuleKind.Network],
            [ScanEventType.Rule, 9, 17, RuleKind.Network],
        ]],
        ['mixed line breaks', '! a\r\n! b\r! c\n! d', [
            [ScanEventType.Rule, 0, 3, RuleKind.Comment],
            [ScanEventType.Rule, 5, 8, RuleKind.Comment],
            [ScanEventType.Rule, 9, 12, RuleKind.Comment],
            [ScanEventType.Rule, 13, 16, RuleKind.Comment],
        ]],
        ['a backslash before LF', '! comment \\\n||example.com^', [
            [ScanEventType.Rule, 0, 11, RuleKind.Comment],
            [ScanEventType.Rule, 12, 26, RuleKind.Network],
        ]],
        ['a backslash before CRLF', 'a\\\r\n||example.com^', [
            [ScanEventType.Rule, 0, 2, RuleKind.Network],
            [ScanEventType.Rule, 4, 18, RuleKind.Network],
        ]],
        ['an empty line between rules', '||a.com^\n\n||b.com^', [
            [ScanEventType.Rule, 0, 8, RuleKind.Network],
            [ScanEventType.Empty, 9, 9],
            [ScanEventType.Rule, 10, 18, RuleKind.Network],
        ]],
        ['a trailing line break', '||a.com^\n', [
            [ScanEventType.Rule, 0, 8, RuleKind.Network],
        ]],
        ['a trailing line break after two rules', '||a.com^\n! comment\n', [
            [ScanEventType.Rule, 0, 8, RuleKind.Network],
            [ScanEventType.Rule, 9, 18, RuleKind.Comment],
        ]],
        // Every line break ends one empty line, and no line follows the last.
        ['only line breaks', '\n\n\n', [
            [ScanEventType.Empty, 0, 0],
            [ScanEventType.Empty, 1, 1],
            [ScanEventType.Empty, 2, 2],
        ]],
        ['an empty source', '', []],
    ])('reports the lines of %s', (_, source, expected) => {
        expect(scan(scanner, source)).toEqual(expected);
    });

    test('reports every rule of a list with 1000 rules', () => {
        const source = Array.from({ length: 1000 }, (_, index) => `||domain${index}.com^`).join('\n');
        const events = scan(scanner, source);

        expect(events).toHaveLength(1000);
        expect(events.every(([type]) => type === ScanEventType.Rule)).toBe(true);
    });

    test('works after reset() releases grown buffers', () => {
        const growingRule = `${Array.from({ length: 200 }, (_, index) => `d${index}.com`).join(',')}##.ad`;
        const resetScanner = new FilterListScanner();
        expect(scan(resetScanner, growingRule)).toEqual([
            [ScanEventType.Rule, 0, growingRule.length, RuleKind.Cosmetic],
        ]);

        resetScanner.reset();

        expect(scan(resetScanner, '||example.com^')).toEqual([[ScanEventType.Rule, 0, 14, RuleKind.Network]]);
    });
});

describe('FilterListScanner capacity errors', () => {
    const TOKEN_LIMIT: ParserCapacity = { tokenCapacity: 4, grow: false };
    const MODIFIER_LIMIT: ParserCapacity = { itemCapacity: 1, grow: false };
    const DATA_OVERFLOW = 'Parser data buffer overflow';

    test.each<[string, ParserCapacity, string, ScanEvent[]]>([
        ['too many tokens', TOKEN_LIMIT, 'example.com##.ad-banner', [
            [ScanEventType.Error, 0, 23, expect.any(Error)],
        ]],
        ['too many tokens before a valid rule', TOKEN_LIMIT, 'example.com##.ad-banner\n! comment', [
            [ScanEventType.Error, 0, 23, expect.any(Error)],
            [ScanEventType.Rule, 24, 33, RuleKind.Comment],
        ]],
        ['too many tokens in two rules', TOKEN_LIMIT, 'example.com##.ad-banner\nexample.com##.ad-banner', [
            [ScanEventType.Error, 0, 23, expect.any(Error)],
            [ScanEventType.Error, 24, 47, expect.any(Error)],
        ]],
        ['too many modifiers', MODIFIER_LIMIT, '||example.com^$third-party,image', [
            [ScanEventType.Error, 0, 32, expect.objectContaining({
                message: expect.stringContaining(DATA_OVERFLOW),
            })],
        ]],
        ['too many modifiers before a valid rule', MODIFIER_LIMIT, '||example.com^$third-party,image\n! comment', [
            [ScanEventType.Error, 0, 32, expect.any(Error)],
            [ScanEventType.Rule, 33, 42, RuleKind.Comment],
        ]],
    ])('report the whole rule once and no partial rule: %s', (_, capacity, source, expected) => {
        expect(scan(new FilterListScanner(capacity), source)).toEqual(expected);
    });

    test.each<[string, ParserCapacity, string, string]>([
        ['tokens', TOKEN_LIMIT, 'example.com##.ad-banner', 'exceeds the token capacity of 4 tokens'],
        ['modifiers', MODIFIER_LIMIT, '||example.com^$third-party,image', DATA_OVERFLOW],
    ])('are thrown without an error callback: too many %s', (_, capacity, source, message) => {
        expect(() => new FilterListScanner(capacity).scan(source, () => {}, () => {})).toThrow(message);
    });

    test('carry the region and the rule offset when the token hard cap is exceeded', () => {
        const firstLine = '! comment\n';
        const oversizedRule = '.'.repeat(MAX_TOKEN_CAPACITY + 1);
        const events = scan(new FilterListScanner({ tokenCapacity: 4, grow: true }), `${firstLine}${oversizedRule}`);

        expect(events).toEqual([
            [ScanEventType.Rule, 0, 9, RuleKind.Comment],
            [ScanEventType.Error, 10, 10 + oversizedRule.length, expect.any(CapacityOverflowError)],
        ]);
        expect(events[1][3]).toMatchObject({
            region: 'tokens',
            message: expect.stringContaining(`Rule at offset ${firstLine.length}`),
        });
    });

    test('request the same size from the rule and the list parser', () => {
        const oversizedRule = '.'.repeat(MAX_TOKEN_CAPACITY + 1);
        const expected = expect.objectContaining({ region: 'tokens', requested: MAX_TOKEN_CAPACITY + 1 });

        expect(() => new RuleParserPipeline().parse(oversizedRule)).toThrow(expected);
        expect(() => new FilterListScanner().scan(oversizedRule, () => {}, () => {})).toThrow(expected);
    });

    test.each<[string, ParserCapacity]>([
        ['with growth', { tokenCapacity: 4, grow: true }],
        ['without growth', { tokenCapacity: 4, grow: false }],
    ])('carry the start of the line of an indented rule %s', (_, capacity) => {
        const events = scan(new FilterListScanner(capacity), `\n   ${'.'.repeat(MAX_TOKEN_CAPACITY + 1)}`);
        const [, start, , error] = events[1];

        expect(start).toBe(1);
        expect((error as Error).message).toContain('Rule at offset 1');
    });
});
