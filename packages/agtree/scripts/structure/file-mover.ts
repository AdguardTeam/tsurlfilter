/**
 * @file Moves files in a source tree and corrects everything that names them.
 *
 * It works on a {@link FileTree}, so a test can run it on a few files in memory.
 */

import path from 'node:path';

import ts from 'typescript';

import {
    type BaselineComparison,
    type BaselineEntry,
    PATH_MAP_FILE,
    PathMapAction,
    type PathMapEntry,
    type Violation,
} from '../structure-config';

export const MOVES_FILE = 'scripts/structure/file-moves.json';
export const MOVES_FORMAT = 'agtree-file-moves/1';

/**
 * Package directory in the repository, as other packages write it.
 */
const PACKAGE_PREFIX = 'packages/agtree/';

/**
 * Public barrel of `./utils`. No other source file may import it.
 */
const UTILS_ENTRY = 'src/utils/index.ts';

/**
 * Files whose paths are not corrected as text: the first two are data of this script, and the self-test of the third
 * one has a source tree of its own.
 */
const SKIPPED_TEXTS = new Set([MOVES_FILE, PATH_MAP_FILE, 'scripts/check-structure.ts']);
const TEXT_FILES = /\.(?:c?js|json|md|mjs|sh|ts|ya?ml)$/;
const MODULE_FILES = /\.(?:ts|mjs|cjs)$/;

/**
 * One file and its new place, relative to the package.
 */
interface FileMove {
    /**
     * Old path.
     */
    from: string;

    /**
     * New path.
     */
    to: string;
}

/**
 * Moves that the plan of the source tree does not say.
 */
export interface FileMoves {
    /**
     * Version of the format.
     */
    format: string;

    /**
     * Files that move now.
     */
    moves: FileMove[];

    /**
     * Files and directories, with a slash at the end, that a later step moves.
     */
    later: string[];

    /**
     * Known cycles of directories that have other names after the moves.
     */
    renamedEdges: BaselineEntry[];
}

/**
 * Files of the repository. All paths are relative to the package, so files outside of it start with `../`.
 */
export interface FileTree {
    /**
     * Lists the files.
     */
    list(): string[];

    /**
     * Reads a file.
     */
    read(file: string): string;

    /**
     * Writes a file.
     */
    write(file: string, text: string): void;

    /**
     * Moves a file to a place that is free.
     */
    move(from: string, to: string): void;
}

/**
 * What a run did.
 */
export interface FileMoverResult {
    /**
     * New paths of the files that it moved.
     */
    moved: string[];

    /**
     * Files that it changed.
     */
    changed: string[];

    /**
     * Paths in files of earlier runs that lead to different files from the new and the old place of the file.
     */
    unclear: string[];
}

/**
 * Replacement in the text of a file.
 */
interface TextEdit {
    /**
     * Start offset.
     */
    start: number;

    /**
     * End offset.
     */
    end: number;

    /**
     * New text.
     */
    text: string;
}

/**
 * Moves the files and corrects the references.
 */
export class FileMover {
    /**
     * New path of every old path, also of files that were moved before.
     */
    private readonly targets: ReadonlyMap<string, string>;

    /**
     * Old path of every new path, also of files that were moved before.
     */
    private readonly origins: ReadonlyMap<string, string>;

    /**
     * New paths of the files that this run moves.
     */
    private readonly movedNow = new Set<string>();

    /**
     * Files before this run.
     */
    private readonly filesBefore: ReadonlySet<string>;

    /**
     * Files that this run changed.
     */
    private readonly changed = new Set<string>();

    /**
     * Paths that this run cannot be sure about.
     */
    private readonly unclear: string[] = [];

    /**
     * All moves, also the ones of earlier runs.
     */
    private readonly moves: readonly FileMove[];

    /**
     * Collects the moves.
     *
     * @param tree Files of the repository.
     * @param pathMap Rows of the plan of the source tree.
     * @param data Moves that the plan does not say.
     */
    constructor(
        private readonly tree: FileTree,
        pathMap: readonly PathMapEntry[],
        private readonly data: Pick<FileMoves, 'moves' | 'later'>,
    ) {
        const planned = pathMap.flatMap((entry): FileMove[] => {
            if (entry.previous) {
                return [{ from: entry.previous, to: entry.current }];
            }
            return this.isPlannedMove(entry) ? [{ from: entry.current, to: entry.target }] : [];
        });
        this.moves = [...planned, ...data.moves];
        this.targets = new Map(this.moves.map(({ from, to }) => [from, to]));
        this.origins = new Map(this.moves.map(({ from, to }) => [to, from]));
        const places = this.moves.flatMap(({ from, to }) => [from, to]);
        const repeated = places.filter((place, index) => places.indexOf(place) !== index);
        if (repeated.length > 0) {
            throw new Error(`These paths occur twice in the list of moves: ${repeated.join(', ')}`);
        }
        this.filesBefore = new Set(tree.list());
    }

