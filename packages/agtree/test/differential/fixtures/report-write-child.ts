import { ReferenceKind } from '../../../scripts/differential/explainers';
import { DifferentialReport } from '../../../scripts/differential/report';
import type { ReportMetadata } from '../../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../../scripts/shared/runtime-kind';

const packageRoot = process.argv[2];
const mode = process.argv[3];
const metadata: ReportMetadata = {
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: 'a'.repeat(64),
    staleSrc: false,
    refs: {},
    corpus: [],
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'test', release: 'test', arch: 'test' },
    cpu: { model: 'test', cores: 1 },
    memGb: 1,
    load: { before: [0, 0, 0], after: [0, 0, 0] },
    method: {},
    commandLine: [],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
};
const artifacts = DifferentialReport.create({
    metadata,
    observations: [],
    registry: { reference: ReferenceKind.Ubo, lock: 'test.lock.json', entries: [] },
});

const paths = DifferentialReport.write(artifacts, { packageRoot });
if (mode === 'kill') {
    process.env.AGTREE_DIFFERENTIAL_FAILPOINT = 'SIGKILL';
    DifferentialReport.write({
        ...artifacts,
        reportMarkdown: `${artifacts.reportMarkdown}Interrupted replacement.\n`,
    }, { packageRoot });
} else {
    process.stdout.write(`${JSON.stringify(paths)}\n`);
}
