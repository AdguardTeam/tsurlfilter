import { describe, expect, it } from 'vitest';

import { LineSplitter } from '../../scripts/shared/lines';
import { UboProvider, UboSuite } from '../../scripts/shared/providers';

describe('uBO corpus provider', () => {
    it('strips a BOM and applies uBO line continuation without trimming single lines', () => {
        const records = UboProvider.logicalLines({
            file: 'filters/test.txt',
            text: [
                '\uFEFF  ||single.example.com^  ',
                '||continued.example.org^$domain=example.com \\',
                '    ,script',
            ].join('\r\n'),
        });

        expect(records).toHaveLength(2);
        expect(records[0]).toMatchObject({
            line: 1,
            lineEnd: 1,
            text: '  ||single.example.com^  ',
            active: null,
        });
        expect(records[1]).toMatchObject({
            line: 2,
            lineEnd: 3,
            text: '||continued.example.org^$domain=example.com,script',
        });
    });

    it('retains inactive branches and marks activity from preparser offsets', () => {
        const text = [
            '!#if env_chromium',
            '||inactive.example.org^',
            '!#endif',
            '||active.example.com^',
        ].join('\n');
        const records = UboProvider.logicalLines({
            file: 'filters/test.txt',
            text,
            keptRanges: [text.indexOf('||active'), text.length],
        });

        expect(records.map((record) => record.active)).toEqual([false, false, false, true]);
        expect(records[1].cond).toHaveLength(1);
        expect(records[3].cond).toHaveLength(0);
    });

    it('opens and closes Safari affinity like LineSplitter', () => {
        const text = [
            '!#safari_cb_affinity(general)',
            '||affine.example.com^',
            '!#safari_cb_affinity',
            '||plain.example.com^',
        ].join('\n');
        const records = UboProvider.logicalLines({ file: 'filters/test.txt', text });

        expect(records.map((record) => record.affinity)).toEqual(
            LineSplitter.withProvenance('filters/test.txt', text).map((record) => record.affinity),
        );
        expect(records.map((record) => record.affinity)).toEqual([null, 'general', null, null]);
    });

    it('rejects lone CR with the LineSplitter contract', () => {
        const inputs = [
            '||example.com^\r||example.org^',
            'first\r\nsecond\rlast',
        ];

        for (const text of inputs) {
            expect(() => LineSplitter.split(text)).toThrow(/lone CR/i);
            expect(() => UboProvider.logicalLines({ file: 'filters/test.txt', text })).toThrow(/lone CR/i);
        }
    });

    it('matches LineSplitter empty-input parity', () => {
        const records = UboProvider.logicalLines({ file: 'filters/empty.txt', text: '' });

        expect(records.map((record) => record.text)).toEqual(LineSplitter.split(''));
        expect(records).toHaveLength(0);
    });

    it('records the include graph without expanding targets', () => {
        const graph = UboProvider.includeGraph([{
            file: 'filters/filters.txt',
            text: '!#include filters-general.txt\n||example.com^',
        }, {
            file: 'filters/filters-general.txt',
            text: '||included.example.org^',
        }].map((file) => ({ ...file, records: UboProvider.logicalLines(file) })));

        expect(graph).toEqual([{
            file: 'filters/filters.txt',
            line: 1,
            target: 'filters-general.txt',
            resolvedFile: 'filters/filters-general.txt',
        }]);
    });

    it('treats a file as inactive when only inactive directives include it', () => {
        const split = (file: string, text: string, keptRanges?: number[]) => ({
            file, text, records: UboProvider.logicalLines({ file, text, keptRanges }),
        });
        const isActive = UboProvider.includeActivity([
            split('filters/a.txt', '!#include on.txt\n!#include off.txt', [0, 16]),
            split('filters/on.txt', '||on.example.com^'),
            split('filters/off.txt', '!#include nested.txt'),
            split('filters/nested.txt', '||nested.example.com^'),
        ]);

        expect(['filters/a.txt', 'filters/on.txt', 'filters/off.txt', 'filters/nested.txt'].map(isActive))
            .toEqual([true, true, false, false]);
    });

    it('selects only filter lists and supports deterministic small and full suites', () => {
        const paths = [
            'filters/badlists.txt',
            'filters/filters.txt',
            'filters/filters-2026.txt',
            'filters/privacy-removeparam.txt',
            'filters/privacy.txt',
            'filters/nested/ignored.txt',
            'thirdparties/easylist/easylist.txt',
        ];
        const small = UboProvider.selectPaths(paths, UboSuite.Small);
        const full = UboProvider.selectPaths(paths, UboSuite.Full);

        expect(small).toEqual([
            'filters/filters.txt',
            'filters/filters-2026.txt',
            'filters/privacy-removeparam.txt',
        ]);
        expect(full).toEqual([
            'filters/filters-2026.txt',
            'filters/filters.txt',
            'filters/privacy-removeparam.txt',
            'filters/privacy.txt',
        ]);
    });
});
