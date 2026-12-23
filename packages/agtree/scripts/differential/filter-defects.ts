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
 * Source list checked for defects.
 */
export type FilterListDefectSource = Pick<OfflineDocument, 'file' | 'fixture' | 'lines'>;

/**
 * Texts reported for one defect kind.
 */
export interface FilterListDefectRule {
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
 * Texts for the reviewed source-list defects: a misspelled CSP directive, a header rule in a privacy list, and a
 * `$network` modifier on an IP address.
 */
const RULES: Readonly<Record<FilterListDefectKind, FilterListDefectRule>> = {
    [FilterListDefectKind.CspDirectiveTypo]: {
        explanation: 'The `$csp` value contains `scrip-src`, which is not a CSP directive; it should be `script-src`.',
        references: ['https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy'],
    },
    [FilterListDefectKind.RemoveHeaderPrivacyList]: {
        explanation: 'A privacy-oriented list removes a response header; '
            + 'header rewriting belongs to an element or annoyance list, not a privacy list.',
        references: ['https://github.com/AdguardTeam/AdguardFilters#reporting-issues'],
    },
    [FilterListDefectKind.IpNetworkModifier]: {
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
     * @returns Defects sorted by file, line, and explanation.
     */
    public static detect(documents: readonly FilterListDefectSource[]): FilterListDefect[] {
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
        return FilterListDefectDetector.detectRecords(file, lines.map((text, index) => ({ text, line: index + 1 })));
    }

    /**
     * Detects defects in the logical lines of one named source list.
     *
     * @param file Source file identifier.
     * @param records Line texts with their one-based source lines.
     *
     * @returns Defects for this list.
     */
    public static detectRecords(
        file: string,
        records: readonly { readonly text: string; readonly line: number }[],
    ): FilterListDefect[] {
        const privacyList = FilterListDefectDetector.isPrivacyList(file, records.map(({ text }) => text));
        const defects: FilterListDefect[] = [];
        for (const { text, line } of records) {
            const provenance = { file, line, text };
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
     * Sorts defects by file, line, and explanation.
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
