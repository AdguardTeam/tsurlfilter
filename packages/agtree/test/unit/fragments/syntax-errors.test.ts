import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { parseAst, parseDomainComponent } from '../../helpers/parse';

/**
 * Rejected input with the exact message and range.
 */
type ErrorRow = [input: string, message: string, start: number, end: number];

/**
 * Checks the class, message, and range of a syntax error.
 *
 * @param parse Parser call.
 * @param message Expected message.
 * @param start Expected start offset.
 * @param end Expected end offset.
 */
const expectSyntaxError = (parse: () => unknown, message: string, start: number, end: number): void => {
    expect(parse).toThrow(AdblockSyntaxError);
    expect(parse).toThrow(expect.objectContaining({ message, start, end }));
};

const EMPTY_MODIFIER_NAME = 'Modifier name cannot be empty';
const EMPTY_MODIFIER_VALUE = 'Modifier value cannot be empty';
const UNEXPECTED_TEXT = 'Unexpected text after the modifier name';
const MISPLACED_WHITESPACE = 'White space is not allowed next to a separator of the modifier list';
const UNCLOSED_HINT = 'Missing closing parenthesis for hint "HINT"';
const EMPTY_AGENT_NAME = 'Agent name cannot be empty';
const EMPTY_AGENT_LIST = 'Empty agent list';
const MISPLACED_STYLE = ':style() and :remove() can only be used at the end of the selector';
const EMPTY_ITEM = 'Empty value specified in the list';
const UNCLOSED_REGEXP = 'Unclosed regexp literal, no closing delimiter found';
const NO_DOMAIN_WHITESPACE = 'White space is not allowed in the domain list';
const NO_ITEM_AFTER_MARKER = 'Exception marker must be followed by a value';
const DOUBLE_MARKER = 'Exception marker cannot be followed by another exception marker';
const WHITESPACE_AFTER_MARKER = 'Exception marker cannot be followed by whitespace';

