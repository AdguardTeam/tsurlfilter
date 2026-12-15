import path from 'node:path';

import { type PlatformEntry } from '@adguard/filters-compiler';

import { type LineRecord, LineSplitter, type ResolvedLineRecord } from '../lines';

/**
 * AdGuard generate-stage implementation with source provenance.
 */
export class AdGuardPlatformResolver {
    /**
     * Resolves preprocessor branches and removes their directive lines.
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
        let result: LineRecord[] = [];
        for (let index = 0; index < records.length; index += 1) {
            const { [index]: record } = records;
            if (record.text.startsWith('!#if')) {
                const endSearch = AdGuardPlatformResolver.findConditionBlockEnd(
                    records,
                    '!#endif',
                    index + 1,
                    records.length,
                );
                const { endIndex } = endSearch;
                if (endIndex === -1) {
                    throw new Error(`Condition end not found: ${record.text}`);
                }
                const elseSearch = AdGuardPlatformResolver.findConditionBlockEnd(
                    records,
                    '!#else',
                    index + 1,
                    endIndex,
                );
                if (elseSearch.duplicateElseIndex !== -1) {
                    throw new Error(`Duplicate condition else branch: ${records[elseSearch.duplicateElseIndex].text}`);
                }
                const elseIndex = elseSearch.endIndex;
                const matched = LineSplitter.evaluateCondition(record.text.slice(4).trim(), defines);
                if (elseIndex === -1) {
                    if (matched) {
                        result = result.concat(AdGuardPlatformResolver.resolveConditions(
                            records.slice(index + 1, endIndex),
                            defines,
                        ));
                    }
                } else {
                    if (records[elseIndex].text.trim().length !== '!#else'.length) {
                        throw new Error(`Invalid directive !#else: ${records[elseIndex].text}`);
                    }
                    const branch = matched
                        ? records.slice(index + 1, elseIndex)
                        : records.slice(elseIndex + 1, endIndex);
                    result = result.concat(AdGuardPlatformResolver.resolveConditions(branch, defines));
                }
                index = endIndex;
            } else if (record.text.startsWith('!#else')) {
                throw new Error(`Unexpected condition else branch: ${record.text}`);
            } else if (record.text.startsWith('!#endif')) {
                throw new Error(`Unexpected condition end: ${record.text}`);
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
     *
     * @returns Resolved records in output order.
     */
    public static resolve(
        records: LineRecord[],
        configuration: PlatformEntry,
        sources: Readonly<Record<string, string>> = {},
    ): ResolvedLineRecord[] {
        const active = AdGuardPlatformResolver.resolveIncludes(records, configuration.defines, sources, new Set());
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

        const deduplicated = joined.filter((item, position) => {
            const previous = position > 0 ? joined[position - 1] : null;
            if (previous?.out.startsWith('!+')) {
                return true;
            }
            const searchStart = position > 0 ? position - 1 : 0;
            const duplicatePosition = joined.findIndex((candidate, index) => (
                index >= searchStart && candidate.out === item.out
            ));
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
     * Finds a matching branch directive while tracking nested conditions.
     *
     * @param records Source records.
     * @param endDirective Directive to find.
     * @param startIndex First index to inspect.
     * @param endIndex Exclusive search limit.
     *
     * @returns Matching branch and duplicate else indexes.
     */
    private static findConditionBlockEnd(
        records: LineRecord[],
        endDirective: '!#else' | '!#endif',
        startIndex: number,
        endIndex: number,
    ): { endIndex: number; duplicateElseIndex: number } {
        const isElseSearch = endDirective === '!#else';
        const stack: boolean[] = [];
        let elseIndex = -1;
        let duplicateElseIndex = -1;
        for (let index = startIndex; index < endIndex; index += 1) {
            const { text } = records[index];
            if (text.startsWith('!#if')) {
                stack.push(false);
                continue;
            }
            if (isElseSearch && text.startsWith('!#endif')) {
                if (stack.length > 0) {
                    stack.pop();
                }
                continue;
            }
            if (!text.startsWith(endDirective)) {
                continue;
            }
            if (!isElseSearch) {
                if (stack.length > 0) {
                    stack.pop();
                } else {
                    return { endIndex: index, duplicateElseIndex: -1 };
                }
                continue;
            }
            if (stack.length > 0) {
                const nestedIndex = stack.length - 1;
                if (stack[nestedIndex]) {
                    if (duplicateElseIndex === -1) {
                        duplicateElseIndex = index;
                    }
                } else {
                    stack[nestedIndex] = true;
                }
                continue;
            }
            if (elseIndex === -1) {
                elseIndex = index;
            } else if (duplicateElseIndex === -1) {
                duplicateElseIndex = index;
            }
        }
        return { endIndex: elseIndex, duplicateElseIndex };
    }

    /**
     * Resolves active includes recursively from locked text inputs.
     *
     * @param records Source records.
     * @param defines Platform definitions.
     * @param sources Locked include inputs.
     * @param ancestors Include files in the current recursion path.
     *
     * @returns Active records with includes expanded.
     */
    private static resolveIncludes(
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
            const included = LineSplitter.withProvenance(includePath, sources[includePath]).map((line) => ({
                ...line,
                cond: [...record.cond, ...line.cond],
            }));
            result.push(...AdGuardPlatformResolver.resolveIncludes(
                included,
                defines,
                sources,
                nestedAncestors,
            ));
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