    /**
     * Gives the known violations of the structure check after the moves. The ones that are gone are left out, and the
     * ones that only have another name are kept.
     *
     * @param comparison Violations compared with the old baseline.
     * @param renamedEdges Known cycles of directories that have other names after the moves.
     *
     * @returns Entries of the new baseline.
     *
     * @throws If there is any other new violation.
     */
    public static renameViolations(
        comparison: BaselineComparison,
        renamedEdges: readonly BaselineEntry[],
    ): BaselineEntry[] {
        // The example at the end of a detail depends on the names of the files
        const getKey = ({ rule, file, detail }: Violation): string => (
            [rule, file, detail.split(', e.g. ')[0]].join(' ')
        );
        const issues = new Map([...comparison.stale, ...renamedEdges].map((entry) => [getKey(entry), entry.issue]));
        const renamed = comparison.novel.map((violation) => {
            const issue = issues.get(getKey(violation));
            if (!issue) {
                throw new Error(`New violation ${violation.rule} ${violation.file}: ${violation.detail}`);
            }
            return { ...violation, issue };
        });
        return [...comparison.known, ...renamed].sort((a, b) => (getKey(a) < getKey(b) ? -1 : 1));
    }

    /**
     * Runs all steps.
     *
     * @returns Moved and changed files.
     */
    public run(): FileMoverResult {
        this.moveFiles();
        const files = this.tree.list();
        for (const file of files.filter((name) => !name.startsWith('../') && MODULE_FILES.test(name))) {
            this.correctModule(file);
        }
        this.correctTexts(files);
        this.correctPathMap();
        return { moved: [...this.movedNow], changed: [...this.changed], unclear: this.unclear };
    }

    /**
     * Whether a file goes to its planned place now.
     *
     * @param entry Row of the plan.
     *
     * @returns True for a move without another change, unless a later step does it.
     */
    private isPlannedMove(entry: PathMapEntry): entry is PathMapEntry & { target: string } {
        const { current, target, action } = entry;
        return (action === PathMapAction.Move || action === PathMapAction.Rename)
            && target !== null
            && !this.data.later.some((place) => (place.endsWith('/') ? current.startsWith(place) : current === place));
    }

    /**
     * Moves every file that is still at its old place. It checks all moves before the first one.
     */
    private moveFiles(): void {
        const problems = this.moves.flatMap(({ from, to }) => {
            const isOld = this.filesBefore.has(from);
            if (isOld !== this.filesBefore.has(to)) {
                return [];
            }
            return isOld ? `Both ${from} and ${to} exist` : `Neither ${from} nor ${to} exists`;
        });
        if (problems.length > 0) {
            throw new Error(problems.join('\n'));
        }
        for (const { from, to } of this.moves) {
            if (this.filesBefore.has(from)) {
                this.tree.move(from, to);
                this.movedNow.add(to);
            }
        }
    }

    /**
     * Resolves a relative path as a module or a file.
     *
     * @param file File that the path starts from.
     * @param specifier Relative path without a query.
     * @param places Paths that it can lead to.
     *
     * @returns One of the paths, or `null` if it leads to none of them.
     */
    private static resolve(
        file: string,
        specifier: string,
        places: ReadonlySet<string> | ReadonlyMap<string, string>,
    ): string | null {
        const base = path.posix.join(path.posix.dirname(file), specifier);
        return [base, `${base}.ts`, `${base}/index.ts`, base.replace(/\.js$/, '.ts')]
            .find((candidate) => places.has(candidate)) ?? null;
    }

    /**
     * Finds the file that a relative path meant when the file that contains it was at its old place.
     *
     * @param file Current path of the file that contains it.
     * @param specifier Relative path without a query.
     *
     * @returns The file before this run or at its old place, or `null` if it is unknown.
     */
    private findFromOldPlace(file: string, specifier: string): string | null {
        const origin = this.origins.get(file);
        if (!origin) {
            return null;
        }
        return FileMover.resolve(origin, specifier, this.filesBefore)
            ?? FileMover.resolve(origin, specifier, this.targets);
    }

