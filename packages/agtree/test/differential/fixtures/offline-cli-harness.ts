import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OfflineCorpus, OfflineSuite } from '../../../scripts/differential/commands/corpus';
import { OfflineCli } from '../../../scripts/differential/commands/offline-cli';
import { CandidateAdapterName, OfflineReferenceName } from '../../../scripts/differential/commands/options';
import { ReferenceKind } from '../../../scripts/differential/explainers';
import { KnownDifferenceRegistry, RegistryBaseline } from '../../../scripts/differential/known-differences';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const packageRoot = process.env.OFFLINE_CLI_TEST_ROOT;
if (!packageRoot) {
    throw new Error('OFFLINE_CLI_TEST_ROOT is required');
}

/**
 * Reads a committed registry. Its references point into the real package, not into the temporary root.
 *
 * @param reference Released reference.
 *
 * @returns Validated registry.
 */
const committedRegistry = (reference: OfflineReferenceName) => KnownDifferenceRegistry.read(
    path.join(PACKAGE_ROOT, 'test', 'differential', 'known-differences', `${reference}.json`),
    PACKAGE_ROOT,
);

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

if (mode === 'committed') {
    process.exitCode = OfflineCli.main(process.argv.slice(2), {
        packageRoot,
        registry: {
            [OfflineReferenceName.V5]: committedRegistry(OfflineReferenceName.V5),
            [OfflineReferenceName.V4]: committedRegistry(OfflineReferenceName.V4),
        },
    });
} else {
    process.exitCode = OfflineCli.main([], {
        packageRoot,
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
}
