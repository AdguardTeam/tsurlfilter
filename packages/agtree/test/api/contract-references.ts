/**
 * @file Check that every tested guarantee has exactly one test.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { type Guarantee, GuaranteeState } from './contract';

const PACKAGE_DIRECTORY = path.resolve(import.meta.dirname, '../..');
const TEST_FILE = /\.test\.ts$/;

/**
 * Start of a test with the title of a guarantee. A line comment and `it.skip()` do not match.
 */
const REFERENCE = /^[ \t]*it\(guaranteeTitle\('([^']*)'\)/gm;

/**
 * Finds the tests of the guarantees.
 */
export class ContractReferences {
    /**
     * Reads all test files of the package.
     *
     * @returns Text by path, relative to the package.
     */
    public static readTestFiles(): Map<string, string> {
        const files = readdirSync(path.join(PACKAGE_DIRECTORY, 'test'), { recursive: true, encoding: 'utf8' })
            .filter((file) => TEST_FILE.test(file))
            .map((file) => path.posix.join('test', file.split(path.sep).join('/')));
        return new Map(files.map((file) => [file, readFileSync(path.join(PACKAGE_DIRECTORY, file), 'utf8')]));
    }

    /**
     * Compares the guarantees with the tests in the test files, which start with `it(guaranteeTitle('<id>')`.
     *
     * @param guarantees Guarantees by id.
     * @param files Text of the test files by path.
     *
     * @returns Problems, empty when all references are right.
     */
    public static check(
        guarantees: Readonly<Record<string, Guarantee>>,
        files: ReadonlyMap<string, string>,
    ): string[] {
        const references = new Map<string, string[]>();
        for (const [file, text] of files) {
            for (const [, id] of text.matchAll(REFERENCE)) {
                references.set(id, [...references.get(id) ?? [], file]);
            }
        }

        const problems = [...references.keys()]
            .filter((id) => !Object.hasOwn(guarantees, id))
            .map((id) => `${id}: unknown id`);
        for (const [id, { file, state }] of Object.entries(guarantees)) {
            const found = references.get(id) ?? [];
            if (state === GuaranteeState.Planned && found.length > 0) {
                problems.push(`${id}: is planned, but has a test in ${found.join(', ')}`);
            }
            if (state === GuaranteeState.Tested && (found.length !== 1 || found[0] !== file)) {
                problems.push(`${id}: needs one test in ${file}, found ${found.join(', ') || 'none'}`);
            }
        }
        return problems;
    }
}
