/**
 * Resolved dependencies of one package.
 */
export interface LockfileSnapshot {
    /**
     * Versions keyed by dependency name.
     */
    dependencies?: Record<string, string>;

    /**
     * Versions keyed by optional dependency name.
     */
    optionalDependencies?: Record<string, string>;
}

/**
 * Package entries and resolved dependencies of a pnpm lockfile.
 */
export interface LockfilePackages {
    /**
     * Package entries.
     */
    packages: Record<string, unknown>;

    /**
     * Resolved dependencies keyed by package.
     */
    snapshots: Record<string, LockfileSnapshot>;
}

/**
 * Collects the packages that the given dependencies need, directly or through other packages.
 *
 * @param lockfile Lockfile with all packages.
 * @param roots Dependencies to start from.
 *
 * @returns Entries of the needed packages.
 *
 * @throws If the lockfile has no entry for a needed package.
 */
export function collectNeededPackages(lockfile: LockfilePackages, roots: LockfileSnapshot[]): LockfilePackages {
    const packages: Record<string, unknown> = {};
    const snapshots: Record<string, LockfileSnapshot> = {};
    const pending = [...roots];
    // The loop also visits the snapshots that it adds.
    for (const snapshot of pending) {
        const versions = { ...snapshot.dependencies, ...snapshot.optionalDependencies };
        for (const [name, version] of Object.entries(versions)) {
            // The version of an alias is already the key of the package, e.g. `string-width@4.2.3`.
            const key = version in lockfile.snapshots ? version : `${name}@${version}`;
            if (key in snapshots) {
                continue;
            }
            // Only the key of a snapshot has the peer dependencies, e.g. `acorn-jsx@5.3.2(acorn@8.15.0)`.
            const packageKey = key.split('(')[0];
            if (!(key in lockfile.snapshots && packageKey in lockfile.packages)) {
                throw new Error(`The lockfile has no package ${key}`);
            }
            packages[packageKey] = lockfile.packages[packageKey];
            snapshots[key] = lockfile.snapshots[key];
            pending.push(snapshots[key]);
        }
    }
    return { packages, snapshots };
}