    /**
     * Finds the file that a relative path meant.
     *
     * @param file Current path of the file that contains it.
     * @param specifier Relative path without a query.
     *
     * @returns The file before this run or at its old place, or `null` if it is unknown.
     */
    private findMeantFile(file: string, specifier: string): string | null {
        if (this.movedNow.has(file)) {
            return this.findFromOldPlace(file, specifier);
        }
        // A merge can bring in the old text of a file that was moved before, or an old path into any other file
        return FileMover.resolve(file, specifier, this.filesBefore)
            ?? this.findFromOldPlace(file, specifier)
            ?? FileMover.resolve(file, specifier, this.targets);
    }

    /**
     * Whether a relative path in a file that was moved before meant another file at the old place.
     *
     * @param file Current path of the file that contains it.
     * @param specifier Relative path without a query.
     * @param meant File that it means now.
     *
     * @returns True if it is not clear which of the two files is right.
     */
    private isUnclear(file: string, specifier: string, meant: string): boolean {
        const old = this.findFromOldPlace(file, specifier);
        return old !== null && (this.targets.get(old) ?? old) !== (this.targets.get(meant) ?? meant);
    }

    /**
     * Whether a relative path still leads to the file that it meant. In a file that this run moves, every path is
     * written again, because the old one can be longer than necessary.
     *
     * @param file Current path of the file that contains it.
     * @param specifier Relative path without a query.
     * @param meant File that it meant.
     *
     * @returns True if nothing has to be corrected.
     */
    private isRight(file: string, specifier: string, meant: string): boolean {
        return !this.targets.has(meant)
            && !this.movedNow.has(file)
            && FileMover.resolve(file, specifier, this.filesBefore) === meant;
    }

    /**
     * Writes the relative path between two files, in the style of the old one.
     *
     * @param file File that contains the path.
     * @param meant File before this run or at its old place.
     * @param specifier Old relative path.
     *
     * @returns New relative path.
     */
    private getSpecifier(file: string, meant: string, specifier: string): string {
        const target = this.targets.get(meant) ?? meant;
        let relative = path.posix.relative(path.posix.dirname(file), target);
        if (!meant.endsWith(path.posix.basename(specifier))) {
            relative = relative.replace(specifier.endsWith('.js') ? /\.ts$/ : /(?:\/index)?\.ts$/, '');
            if (specifier.endsWith('/index')) {
                relative = `${relative}/index`;
            } else if (specifier.endsWith('.js')) {
                relative = `${relative}.js`;
            }
        }
        return relative.startsWith('.') ? relative : `./${relative}`;
    }

    /**
     * Corrects the relative paths in the string literals of a module.
     *
     * @param file Current path of the module.
     */
    private correctModule(file: string): void {
        const text = this.tree.read(file);
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        const edits: TextEdit[] = [];

        const visit = (node: ts.Node): void => {
            if (ts.isImportDeclaration(node) && this.isInnerUseOfUtils(file, node)) {
                edits.push({
                    start: node.getStart(source),
                    end: node.end,
                    text: this.splitUtilsImport(file, node),
                });
                return;
            }
            if (ts.isStringLiteralLike(node) && /^\.\.?\//.test(node.text)) {
                const [specifier, query] = node.text.split('?');
                const meant = this.findMeantFile(file, specifier);
                if (meant && this.isUnclear(file, specifier, meant)) {
                    this.unclear.push(`${file}: ${specifier}`);
                }
                if (meant && !this.isRight(file, specifier, meant)) {
                    const quote = text[node.getStart(source)];
                    const corrected = this.getSpecifier(file, meant, specifier) + (query ? `?${query}` : '');
                    edits.push({ start: node.getStart(source), end: node.end, text: quote + corrected + quote });
                }
            }
            ts.forEachChild(node, visit);
        };
        visit(source);

        const corrected = edits
            .sort((a, b) => b.start - a.start)
            .reduce((result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end), text);
        this.write(file, text, corrected);
    }

