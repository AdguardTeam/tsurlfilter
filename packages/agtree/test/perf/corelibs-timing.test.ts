import {
    chmodSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { CoreLibsRunMode, CoreLibsRunner } from '../../scripts/shared/corelibs-runner';
import { OperationStatus } from '../../scripts/shared/status';

const directories: string[] = [];

const adapter = (inconsistent = false): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-corelibs-timing-'));
    directories.push(directory);
    const executable = path.join(directory, 'adapter.mjs');
    const valuesSource = inconsistent
        ? 'summaries.map((item, i) => ({ ...item, nsPerLine: item.nsPerLine + index }))'
        : 'summaries';
    writeFileSync(executable, `#!/usr/bin/env node
let input = '';
for await (const chunk of process.stdin) input += chunk;
const rules = input.trimEnd().split(/\\r?\\n/).filter(Boolean);
const summaries = [
    { level: 'L0', workload: 'parser-only', sampleMs: 200, nsPerLine: 100, linesUsed: rules.length },
    { level: 'L1', workload: 'extraction', sampleMs: 200, nsPerLine: 150, linesUsed: rules.length },
];
for (const [index, rule] of rules.entries()) {
    const values = ${valuesSource};
    process.stdout.write(JSON.stringify({
        cls: 'network', subtype: 'network', accepted: true, exception: rule.startsWith('@@'),
        timings: values,
    }) + '\\n');
}
`);
    chmodSync(executable, 0o755);
    return executable;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('CoreLibs timing summaries', () => {
    it('validates and returns neutral level summaries without rule content', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^', '@@||example.org^'],
            environment: { PATH: process.env.PATH, AGTREE_CORELIBS_ADAPTER: adapter() },
            mode: CoreLibsRunMode.Timing,
            timing: { sampleMs: 200 },
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.timings).toEqual([
            {
                level: 'L0', workload: 'parser-only', sampleMs: 200, nsPerLine: 100, linesUsed: 2,
            },
            {
                level: 'L1', workload: 'extraction', sampleMs: 200, nsPerLine: 150, linesUsed: 2,
            },
        ]);
        expect(JSON.stringify(result.timings)).not.toContain('example.com');
    });

    it('rejects summaries that differ between canonical records', async () => {
        const result = await CoreLibsRunner.run({
            rules: ['||example.com^', '@@||example.org^'],
            environment: { PATH: process.env.PATH, AGTREE_CORELIBS_ADAPTER: adapter(true) },
            mode: CoreLibsRunMode.Timing,
            timing: { sampleMs: 200 },
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.message).toMatch(/consistent|timing|summary/i);
        expect(result.message).not.toContain('example.com');
    });
});