describe('rule syntax errors', () => {
    describe('network rules', () => {
        test.each<ErrorRow>([
            ['||example.com^$script,,domain=x.com', EMPTY_MODIFIER_NAME, 22, 23],
            ['||example.com^$script,', EMPTY_MODIFIER_NAME, 21, 22],
            ['||example.com^$,', EMPTY_MODIFIER_NAME, 15, 16],
            ['||example.com^$~', EMPTY_MODIFIER_NAME, 15, 16],
            ['a$   ,', EMPTY_MODIFIER_NAME, 5, 6],
            ['||example.com^$script,~', EMPTY_MODIFIER_NAME, 22, 23],
            ['||example.com^$', 'Empty modifiers are not allowed', 14, 15],
            ['||example.com^$domain=', EMPTY_MODIFIER_VALUE, 22, 22],
            ['||example.com^$removeparam=', EMPTY_MODIFIER_VALUE, 27, 27],
            ['||example.com^$replace=', EMPTY_MODIFIER_VALUE, 23, 23],
            ['||example.com^$script=', EMPTY_MODIFIER_VALUE, 22, 22],
            ['||example.com^$domain=a.com|b.com,,script', EMPTY_MODIFIER_NAME, 34, 35],
            ['||example.com^$script,third-party;domain=example.org', UNEXPECTED_TEXT, 33, 52],
            ['||example.com^$script,third-party.x', UNEXPECTED_TEXT, 33, 35],
            ['||example.com^$script,important!', UNEXPECTED_TEXT, 31, 32],
            ['||example.com^$script,third-party)', UNEXPECTED_TEXT, 33, 34],
            ['$a,a.', UNEXPECTED_TEXT, 4, 5],
            ['||a.com^$script,a b', UNEXPECTED_TEXT, 18, 19],
            [String.raw`[$d\omain=/7tv\d+\.com$/]##body .x`, UNEXPECTED_TEXT, 3, 24],
            ['||a.com^$script, third-party', MISPLACED_WHITESPACE, 16, 17],
            ['||a.com^$script ,third-party', MISPLACED_WHITESPACE, 15, 16],
            ['||a.com^$script,\t third-party', MISPLACED_WHITESPACE, 16, 18],
            ['||a.com^$domain=example.org ,script', MISPLACED_WHITESPACE, 27, 28],
            ['||a.com^$ script', MISPLACED_WHITESPACE, 9, 10],
            ['||a.com^$~ script', MISPLACED_WHITESPACE, 10, 11],
            ['||a.com^$redirect= noopjs', MISPLACED_WHITESPACE, 18, 19],
            ['||a.com^$redirect =noopjs', MISPLACED_WHITESPACE, 17, 18],
            ['[$path=/a ,domain=a.com]##.ad', MISPLACED_WHITESPACE, 9, 10],
            ['[$ path=/a]##.ad', MISPLACED_WHITESPACE, 2, 3],
            ['@@', 'Network rule must have a pattern or modifiers', 0, 2],
        ])('rejects %s: %s', (input, message, start, end) => {
            expectSyntaxError(() => parseAst(input), message, start, end);
        });
    });

    describe('comments', () => {
        test.each<ErrorRow>([
            ['[Adblock Plus 2.0 3.1]', 'Duplicated versions are not allowed', 0, 22],
            ['[AdGuard 1.0 2.0]', 'Duplicated versions are not allowed', 0, 17],
            ['[Adblock PlusExtra 1.0 2.0]', 'Duplicated versions are not allowed', 0, 27],
            ['[]', EMPTY_AGENT_LIST, 0, 2],
            ['[ ]', EMPTY_AGENT_LIST, 0, 3],
            ['[;]', EMPTY_AGENT_NAME, 1, 3],
            ['[ ; ]', EMPTY_AGENT_NAME, 2, 5],
            ['!+ HINT(', UNCLOSED_HINT, 7, 8],
            ['!+ HINT(foo', UNCLOSED_HINT, 7, 11],
            ['!+', 'Empty hint list', 0, 2],
            ['!+ (a)', 'Empty hint name', 3, 4],
            ['!+ PLATFORM (a)', 'Empty hint name', 12, 13],
            ['!+ HINT_NAME1()', 'Invalid hint name: "HINT_NAME1"', 12, 13],
            ['!+ PLATFORM(a)b', 'Unexpected text after the parameters of hint "PLATFORM"', 14, 15],
            ['!#if (a', 'Missing closing parenthesis in logical expression', 7, 7],
            ['!#if (a b)', 'Missing closing parenthesis in logical expression', 8, 9],
            ['!#if 1', 'Unexpected token in logical expression', 5, 6],
            [
                '!#safari_cb_affinity general',
                'Parameters of the "safari_cb_affinity" directive must be in parentheses',
                21,
                28,
            ],
            [
                '!#safari_cb_affinity(all',
                'Missing closing parenthesis for the "safari_cb_affinity" directive',
                20,
                24,
            ],
            [
                '!#safari_cb_affinity(all) text',
                'Unexpected text after the parameters of the "safari_cb_affinity" directive',
                26,
                30,
            ],
            ['!#if', 'Directive "if" requires parameters', 2, 4],
            ['!#include', 'Directive "include" requires parameters', 2, 9],
        ])('rejects %s: %s', (input, message, start, end) => {
            expectSyntaxError(() => parseAst(input), message, start, end);
        });
    });

    describe('cosmetic rules', () => {
        test.each<ErrorRow>([
            ['[$path=/a example.com##.ads', 'Unclosed AdGuard modifier list: missing ]', 0, 23],
            ['[$]example.com##.ads', 'AdGuard modifier list [$...] is empty', 0, 3],
            ['example.com##', 'Element hiding rule has empty body', 11, 13],
            ['##div:style(color: red):has(a)', MISPLACED_STYLE, 23, 24],
            ['example.com##div:style(a):style(b)', MISPLACED_STYLE, 25, 26],
            ['example.com##div:not(:style(a))', ':style() cannot be nested inside a pseudo-class', 21, 27],
            [
                '[$path=/x]##div:style(color: red)',
                'Cannot mix AdGuard modifier list [$...] with uBO pseudo-class modifiers',
                12,
                33,
            ],
            ['example.com,,example.org##.ad', EMPTY_ITEM, 11, 13],
            ['example.com,~##.ad', NO_ITEM_AFTER_MARKER, 12, 13],
            ['example.com,~ ##.ad', WHITESPACE_AFTER_MARKER, 12, 14],
            ['example.com,~~example.org##.ad', DOUBLE_MARKER, 12, 14],
            ['~ example.com##.ad', WHITESPACE_AFTER_MARKER, 0, 2],
            ['example.org ##.ad', NO_DOMAIN_WHITESPACE, 11, 12],
            ['example.com, example.org##.ad', NO_DOMAIN_WHITESPACE, 12, 13],
            ['example.com example.org##.ad', NO_DOMAIN_WHITESPACE, 11, 12],
            ['a.com b.com ##.ad', NO_DOMAIN_WHITESPACE, 5, 6],
            ['/a b/ ,example.org##.ad', NO_DOMAIN_WHITESPACE, 5, 6],
            [',example.com##.ad', 'Value list cannot start with a separator', 0, 1],
            ['example.com,##.ad', 'Value list cannot end with a separator', 11, 12],
        ])('rejects %s: %s', (input, message, start, end) => {
            expectSyntaxError(() => parseAst(input), message, start, end);
        });
    });
});

describe('domain list syntax errors', () => {
    test.each<ErrorRow>([
        [',a', 'Value list cannot start with a separator', 0, 1],
        ['a,', 'Value list cannot end with a separator', 1, 2],
        ['a,,b', EMPTY_ITEM, 1, 3],
        ['/a,,b', EMPTY_ITEM, 2, 4],
        ['b.com,/a(,,),,c', EMPTY_ITEM, 12, 14],
        ['/a(,,b', EMPTY_ITEM, 3, 5],
        ['/a[,,b', EMPTY_ITEM, 3, 5],
        ['~', NO_ITEM_AFTER_MARKER, 0, 1],
        ['~,a', 'Exception marker cannot be followed by a separator', 0, 2],
        ['a,~~b', DOUBLE_MARKER, 2, 4],
        ['~ a', WHITESPACE_AFTER_MARKER, 0, 2],
        ['a~~b', DOUBLE_MARKER, 1, 3],
        ['a~,b', 'Exception marker cannot be followed by a separator', 1, 3],
        ['a,b~', NO_ITEM_AFTER_MARKER, 3, 4],
        ['/a/ i,b.com', UNCLOSED_REGEXP, 0, 11],
        ['/a/gz,b.com', UNCLOSED_REGEXP, 0, 11],
        ['/a/ ,b.com', NO_DOMAIN_WHITESPACE, 3, 4],
        ['a, b', NO_DOMAIN_WHITESPACE, 2, 3],
        ['a ,b', NO_DOMAIN_WHITESPACE, 1, 2],
        ['a, ,b', EMPTY_ITEM, 1, 4],
    ])('rejects the list %s: %s', (input, message, start, end) => {
        expectSyntaxError(() => parseDomainComponent(input, 0, ','), message, start, end);
    });
});
