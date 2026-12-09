import { describe, expect, test } from 'vitest';

import { ReasonUtils } from '../../src/utils/reason';

describe('Reason utils', () => {
    describe('parseValue', () => {
        test.each([
            {
                actual: 'Tracker',
                expected: 'Tracker',
            },
            {
                actual: '"Tracker"',
                expected: 'Tracker',
            },
            {
                actual: '"Tracker, ads"',
                expected: 'Tracker, ads',
            },
            {
                actual: '',
                expected: '',
            },
            {
                actual: '""',
                expected: '',
            },
            {
                actual: "''",
                expected: '',
            },
            {
                actual: "'Tracker, ads'",
                expected: 'Tracker, ads',
            },
            {
                actual: "'Don\\'t track'",
                expected: "Don't track",
            },
            {
                actual: "'Tracker'",
                expected: 'Tracker',
            },
            {
                // An unterminated quote is not stripped.
                actual: '"Tracker',
                expected: '"Tracker',
            },
            {
                // A closing quote preceded by an odd run of backslashes is
                // escaped, so it is part of the value and is not stripped.
                actual: String.raw`"Tracker\"`,
                expected: '"Tracker"',
            },
            {
                actual: String.raw`Tracker\, ads`,
                expected: 'Tracker, ads',
            },
            {
                actual: String.raw`\$5`,
                expected: '$5',
            },
            {
                actual: '"Line 1\\nLine 2\\tTabbed"',
                expected: 'Line 1\nLine 2\tTabbed',
            },
            {
                actual: '"Contains \\"quoted\\" text"',
                expected: 'Contains "quoted" text',
            },
            {
                actual: '"Path\\\\to\\\\file"',
                expected: 'Path\\to\\file',
            },
            {
                actual: '"Unicode: \\u0041\\u0042\\u0043"',
                expected: 'Unicode: ABC',
            },
            {
                actual: '"Escaped \\/ slash"',
                expected: 'Escaped / slash',
            },
            {
                actual: '"Back\\bspace"',
                expected: 'Back\bspace',
            },
            {
                actual: '"Form\\ffeed"',
                expected: 'Form\ffeed',
            },
            {
                actual: '"Carriage\\rreturn"',
                expected: 'Carriage\rreturn',
            },
            {
                actual: '"Unknown \\x escape"',
                expected: 'Unknown \\x escape',
            },
        ])('parses $actual', ({ actual, expected }) => {
            expect(ReasonUtils.parseValue(actual)).toBe(expected);
        });
    });

    describe('unescape', () => {
        test('keeps a lone trailing backslash', () => {
            expect(ReasonUtils.unescape('trailing\\')).toBe('trailing\\');
        });

        test('keeps an incomplete unicode escape', () => {
            expect(ReasonUtils.unescape('\\u004')).toBe('\\u004');
            expect(ReasonUtils.unescape('\\uZZZZ')).toBe('\\uZZZZ');
        });

        test('does not remove inner quotes', () => {
            expect(ReasonUtils.unescape('a"b"c')).toBe('a"b"c');
        });

        test('unescapes an escaped single quote', () => {
            expect(ReasonUtils.unescape("Don\\'t")).toBe("Don't");
        });

        test('unescapes an escaped comma and dollar sign', () => {
            expect(ReasonUtils.unescape(String.raw`Tracker\, ads`)).toBe('Tracker, ads');
            expect(ReasonUtils.unescape(String.raw`\$5`)).toBe('$5');
        });
    });
});
