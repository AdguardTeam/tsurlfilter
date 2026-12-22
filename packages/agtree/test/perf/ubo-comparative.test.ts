import { describe, expect, it } from 'vitest';

import { OperationStatus } from '../../scripts/shared/status';
import { UboSandboxRunner, UboTimingLevel, UboTimingWorkload } from '../../scripts/shared/ubo-sandbox';

const timing = (level: UboTimingLevel, linesTotal = 2, linesUsed = 2): string => JSON.stringify({
    kind: 'timing',
    level,
    workload: level === UboTimingLevel.ParserOnly
        ? UboTimingWorkload.ParserOnly
        : UboTimingWorkload.Extraction,
    linesTotal,
    linesUsed,
    nsPerLine: 1,
    warmupPasses: 8,
});

describe('uBO comparative timing transport', () => {
    it('requires exactly one L0 and one L1 sample with equal full line counts', () => {
        const result = UboSandboxRunner.parseComparativeTimingOutput([
            timing(UboTimingLevel.ParserOnly),
            timing(UboTimingLevel.Extraction),
        ]);

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.samples.map((sample) => sample.level)).toEqual([
            UboTimingLevel.ParserOnly,
            UboTimingLevel.Extraction,
        ]);
    });

    it.each([
        [
            'duplicate L0',
            [timing(UboTimingLevel.ParserOnly), timing(UboTimingLevel.ParserOnly)],
        ],
        [
            'different totals',
            [timing(UboTimingLevel.ParserOnly, 2), timing(UboTimingLevel.Extraction, 3, 3)],
        ],
        [
            'partial timing input',
            [timing(UboTimingLevel.ParserOnly, 2, 1), timing(UboTimingLevel.Extraction)],
        ],
    ])('rejects %s', (_name, lines) => {
        expect(UboSandboxRunner.parseComparativeTimingOutput(lines).status).toBe(OperationStatus.Failed);
    });
});
