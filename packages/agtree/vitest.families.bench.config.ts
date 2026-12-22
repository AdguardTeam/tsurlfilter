/**
 * @file Opt-in Node configuration for the frozen family matrix.
 */

// eslint-disable-next-line import/no-extraneous-dependencies
import { defineConfig, defineProject } from 'vitest/config';

import { SSR_OPTIMIZER_OPTIONS } from './vitest.bench.config';

export default defineConfig({
    test: {
        watch: false,
        projects: [
            defineProject({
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
            }),
        ],
    },
});
