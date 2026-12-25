import { type FilterListParseOptions, FilterListPipeline, RuleCategory } from '@adguard/agtree';
import {
    BOM,
    findLineEnd,
    firstLineStart,
    LF,
    skipLineBreak,
} from '@adguard/agtree/utils';

import { MaxScannedRulesError } from '../errors/limitation-errors';
import { RuleScanError } from '../errors/scan-errors';
import { type IFilter } from '../filter/types';
import { OPTION_NAMES } from '../rule/option-names';
import { Rule } from '../rule/rule';
import { copyString } from '../utils/string';

/**
 * Interface that represents a scanned filter.
 */
export interface ScannedFilter {
    /**
     * The filter ID.
     */
    id: number;

    /**
     * List of scanned network rules.
     */
    rules: Rule[];

    /**
     * List of scanned network rules with `$badfilter` option.
     */
    badFilterRules: Rule[];
}

/**
 * Interface that represents result of scanning a list of filters.
 */
interface ScannedFiltersWithErrors {
    /**
     * List of errors occurred during the scan.
     */
    errors: Error[];

    /**
     * List of scanned filters.
     */
    filters: ScannedFilter[];
}

/**
 * Interface that represents scanned rules with errors.
 */
interface ScannedRulesWithErrors {
    /**
     * List of scanned {@link Rule}.
     */
    rules: Rule[];

    /**
     * List of errors occurred during the scan.
     */
    errors: Error[];
}

/**
 * Predicate to preselect raw filter lines before parsing.
 */
type LineSelector = (line: string) => boolean;

/**
 * Options of {@link RulesScanner.scanFilters}.
 *
 * An options object is used instead of positional parameters because the
 * scanner takes two selectors of the same type: a swap would compile.
 */
export interface ScanFiltersOptions {
    /**
     * Applied to each rule after it has been parsed and transformed. It is
     * needed for example to apply `$badfilter`: to exclude negated rules from
     * the array of rules that will be returned.
     */
    filterFn?: (rule: Rule) => boolean;

    /**
     * Maximum number of network rules to scan, all other rules will be ignored.
     * It is applied to each filter separately, not to the cumulative scope of
     * rules from all filters, because it looks simpler and more predictable
     * solution to prevent too long scan.
     */
    maxScannedRules?: number;

    /**
     * If specified, only lines matching it are parsed. The content is still
     * split into lines and every line is tested, so only the parsing cost is
     * proportional to the number of candidate lines; original offsets of the
     * rules are preserved.
     */
    lineSelector?: LineSelector;

    /**
     * If specified, parse errors of lines matching it are not reported. It is
     * used when another pass owns such lines and reports their errors itself.
     */
    skipErrorLineSelector?: LineSelector;
}

/**
 * Segment of filter content selected for parsing.
 */
interface LineSegment {
    /**
     * Selected line, or the whole content. A line that starts with a byte order
     * mark has a line feed before it, see {@link RulesScanner.getSegments}.
     */
    text: string;

    /**
     * Offset of the text in the filter content, so the offset of a rule is the
     * sum of it and the start of the rule in the text. If a line feed was added
     * before the line, it is one less than the start of the line.
     */
    offset: number;
}

/**
 * Class that responsible for scanning filter rules and converting them into {@link Rule}.
 */
export class RulesScanner {
    /**
     * Shared filter list pipeline instance reused across all scans.
     */
    private static readonly pipeline = new FilterListPipeline();

    /**
     * Parser options for filter scanning.
     *
     * The parser is tolerant, so all errors are collected in the result instead
     * of being thrown. Location info is required for source mapping. Rules of
     * all syntaxes are parsed, while comments and host rules are ignored.
     */
    private static readonly PARSER_OPTIONS: FilterListParseOptions = {
        tolerant: true,
        isLocIncluded: true,
        parseAbpSpecificRules: true,
        parseUboSpecificRules: true,
        parseHostRules: false,
    };

    /**
     * Scans the list of filters for network rules.
     *
     * @param filters List of {@link IFilter}.
     * @param options Scan options, see {@link ScanFiltersOptions}.
     *
     * @returns Result object of {@link ScannedFiltersWithErrors}.
     */
    public static async scanFilters(
        filters: IFilter[],
        options: ScanFiltersOptions = {},
    ): Promise<ScannedFiltersWithErrors> {
        const result: ScannedFiltersWithErrors = {
            errors: [],
            filters: [],
        };

        for (let i = 0; i < filters.length; i += 1) {
            const filter = filters[i];

            // eslint-disable-next-line no-await-in-loop
            const { errors, rules } = await RulesScanner.scanRules(filter, options);
            const badFilterRules = rules.filter(RulesScanner.isBadFilterRule);

            result.errors = result.errors.concat(errors);
            result.filters.push({
                id: filter.getId(),
                rules,
                badFilterRules,
            });
        }

        return result;
    }

    /**
     * Extracts only the network rules (ignore cosmetic and host rules)
     * and tries to convert each line into {@link Rule}.
     *
     * @param filter From which filter the rules should be scanned.
     * @param options Scan options, see {@link ScanFiltersOptions}.
     *
     * @returns Result object of {@link ScannedRulesWithErrors}.
     */
    private static async scanRules(
        filter: IFilter,
        options: ScanFiltersOptions,
    ): Promise<ScannedRulesWithErrors> {
        const filterId = filter.getId();
        const content = await filter.getContent();
        const segments = RulesScanner.getSegments(content, options.lineSelector);

        const result: ScannedRulesWithErrors = {
            errors: [],
            rules: [],
        };

        try {
            for (const segment of segments) {
                const isLimitReached = RulesScanner.parseSegment(
                    result,
                    filterId,
                    segment,
                    options.filterFn,
                    options.maxScannedRules,
                    options.skipErrorLineSelector,
                );

                if (isLimitReached) {
                    break;
                }
            }
        } finally {
            // The pipeline is shared and lives as long as the process: without a reset it keeps
            // the last parsed text (the whole filter content when there is no line selector) and
            // the buffers grown by the largest rule, which would defeat unloading the content.
            RulesScanner.pipeline.reset();
        }

        return result;
    }

