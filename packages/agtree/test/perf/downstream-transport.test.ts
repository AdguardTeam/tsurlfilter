import { describe, expect, it } from 'vitest';

import { NodeDownstreamProcessTransport } from '../../scripts/perf/downstream-transport';
import { DownstreamWorkerMode } from '../../scripts/perf/downstream-worker';

describe('downstream worker output parsing', () => {
    it('accepts a memory JSON record after trace-gc output', () => {
        const output = NodeDownstreamProcessTransport.parseOutput([
            '[9245:0x93280c000] 29 ms: Scavenge 4.9 (5.4) -> 4.5 (6.4) MB',
            '{"mode":"memory","impl":"base","result":{"impl":"base"}}',
            '',
        ].join('\n'));

        expect(output).toMatchObject({ mode: DownstreamWorkerMode.Memory, impl: 'base' });
    });

    it('rejects output without a worker mode record', () => {
        expect(() => NodeDownstreamProcessTransport.parseOutput('not-json')).toThrow(/invalid|output|mode/i);
    });
});
