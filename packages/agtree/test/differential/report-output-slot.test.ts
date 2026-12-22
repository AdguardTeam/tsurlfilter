import { spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdtempSync,
    readFileSync,
    realpathSync,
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

import { DifferentialReport, type DifferentialReportArtifacts } from '../../scripts/differential/report';

const artifacts = (): DifferentialReportArtifacts => ({
    report: {} as never,
    reportJson: '{"status":"passed"}\n',
    reportMarkdown: '# Differential report\n',
    discrepanciesJsonl: '',
});

const directories: string[] = [];
const makePackageRoot = (): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-report-slot-'));
    directories.push(root);
    writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
    writeFileSync(path.join(root, '.gitignore'), '.differential/\n');
    const git = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
    if (git.status !== 0) {
        throw new Error(`Unable to initialize test Git repository: ${git.stderr}`);
    }
    return root;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('differential report output slots', () => {
    it('writes each report into its own safe slot below .differential', () => {
        const root = realpathSync(makePackageRoot());
        const first = DifferentialReport.write(artifacts(), { packageRoot: root, outputSlot: 'agtree-v5' });
        const second = DifferentialReport.write(artifacts(), { packageRoot: root, outputSlot: 'agtree-v4' });

        expect(first.json.startsWith(path.join(root, '.differential', 'agtree-v5'))).toBe(true);
        expect(second.json.startsWith(path.join(root, '.differential', 'agtree-v4'))).toBe(true);
        expect(readFileSync(first.json, 'utf8')).toBe('{"status":"passed"}\n');
        expect(existsSync(second.markdown)).toBe(true);
        expect(existsSync(path.join(root, '.differential', 'agtree-v5', 'current.json'))).toBe(true);
    });

    it.each(['../escape', 'a/b', '.hidden', 'A', 'slot name'])(
        'rejects unsafe slot names: %s',
        (slot) => {
            const root = makePackageRoot();

            expect(() => DifferentialReport.write(artifacts(), { packageRoot: root, outputSlot: slot }))
                .toThrow(/slot/i);
            expect(existsSync(path.join(root, '.differential'))).toBe(false);
        },
    );
});