    /**
     * Splits the filter content into segments to parse.
     *
     * Without a selector the whole content is parsed as a single segment,
     * otherwise only lines matching the selector are returned.
     *
     * @param content Filter list content.
     * @param lineSelector If this function is specified, only lines matching it
     * are selected.
     *
     * @returns Segments to parse.
     */
    private static getSegments(content: string, lineSelector?: LineSelector): LineSegment[] {
        if (!lineSelector) {
            return [{ text: content, offset: 0 }];
        }

        const segments: LineSegment[] = [];
        let offset = firstLineStart(content);

        while (offset < content.length) {
            const lineEnd = findLineEnd(content, offset);
            const line = content.slice(offset, lineEnd);

            if (lineSelector(line)) {
                // The line is a slice of the whole content and keeps it alive,
                // so it is copied before it is stored.
                // The parser removes a byte order mark from the start of a text. This line is
                // not the start of the content, so it gets a line feed before the mark.
                segments.push(line.startsWith(BOM)
                    ? { text: copyString(`${LF}${line}`), offset: offset - LF.length }
                    : { text: copyString(line), offset });
            }

            offset = skipLineBreak(content, lineEnd);
        }

        return segments;
    }

    /**
     * Parses a segment of the filter content and appends network rules and
     * errors to the scan result.
     *
     * Location info is always present in {@link RulesScanner.PARSER_OPTIONS},
     * so node offsets are used without additional checks.
     *
     * @param result Scan result to append to.
     * @param filterId Id of the filter the segment belongs to.
     * @param segment Segment of the filter content.
     * @param filterFn If this function is specified, it will be applied to each
     * parsed rule.
     * @param maxScannedRules Maximum number of rules to scan, `undefined` if
     * there is no limit.
     * @param skipErrorLineSelector If this function is specified, parse errors
     * of lines matching it are not reported.
     *
     * @returns Whether the limit of scanned rules has been reached.
     */
    private static parseSegment(
        result: ScannedRulesWithErrors,
        filterId: number,
        segment: LineSegment,
        filterFn?: (r: Rule) => boolean,
        maxScannedRules?: number,
        skipErrorLineSelector?: LineSelector,
    ): boolean {
        const ast = RulesScanner.pipeline.parse(segment.text, RulesScanner.PARSER_OPTIONS);

        for (const node of ast.children) {
            // Skip empty lines and comments — they are not convertible rules.
            if (node.category === RuleCategory.Empty || node.category === RuleCategory.Comment) {
                continue;
            }

            const index = segment.offset + node.start!;
            const raw = segment.text.slice(node.start!, node.end!);
            const isErrorSkipped = skipErrorLineSelector !== undefined && skipErrorLineSelector(raw);

            if (node.category === RuleCategory.Invalid) {
                if (isErrorSkipped) {
                    continue;
                }

                const { name, message } = node.error;
                const msg = `[${name}] ${message}: filter id - ${filterId}, `
                    + `line index - ${index}, line - ${raw}`;

                result.errors.push(new RuleScanError(msg, filterId, index));
                continue;
            }

            try {
                const rules = Rule.parseFromNode(filterId, index, node, raw);
                const filteredRules = filterFn
                    ? rules.filter(filterFn)
                    : rules;

                result.rules.push(...filteredRules);

                if (maxScannedRules !== undefined && result.rules.length >= maxScannedRules) {
                    const lastRuleIndex = rules[rules.length - 1].index;
                    result.errors.push(RulesScanner.createLimitReachedError(lastRuleIndex));

                    return true;
                }
            } catch (error) {
                if (!isErrorSkipped) {
                    result.errors.push(RulesScanner.createRuleParseError(error, filterId, index, raw));
                }
            }
        }

        return false;
    }

    /**
     * Creates an error for a network rule which cannot be parsed.
     *
     * @param error Error thrown during rule creation.
     * @param filterId Id of the filter the rule belongs to.
     * @param index Index of the rule in the filter list.
     * @param raw Raw text of the rule.
     *
     * @returns Error to report.
     */
    private static createRuleParseError(
        error: unknown,
        filterId: number,
        index: number,
        raw: string,
    ): RuleScanError {
        const message = error instanceof Error
            ? error.message
            : 'Unknown error during creating network rule from raw string: '
                + `filter id - ${filterId}, line index - ${index}, line - ${raw}`;

        return new RuleScanError(message, filterId, index, error);
    }

    /**
     * Creates a limitation error for a filter whose scan limit has been reached.
     *
     * The error is reported to make the skipped rules visible, for example in
     * the UI.
     *
     * @param lastRuleIndex Index of the last scanned rule.
     *
     * @returns Limitation error to report.
     */
    private static createLimitReachedError(lastRuleIndex: number): MaxScannedRulesError {
        const msg = 'Maximum number of scanned network rules reached at line index '
            + `${lastRuleIndex}.`;

        return new MaxScannedRulesError(msg, lastRuleIndex);
    }

    /**
     * Checks whether the given rule is a bad filter rule.
     *
     * @param rule {@link Rule} to check.
     *
     * @returns `true` if the rule is a bad filter rule, `false` otherwise.
     */
    private static isBadFilterRule(rule: Rule): boolean {
        return rule.isModifierEnabled(OPTION_NAMES.BADFILTER);
    }
}
