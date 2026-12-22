/**
 * @file Opt-in Node configuration for the frozen family matrix.
 */

// eslint-disable-next-line import/no-extraneous-dependencies
import { defineConfig, defineProject } from 'vitest/config';

import { assertBuiltEntry, SSR_OPTIMIZER_OPTIONS } from './vitest.bench.config';

/**
 * Node project for the frozen family matrix.
 */
export const FAMILIES_PROJECT = {
    test: {
        name: 'node-families',
        include: [],
        benchmark: {
            include: ['test/families.bench.ts'],
        },
        deps: {
            optimizer: {
                ssr: SSR_OPTIMIZER_OPTIONS,
            },
        },
    },
};

export default defineConfig(() => {
    assertBuiltEntry();
    return {
        test: {
            watch: false,
            projects: [defineProject(FAMILIES_PROJECT)],
        },
    };
});
