import path from 'node:path';

/**
 * Selection of a uBO corpus suite.
 *
 * @enum {string}
 */
export const UboSuite = Object.freeze({
    Small: 'small',
    Full: 'full',
});

/**
 * Operations of the sandbox child.
 *
 * @enum {string}
 */
export const UboChildMode = Object.freeze({
    Run: 'run',
    Evaluate: 'evaluate',
});

/**
 * NDJSON record kinds shared by the sandbox entries and the parent parser.
 *
 * @enum {string}
 */
export const UboRecordKind = Object.freeze({
    Ready: 'ready',
    Header: 'header',
    Line: 'line',
    Footer: 'footer',
});

/**
 * Restriction probe names shared by the child probe and the parent verdict.
 *
 * @enum {string}
 */
export const UboProbeName = Object.freeze({
    Network: 'network',
    Sqlite: 'sqlite',
    Write: 'write',
    ChildProcess: 'child-process',
    Worker: 'worker',
    Eval: 'eval',
    OutsideRead: 'outside-read',
    Environment: 'environment',
});

/**
 * Preparser condition branches. The values match the `ConditionBranch` enum of the TypeScript line records.
 *
 * @type {Readonly<{
 *     If: import('../lines').ConditionBranch.If,
 *     Else: import('../lines').ConditionBranch.Else,
 * }>}
 */
const ConditionBranch = Object.freeze({
    If: /** @type {import('../lines').ConditionBranch.If} */ ('if'),
    Else: /** @type {import('../lines').ConditionBranch.Else} */ ('else'),
});

/**
 * Physical source record before logical line joining.
 *
 * @typedef {Omit<import('./provider.d.mts').UboLineRecord, 'lineEnd' | 'active'> & {offset: number}} UboPhysicalRecord
 */

/**
 * Shared uBO corpus transformations used by offline tests and the sandbox child.
 */
export class UboProvider {
    /**
     * File paths in the deterministic small suite.
     */
    static smallPaths = Object.freeze([
        'filters/filters.txt',
        'filters/filters-2026.txt',
        'filters/privacy-removeparam.txt',
    ]);

    /**
     * Removes a leading Unicode BOM.
     *
     * @param {string} text Source text.
     *
     * @returns {string} Text without a leading BOM.
     */
    static stripBom(text) {
        return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
    }

    /**
     * Splits physical lines into uBO logical lines with activity and provenance.
     *
     * @param {import('./provider.d.mts').UboLogicalLinesInput} input Source text and preparser ranges.
     *
     * @returns {import('./provider.d.mts').UboLineRecord[]} Logical lines.
     */
    static logicalLines(input) {
        const text = UboProvider.stripBom(input.text);
        const physical = UboProvider.physicalLines(input.file, text);
        const output = [];
        for (let index = 0; index < physical.length; index += 1) {
            const start = index;
            const record = physical[start];
            let value = record.text;
            while (value.endsWith(' \\')
                && index + 1 < physical.length
                && physical[index + 1].text.startsWith('    ')) {
                index += 1;
                value = value.slice(0, -2).trim() + physical[index].text.trim();
            }
            output.push({
                ...record,
                lineEnd: index + 1,
                text: value,
                active: UboProvider.isActiveAt(record.offset, input.keptRanges),
            });
        }
        return output;
    }

    /**
     * Records include edges without reading or expanding targets.
     *
     * @param {import('./provider.d.mts').UboSourceFile[]} files Source files.
     *
     * @returns {import('./provider.d.mts').UboIncludeRecord[]} Include edges in source order.
     */
    static includeGraph(files) {
        const includes = [];
        for (const file of files) {
            const records = UboProvider.logicalLines(file);
            for (const record of records) {
                const match = /^!#include +(\S+)/.exec(record.text);
                if (!match) {
                    continue;
                }
                const target = match[1];
                includes.push({
                    file: file.file,
                    line: record.line,
                    target,
                    resolvedFile: UboProvider.resolveInclude(file.file, target),
                });
            }
        }
        return includes;
    }

    /**
     * Finds the files that the active include directives of the other files reach.
     *
     * A file that no other file includes is active. An included file is active when an active directive of an
     * active file includes it.
     *
     * @param {import('./provider.d.mts').UboSplitFile[]} files Source files and their logical lines.
     *
     * @returns {(file: string) => boolean} Function that tells whether a file is active.
     *
     * @throws If the returned function finds an include cycle.
     */
    static includeActivity(files) {
        const recordsByFile = new Map(files.map((file) => [file.file, file.records]));
        /** @type {Map<string, import('./provider.d.mts').UboIncludeRecord[]>} */
        const includedBy = new Map();
        for (const include of UboProvider.includeGraph(files)) {
            if (include.resolvedFile) {
                includedBy.set(include.resolvedFile, [...includedBy.get(include.resolvedFile) ?? [], include]);
            }
        }
        /**
         * @param {string} file File identifier.
         * @param {ReadonlySet<string>} ancestors Files that include it.
         *
         * @returns {boolean} Whether the file is active.
         */
        const isActive = (file, ancestors) => {
            if (ancestors.has(file)) {
                throw new Error('Include cycle refused');
            }
            const edges = includedBy.get(file) ?? [];
            const nextAncestors = new Set(ancestors).add(file);
            return edges.length === 0 || edges.some((include) => {
                const directive = recordsByFile.get(include.file)?.find((record) => record.line === include.line);
                return directive?.active !== false && isActive(include.file, nextAncestors);
            });
        };
        return (file) => isActive(file, new Set());
    }

