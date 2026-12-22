import { OfflineCorpus, OfflineSuite } from '../../../scripts/differential/commands/corpus';
import { OfflineCli } from '../../../scripts/differential/commands/offline-cli';
import { CandidateAdapterName, OfflineReferenceName } from '../../../scripts/differential/commands/options';
import { ReferenceKind } from '../../../scripts/differential/explainers';
import { RegistryBaseline } from '../../../scripts/differential/known-differences';

const mode = process.env.OFFLINE_CLI_TEST_MODE ?? 'passed';
const documents = mode === 'skipped'
    ? []
    : OfflineCorpus.fromFixtures([{
        name: 'fixtures/cli.txt',
        text: mode === 'failed' ? '! aglint disable x\n' : '||example.com^\n',
    }], [OfflineSuite.Fixtures]);

const metadata = {
    now: () => new Date('2026-12-15T00:00:00.000Z'),
    git: () => 'a'.repeat(40),
    load: { before: [1, 1, 1], after: [1, 1, 1] },
};

process.exitCode = OfflineCli.main([], {
    packageRoot: process.cwd(),
    documents,
    references: [OfflineReferenceName.V5],
    adapters: [CandidateAdapterName.Ast],
    registry: {
        [OfflineReferenceName.V5]: {
            reference: ReferenceKind.Released,
            baseline: RegistryBaseline.V5,
            lock: 'corpus.lock.json',
            entries: [],
        },
    },
    writeReport: false,
    metadata,
    ...(mode === 'infra' ? { distPath: '/nonexistent/agtree/dist/index.js' } : {}),
});
