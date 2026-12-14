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
        return records.filter((record) => (
            LineSplitter.isActive(record, defines)
            && !/^\s*!#(?:if|else|endif)\b/.test(record.text)
        ));
    }

    /**
     * Applies the FiltersCompiler generate stage to source records.
     *
     * @param records Source records.
     * @param configuration Exact platform configuration.
     *
     * @returns Resolved records in output order.
     */
    public static resolve(records: LineRecord[], configuration: PlatformEntry): ResolvedLineRecord[] {
        const active = AdGuardPlatformResolver.resolveConditions(records, configuration.defines);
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