    /**
     * Whether a source file imports the public barrel of `./utils`.
     *
     * @param file Current path of the importer.
     * @param node Import.
     *
     * @returns True for an import in `src`. Tests may import the barrel.
     */
    private isInnerUseOfUtils(file: string, node: ts.ImportDeclaration): boolean {
        return file.startsWith('src/')
            && this.findMeantFile(file, (node.moduleSpecifier as ts.StringLiteral).text) === UTILS_ENTRY;
    }

    /**
     * Writes an import of the barrel as imports of the modules behind it.
     *
     * @param file Current path of the importer.
     * @param node Import with named bindings.
     *
     * @returns Import statements.
     */
    private splitUtilsImport(file: string, node: ts.ImportDeclaration): string {
        const bindings = node.importClause?.namedBindings;
        if (!bindings || !ts.isNamedImports(bindings)) {
            throw new Error(`${file}: cannot split the import of ${UTILS_ENTRY}`);
        }
        const modules = this.readUtilsExports();
        const names = new Map<string, string[]>();
        for (const element of bindings.elements) {
            const module = modules.get((element.propertyName ?? element.name).text);
            if (!module) {
                throw new Error(`${file}: ${UTILS_ENTRY} does not export ${element.getText()}`);
            }
            names.set(module, [...names.get(module) ?? [], element.getText()]);
        }
        const keyword = node.importClause?.isTypeOnly ? 'import type' : 'import';
        return [...names].map(([module, elements]) => (
            `${keyword} { ${elements.join(', ')} } from '${this.getSpecifier(file, module, './module')}';`
        )).join('\n');
    }

    /**
     * Reads which module every export of the barrel comes from.
     *
     * @returns Module, by exported name.
     */
    private readUtilsExports(): Map<string, string> {
        const source = ts.createSourceFile(UTILS_ENTRY, this.tree.read(UTILS_ENTRY), ts.ScriptTarget.Latest, true);
        const result = new Map<string, string>();
        for (const statement of source.statements) {
            if (ts.isExportDeclaration(statement)
                && statement.moduleSpecifier
                && statement.exportClause
                && ts.isNamedExports(statement.exportClause)) {
                const module = this.findMeantFile(UTILS_ENTRY, (statement.moduleSpecifier as ts.StringLiteral).text);
                if (!module) {
                    throw new Error(`${UTILS_ENTRY}: ${statement.moduleSpecifier.getText()} leads nowhere`);
                }
                statement.exportClause.elements.forEach(({ name }) => result.set(name.text, module));
            }
        }
        return result;
    }

    /**
     * Corrects paths in documentation, configuration, comments and data.
     *
     * @param files All files.
     */
    private correctTexts(files: readonly string[]): void {
        const names = [...this.targets.keys()].map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const inPackage = new RegExp(`(?<![\\w./-])(${names.join('|')})(?![\\w-])`, 'g');
        const inRepository = new RegExp(`(${PACKAGE_PREFIX})(${names.join('|')})(?![\\w-])`, 'g');

        for (const file of files) {
            if (TEXT_FILES.test(file) && path.posix.basename(file) !== 'CHANGELOG.md' && !SKIPPED_TEXTS.has(file)) {
                const text = this.tree.read(file);
                let corrected = text.replace(inRepository, (_, prefix, old) => prefix + this.targets.get(old));
                if (!file.startsWith('../')) {
                    corrected = corrected.replace(inPackage, (old) => this.targets.get(old)!);
                }
                this.write(file, text, corrected);
            }
        }
    }

    /**
     * Corrects the current paths in the plan of the source tree. A file at its planned place is kept from now on. Its
     * old path stays in the plan, so that a later run can correct what a merge brings in.
     */
    private correctPathMap(): void {
        const text = this.tree.read(PATH_MAP_FILE);
        const map = JSON.parse(text) as { entries: PathMapEntry[] };
        for (const entry of map.entries) {
            if (this.isPlannedMove(entry)) {
                entry.previous = entry.current;
                entry.current = entry.target;
                entry.action = PathMapAction.Keep;
            } else {
                entry.current = this.targets.get(entry.current) ?? entry.current;
            }
        }
        map.entries.sort((a, b) => (a.current < b.current ? -1 : 1));
        this.write(PATH_MAP_FILE, text, `${JSON.stringify(map, null, 4)}\n`);
    }

    /**
     * Writes a file if its text changed.
     *
     * @param file File.
     * @param before Current text.
     * @param after New text.
     */
    private write(file: string, before: string, after: string): void {
        if (before !== after) {
            this.tree.write(file, after);
            this.changed.add(file);
        }
    }
}
