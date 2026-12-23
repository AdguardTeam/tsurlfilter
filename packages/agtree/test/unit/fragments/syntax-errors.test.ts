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
const UNCLOSED_HINT = 'Missing closing parenthesis for hint "HINT"';
const EMPTY_AGENT_NAME = 'Agent name cannot be empty';
const EMPTY_AGENT_LIST = 'Empty agent list';
const MISPLACED_STYLE = ':style() and :remove() can only be used at the end of the selector';
const EMPTY_DOMAIN = 'Domain list contains empty item';

describe('rule syntax errors', () => {
    describe('network rules', () => {
        test.each<ErrorRow>([
            ['||example.com^$script,,domain=x.com', EMPTY_MODIFIER_NAME, 22, 23],
            ['||example.com^$script,', EMPTY_MODIFIER_NAME, 21, 22],
            ['||example.com^$,', EMPTY_MODIFIER_NAME, 15, 16],
            ['||example.com^$~', EMPTY_MODIFIER_NAME, 15, 16],
            ['||example.com^$script,~', EMPTY_MODIFIER_NAME, 22, 23],
            ['||example.com^$', 'Empty modifiers are not allowed', 14, 15],
            ['||example.com^$domain=', EMPTY_MODIFIER_VALUE, 22, 22],
            ['||example.com^$removeparam=', EMPTY_MODIFIER_VALUE, 27, 27],
            ['||example.com^$replace=', EMPTY_MODIFIER_VALUE, 23, 23],
            ['||example.com^$script=', EMPTY_MODIFIER_VALUE, 22, 22],
            ['@@', 'Network rule must have a pattern or modifiers', 0, 2],
        ])('rejects %s: %s', (input, message, start, end) => {
            expectSyntaxError(() => parseAst(input), message, start, end);
        });
    });

    describe('comments', () => {
        test.each<ErrorRow>([
            ['[Adblock Plus 2.0 3.1]', 'Duplicated versions are not allowed', 0, 22],
            ['[]', EMPTY_AGENT_LIST, 0, 2],
            ['[ ]', EMPTY_AGENT_LIST, 0, 3],
            ['[;]', EMPTY_AGENT_NAME, 1, 3],
            ['[ ; ]', EMPTY_AGENT_NAME, 2, 5],
            ['!+ HINT(', UNCLOSED_HINT, 7, 8],
            ['!+ HINT(foo', UNCLOSED_HINT, 7, 11],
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
            ['example.com,,example.org##.ad', EMPTY_DOMAIN, 12, 13],
            ['example.com,~##.ad', `${EMPTY_DOMAIN} after ~`, 12, 13],
            ['example.com,~ ##.ad', `${EMPTY_DOMAIN} after ~`, 12, 13],
        ])('rejects %s: %s', (input, message, start, end) => {
            expectSyntaxError(() => parseAst(input), message, start, end);
        });
    });
});

describe('domain list syntax errors', () => {
    test.each<ErrorRow>([
        [',a', 'Value list cannot start with a separator', 0, 1],
        ['a,', 'Value list cannot end with a separator', 1, 2],
        ['a,,b', 'Empty value specified in the list', 1, 3],
        ['~', `${EMPTY_DOMAIN} after ~`, 0, 1],
    ])('rejects the list %s: %s', (input, message, start, end) => {
        expectSyntaxError(() => parseDomainComponent(input, 0, ','), message, start, end);
    });
});
