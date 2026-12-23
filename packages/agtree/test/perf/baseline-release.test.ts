import { fileURLToPath } from 'node:url';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { PerformanceArtifacts } from '../../scripts/perf/artifacts';
import type { BaselineBuildOptions, BuiltRevision } from '../../scripts/perf/baseline-builder';
import { BaselineCli } from '../../scripts/perf/baseline-cli';
import { BaselineReleases } from '../../scripts/perf/baseline-release';
import { BaselineResults } from '../../scripts/perf/baseline-result';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COMMIT = 'a'.repeat(40);

const makeGit = () => ({ resolveRevision: vi.fn(() => COMMIT) });

describe('installed release baselines', () => {
    it.each([
        { revision: 'v4', spec: 'v4' },
        { revision: '4.2.1', spec: 'v4' },
        { revision: '5.0.1', spec: '5.0.1' },
    ])('identifies $revision by its installed files and release tag', ({ revision, spec }) => {
        const git = makeGit();
        const artifact = PerformanceArtifacts.resolve(spec, PACKAGE_ROOT);

        const release = BaselineReleases.resolve(revision, PACKAGE_ROOT, { git });

        expect(release).toEqual({
            revision: artifact.revision,
            commit: COMMIT,
            distSha256: artifact.distSha256,
            artifactSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        });
        expect(git.resolveRevision).toHaveBeenCalledWith(PACKAGE_ROOT, `agtree-v${artifact.revision}`);
    });

    it.each(['HEAD', 'agtree-v5.0.1', COMMIT, '9.9.9'])('leaves %s to the revision builder', (revision) => {
        const git = makeGit();

        expect(BaselineReleases.resolve(revision, PACKAGE_ROOT, { git })).toBeNull();
        expect(git.resolveRevision).not.toHaveBeenCalled();
    });

    it('records a release without a build', async () => {
        const release = BaselineReleases.resolve('5.0.1', PACKAGE_ROOT, { git: makeGit() });
        const build = vi.fn<(options: BaselineBuildOptions) => Promise<BuiltRevision>>();
        const { result } = await BaselineCli.run(['5.0.1', '--label', 'v5.0.1'], {
            packageRoot: PACKAGE_ROOT,
            build,
            resolveRelease: () => release,
            write: async (_root, baseline) => {
                expect(BaselineResults.serialize(baseline)).toContain('"label": "v5.0.1"');
                return { path: 'unused' };
            },
            collectEnvironment: () => ({
                runtime: {
                    type: RuntimeKind.Node, version: 'v22.23.5', browser: null, playwrightRevision: null,
                },
                os: { platform: 'darwin', release: 'test', arch: 'arm64' },
                cpu: { model: 'Test CPU', cores: 8 },
                memGb: 16,
                load: { before: [1, 1, 1], after: [1, 1, 1] },
            }),
        });

        expect(build).not.toHaveBeenCalled();
        expect(result).toMatchObject({ revision: '5.0.1', commit: COMMIT, meta: { distSha256: release?.distSha256 } });
    });
});
