import path from 'node:path';

import { type PlatformEntry } from '@adguard/filters-compiler';

import { type LineRecord, LineSplitter, type ResolvedLineRecord } from '../lines';

import { AdGuardCompilerNormalizer } from './adguard-compiler-normalizer';

/**
 * Options for compile-stage normalization of deferred includes.
 */
export interface AdGuardPlatformResolveOptions {
    /**
     * Filter trust level from metadata. Defaults to low.
     */
    trustLevel?: string;
}

/**
 * AdGuard generate-stage implementation with source provenance.
 */
export class AdGuardPlatformResolver {
    /**
     * Resolves preprocessor branches and removes their directive lines like
     * the pinned compiler's `filters-downloader` dependency.
     *
     * @param records Source records.
     * @param defines Platform definitions.
     *
     * @returns Active source records.
     */
    public static resolveConditions(
        records: LineRecord[],
        defines: Record<string, boolean | undefined>,
    ): LineRecord[] {
        const result: LineRecord[] = [];
        for (let index = 0; index < records.length; index += 1) {
            const { [index]: record } = records;
            if (record.text.startsWith('!#if')) {
                const endIndex = AdGuardPlatformResolver.findConditionBlockEnd(
                    records,
                    '!#endif',
                    index + 1,
                    records.length,
                );
                if (endIndex === -1) {
                    throw new Error(`Invalid directives: Condition end not found '${record.text}'`);
                }
                const elseIndex = AdGuardPlatformResolver.findConditionBlockEnd(
                    records,
                    '!#else',
                    index + 1,
                    endIndex,
                );
                const matched = LineSplitter.evaluateCondition(record.text.slice(4).trim(), defines);
                if (elseIndex === -1) {
                    if (matched) {
                        result.push(...AdGuardPlatformResolver.resolveConditions(
                            records.slice(index + 1, endIndex),
                            defines,
                        ));
                    }
                } else {
                    if (records[elseIndex].text.trim().length !== '!#else'.length) {
                        throw new Error(`Found invalid directive !#else '${records[elseIndex].text}'`);
                    }
                    const branch = matched
                        ? records.slice(index + 1, elseIndex)
                        : records.slice(elseIndex + 1, endIndex);
                    result.push(...AdGuardPlatformResolver.resolveConditions(branch, defines));
                }
                index = endIndex;
            } else if (record.text.startsWith('!#else')) {
                throw new Error(`Found unexpected condition else branch: '${record.text}'`);
            } else if (record.text.startsWith('!#endif')) {
                throw new Error(`Found unexpected condition end: '${record.text}'`);
            } else {
                result.push(record);
            }
        }
        return result;
    }

    /**
     * Applies the FiltersCompiler generate stage to source records.
     *
     * @param records Source records.
     * @param configuration Exact platform configuration.
     * @param sources Locked include inputs keyed by repository-relative path.
     * @param options Compile-stage normalization options for deferred includes.
     *
     * @returns Resolved records in output order.
     */
    public static resolve(
        records: LineRecord[],
        configuration: PlatformEntry,
        sources: Readonly<Record<string, string>> = {},
        options: AdGuardPlatformResolveOptions = {},
    ): ResolvedLineRecord[] {
        const active = AdGuardPlatformResolver.resolveRootIncludes(
            records,
            configuration,
            sources,
            options,
        );
        const removePatterns = (configuration.configuration.removeRulePatterns ?? [])
            .map((pattern) => new RegExp(pattern));
        const joined: ResolvedLineRecord[] = [];

        for (let index = 0; index < active.length; index += 1) {
            const record = active[index];
            const rule = record.text.trim();
            if (rule.startsWith('!+ ')) {
                continue;
            }
            const previous = index > 0 ? active[index - 1] : null;
            const hint = previous?.text.startsWith('!+ ') ? previous : null;
            if (!rule) {
                continue;
            }
            if (!configuration.configuration.ignoreRuleHints
                && !AdGuardPlatformResolver.hintAllows(hint?.text ?? null, configuration.platform)) {
                continue;
            }
            let removed = false;
            for (const pattern of removePatterns) {
                pattern.lastIndex = 0;
                if (pattern.test(rule)) {
                    removed = true;
                    break;
                }
            }
            if (removed) {
                continue;
            }
            if (hint) {
                joined.push({ ...hint, out: hint.text, appliedHint: null });
            }
            joined.push({ ...record, out: rule, appliedHint: hint?.text ?? null });
        }

        // FiltersCompiler restarts this duplicate search at the previous rule, so
        // the only duplicate it can find is that neighbour or the rule itself.
        // Comparing the neighbour directly keeps the pass linear over the list.
        const deduplicated = joined.filter((item, position) => {
            const previous = position > 0 ? joined[position - 1] : null;
            if (previous?.out.startsWith('!+')) {
                return true;
            }
            const duplicatePosition = previous?.out === item.out ? position - 1 : position;
            if (duplicatePosition !== position && duplicatePosition > 0
                && joined[duplicatePosition - 1].out.startsWith('!+')) {
                return true;
            }
            return item.out.startsWith('!') || duplicatePosition === position;
        });

        return deduplicated.map((record) => {
            let { out } = record;
            for (const replacement of configuration.configuration.replacements ?? []) {
                out = out.replace(new RegExp(replacement.from, 'g'), replacement.to);
            }
            return { ...record, out };
        });
    }

