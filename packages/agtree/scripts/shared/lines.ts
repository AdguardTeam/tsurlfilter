/* eslint-disable @typescript-eslint/no-use-before-define -- Recursive descent functions are mutually recursive. */

/**
 * Branch of an AdGuard preprocessor condition.
 */
export enum ConditionBranch {
    If = 'if',
    Else = 'else',
}

/**
 * One active preprocessor scope.
 */
export interface LineCondition {
    /**
     * AdGuard preprocessor expression.
     */
    expr: string;

    /**
     * Branch selected by the directive.
     */
    branch: ConditionBranch;
}

/**
 * A source line and its preprocessing context.
 */
export interface LineRecord {
    /**
     * Repository-relative source file identifier.
     */
    file: string;

    /**
     * One-based source line number.
     */
    line: number;

    /**
     * Source text without a line terminator or leading BOM.
     */
    text: string;

    /**
     * Enclosing preprocessor conditions, ordered from outermost to innermost.
     */
    cond: LineCondition[];

    /**
     * Hint on the immediately preceding line, if present.
     */
    hint: string | null;

    /**
     * Active Safari content blocker affinity, if present.
     */
    affinity: string | null;
}

/**
 * A line emitted by the AdGuard platform resolver.
 */
export interface ResolvedLineRecord extends LineRecord {
    /**
     * Text emitted by the platform resolver.
     */
    out: string;

    /**
     * Hint applied to this rule, if present.
     */
    appliedHint: string | null;
}

/**
 * Shared line splitting and AdGuard condition helpers.
 */
export class LineSplitter {
    /**
     * Splits LF and CRLF text and removes a leading BOM.
     *
     * @param text Source text.
     *
     * @returns Source lines without line terminators.
     *
     * @throws If a lone CR remains after splitting.
     */
    public static split(text: string): string[] {
        const withoutBom = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
        const lines = withoutBom.split(/\r?\n/);
        if (lines.at(-1) === '') {
            lines.pop();
        }
        if (lines.some((line) => line.includes('\r'))) {
            throw new Error('Lone CR is not a supported tooling line break');
        }
        return lines;
    }

    /**
     * Creates source records with AdGuard preprocessing provenance.
     *
     * @param file Stable corpus file identifier.
     * @param text Source text.
     *
     * @returns One record for every source line.
     */
    public static withProvenance(file: string, text: string): LineRecord[] {
        const lines = LineSplitter.split(text);
        const stack: LineCondition[] = [];
        const records: LineRecord[] = [];
        let affinity: string | null = null;

        for (let index = 0; index < lines.length; index += 1) {
            const raw = lines[index];
            const trimmed = raw.trim();
            const previous = index > 0 ? lines[index - 1] : null;
            const record: LineRecord = {
                file,
                line: index + 1,
                text: raw,
                cond: stack.map((condition) => ({ ...condition })),
                hint: previous?.startsWith('!+ ') ? previous : null,
                affinity,
            };

            if (raw.startsWith('!#if')) {
                records.push(record);
                stack.push({ expr: raw.slice(4).trim(), branch: ConditionBranch.If });
                continue;
            }
            if (raw.startsWith('!#else')) {
                if (stack.length > 0) {
                    stack[stack.length - 1].branch = ConditionBranch.Else;
                }
                record.cond = stack.slice(0, -1).map((condition) => ({ ...condition }));
                records.push(record);
                continue;
            }
            if (raw.startsWith('!#endif')) {
                stack.pop();
                record.cond = stack.map((condition) => ({ ...condition }));
                records.push(record);
                continue;
            }
            if (trimmed.startsWith('!#safari_cb_affinity')) {
                const match = /^!#safari_cb_affinity(\((.*)\))?\s*$/.exec(trimmed);
                if (match?.[1]) {
                    const [, , value] = match;
                    records.push(record);
                    affinity = value;
                    continue;
                }
                if (match) {
                    record.affinity = null;
                    records.push(record);
                    affinity = null;
                    continue;
                }
            }
            records.push(record);
        }
        return records;
    }

    /**
     * Evaluates an AdGuard preprocessor expression like the pinned
     * `@adguard/filters-compiler` dependency (`filters-downloader` 3.1.0).
     *
     * @param expression Expression text.
     * @param defines Platform preprocessor definitions.
     *
     * @returns Expression value. Unknown identifiers are false.
     *
     * @throws If the expression contains invalid tokens or syntax.
     */
    public static evaluateCondition(
        expression: string,
        defines: Record<string, boolean | undefined>,
    ): boolean {
        const conditionStart = '!#if';
        const operatorNot = '!';
        const operatorAnd = '&&';
        const operatorOr = '||';
        const bracketOpen = '(';
        const bracketClose = ')';

        const checkBracketsBalance = (input: string): boolean => {
            let depth = 0;
            for (let index = 0; index < input.length; index += 1) {
                if (input[index] === bracketOpen) {
                    depth += 1;
                } else if (input[index] === bracketClose) {
                    depth -= 1;
                }
                if (depth < 0) {
                    return false;
                }
            }
            return depth === 0;
        };

        const resolveConditionConstant = (raw: string): boolean => {
            if (!raw) {
                throw new Error('Invalid directives: Empty condition');
            }
            const trimmed = raw.trim();
            if (trimmed === 'true') {
                return true;
            }
            if (defines[trimmed] === true) {
                return true;
            }
            return false;
        };

        const resolveExpression = (rawExpression: string): boolean => {
            if (!rawExpression) {
                throw new Error('Invalid directives: Empty condition');
            }
            const trimmed = rawExpression.trim();
            if (!checkBracketsBalance(trimmed)) {
                throw new Error(`Invalid directives: Incorrect brackets: ${trimmed}`);
            }
            const openBracketIndex = trimmed.lastIndexOf(bracketOpen);
            if (openBracketIndex !== -1) {
                const closeBracketIndex = trimmed.indexOf(bracketClose, openBracketIndex);
                const innerExpression = trimmed.substring(openBracketIndex + 1, closeBracketIndex);
                const innerResult = resolveExpression(innerExpression);
                const resolvedInner = trimmed.substring(0, openBracketIndex)
                    + innerResult
                    + trimmed.substring(closeBracketIndex + 1);
                return resolveExpression(resolvedInner);
            }
            const indexOfAndOperator = trimmed.indexOf(operatorAnd);
            const indexOfOrOperator = trimmed.indexOf(operatorOr);
            const indexOfNotOperator = trimmed.indexOf(operatorNot);
            if (indexOfOrOperator !== -1) {
                return resolveExpression(trimmed.substring(0, indexOfOrOperator - 1))
                    || resolveExpression(trimmed.substring(
                        indexOfOrOperator + operatorOr.length,
                        trimmed.length,
                    ));
            }
            if (indexOfAndOperator !== -1) {
                return resolveExpression(trimmed.substring(0, indexOfAndOperator - 1))
                    && resolveExpression(trimmed.substring(
                        indexOfAndOperator + operatorAnd.length,
                        trimmed.length,
                    ));
            }
            if (indexOfNotOperator === 0) {
                return !resolveExpression(trimmed.substring(operatorNot.length));
            }
            return resolveConditionConstant(trimmed);
        };

        const directive = `${conditionStart} ${expression}`;
        const expressionText = directive.substring(conditionStart.length).trim();
        return resolveExpression(expressionText);
    }
}
