import path from 'node:path';

import {
    PerformanceArtifactKind,
    type PerformanceArtifactResolutionDependencies,
    PerformanceArtifacts,
} from './artifacts';
import type { BaselineSource } from './baseline-builder';
import { type BaselineGitAdapter, NodeBaselineGitAdapter } from './baseline-git';
import { BaselineHashes } from './baseline-hashes';
import { RevisionBuilds } from './baseline-manifest';

/**
 * Release resolution operations that tests replace.
 */
export interface BaselineReleaseDependencies extends Pick<PerformanceArtifactResolutionDependencies, 'resolveAlias'> {
    /**
     * Git adapter that resolves the release tag.
     */
    git?: Pick<BaselineGitAdapter, 'resolveRevision'>;
}

/**
 * Artifact specifiers of the installed releases.
 */
const RELEASE_SPECS = ['v4', '5.0.1'] as const;

const RELEASE_PATTERN = /^(?:v4|\d+\.\d+\.\d+)$/;

/**
 * Warning kept in every baseline of a release.
 */
export const BASELINE_RELEASE_WARNING = 'Measured the installed npm release; the commit is the one of its release tag';

/**
 * Identifies installed npm releases as baseline sources.
 *
 * The revision builder supports only sources with the current parser API, and a
 * rebuild would not be the released artifact. So a release is measured as installed.
 */
export class BaselineReleases {
    /**
     * Identifies a release by its specifier or by the version in a report.
     *
     * @param revision Release specifier, version, or Git revision.
     * @param packageRoot AGTree package root.
     * @param dependencies Replaceable alias and tag resolution.
     *
     * @returns Release identity, or null when the revision is not an installed release.
     */
    public static resolve(
        revision: string,
        packageRoot: string,
        dependencies: BaselineReleaseDependencies = {},
    ): BaselineSource | null {
        if (!RELEASE_PATTERN.test(revision)) {
            return null;
        }
        const artifact = RELEASE_SPECS
            .map((spec) => PerformanceArtifacts.resolve(spec, packageRoot, dependencies))
            .find(({ spec, revision: version }) => revision === spec || revision === version);
        if (!artifact || artifact.kind === PerformanceArtifactKind.Current) {
            return null;
        }
        const git = dependencies.git ?? new NodeBaselineGitAdapter();
        return {
            revision: artifact.revision,
            commit: git.resolveRevision(packageRoot, `agtree-v${artifact.revision}`),
            distSha256: artifact.distSha256,
            artifactSha256: BaselineHashes.fileList(RevisionBuilds.collect(path.dirname(artifact.entryPath))),
        };
    }
}
