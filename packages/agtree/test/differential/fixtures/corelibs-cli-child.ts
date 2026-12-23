import { CoreLibsDifferentialCli } from '../../../scripts/differential/commands/corelibs-cli';
import { OfflineCorpus, OfflineSuite } from '../../../scripts/differential/commands/corpus';
import { ReferenceKind } from '../../../scripts/differential/explainers';

const packageRoot = process.env.AGTREE_CORELIBS_TEST_ROOT;
if (!packageRoot) {
    throw new Error('AGTREE_CORELIBS_TEST_ROOT is required');
}
const rule = process.env.AGTREE_CORELIBS_TEST_RULE ?? '||example.com^';
const documents = OfflineCorpus.fromFixtures([{
    name: 'fixtures/corelibs.txt',
    text: `${rule}\n`,
}], [OfflineSuite.Fixtures]);

process.exitCode = await CoreLibsDifferentialCli.main(process.argv.slice(2), {
    packageRoot,
    documents,
    registry: {
        reference: ReferenceKind.CoreLibs,
        lock: 'corpus.lock.json',
        entries: [],
    },
    writeReport: process.env.AGTREE_CORELIBS_TEST_WRITE === '1',
    metadata: {
        now: () => new Date('2026-12-15T00:00:00.000Z'),
        git: (args: string[]) => (args[0] === 'rev-parse' ? '1'.repeat(40) : ''),
        environment: {
            nodeVersion: 'v22.23.5',
            v8Version: 'test-v8',
            platform: 'darwin',
            release: 'test',
            arch: 'arm64',
            cpuModel: 'Test CPU',
            cores: 8,
            totalMemoryBytes: 16 * 1024 ** 3,
        },
        load: { before: [1, 1, 1], after: [1, 1, 1] },
    },
});