    /**
     * Resolves conditions and hints while preserving authored text and include directives.
     *
     * @param records Source records.
     * @param configuration Exact platform configuration.
     *
     * @returns Active non-empty records without hint lines.
     */
    public static resolveAuthored(
        records: LineRecord[],
        configuration: PlatformEntry,
    ): ResolvedLineRecord[] {
        const active = AdGuardPlatformResolver.resolveConditions(records, configuration.defines);
        const resolved: ResolvedLineRecord[] = [];
        for (let index = 0; index < active.length; index += 1) {
            const record = active[index];
            if (record.text.trim().startsWith('!+ ') || record.text.trim().length === 0) {
                continue;
            }
            const previous = index > 0 ? active[index - 1] : null;
            const hint = previous?.text.startsWith('!+ ') ? previous : null;
            if (!configuration.configuration.ignoreRuleHints
                && !AdGuardPlatformResolver.hintAllows(hint?.text ?? null, configuration.platform)) {
                continue;
            }
            resolved.push({
                ...record,
                out: record.text,
                appliedHint: hint?.text ?? null,
            });
        }
        return resolved;
    }

    /**
     * Finds a matching branch directive like `filters-downloader` 3.1.0.
     *
     * @param records Source records.
     * @param endDirective Directive to find.
     * @param startIndex First index to inspect.
     * @param endIndex Exclusive search limit.
     *
     * @returns Matching directive index, or -1.
     */
    private static findConditionBlockEnd(
        records: LineRecord[],
        endDirective: '!#else' | '!#endif',
        startIndex: number,
        endIndex: number,
    ): number {
        const stack: '!#if'[] = [];
        for (let index = startIndex; index < endIndex; index += 1) {
            const { text } = records[index];
            if (text.startsWith('!#if')) {
                stack.push('!#if');
            } else if (text.startsWith(endDirective)) {
                if (stack.length > 0) {
                    stack.pop();
                } else {
                    return index;
                }
            }
        }
        return -1;
    }

    /**
     * Resolves root conditions and normalizes each deferred include fragment.
     *
     * @param records Root source records.
     * @param configuration Exact platform configuration.
     * @param sources Locked include inputs.
     * @param options Compile-stage normalization options.
     *
     * @returns Active root records with normalized includes expanded.
     */
    private static resolveRootIncludes(
        records: LineRecord[],
        configuration: PlatformEntry,
        sources: Readonly<Record<string, string>>,
        options: AdGuardPlatformResolveOptions,
    ): LineRecord[] {
        const active = AdGuardPlatformResolver.resolveConditions(records, configuration.defines);
        const result: LineRecord[] = [];
        for (const record of active) {
            const trimmed = record.text.trim();
            if (!trimmed.startsWith('!#include')) {
                result.push(record);
                continue;
            }
            const includePath = AdGuardPlatformResolver.resolveIncludePath(
                record.file,
                trimmed.slice('!#include'.length).trim(),
            );
            if (!Object.hasOwn(sources, includePath)) {
                throw new Error(`Include input is not locked: ${includePath}`);
            }
            const included = AdGuardPlatformResolver.readIncludeRecords(
                includePath,
                sources,
                record,
            );
            const nestedAncestors = new Set<string>().add(record.file).add(includePath);
            const expanded = AdGuardPlatformResolver.expandIncludedRecords(
                included,
                configuration.defines,
                sources,
                nestedAncestors,
            );
            result.push(...AdGuardCompilerNormalizer.normalize(expanded, {
                filterDirectory: path.posix.dirname(record.file),
                sources,
                trustLevel: options.trustLevel,
            }));
        }
        return result;
    }

    /**
     * Creates source records for one locked include file.
     *
     * @param includePath Repository-relative include path.
     * @param sources Locked sources.
     * @param includingRecord Include directive record.
     *
     * @returns Include records with enclosing condition provenance.
     */
    private static readIncludeRecords(
        includePath: string,
        sources: Readonly<Record<string, string>>,
        includingRecord: LineRecord,
    ): LineRecord[] {
        const lines = AdGuardPlatformResolver.splitIncludeSource(sources[includePath]);
        if (lines.length === 0) {
            return [];
        }
        const records = LineSplitter.withProvenance(
            includePath,
            lines.map((line) => line.text).join('\n'),
        );
        return records.map((record, index) => ({
            ...record,
            line: lines[index].line,
            cond: [...includingRecord.cond, ...record.cond],
        }));
    }

