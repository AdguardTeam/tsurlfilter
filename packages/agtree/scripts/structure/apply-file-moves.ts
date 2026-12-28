/**
 * @file Moves source and test files to their new places and corrects everything that names them.
 *
 * The plan of the source tree, `structure-path-map.json`, says where a source file goes. `file-moves.json` has only
 * what the plan does not say: tests, documents, files that move under their own name before they are merged or split,
 * and the files of the plan that a later step moves.
 *
 * It can run again at any time: a file that is at its new place stays there, and only references that lead nowhere are
 * corrected. So it can move the files of a newer base, or correct what a merge brought in with old paths.
 *
 * It also updates the plan of the source tree and the known violations of the structure check.
 *
 * This script is temporary. When no open branch has files at the old places any more, remove it together with
 * `file-mover.ts`, its test, `file-moves.json`, `structure:move` in `package.json`, and `previous` in the plan and in
 * `PathMapEntry`.
 *
 * ```shell
 * pnpm structure:move
 * ```
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    BASELINE_FILE,
    BASELINE_FORMAT,
    type BaselineComparison,
    type BaselineEntry,
    PATH_MAP_FILE,
    PATH_MAP_FORMAT,
    type PathMapEntry,
} from '../structure-config';

import {
    FileMover,
    type FileMoves,
    type FileTree,
    MOVES_FILE,
    MOVES_FORMAT,
} from './file-mover';

const PACKAGE = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const REPOSITORY = path.resolve(PACKAGE, '../..');
const MAX_BUFFER = 64 * 1024 * 1024;
const MAX_LINT_RUNS = 4;

/**
 * Runs Git in the package directory.
 *
 * @param args Arguments.
 *
 * @returns Standard output.
 */
function git(...args: string[]): string {
    return execFileSync('git', args, { cwd: PACKAGE, encoding: 'utf8', maxBuffer: MAX_BUFFER });
}

/**
 * Files of the working tree that Git does not ignore.
 */
const tree: FileTree = {
    list: () => git('-C', REPOSITORY, 'ls-files', '--cached', '--others', '--exclude-standard', '-z')
        .split('\0')
        .filter((file) => file !== '' && fs.existsSync(path.join(REPOSITORY, file)))
        .map((file) => path.relative(PACKAGE, path.join(REPOSITORY, file)).split(path.sep).join('/')),
    read: (file) => fs.readFileSync(path.join(PACKAGE, file), 'utf8'),
    write: (file, text) => fs.writeFileSync(path.join(PACKAGE, file), text),
    move: (from, to) => {
        fs.mkdirSync(path.dirname(path.join(PACKAGE, to)), { recursive: true });
        git('mv', from, to);
    },
};

/**
 * Reads a data file.
 *
 * @param file File.
 * @param format Expected value of its `format` field.
 *
 * @returns Data.
 */
function readData<T>(file: string, format: string): T {
    const data = JSON.parse(tree.read(file));
    if (data.format !== format) {
        throw new Error(`${file}: the format is not ${format}`);
    }
    return data;
}

/**
 * Runs a tool of the package.
 *
 * @param args Name and arguments of the tool.
 *
 * @returns Exit code, standard output, and both outputs for an error message.
 */
function runTool(...args: string[]): { status: number | null; stdout: string; output: string } {
    const { status, stdout, stderr } = spawnSync('pnpm', ['exec', ...args], {
        cwd: PACKAGE,
        encoding: 'utf8',
        maxBuffer: MAX_BUFFER,
    });
    return { status, stdout, output: `${stdout}${stderr}` };
}

/**
 * Sorts the imports of the changed modules, because their order depends on the paths.
 *
 * @param changed Changed files.
 *
 * @returns Problems that ESLint cannot fix, or an empty text.
 */
function sortImports(changed: readonly string[]): string {
    const modules = changed.filter((file) => /\.(?:ts|mjs)$/.test(file) && !file.startsWith('../'));
    let problems = '';
    // ESLint fixes a file at most ten times in one run, which is too few for a long list of imports
    for (let run = 0; run < MAX_LINT_RUNS && modules.length > 0; run += 1) {
        const { status, output } = runTool('eslint', '--fix', ...modules);
        if (status === 0) {
            return '';
        }
        problems = output;
    }
    return problems;
}

/**
 * Compares the source tree with the known violations of the structure check.
 *
 * @returns Result of the check.
 */
function checkStructure(): BaselineComparison {
    const { stdout, output } = runTool('tsx', 'scripts/check-structure.ts', '--json');
    try {
        return JSON.parse(stdout);
    } catch {
        throw new Error(`The structure check failed:\n${output}`);
    }
}

const { entries } = readData<{ entries: PathMapEntry[] }>(PATH_MAP_FILE, PATH_MAP_FORMAT);
const moves = readData<FileMoves>(MOVES_FILE, MOVES_FORMAT);
const { moved, changed, unclear } = new FileMover(tree, entries, moves).run();
if (unclear.length > 0) {
    console.warn(`These paths also lead to another file from the old place of their file:\n${unclear.join('\n')}`);
}

const problems = sortImports(changed);
if (problems) {
    console.error(`ESLint reports problems that it cannot fix:\n${problems}`);
    process.exitCode = 1;
}

const baseline = readData<{ entries: BaselineEntry[] }>(BASELINE_FILE, BASELINE_FORMAT);
const text = `${JSON.stringify({
    ...baseline,
    entries: FileMover.renameViolations(checkStructure(), moves.renamedEdges),
}, null, 4)}\n`;
const allChanged = new Set(changed);
if (tree.read(BASELINE_FILE) !== text) {
    tree.write(BASELINE_FILE, text);
    allChanged.add(BASELINE_FILE);
}
console.log(`Moved ${moved.length} files, changed ${allChanged.size} files.`);
