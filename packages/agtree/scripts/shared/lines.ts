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
     * Tests whether a record is active for the supplied platform definitions.
     *
     * @param record Source line.
     * @param defines Platform preprocessor definitions.
     *
     * @returns True when every enclosing branch is active.
     */
    public static isActive(record: LineRecord, defines: Record<string, boolean | undefined>): boolean {
        return record.cond.every((condition) => {
            const value = LineSplitter.evaluateCondition(condition.expr, defines);
            return (condition.branch === ConditionBranch.If) === value;
        });
    }

    /**
     * Evaluates an AdGuard preprocessor expression.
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
        const tokens = expression.match(/\(|\)|!|&&|\|\||[A-Za-z0-9_]+/g) ?? [];
        if (tokens.join('') !== expression.replace(/\s+/g, '')) {
            throw new Error(`Invalid AdGuard condition: ${expression}`);
        }
        let position = 0;
        const peek = (): string | undefined => tokens[position];
        const parseOr = (): boolean => {
            let value = parseAnd();
            while (peek() === '||') {
                position += 1;
                const right = parseAnd();
                value = value || right;
            }
            return value;
        };
        const parseAnd = (): boolean => {
            let value = parseNot();
            while (peek() === '&&') {
                position += 1;
                const right = parseNot();
                value = value && right;
            }
            return value;
        };
        const parseNot = (): boolean => {
            if (peek() === '!') {
                position += 1;
                return !parseNot();
            }
            if (peek() === '(') {
                position += 1;
                const value = parseOr();
                if (peek() !== ')') {
                    throw new Error(`Invalid AdGuard condition: ${expression}`);
                }
                position += 1;
                return value;
            }
            const identifier = peek();
            if (!identifier || !/^[A-Za-z0-9_]+$/.test(identifier)) {
                throw new Error(`Invalid AdGuard condition: ${expression}`);
            }
            position += 1;
            if (identifier === 'true') {
                return true;
            }
            if (identifier === 'false') {
                return false;
            }
            return Boolean(defines[identifier]);
        };
        const result = parseOr();
        if (position !== tokens.length) {
            throw new Error(`Invalid AdGuard condition: ${expression}`);
        }
        return result;
    }
}
