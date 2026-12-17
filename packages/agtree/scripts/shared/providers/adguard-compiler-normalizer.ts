import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { TextDecoder, TextEncoder } from 'node:util';

import { type LineRecord } from '../lines';

const HINT_MASK = '!+';
const MASK_COMMENT = '!';
const NOT_VALIDATE_HINT = 'NOT_VALIDATE';
const NOT_CONVERT_HINT = 'NOT_CONVERT';
const CORE_LIBS_PCRE2_QUANTIFIER_LIMIT = 65535;
const LENGTH_ATTRIBUTE_NAMES = ['min-length', 'max-length'];
const VALID_PSEUDO_CLASS_COMBINATOR_ARG_REGEXP = /(.+)?:(not|is)\((.+)?(~|>|\+)(.+)?\)(.+)?/;
const VALID_PSEUDO_CLASS_PARENTHESIS_ARG_REGEXP = /(.+)?:(not|is)\((.+)?\[.+=("|')(.+)?(\(|\))(.+)?("|')\]\)/;

/**
 * Minimal AGTree node shape read by the pinned compiler normalization stage.
 */
interface CompilerRuleNode {
    /**
     * Rule node type.
     */
    type?: string;

    /**
     * Rule node category.
     */
    category?: string;

    /**
     * Parsed rule syntax.
     */
    syntax?: string;

    /**
     * Parse error for an invalid rule.
     */
    error?: {
        /**
         * Error message.
         */
        message?: string;
    };

    /**
     * Domain list attached to a cosmetic rule.
     */
    domains?: {
        /**
         * Domain nodes.
         */
        children?: Array<{
            /**
             * Domain text.
             */
            value?: string;
        }>;
    };

    /**
     * Cosmetic rule body.
     */
    body?: {
        /**
         * CSS selector list.
         */
        selectorList?: {
            /**
             * Raw selector list text.
             */
            value?: string;

            /**
             * Parsed complex selectors.
             */
            children?: Array<{
                /**
                 * Simple selectors in a complex selector.
                 */
                children?: Array<{
                    /**
                     * Attribute selector type.
                     */
                    type?: string;

                    /**
                     * Attribute name.
                     */
                    name?: {
                        /**
                         * Attribute name text.
                         */
                        value?: string;
                    };

                    /**
                     * Attribute value.
                     */
                    value?: {
                        /**
                         * Attribute value text.
                         */
                        value?: string;
                    };
                }>;
            }>;
        };

        /**
         * CSS declaration list.
         */
        declarationList?: {
            /**
             * Raw declaration list text.
             */
            value?: string;
        };

        /**
         * CSS media query list.
         */
        mediaQueryList?: {
            /**
             * Raw media query list text.
             */
            value?: string;
        };
    };
}

/**
 * Exact AGTree module bundled for the pinned compiler.
 */
interface CompilerAgtree {
    /**
     * Legacy rule parser.
     */
    RuleParser: {
        /**
         * Parses one raw rule.
         *
         * @param rule Rule text.
         * @param options Optional parser overrides.
         *
         * @returns Parsed rule node.
         */
        parse(rule: string, options?: Record<string, unknown>): CompilerRuleNode;
    };

    /**
     * Rule generator.
     */
    RuleGenerator: {
        /**
         * Serializes a rule node.
         *
         * @param node Rule node.
         *
         * @returns Generated rule text.
         */
        generate(node: unknown): string;
    };

    /**
     * Rule converter.
     */
    RuleConverter: {
        /**
         * Converts a rule node to AdGuard syntax.
         *
         * @param node Rule node.
         *
         * @returns Converted nodes and conversion flag.
         */
        convertToAdg(node: unknown): {
            /**
             * Converted rule nodes.
             */
            result: unknown[];

            /**
             * Whether the node changed.
             */
            isConverted?: boolean;
        };
    };

    /**
     * Comment classifier.
     */
    CommentParser: {
        /**
         * Checks whether a raw line is a comment.
         *
         * @param rule Raw line.
         *
         * @returns True for comments.
         */
        isCommentRule(rule: string): boolean;
    };

    /**
     * Rule category enum.
     */
    RuleCategory: {
        Invalid: string;
        Empty: string;
        Comment: string;
        Cosmetic: string;
    };

    /**
     * Cosmetic rule type enum.
     */
    CosmeticRuleType: {
        ElementHidingRule: string;
        CssInjectionRule: string;
        HtmlFilteringRule: string;
    };

    /**
     * Adblock syntax enum.
     */
    AdblockSyntax: {
        Adg: string;
    };

    /**
     * Adblock syntax error class.
     */
    AdblockSyntaxError: new (...args: never[]) => Error;

    /**
     * RegExp utility helpers.
     */
    RegExpUtils: {
        /**
         * Checks whether a value is a regexp literal pattern.
         *
         * @param pattern Rule pattern.
         *
         * @returns True for `/.../` patterns.
         */
        isRegexPattern(pattern: string): boolean;
    };

    /**
     * Domain validation helpers.
     */
    DomainUtils: {
        /**
         * Checks whether a domain or hostname is valid.
         *
         * @param domain Domain text.
         *
         * @returns True for a valid domain.
         */
        isValidDomainOrHostname(domain: string): boolean;
    };

    /**
     * Default parser options.
     */
    defaultParserOptions: Record<string, unknown>;
}

/**
 * Parser module used to build tolerant validation options.
 */
interface CompilerAgtreeParser {
    /**
     * Default parser options.
     */
    defaultParserOptions: Record<string, unknown>;
}

/**
 * TSUrlFilter configuration.
 */
interface CompilerTsurfilterConfiguration {
    /**
     * Compatibility mode.
     */
    compatibility: string;
}

/**
 * ECSS tree parse options.
 */
interface CompilerEcssParseOptions {
    /**
     * CSS grammar context.
     */
    context: string;

    /**
     * Called on parse failure.
     */
    onParseError(error: unknown): void;
}

/**
 * Exact TSUrlFilter module bundled for the pinned compiler.
 */
interface CompilerTsurfilter {
    /**
     * Rule factory.
     */
    RuleFactory: {
        /**
         * Creates a runtime rule.
         *
         * @param ruleText Rule text.
         *
         * @returns Runtime rule instance.
         */
        createRule(ruleText: string): unknown;
    };

    /**
     * Cosmetic runtime rule class.
     */
    CosmeticRule: new (ruleText: string, filterId: number) => {
        /**
         * Returns the runtime rule type.
         *
         * @returns Rule type.
         */
        getType(): string;

        /**
         * Returns the selector content.
         *
         * @returns Selector content.
         */
        getContent(): string;
    };

    /**
     * Network runtime rule class.
     */
    NetworkRule: new (ruleText: string, filterId: number) => {
        /**
         * Returns the rule pattern.
         *
         * @returns Rule pattern.
         */
        getPattern(): string;
    };

    /**
     * Sets global TSUrlFilter configuration.
     *
     * @param configuration Compatibility configuration.
     */
    setConfiguration(configuration: CompilerTsurfilterConfiguration): void;

    /**
     * Compatibility type enum.
     */
    CompatibilityTypes: {
        Corelibs: string;
    };
}

/**
 * ECSS tree parser module.
 */
interface CompilerEcssTree {
    /**
     * Parses CSS in a requested context.
     *
     * @param input CSS text.
     * @param options Parse context and error callback.
     *
     * @returns Parsed CSS tree.
     */
    parse(input: string, options: CompilerEcssParseOptions): unknown;
}

/**
 * Extended CSS validator module.
 */
interface CompilerExtendedCss {
    /**
     * ExtendedCss validator.
     */
    ExtendedCss: {
        /**
         * Validates a CSS selector.
         *
         * @param selector CSS selector.
         *
         * @returns Validation outcome.
         */
        validate(selector: string): {
            /**
             * Whether the selector is valid.
             */
            ok: boolean;

            /**
             * Validation error text.
             */
            error: string | null;
        };
    };
}

/**
 * JSDOM module.
 */
interface CompilerJsdom {
    /**
     * Creates a DOM window.
     */
    JSDOM: new (html: string) => {
        /**
         * Created DOM window.
         */
        window: Record<string, unknown> & {
            /**
             * Window document.
             */
            document: unknown;

            /**
             * Window navigator.
             */
            navigator?: unknown;

            /**
             * Window Element class.
             */
            Element?: unknown;
        };
    };
}

/**
 * Loaded pinned compiler dependencies.
 */
interface CompilerDependencies {
    /**
     * Exact AGTree bundled for the compiler.
     */
    agtree: CompilerAgtree;

    /**
     * Exact parser module bundled for the compiler.
     */
    agtreeParser: CompilerAgtreeParser;

    /**
     * Exact TSUrlFilter bundled for the compiler.
     */
    tsurlfilter: CompilerTsurfilter;

    /**
     * Exact ECSS tree parser bundled for the compiler.
     */
    ecssTree: CompilerEcssTree;

    /**
     * Exact Extended CSS validator bundled for the compiler.
     */
    extendedCss: CompilerExtendedCss;

    /**
     * Directory holding trust-level exclusion files.
     */
    trustLevelDirectory: string;
}

/**
 * One normalized include line with its original source record.
 */
interface NormalizedItem {
    /**
     * Current rule text.
     */
    text: string;

    /**
     * Source line record.
     */
    record: LineRecord;
}

/**
 * Validation result for one converted rule.
 */
interface RuleValidationResult {
    /**
     * Whether the rule is valid.
     */
    valid: boolean;

    /**
     * Validation error, if invalid.
     */
    error: string | null;
}

/**
 * Options for compile-stage normalization of an included fragment.
 */
export interface AdGuardIncludeNormalizationOptions {
    /**
     * Repository-relative directory containing the filter intermediate.
     */
    filterDirectory: string;

    /**
     * Locked include and exclusion sources keyed by repository-relative path.
     */
    sources: Readonly<Record<string, string>>;

    /**
     * Filter trust level from metadata. Defaults to low.
     */
    trustLevel?: string;

    /**
     * Filter name used in validation errors.
     */
    filterName?: string;
}

/**
 * Applies the pinned FiltersCompiler compile stage to included fragments.
 */
export class AdGuardCompilerNormalizer {
    /**
     * Cached compiler dependencies.
     */
    private static dependenciesCache: CompilerDependencies | null = null;

    /**
     * Loads exact dependencies of the pinned compiler package once.
     *
     * @throws If the pinned compiler package or one of its dependencies is unavailable.
     */
    public static async initialize(): Promise<void> {
        if (AdGuardCompilerNormalizer.dependenciesCache) {
            return;
        }
        const compilerRequire = createRequire(import.meta.url);
        const compilerEntry = compilerRequire.resolve('@adguard/filters-compiler');
        const dependencyRequire = createRequire(compilerEntry);
        const compilerDistDirectory = path.dirname(compilerEntry);
        const adguardPackagesDirectory = path.resolve(compilerDistDirectory, '../..');
        const agtreeEntry = path.join(adguardPackagesDirectory, 'agtree', 'dist', 'index.js');
        const agtreeParserEntry = path.join(adguardPackagesDirectory, 'agtree', 'dist', 'parser', 'index.js');
        const tsurlfilterEntry = path.join(adguardPackagesDirectory, 'tsurlfilter', 'dist', 'es', 'index.js');
        const agtree = await import(pathToFileURL(agtreeEntry).href) as unknown as CompilerAgtree;
        const agtreeParser = await import(pathToFileURL(agtreeParserEntry).href) as unknown as CompilerAgtreeParser;
        const tsurlfilter = await import(pathToFileURL(tsurlfilterEntry).href) as unknown as CompilerTsurfilter;
        const ecssTree = dependencyRequire('@adguard/ecss-tree') as CompilerEcssTree;
        AdGuardCompilerNormalizer.ensureDom(dependencyRequire);
        const extendedCss = dependencyRequire('@adguard/extended-css') as CompilerExtendedCss;
        const trustLevelCandidates = [
            path.resolve(compilerDistDirectory, './trust-levels'),
            path.resolve(compilerDistDirectory, './utils/trust-levels'),
        ];
        const trustLevelDirectory = trustLevelCandidates.find((candidate) => existsSync(candidate))
            ?? trustLevelCandidates[0];
        tsurlfilter.setConfiguration({ compatibility: tsurlfilter.CompatibilityTypes.Corelibs });
        AdGuardCompilerNormalizer.dependenciesCache = {
            agtree,
            agtreeParser,
            tsurlfilter,
            ecssTree,
            extendedCss,
            trustLevelDirectory,
        };
    }

    /**
     * Normalizes one deferred include fragment before platform cleanup.
     *
     * @param records Active source records of the included fragment.
     * @param options Filter directory, locked sources, and trust level.
     *
     * @returns Normalized records with source provenance preserved.
     */
    public static normalize(
        records: LineRecord[],
        options: AdGuardIncludeNormalizationOptions,
    ): LineRecord[] {
        if (records.length === 0) {
            return [];
        }
        const dependencies = AdGuardCompilerNormalizer.dependencies();
        const items = records.map((record) => ({
            text: record.text,
            record,
        }));
        const converted = AdGuardCompilerNormalizer.convertRulesToAdgSyntax(items, dependencies);
        const trustExclusionsPath = path.join(
            dependencies.trustLevelDirectory,
            `exclusions-${options.trustLevel || 'low'}.txt`,
        );
        const trustExclusions = AdGuardCompilerNormalizer.readOptionalText(trustExclusionsPath);
        const afterTrust = AdGuardCompilerNormalizer.exclude(
            converted,
            trustExclusions,
            dependencies,
        );
        const excludePath = path.posix.join(options.filterDirectory, 'exclude.txt');
        const filterExclusions = options.sources[excludePath] ?? null;
        const afterFilterExclusions = AdGuardCompilerNormalizer.exclude(
            afterTrust,
            filterExclusions,
            dependencies,
        );
        const validated = AdGuardCompilerNormalizer.validateAndFilterRules(
            afterFilterExclusions,
            dependencies,
        );
        return validated.map((item) => ({
            ...item.record,
            text: item.text,
        }));
    }

    /**
     * Returns loaded compiler dependencies.
     *
     * @returns Compiler dependencies.
     *
     * @throws If compiler dependencies were not initialized.
     */
    private static dependencies(): CompilerDependencies {
        if (!AdGuardCompilerNormalizer.dependenciesCache) {
            throw new Error('AdGuard compiler normalizer is not initialized');
        }
        return AdGuardCompilerNormalizer.dependenciesCache;
    }

    /**
     * Ensures the DOM globals required by ExtendedCss are present.
     *
     * @param dependencyRequire Compiler-scoped require function.
     */
    private static ensureDom(dependencyRequire: NodeRequire): void {
        const globalScope = globalThis as unknown as Record<string, unknown>;
        if (!globalScope.TextEncoder) {
            globalScope.TextEncoder = TextEncoder;
        }
        if (!globalScope.TextDecoder) {
            globalScope.TextDecoder = TextDecoder;
        }
        if (globalScope.window) {
            return;
        }
        const { JSDOM } = dependencyRequire('jsdom') as CompilerJsdom;
        const dom = new JSDOM('<!DOCTYPE html><p>Empty</p>');
        globalScope.window = dom.window;
        globalScope.document = dom.window.document;
        const navigatorKey = 'navigator';
        if (!globalScope[navigatorKey]) {
            globalScope[navigatorKey] = dom.window[navigatorKey];
        }
        globalScope.Element = dom.window.Element;
    }

    /**
     * Reads a text file when it exists.
     *
     * @param filePath File path.
     *
     * @returns File text or null.
     */
    private static readOptionalText(filePath: string): string | null {
        if (!existsSync(filePath)) {
            return null;
        }
        return readFileSync(filePath, { encoding: 'utf8' });
    }

    /**
     * Checks whether a line is a hint line.
     *
     * @param line Line text.
     *
     * @returns True for hints.
     */
    private static isHint(line: string | null | undefined): boolean {
        return Boolean(line?.startsWith(HINT_MASK));
    }

    /**
     * Checks whether a hint line contains a named hint.
     *
     * @param hintLine Hint line, if any.
     * @param hintName Hint name.
     *
     * @returns True when the hint is present.
     */
    private static hasHint(hintLine: string | null | undefined, hintName: string): boolean {
        if (!hintLine || !hintLine.startsWith(HINT_MASK)) {
            return false;
        }
        return hintLine
            .substring(HINT_MASK.length)
            .trim()
            .split(/\s+/)
            .includes(hintName);
    }

    /**
     * Converts included rules to AdGuard syntax like the compiler compile stage.
     *
     * @param items Included fragment items.
     * @param dependencies Compiler dependencies.
     *
     * @returns Converted items; invalid rules are dropped.
     */
    private static convertRulesToAdgSyntax(
        items: NormalizedItem[],
        dependencies: CompilerDependencies,
    ): NormalizedItem[] {
        const result: NormalizedItem[] = [];
        const { agtree } = dependencies;
        for (let index = 0; index < items.length; index += 1) {
            const item = items[index];
            const rule = item.text;
            const hintLine = index > 0 ? items[index - 1].text : undefined;
            if (rule
                && !agtree.CommentParser.isCommentRule(rule)
                && AdGuardCompilerNormalizer.hasHint(hintLine, NOT_CONVERT_HINT)) {
                result.push(item);
                continue;
            }
            try {
                const ruleNode = agtree.RuleParser.parse(rule);
                if (ruleNode.type === agtree.CosmeticRuleType.HtmlFilteringRule
                    && ruleNode.syntax === agtree.AdblockSyntax.Adg
                    && AdGuardCompilerNormalizer.shouldKeepHtmlRuleWithOversizedLengths(
                        rule,
                        dependencies,
                    )) {
                    result.push(item);
                    continue;
                }
                const conversionResult = agtree.RuleConverter.convertToAdg(ruleNode);
                const convertedRules = conversionResult.result.map((convertedRule) => (
                    agtree.RuleGenerator.generate(convertedRule)
                ));
                result.push(...convertedRules.map((text) => ({
                    text,
                    record: item.record,
                })));
            } catch {
                // Invalid rules are excluded from the compiler output.
            }
        }
        return result;
    }

    /**
     * Checks the compiler's oversized HTML filtering length exception.
     *
     * @param ruleText Raw rule text.
     * @param dependencies Compiler dependencies.
     *
     * @returns True when the rule is kept as-is.
     */
    private static shouldKeepHtmlRuleWithOversizedLengths(
        ruleText: string,
        dependencies: CompilerDependencies,
    ): boolean {
        const { agtree, agtreeParser } = dependencies;
        let ruleNode: CompilerRuleNode;
        try {
            ruleNode = agtree.RuleParser.parse(ruleText, {
                ...agtreeParser.defaultParserOptions,
                isLocIncluded: false,
                parseHtmlFilteringRuleBodies: true,
            });
        } catch {
            return false;
        }
        if (ruleNode.type !== agtree.CosmeticRuleType.HtmlFilteringRule
            || ruleNode.syntax !== agtree.AdblockSyntax.Adg) {
            return false;
        }
        return (ruleNode.body?.selectorList?.children ?? []).some((complexSelector) => (
            (complexSelector.children ?? []).some((selector) => (
                selector.type === 'AttributeSelector'
                && LENGTH_ATTRIBUTE_NAMES.includes(selector.name?.value ?? '')
                && selector.value !== undefined
                && Number(selector.value.value) > CORE_LIBS_PCRE2_QUANTIFIER_LIMIT
            ))
        ));
    }

    /**
     * Returns canonical AdGuard rule texts for a single rule.
     *
     * @param rule Rule text.
     * @param dependencies Compiler dependencies.
     *
     * @returns Canonical rule texts, or an empty array on failure.
     */
    private static getCanonicalRuleTexts(
        rule: string,
        dependencies: CompilerDependencies,
    ): string[] {
        const { agtree } = dependencies;
        try {
            const ruleNode = agtree.RuleParser.parse(rule);
            return agtree.RuleConverter.convertToAdg(ruleNode).result.map((convertedRule) => (
                agtree.RuleGenerator.generate(convertedRule)
            ));
        } catch {
            return [];
        }
    }

    /**
     * Checks whether a line is excluded by one exclusion pattern.
     *
     * @param line Rule line.
     * @param exclusion Exclusion pattern.
     * @param canonicalLines Canonical rule alternatives.
     *
     * @returns Matching exclusion, or null.
     */
    private static isExcluded(
        line: string,
        exclusion: string,
        canonicalLines: string[],
    ): string | null {
        const trimmed = exclusion.trim();
        if (!trimmed || trimmed.startsWith(MASK_COMMENT)) {
            return null;
        }
        const matches = [line, ...canonicalLines].some((candidate) => {
            const isExcludedByRegexp = trimmed.endsWith('/')
                && trimmed.startsWith('/')
                && new RegExp(trimmed.substring(1, trimmed.length - 1)).test(candidate);
            const scriptletException = (trimmed === '#%#' && candidate.includes('#%#//scriptlet'))
                || (trimmed === '#@%#' && candidate.includes('#@%#//scriptlet'));
            return (isExcludedByRegexp || candidate.includes(trimmed)) && !scriptletException;
        });
        return matches ? trimmed : null;
    }

    /**
     * Applies an exclusion file to included rules like the compiler.
     *
     * @param items Included items.
     * @param exclusionsContent Exclusion file content, if present.
     * @param dependencies Compiler dependencies.
     *
     * @returns Items remaining after exclusions.
     */
    private static exclude(
        items: NormalizedItem[],
        exclusionsContent: string | null,
        dependencies: CompilerDependencies,
    ): NormalizedItem[] {
        if (!exclusionsContent) {
            return items;
        }
        const exclusions = exclusionsContent.split(/\r?\n/);
        const result: NormalizedItem[] = [];
        items.forEach((item, position) => {
            const hintLine = position > 0 ? items[position - 1].text : null;
            const canonicalLines = AdGuardCompilerNormalizer.hasHint(hintLine, NOT_CONVERT_HINT)
                ? AdGuardCompilerNormalizer.getCanonicalRuleTexts(item.text, dependencies)
                : [];
            let exclusion: string | null = null;
            for (const pattern of exclusions) {
                exclusion = AdGuardCompilerNormalizer.isExcluded(item.text, pattern, canonicalLines);
                if (exclusion !== null) {
                    break;
                }
            }
            if (exclusion !== null) {
                if (AdGuardCompilerNormalizer.isHint(hintLine)) {
                    result.push({
                        text: `${MASK_COMMENT} [excluded by ${exclusion}] ${item.text}`,
                        record: item.record,
                    });
                }
            } else {
                result.push(item);
            }
        });
        return result;
    }

    /**
     * Validates included rules with the compiler validation stage.
     *
     * @param items Included items.
     * @param dependencies Compiler dependencies.
     *
     * @returns Valid items with attached hints preserved.
     */
    private static validateAndFilterRules(
        items: NormalizedItem[],
        dependencies: CompilerDependencies,
    ): NormalizedItem[] {
        const result: NormalizedItem[] = [];
        let pendingHints: NormalizedItem[] = [];
        items.forEach((item, index) => {
            if (AdGuardCompilerNormalizer.isHint(item.text)) {
                pendingHints.push(item);
                return;
            }
            if (AdGuardCompilerNormalizer.shouldKeepRule(
                item.text,
                index,
                items,
                dependencies,
            )) {
                result.push(...pendingHints, item);
            }
            pendingHints = [];
        });
        result.push(...pendingHints);
        return result;
    }

    /**
     * Checks whether one rule survives compiler validation.
     *
     * @param ruleText Rule text.
     * @param index Index in the fragment.
     * @param items All fragment items.
     * @param dependencies Compiler dependencies.
     *
     * @returns True when the rule is kept.
     */
    private static shouldKeepRule(
        ruleText: string,
        index: number,
        items: NormalizedItem[],
        dependencies: CompilerDependencies,
    ): boolean {
        const { agtree, agtreeParser } = dependencies;
        if (agtree.CommentParser.isCommentRule(ruleText)) {
            return true;
        }
        const previousRule = index > 0 ? items[index - 1].text : null;
        if (AdGuardCompilerNormalizer.hasHint(previousRule, NOT_VALIDATE_HINT)) {
            return true;
        }
        if (AdGuardCompilerNormalizer.hasHint(previousRule, NOT_CONVERT_HINT)) {
            return true;
        }
        let convertedRuleNodes: CompilerRuleNode[];
        try {
            const ruleNode = agtree.RuleParser.parse(ruleText, {
                ...agtreeParser.defaultParserOptions,
                tolerant: true,
                isLocIncluded: false,
                includeRaws: false,
                parseAbpSpecificRules: false,
                parseUboSpecificRules: false,
            });
            const conversionResult = agtree.RuleConverter.convertToAdg(ruleNode);
            convertedRuleNodes = conversionResult.result as CompilerRuleNode[];
            for (const convertedRuleNode of convertedRuleNodes) {
                if (convertedRuleNode.category !== agtree.RuleCategory.Cosmetic) {
                    continue;
                }
                if (convertedRuleNode.type === agtree.CosmeticRuleType.ElementHidingRule) {
                    AdGuardCompilerNormalizer.validateCssContext(
                        convertedRuleNode.body?.selectorList?.value ?? '',
                        'selectorList',
                        dependencies,
                    );
                } else if (convertedRuleNode.type === agtree.CosmeticRuleType.CssInjectionRule) {
                    AdGuardCompilerNormalizer.validateCssContext(
                        convertedRuleNode.body?.selectorList?.value ?? '',
                        'selectorList',
                        dependencies,
                    );
                    if (convertedRuleNode.body?.declarationList) {
                        AdGuardCompilerNormalizer.validateCssContext(
                            convertedRuleNode.body.declarationList.value ?? '',
                            'declarationList',
                            dependencies,
                        );
                        if (convertedRuleNode.body.mediaQueryList?.value) {
                            AdGuardCompilerNormalizer.validateCssContext(
                                convertedRuleNode.body.mediaQueryList.value,
                                'mediaQueryList',
                                dependencies,
                            );
                        }
                    }
                }
            }
        } catch {
            return false;
        }
        if (!convertedRuleNodes || convertedRuleNodes.length === 0) {
            return false;
        }
        for (const convertedRuleNode of convertedRuleNodes) {
            const convertedRuleText = agtree.RuleGenerator.generate(convertedRuleNode);
            let validationResult = AdGuardCompilerNormalizer.validateRule(
                convertedRuleNode,
                convertedRuleText,
                dependencies,
            );
            if (!validationResult.valid
                && validationResult.error?.includes('$header rules are not compatible with some other modifiers')) {
                validationResult = { valid: true, error: null };
            }
            if (!validationResult.valid) {
                return false;
            }
            const rule = dependencies.tsurlfilter.RuleFactory.createRule(convertedRuleText);
            if (rule instanceof dependencies.tsurlfilter.CosmeticRule
                && rule.getType() === agtree.CosmeticRuleType.ElementHidingRule) {
                const selectorValidation = AdGuardCompilerNormalizer.validateCssSelector(
                    rule.getContent(),
                    dependencies,
                );
                if (!selectorValidation.ok) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * Validates CSS content with the compiler's ECSS tree parser.
     *
     * @param input CSS text.
     * @param context CSS grammar context.
     * @param dependencies Compiler dependencies.
     */
    private static validateCssContext(
        input: string,
        context: string,
        dependencies: CompilerDependencies,
    ): void {
        dependencies.ecssTree.parse(input, {
            context,
            onParseError(error) {
                throw error;
            },
        });
    }

    /**
     * Validates one converted rule node like the compiler validator.
     *
     * @param ruleNode Converted rule node.
     * @param ruleText Generated rule text.
     * @param dependencies Compiler dependencies.
     *
     * @returns Validation result.
     */
    private static validateRule(
        ruleNode: CompilerRuleNode,
        ruleText: string,
        dependencies: CompilerDependencies,
    ): RuleValidationResult {
        const { agtree, tsurlfilter } = dependencies;
        if (ruleNode.category === agtree.RuleCategory.Invalid) {
            return { valid: false, error: ruleNode.error?.message ?? null };
        }
        if (ruleNode.category === agtree.RuleCategory.Empty
            || ruleNode.category === agtree.RuleCategory.Comment) {
            return { valid: true, error: null };
        }
        const text = ruleText;
        try {
            if (ruleNode.category === agtree.RuleCategory.Cosmetic) {
                try {
                    const cosmeticRule = new tsurlfilter.CosmeticRule(text, 0);
                    if (!cosmeticRule) {
                        throw new Error(`Invalid cosmetic rule: ${text}`);
                    }
                } catch (error) {
                    if (ruleNode.type !== agtree.CosmeticRuleType.HtmlFilteringRule
                        || !(error instanceof agtree.AdblockSyntaxError)) {
                        throw error;
                    }
                    const invalidDomain = (ruleNode.domains?.children ?? []).find(({ value }) => (
                        !agtree.RegExpUtils.isRegexPattern(value ?? '')
                        && !agtree.DomainUtils.isValidDomainOrHostname(value ?? '')
                    ));
                    if (invalidDomain) {
                        throw new Error(`'${invalidDomain.value}' is not a valid domain name or regexp pattern`);
                    }
                }
                return { valid: true, error: null };
            }
            const rule = new tsurlfilter.NetworkRule(text, 0);
            AdGuardCompilerNormalizer.validateRegexp(rule.getPattern(), text, dependencies);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return { valid: false, error: `Error: "${message}" in the rule: "${text}"` };
        }
        return { valid: true, error: null };
    }

    /**
     * Validates a network rule regexp pattern like the compiler.
     *
     * @param pattern Rule pattern.
     * @param ruleText Full rule text.
     * @param dependencies Compiler dependencies.
     */
    private static validateRegexp(
        pattern: string,
        ruleText: string,
        dependencies: CompilerDependencies,
    ): void {
        if (!dependencies.agtree.RegExpUtils.isRegexPattern(pattern)) {
            return;
        }
        try {
            const regexp = new RegExp(pattern.slice(1, -1));
            if (!regexp) {
                throw new Error(`Rule has invalid regex pattern: "${ruleText}"`);
            }
        } catch {
            throw new SyntaxError(`Rule has invalid regex pattern: "${ruleText}"`);
        }
    }

    /**
     * Validates an element-hiding selector with ExtendedCss like the compiler.
     *
     * @param selectorText Selector text.
     * @param dependencies Compiler dependencies.
     *
     * @returns Selector validation result.
     */
    private static validateCssSelector(
        selectorText: string,
        dependencies: CompilerDependencies,
    ): { ok: boolean; error: string | null } {
        if (selectorText.includes('##script:contains')
            || selectorText.includes('##script:inject')) {
            return { ok: false, error: 'Selector as a script is not supported.' };
        }
        if (selectorText.match(/[^:\s]([:]{1,2}before(\s|,|$))|[^:\s]([:]{1,2}after(\s|,|$))/ig)) {
            return { ok: true, error: null };
        }
        if (selectorText.match(/\[[a-z\d-_]+[\^$*]?=['"]?[^'"]+['"]?\si]/g)) {
            return { ok: true, error: null };
        }
        const validation = dependencies.extendedCss.ExtendedCss.validate(selectorText);
        if (!validation.ok) {
            const isValidArgBugRelated = VALID_PSEUDO_CLASS_COMBINATOR_ARG_REGEXP.test(selectorText)
                || VALID_PSEUDO_CLASS_PARENTHESIS_ARG_REGEXP.test(selectorText);
            if (!isValidArgBugRelated) {
                return validation;
            }
            return { ok: true, error: null };
        }
        return validation;
    }
}

await AdGuardCompilerNormalizer.initialize();
