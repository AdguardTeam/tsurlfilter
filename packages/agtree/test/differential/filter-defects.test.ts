import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { OfflineCorpus, OfflineSuite } from '../../scripts/differential/commands/corpus';
import { FilterListDefectDetector } from '../../scripts/differential/filter-defects';
import { LineSplitter } from '../../scripts/shared/lines';

const AG_BASE_PATH = fileURLToPath(new URL('../fixtures/ag-base.txt', import.meta.url));

describe('filter-list defect detector', () => {
    it('detects the reviewed scrip-src CSP typo', () => {
        const lines = [
            "||example.com^$csp=scrip-src 'none'",
            "||example.org^$csp=script-src 'none'",
        ];
        const defects = FilterListDefectDetector.detectLines('fixtures/ag-base.txt', lines);

        expect(defects).toHaveLength(1);
        expect(defects[0]).toMatchObject({
            text: lines[0],
            provenance: { file: 'fixtures/ag-base.txt', line: 1 },
        });
        expect(defects[0].explanation).toContain('script-src');
        expect(defects[0].references.length).toBeGreaterThan(0);
    });

    it('detects removeheader only in privacy-oriented lists', () => {
        const privacy = FilterListDefectDetector.detectLines('fixtures/easyprivacy.txt', [
            '! Title: EasyPrivacy',
            '||example.com^$removeheader=set-cookie',
            '||example.org^$script',
        ]);
        const titled = FilterListDefectDetector.detectLines('fixtures/other.txt', [
            '! Title: Example Privacy List',
            '||example.net^$removeheader',
        ]);
        const base = FilterListDefectDetector.detectLines('fixtures/ag-base.txt', [
            '! Title: AdGuard Base filter',
            '||example.com^$removeheader=location',
        ]);

        expect(privacy).toHaveLength(1);
        expect(privacy[0].provenance.line).toBe(2);
        expect(titled).toHaveLength(1);
        expect(titled[0].provenance.line).toBe(2);
        expect(base).toEqual([]);
    });

    it('finds the two reviewed IP $network rules in the committed real corpus', () => {
        const lines = LineSplitter.split(readFileSync(AG_BASE_PATH, 'utf8'));
        const defects = FilterListDefectDetector.detectLines('fixtures/ag-base.txt', lines)
            .filter((defect) => defect.text.startsWith('||')
                && defect.text.endsWith('$network'));

        expect(defects.map((defect) => defect.provenance.line)).toEqual([196, 1125]);
        expect(defects.map((defect) => defect.text)).toEqual([
            '||103.179.189.35^$network',
            '||88.208.46.222^$network',
        ]);
        expect(defects.every((defect) => defect.explanation.includes('$network'))).toBe(true);
    });

    it('keeps detection deterministic and sorted', () => {
        const lines = [
            '||103.179.189.35^$network',
            "||example.com^$csp=scrip-src 'none'",
        ];

        expect(FilterListDefectDetector.detectLines('fixtures/ag-base.txt', lines)).toEqual(
            FilterListDefectDetector.detectLines('fixtures/ag-base.txt', lines),
        );
    });

    it('reports one defect per committed fixture source line across all suites', () => {
        const fixture = {
            name: 'fixtures/privacy.txt',
            text: `${[
                '! Title: Example Privacy List',
                "||example.com^$csp=scrip-src 'none'",
                '||example.net^$removeheader=set-cookie',
                '||192.0.2.10^$network',
            ].join('\n')}\n`,
        };
        const documents = OfflineCorpus.fromFixtures([fixture], [
            OfflineSuite.Fixtures,
            OfflineSuite.Mutants,
            OfflineSuite.Padding,
            OfflineSuite.Conversion,
        ]);
        expect(documents.length).toBeGreaterThan(2);
        const defects = FilterListDefectDetector.detect(documents);

        expect(defects).toHaveLength(3);
        expect(defects.map((defect) => ({
            file: defect.provenance.file,
            line: defect.provenance.line,
            text: defect.text,
        }))).toEqual([
            {
                file: 'fixtures/privacy.txt',
                line: 2,
                text: "||example.com^$csp=scrip-src 'none'",
            },
            {
                file: 'fixtures/privacy.txt',
                line: 3,
                text: '||example.net^$removeheader=set-cookie',
            },
            {
                file: 'fixtures/privacy.txt',
                line: 4,
                text: '||192.0.2.10^$network',
            },
        ]);
    });
});
