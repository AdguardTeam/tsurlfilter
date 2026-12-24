import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { StringLineReader } from '../../../src/filterlist/reader/string-line-reader';

describe('StringLineReader', () => {
    let reader: StringLineReader;

    describe('LF line endings', () => {
        beforeEach(() => {
            reader = new StringLineReader('line1\nline2\nline3');
        });

        it('reads lines correctly', () => {
            expect(reader.readLine()).toBe('line1');
            expect(reader.getCurrentLineNumber()).toBe(2);
            expect(reader.readLine()).toBe('line2');
            expect(reader.getCurrentLineNumber()).toBe(3);
            expect(reader.readLine()).toBe('line3');
            expect(reader.getCurrentLineNumber()).toBe(4);
            expect(reader.readLine()).toBeNull();
            expect(reader.getCurrentPos()).toBe(-1);
        });
    });

    describe('CRLF line endings', () => {
        beforeEach(() => {
            reader = new StringLineReader('line1\r\nline2\r\nline3');
        });

        it('reads lines correctly', () => {
            expect(reader.readLine()).toBe('line1');
            expect(reader.getCurrentLineNumber()).toBe(2);
            expect(reader.readLine()).toBe('line2');
            expect(reader.getCurrentLineNumber()).toBe(3);
            expect(reader.readLine()).toBe('line3');
            expect(reader.getCurrentLineNumber()).toBe(4);
            expect(reader.readLine()).toBeNull();
            expect(reader.getCurrentPos()).toBe(-1);
        });
    });

    describe('Mixed endings', () => {
        beforeEach(() => {
            reader = new StringLineReader('a\r\nb\nc\r\nd');
        });

        it('handles mixed line endings properly', () => {
            expect(reader.readLine()).toBe('a');
            expect(reader.readLine()).toBe('b');
            expect(reader.readLine()).toBe('c');
            expect(reader.readLine()).toBe('d');
            expect(reader.readLine()).toBeNull();
        });
    });

    describe('No line breaks', () => {
        beforeEach(() => {
            reader = new StringLineReader('singleline');
        });

        it('returns the whole string then null', () => {
            expect(reader.readLine()).toBe('singleline');
            expect(reader.readLine()).toBeNull();
        });
    });

    describe('Empty string', () => {
        beforeEach(() => {
            reader = new StringLineReader('');
        });

        it('immediately returns null', () => {
            expect(reader.readLine()).toBeNull();
            expect(reader.getCurrentLineNumber()).toBe(1);
            expect(reader.getCurrentPos()).toBe(-1);
            expect(reader.getDataLength()).toBe(0);
        });
    });

    it.each([
        // One search for each line, and one for the line break that is not in the list
        ['\r', 1_001],
        ['\n', 1_001],
        // Both line breaks are searched for in each line
        ['\r\n', 2_000],
    ])('searches for the line break %j in linear time', (lineBreak, searches) => {
        const text = `a${lineBreak}`.repeat(1_000);
        const indexOf = vi.spyOn(String.prototype, 'indexOf');

        try {
            reader = new StringLineReader(text);
            let count = 0;
            while (reader.readLine() === 'a') {
                count += 1;
            }

            // The reader is not the only code that uses this method
            const calls = indexOf.mock.contexts.filter((context) => String(context) === text).length;

            expect(count).toBe(1_000);
            expect(calls).toBe(searches);
        } finally {
            indexOf.mockRestore();
        }
    });

    describe('getDataLength()', () => {
        it('returns the correct data length', () => {
            const text = 'line1\nline2';
            reader = new StringLineReader(text);
            expect(reader.getDataLength()).toBe(text.length);
        });
    });
});
