import type { OfflineDocument } from './commands/corpus';
import type { FilterListDefect } from './report';

/**
 * Recognized source-list defect kinds kept outside the known-difference registry.
 */
export enum FilterListDefectKind {
    CspDirectiveTypo = 'csp-directive-typo',
    RemoveHeaderPrivacyList = 'removeheader-privacy-list',
    IpNetworkModifier = 'ip-network-modifier',
}

/**
 * One detectable source-list defect rule.
 */
export interface FilterListDefectRule {
    /**
     * Stable defect kind.
     */
    readonly kind: FilterListDefectKind;

    /**
     * List-maintainer-facing explanation.
     */
    readonly explanation: string;

    /**
     * Documentation or list issue references.
     */
    readonly references: readonly string[];
}

/**
 * Narrow rules for the reviewed B7 source-list defects.
 */
const RULES: Readonly<Record<FilterListDefectKind, FilterListDefectRule>> = {
    [FilterListDefectKind.CspDirectiveTypo]: {
        kind: FilterListDefectKind.CspDirectiveTypo,
        explanation: 'The `$csp` value contains `scrip-src`, which is not a CSP directive; it should be `script-src`.',
        references: ['https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy'],
    },
    [FilterListDefectKind.RemoveHeaderPrivacyList]: {
        kind: FilterListDefectKind.RemoveHeaderPrivacyList,
        explanation: 'A privacy-oriented list removes a response header; '
            + 'header rewriting belongs to an element or annoyance list, not a privacy list.',
        references: ['https://github.com/AdguardTeam/AdguardFilters#reporting-issues'],
    },
    [FilterListDefectKind.IpNetworkModifier]: {
        kind: FilterListDefectKind.IpNetworkModifier,
        explanation: 'An IP-anchored rule uses the `$network` modifier, '
            + 'which treats the address as a network rule instead of a host rule.',
        references: ['https://adguard-dns.io/kb/general/dns-filtering-syntax/'],
    },
};

/**
 * Detects reviewed filter-list defects without creating registry entries.
 */
export class FilterListDefectDetector {
    /**
     * Detects defects across committed fixture documents only.
     *
     * Derived mutant, padding, and conversion documents are deliberately
     * excluded so each source-list defect is reported once with its source
     * fixture location.
     *
     * @param documents Compared corpus documents.
     *
     * @returns Defects sorted by file, line, and kind.
     */
    public static detect(documents: readonly OfflineDocument[]): FilterListDefect[] {
        const defects = documents
            .filter((document) => document.fixture)
            .flatMap((document) => FilterListDefectDetector.detectLines(
                document.file,
                document.lines,
            ));
        return FilterListDefectDetector.sort(defects);
    }

    /**
     * Detects defects in one named source list.
     *
     * @param file Source file identifier.
     * @param lines Source lines without terminators.
     *
     * @returns Defects for this list.
     */
    public static detectLines(file: string, lines: readonly string[]): FilterListDefect[] {
        const privacyList = FilterListDefectDetector.isPrivacyList(file, lines);
        const defects: FilterListDefect[] = [];
        for (let index = 0; index < lines.length; index += 1) {
            const text = lines[index];
            const provenance = { file, line: index + 1, text };
            if (FilterListDefectDetector.hasCspDirectiveTypo(text)) {
                defects.push(FilterListDefectDetector.defect(
                    FilterListDefectKind.CspDirectiveTypo,
                    provenance,
                ));
            }
            if (privacyList && FilterListDefectDetector.hasRemoveHeader(text)) {
                defects.push(FilterListDefectDetector.defect(
                    FilterListDefectKind.RemoveHeaderPrivacyList,
                    provenance,
                ));
            }
            if (FilterListDefectDetector.hasIpNetworkModifier(text)) {
                defects.push(FilterListDefectDetector.defect(
                    FilterListDefectKind.IpNetworkModifier,
                    provenance,
                ));
            }
        }
        return defects;
    }

    /**
     * Tests whether one line contains the reviewed `scrip-src` typo.
     *
     * @param line Source line.
     *
     * @returns True for a `$csp` value containing `scrip-src`.
     */
    public static hasCspDirectiveTypo(line: string): boolean {
        return /\bcsp=/u.test(line) && /\bscrip-src\b/u.test(line);
    }

    /**
     * Tests whether one line uses the `$removeheader` modifier.
     *
     * @param line Source line.
     *
     * @returns True when the modifier is present.
     */
    public static hasRemoveHeader(line: string): boolean {
        return /(?:^|[,${])\s*removeheader(?:=|,|$)/u.test(line);
    }

    /**
     * Tests whether one line is an IP-anchored `$network` rule.
     *
     * @param line Source line.
     *
     * @returns True for `||<IPv4>^$network` rules.
     */
    public static hasIpNetworkModifier(line: string): boolean {
        return /^\|\|(?:\d{1,3}\.){3}\d{1,3}\^\$(?:[^#]*,\s*)?network(?:\s*,|$)/u.test(line);
    }

    /**
     * Tests whether a list is privacy-oriented by name or title metadata.
     *
     * @param file Source file identifier.
     * @param lines Source lines.
     *
     * @returns True for a privacy list.
     */
    private static isPrivacyList(file: string, lines: readonly string[]): boolean {
        if (/privacy/iu.test(file)) {
            return true;
        }
        return lines.some((line) => /^\s*!\s*Title:.*privacy/iu.test(line));
    }

    /**
     * Creates one defect from a matched rule.
     *
     * @param kind Defect kind.
     * @param provenance Source location.
     *
     * @returns Report defect.
     */
    private static defect(
        kind: FilterListDefectKind,
        provenance: FilterListDefect['provenance'],
    ): FilterListDefect {
        const rule = RULES[kind];
        return {
            text: provenance.text,
            provenance,
            explanation: rule.explanation,
            references: [...rule.references],
        };
    }

    /**
     * Sorts defects by file, line, and text.
     *
     * @param defects Unsorted defects.
     *
     * @returns Stable sorted defects.
     */
    private static sort(defects: FilterListDefect[]): FilterListDefect[] {
        return [...defects].sort((left, right) => (
            left.provenance.file.localeCompare(right.provenance.file)
            || left.provenance.line - right.provenance.line
            || left.explanation.localeCompare(right.explanation)
        ));
    }
}