    /**
     * Selects direct uAssets filter lists for a suite.
     *
     * @param {string[]} paths Available repository-relative paths.
     * @param {import('./provider.d.mts').UboSuite} suite Suite selection.
     *
     * @returns {string[]} Selected paths in deterministic order.
     */
    static selectPaths(paths, suite) {
        const available = new Set(paths.filter((file) => (
            /^filters\/[^/]+\.txt$/.test(file) && file !== 'filters/badlists.txt'
        )));
        if (suite === UboSuite.Small) {
            return UboProvider.smallPaths.filter((file) => available.has(file));
        }
        return [...available].sort();
    }

    /**
     * Builds physical source records with condition and hint provenance.
     *
     * @param {string} file Stable file identifier.
     * @param {string} text BOM-stripped source text.
     *
     * @returns {UboPhysicalRecord[]} Physical source records.
     *
     * @throws If a lone CR remains after CRLF handling.
     */
    static physicalLines(file, text) {
        if (text.replace(/\r\n/g, '').includes('\r')) {
            throw new Error('Lone CR is not a supported tooling line break');
        }
        if (text.length === 0) {
            return [];
        }
        /** @type {UboPhysicalRecord[]} */
        const records = [];
        /** @type {UboPhysicalRecord['cond']} */
        const stack = [];
        /** @type {string|null} */
        let affinity = null;
        let offset = 0;
        let line = 0;
        while (offset < text.length) {
            let newline = text.indexOf('\n', offset);
            if (newline === -1) {
                newline = text.length;
            }
            let raw = text.slice(offset, newline);
            if (raw.endsWith('\r')) {
                raw = raw.slice(0, -1);
            }
            const trimmed = raw.trim();
            const previous = records.length > 0 ? records[records.length - 1].text : null;
            /** @type {UboPhysicalRecord} */
            const record = {
                file,
                line: line + 1,
                offset,
                text: raw,
                cond: stack.map((condition) => ({ ...condition })),
                hint: previous?.startsWith('!+ ') ? previous : null,
                affinity,
            };
            records.push(record);
            line += 1;
            if (raw.startsWith('!#if')) {
                stack.push({ expr: raw.slice(4).trim(), branch: ConditionBranch.If });
            } else if (raw.startsWith('!#else')) {
                if (stack.length > 0) {
                    stack[stack.length - 1].branch = ConditionBranch.Else;
                }
                record.cond = stack.slice(0, -1).map((condition) => ({ ...condition }));
            } else if (raw.startsWith('!#endif')) {
                stack.pop();
                record.cond = stack.map((condition) => ({ ...condition }));
            } else if (trimmed.startsWith('!#safari_cb_affinity')) {
                const match = /^!#safari_cb_affinity(\((.*)\))?\s*$/.exec(trimmed);
                if (match?.[1]) {
                    [, , affinity] = match;
                } else if (match) {
                    record.affinity = null;
                    affinity = null;
                }
            }
            if (newline === text.length) {
                break;
            }
            offset = newline + 1;
        }
        return records;
    }

    /**
     * Tests whether a character offset belongs to a kept preparser range.
     *
     * @param {number} offset Character offset.
     * @param {ReadonlyArray<number>|undefined} keptRanges Kept start and end offsets.
     *
     * @returns {boolean|null} Activity, or null without a preparser.
     */
    static isActiveAt(offset, keptRanges) {
        if (!keptRanges) {
            return null;
        }
        for (let index = 0; index + 1 < keptRanges.length; index += 2) {
            if (offset >= keptRanges[index] && offset < keptRanges[index + 1]) {
                return true;
            }
        }
        return false;
    }

    /**
     * Resolves a same-directory include target without accessing it.
     *
     * @param {string} file Including file.
     * @param {string} target Include target.
     *
     * @returns {string|null} Repository-relative target or null for an external target.
     */
    static resolveInclude(file, target) {
        if (!target || target.includes('\\') || path.posix.isAbsolute(target) || /^[a-z]+:\/\//i.test(target)) {
            return null;
        }
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
        if (resolved === '..' || resolved.startsWith('../')) {
            return null;
        }
        return resolved;
    }
}
