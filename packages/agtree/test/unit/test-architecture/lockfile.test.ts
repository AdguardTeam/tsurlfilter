import { describe, expect, test } from 'vitest';

import { collectNeededPackages, type LockfilePackages, type LockfileSnapshot } from '../../../scripts/ci/lockfile';

const LOCKFILE: LockfilePackages = {
    packages: {
        'a@1.0.0': { engines: { node: '>=14' } },
        'b@1.0.0': {},
        'b@2.0.0': {},
        'c@1.0.0': {},
        'd@1.0.0': {},
        'no-snapshot@1.0.0': {},
    },
    snapshots: {
        'a@1.0.0': { dependencies: { b: '1.0.0' } },
        'b@1.0.0': { dependencies: { a: '1.0.0' } },
        'b@2.0.0': {},
        'c@1.0.0(b@2.0.0)': { dependencies: { b: '2.0.0' } },
        'd@1.0.0': { optionalDependencies: { b: '2.0.0' } },
        'no-package@1.0.0': {},
    },
};

describe('packages that a dependency needs', () => {
    test.each<{ name: string; root: LockfileSnapshot; packages: string[]; snapshots: string[] }>([
        {
            name: 'packages that need each other',
            root: { dependencies: { a: '1.0.0' } },
            packages: ['a@1.0.0', 'b@1.0.0'],
            snapshots: ['a@1.0.0', 'b@1.0.0'],
        },
        {
            name: 'a package with a peer dependency',
            root: { dependencies: { c: '1.0.0(b@2.0.0)' } },
            packages: ['b@2.0.0', 'c@1.0.0'],
            snapshots: ['b@2.0.0', 'c@1.0.0(b@2.0.0)'],
        },
        {
            name: 'an alias of a package with a peer dependency',
            root: { dependencies: { alias: 'c@1.0.0(b@2.0.0)' } },
            packages: ['b@2.0.0', 'c@1.0.0'],
            snapshots: ['b@2.0.0', 'c@1.0.0(b@2.0.0)'],
        },
        {
            name: 'optional dependencies',
            root: { optionalDependencies: { d: '1.0.0' } },
            packages: ['b@2.0.0', 'd@1.0.0'],
            snapshots: ['b@2.0.0', 'd@1.0.0'],
        },
    ])('collects $name', ({ root, packages, snapshots }) => {
        const result = collectNeededPackages(LOCKFILE, [root]);

        expect(Object.keys(result.packages).sort()).toEqual(packages);
        expect(Object.keys(result.snapshots).sort()).toEqual(snapshots);
    });

    test('collects the packages of all roots with their entries', () => {
        const roots: LockfileSnapshot[] = [{ dependencies: { a: '1.0.0' } }, { dependencies: { d: '1.0.0' } }];
        const {
            'a@1.0.0': a, 'b@1.0.0': b1, 'b@2.0.0': b2, 'd@1.0.0': d,
        } = LOCKFILE.snapshots;

        expect(collectNeededPackages(LOCKFILE, roots)).toEqual({
            packages: {
                'a@1.0.0': { engines: { node: '>=14' } }, 'b@1.0.0': {}, 'b@2.0.0': {}, 'd@1.0.0': {},
            },
            snapshots: {
                'a@1.0.0': a, 'b@1.0.0': b1, 'b@2.0.0': b2, 'd@1.0.0': d,
            },
        });
    });

    test.each(['unknown', 'no-package', 'no-snapshot'])('throws for the dependency %s', (name) => {
        expect(() => collectNeededPackages(LOCKFILE, [{ dependencies: { [name]: '1.0.0' } }]))
            .toThrow(`The lockfile has no package ${name}@1.0.0`);
    });
});
