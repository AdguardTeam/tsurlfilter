import { CommentRuleType, RuleCategory, RuleParserPipeline } from '../../../src';
import {
    hasProduct,
    isUnknown,
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_UBO,
    type SyntaxFlags,
} from '../../../src/vocabulary/syntax-flags';
import { ReleasedSyntax } from '../adapters/agtree-released';

import { type OfflineDocument } from './corpus';

/**
 * Document parts that the comparison reads.
 */
export type ScopeDocument = Pick<OfflineDocument, 'lines' | 'file' | 'revision' | 'fixture'>;

/**
 * One line compared with CoreLibs.
 */
export interface CoreLibsScopeEntry {
    /**
     * Document of the line.
     */
    readonly document: ScopeDocument;

    /**
     * Rule text that both sides get, see `CoreLibsScope.rule`.
     */
    readonly text: string;

    /**
     * One-based line number in the document.
     */
    readonly line: number;
}

/**
 * Compared lines of a corpus and the totals of the lines that were left out.
 */
export interface CoreLibsScopeSelection {
    /**
     * Compared lines in document order.
     */
    readonly entries: readonly CoreLibsScopeEntry[];

    /**
     * Number of compared rules and preprocessor directives, without blank lines and other comments.
     */
    readonly rules: number;

    /**
     * Number of lines outside the comparison scope, by syntax name.
     */
    readonly excludedLines: Readonly<Record<string, number>>;
}

/**
 * Comparison scope of the CoreLibs command: AdGuard syntax and syntax that all products share.
 *
 * The command checks AdGuard behavior, so a rule that AGTree reads as uBlock Origin or Adblock Plus syntax only is
 * outside its scope. A line that AGTree cannot parse, or whose syntax it does not know, stays in the scope.
 */
export class CoreLibsScope {
    /**
     * Reused parser pipeline.
     */
    private static readonly parser = new RuleParserPipeline();

    /**
     * Gets the rule text of a source line.
     *
     * Whitespace around a rule is not part of it. This is the only place that removes it, before the adapter and
     * AGTree get the text, so neither side can see a different rule because of padding.
     *
     * @param line Source line.
     *
     * @returns Line without surrounding whitespace.
     */
    public static rule(line: string): string {
        return line.trim();
    }

    /**
     * Splits the corpus into compared lines and totals of the other lines.
     *
     * @param documents Selected documents.
     *
     * @returns Compared lines and excluded line counts.
     */
    public static select(documents: readonly ScopeDocument[]): CoreLibsScopeSelection {
        const entries: CoreLibsScopeEntry[] = [];
        const excludedLines: Record<string, number> = {};
        let rules = 0;
        for (const document of documents) {
            for (let index = 0; index < document.lines.length; index += 1) {
                const text = CoreLibsScope.rule(document.lines[index]);
                const { excludedSyntax, isRule } = CoreLibsScope.classify(text);
                if (excludedSyntax !== null) {
                    excludedLines[excludedSyntax] = (excludedLines[excludedSyntax] ?? 0) + 1;
                } else {
                    entries.push({ document, text, line: index + 1 });
                    rules += isRule ? 1 : 0;
                }
            }
        }
        return { entries, rules, excludedLines };
    }

    /**
     * Checks whether a line belongs to the comparison scope.
     *
     * @param text Line text.
     *
     * @returns Whether the line is compared.
     */
    public static includes(text: string): boolean {
        return CoreLibsScope.classify(text).excludedSyntax === null;
    }

    /**
     * Reads the syntax and the kind of one line.
     *
     * @param text Line text.
     *
     * @returns Name of the excluded syntax, or null for a compared line, and whether the line is a rule.
     */
    private static classify(text: string): { excludedSyntax: string | null; isRule: boolean } {
        try {
            const node = CoreLibsScope.parser.parse(text);
            return {
                excludedSyntax: CoreLibsScope.excludedSyntax(node.syntax),
                isRule: node.category === RuleCategory.Comment
                    ? node.type === CommentRuleType.PreProcessorCommentRule
                    : node.category !== RuleCategory.Empty,
            };
        } catch {
            return { excludedSyntax: null, isRule: true };
        }
    }

    /**
     * Names a syntax outside the scope.
     *
     * @param syntax Syntax flags of a rule.
     *
     * @returns Syntax name, or null for AdGuard, common and unknown syntax.
     */
    private static excludedSyntax(syntax: SyntaxFlags): string | null {
        if (isUnknown(syntax) || hasProduct(syntax, SYNTAX_ADG)) {
            return null;
        }
        return [
            ...(hasProduct(syntax, SYNTAX_UBO) ? [ReleasedSyntax.Ubo] : []),
            ...(hasProduct(syntax, SYNTAX_ABP) ? [ReleasedSyntax.Abp] : []),
        ].join('+');
    }
}