    /**
     * Applies the downloader's include preprocessing while tracking original source lines.
     *
     * Mirrors `splitFilter` in `@adguard/filters-downloader` 3.1.0:
     * trims the fragment ends and splits on newline runs, dropping empty lines.
     *
     * @param source Raw locked include text.
     *
     * @returns Preprocessed line texts with original one-based source line numbers.
     */
    private static splitIncludeSource(source: string): Array<{ text: string; line: number }> {
        const trimmed = source.trim();
        if (trimmed.length === 0) {
            return [];
        }
        const start = source.length - source.trimStart().length;
        const lineStarts = [0];
        for (let index = 0; index < source.length; index += 1) {
            if (source[index] === '\r') {
                if (source[index + 1] === '\n') {
                    index += 1;
                }
                lineStarts.push(index + 1);
            } else if (source[index] === '\n') {
                lineStarts.push(index + 1);
            }
        }
        const separator = /[\r\n]+/g;
        const offsets = [0];
        let match = separator.exec(trimmed);
        while (match !== null) {
            offsets.push(match.index + match[0].length);
            match = separator.exec(trimmed);
        }
        const lines = trimmed.split(/[\r\n]+/);
        let linePointer = 0;
        return lines.map((text, index) => {
            const absoluteOffset = start + offsets[index];
            while (linePointer + 1 < lineStarts.length
                && lineStarts[linePointer + 1] <= absoluteOffset) {
                linePointer += 1;
            }
            return { text, line: linePointer + 1 };
        });
    }

    /**
     * Expands nested includes inside one deferred include fragment.
     *
     * @param records Include fragment records.
     * @param defines Platform definitions.
     * @param sources Locked include inputs.
     * @param ancestors Include files in the current recursion path.
     *
     * @returns Active records with nested includes expanded.
     */
    private static expandIncludedRecords(
        records: LineRecord[],
        defines: Record<string, boolean | undefined>,
        sources: Readonly<Record<string, string>>,
        ancestors: Set<string>,
    ): LineRecord[] {
        const active = AdGuardPlatformResolver.resolveConditions(records, defines);
        const result: LineRecord[] = [];
        for (const record of active) {
            const trimmed = record.text.trim();
            if (!trimmed.startsWith('!#include')) {
                result.push(record);
                continue;
            }
            const includePath = AdGuardPlatformResolver.resolveIncludePath(
                record.file,
                trimmed.slice('!#include'.length).trim(),
            );
            if (ancestors.has(includePath)) {
                throw new Error(`Include cycle refused: ${includePath}`);
            }
            if (!Object.hasOwn(sources, includePath)) {
                throw new Error(`Include input is not locked: ${includePath}`);
            }
            const nestedAncestors = new Set(ancestors).add(record.file).add(includePath);
            const included = AdGuardPlatformResolver.readIncludeRecords(
                includePath,
                sources,
                record,
            );
            result.push(...AdGuardPlatformResolver.expandIncludedRecords(
                included,
                defines,
                sources,
                nestedAncestors,
            ));
        }
        return AdGuardPlatformResolver.stripDiffPathRecords(result);
    }

    /**
     * Removes Diff-Path records among the first 50 resolved include lines.
     *
     * Mirrors `resolveInclude` in `@adguard/filters-downloader` 3.1.0,
     * including its forward scan after each removal.
     *
     * @param records Resolved include records.
     *
     * @returns Records without matching Diff-Path lines near the fragment start.
     */
    private static stripDiffPathRecords(records: LineRecord[]): LineRecord[] {
        const result = [...records];
        const maxLinesToScan = 50;
        for (let index = 0; index < Math.min(maxLinesToScan, result.length); index += 1) {
            if (result[index].text.trim().startsWith('! Diff-Path:')) {
                result.splice(index, 1);
            }
        }
        return result;
    }

    /**
     * Resolves one locked repository-relative include target.
     *
     * @param sourceFile Including file.
     * @param target Raw include target.
     *
     * @returns Normalized include path.
     */
    private static resolveIncludePath(sourceFile: string, target: string): string {
        if (!target || target.includes('\\') || path.posix.isAbsolute(target) || /^[a-z]+:\/\//i.test(target)) {
            throw new Error(`Include target is not a locked relative path: ${target}`);
        }
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(sourceFile), target));
        if (resolved === '..' || resolved.startsWith('../')) {
            throw new Error(`Include target escapes locked inputs: ${target}`);
        }
        return resolved;
    }

    /**
     * Tests PLATFORM and NOT_PLATFORM hints, including the corelibs alias.
     *
     * @param hint Full hint line.
     * @param platform Platform family.
     *
     * @returns True when the hint permits the platform.
     */
    private static hintAllows(hint: string | null, platform: string): boolean {
        if (!hint?.startsWith('!+ ')) {
            return true;
        }
        const stripped = hint.slice(3).trim();
        const parse = (pattern: RegExp): string[] => {
            const platforms: string[] = [];
            for (const match of stripped.matchAll(pattern)) {
                for (const value of match[2].split(',')) {
                    const name = value.trim();
                    if (name === 'corelibs') {
                        platforms.push('windows', 'mac', 'cli', 'android');
                    } else {
                        platforms.push(name);
                    }
                }
            }
            return platforms;
        };
        const supported = parse(/(^|\s)PLATFORM\(([^)]+)\)/g);
        const unsupported = parse(/(^|\s)NOT_PLATFORM\(([^)]+)\)/g);
        return (supported.length === 0 || supported.includes(platform))
            && !(unsupported.length > 0 && unsupported.includes(platform));
    }
}
