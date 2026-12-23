import { isDeepStrictEqual } from 'node:util';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { Platform } from '../../src/compatibility-tables/platform';
import { NotImplementedError } from '../../src/errors/not-implemented-error';
import { RuleConversionError } from '../../src/errors/rule-conversion-error';
import { type AnyRule, NetworkRuleType, RuleCategory } from '../../src/nodes';
import { hasProduct, SYNTAX_ADG, SYNTAX_UBO } from '../../src/utils/syntax-flags';
import { modifierValidator } from '../../src/validator';

import { ConversionTarget, type ConverterConsistencyAdapter } from './consistency-adapter';

/**
 * Rule-level consistency violation categories.
 */
export enum RuleViolation {
    /**
     * AST and text adapters disagree or produce different errors.
     */
    RawAst = 'raw-ast',

    /**
     * A conversion error has an undocumented class.
     */
    ErrorClass = 'error-class',

    /**
     * A not-converted result differs from its input.
     */
    NoOp = 'no-op',

    /**
     * A generated output does not parse.
     */
    Parseable = 'parseable',

    /**
     * An output is not valid for the target dialect.
     */
    Target = 'target',

    /**
     * A second conversion is not an identity conversion.
     */
    Idempotent = 'idempotent',

    /**
     * A converted node violates plain-AST invariants.
     */
    Shape = 'shape',

    /**
     * A converted node differs from parsing its generated text.
     */
    RoundTripAst = 'round-trip-ast',
}

/**
 * Rule-level consistency report.
 */
export interface RuleConsistencyReport {
    /**
     * Number of inputs parsed by the AST adapter.
     */
    parsed: number;

    /**
     * Number of inputs changed by the converter.
     */
    converted: number;

    /**
     * Number of generated output rules checked.
     */
    outputs: number;

    /**
     * Violation count for each category.
     */
    violations: Record<RuleViolation, number>;

    /**
     * Stable examples for diagnostics.
     */
    examples: string[];
}

/**
 * List-level consistency violation categories.
 */
export enum ListViolation {
    /**
     * Raw list conversion differs from per-line conversion.
     */
    RawPerLine = 'raw-per-line',

    /**
     * AST list conversion differs from raw list conversion.
     */
    AstRaw = 'ast-raw',

    /**
     * Source-map originals differ from converted per-line inputs.
     */
    SourceMap = 'source-map',
}

/**
 * List-level consistency report.
 */
export interface ListConsistencyReport {
    /**
     * Violation count for each category.
     */
    violations: Record<ListViolation, number>;

    /**
     * Stable examples for diagnostics.
     */
    examples: string[];
}

/**
 * Creates a zero-filled violation record.
 *
 * @template T Violation enum type.
 *
 * @param values Enum values.
 *
 * @returns Zero-filled record.
 */
function zeroCounts<T extends string>(values: readonly T[]): Record<T, number> {
    return Object.fromEntries(values.map((value) => [value, 0])) as Record<T, number>;
}

/**
 * Adds a violation and a bounded diagnostic example.
 *
 * @template T Violation enum type.
 *
 * @param violations Violation counts.
 * @param examples Diagnostic examples.
 * @param kind Violation category.
 * @param example Example input or output.
 */
function addViolation<T extends string>(
    violations: Record<T, number>,
    examples: string[],
    kind: T,
    example: string,
): void {
    Reflect.set(violations, kind, violations[kind] + 1);
    if (examples.length < 30) {
        examples.push(`${kind}: ${example}`);
    }
}

/**
 * Checks plain-object and array invariants on a converted node.
 *
 * @param root Node to check.
 *
 * @returns Up to eight violation descriptions.
 */
function convertedNodeViolations(root: AnyRule): string[] {
    const violations: string[] = [];
    const visit = (value: object, path: string): void => {
        if (violations.length >= 8) {
            return;
        }
        const prototype = Object.getPrototypeOf(value) as object | null;
        if (prototype !== Object.prototype) {
            violations.push(`${path}: prototype ${prototype?.constructor.name}`);
        }
        for (const [key, child] of Object.entries(value)) {
            if (
                child === undefined
                || typeof child === 'function'
                || typeof child === 'symbol'
                || typeof child === 'bigint'
            ) {
                violations.push(`${path}.${key}: ${String(child)}`);
                continue;
            }
            if (typeof child === 'number' && !Number.isFinite(child)) {
                violations.push(`${path}.${key}: ${child}`);
                continue;
            }
            if (child === null || typeof child !== 'object') {
                continue;
            }
            if (Array.isArray(child)) {
                for (let index = 0; index < child.length; index += 1) {
                    if (!(index in child) || child[index] === null || child[index] === undefined) {
                        violations.push(`${path}.${key}[${index}]: ${String(child[index])}`);
                    } else if (typeof child[index] === 'object') {
                        visit(child[index], `${path}.${key}[${index}]`);
                    }
                }
            } else {
                visit(child, `${path}.${key}`);
            }
        }
    };
    visit(root, '$');
    return violations.slice(0, 8);
}

/**
 * Returns modifiers on rule categories that can carry them.
 *
 * @param rule Rule to inspect.
 *
 * @returns Modifier nodes.
 */
function ruleModifiers(rule: AnyRule) {
    if (rule.category === RuleCategory.Cosmetic) {
        return rule.modifiers?.children ?? [];
    }
    if (rule.category === RuleCategory.Network && rule.type !== NetworkRuleType.HostRule) {
        return rule.modifiers?.children ?? [];
    }
    return [];
}

/**
 * Validates one output for target syntax and modifier semantics.
 *
 * @param rule Output rule.
 * @param target Conversion target.
 *
 * @returns True when the output is valid for the target.
 */
function validForTarget(rule: AnyRule, target: ConversionTarget): boolean {
    const syntax = target === ConversionTarget.AdGuard ? SYNTAX_ADG : SYNTAX_UBO;
    const platform = target === ConversionTarget.AdGuard ? Platform.AdgAny : Platform.UboAny;
    if (!hasProduct(rule.syntax, syntax)) {
        return false;
    }
    const isException = rule.category === RuleCategory.Cosmetic
        || (rule.category === RuleCategory.Network && rule.type !== NetworkRuleType.HostRule)
        ? rule.exception
        : false;
    for (const modifier of ruleModifiers(rule)) {
        if (rule.category === RuleCategory.Cosmetic && target === ConversionTarget.AdGuard) {
            if (!['path', 'domain', 'url', 'app'].includes(modifier.name.value)) {
                return false;
            }
        } else if (!modifierValidator.validate([platform], modifier, isException).valid) {
            return false;
        }
    }
    return true;
}

/**
 * Stable properties of a thrown conversion error.
 */
interface NormalizedConversionError {
    /**
     * Error constructor name or primitive type.
     */
    className: string;

    /**
     * Error message without stack or path data.
     */
    message: string;

    /**
     * Start offset when the error supplies one.
     */
    start: number | null;

    /**
     * End offset when the error supplies one.
     */
    end: number | null;
}

/**
 * Normalizes an error for deterministic AST and raw comparisons.
 *
 * @param error Thrown value.
 *
 * @returns Stable error properties.
 */
function normalizeConversionError(error: unknown): NormalizedConversionError {
    const candidate = error as {
        /**
         * Optional error message.
         */
        message?: unknown;

        /**
         * Optional start offset.
         */
        start?: unknown;

        /**
         * Optional end offset.
         */
        end?: unknown;
    };
    return {
        className: error instanceof Error ? error.constructor.name : typeof error,
        message: error instanceof Error ? error.message : String(candidate?.message ?? error),
        start: typeof candidate?.start === 'number' ? candidate.start : null,
        end: typeof candidate?.end === 'number' ? candidate.end : null,
    };
}

/**
 * Returns whether a conversion error has a documented class.
 *
 * @param error Thrown value.
 *
 * @returns True for documented conversion errors.
 */
function isDocumentedConversionError(error: unknown): boolean {
    return error instanceof RuleConversionError || error instanceof NotImplementedError;
}

/**
 * Runs rule-level checks through a converter adapter.
 *
 * @param adapter Converter adapter.
 * @param inputs Rule inputs.
 * @param target Conversion target.
 *
 * @returns Deterministic rule consistency report.
 */
export function runRuleConsistency(
    adapter: ConverterConsistencyAdapter,
    inputs: string[],
    target = ConversionTarget.AdGuard,
): RuleConsistencyReport {
    const report: RuleConsistencyReport = {
        parsed: 0,
        converted: 0,
        outputs: 0,
        violations: zeroCounts(Object.values(RuleViolation)),
        examples: [],
    };
    const add = (kind: RuleViolation, input: string): void => {
        addViolation(report.violations, report.examples, kind, input);
    };
    for (const input of inputs) {
        if (input.trim() === '') {
            continue;
        }
        let node: AnyRule;
        try {
            node = adapter.parseRule(input);
        } catch {
            continue;
        }
        report.parsed += 1;
        let astResult: ReturnType<ConverterConsistencyAdapter['convertRule']> | undefined;
        let rawResult: ReturnType<ConverterConsistencyAdapter['convertRawRule']> | undefined;
        let astError: unknown;
        let rawError: unknown;
        try {
            astResult = adapter.convertRule(node, target);
        } catch (error) {
            astError = error;
        }
        try {
            rawResult = adapter.convertRawRule(input, target);
        } catch (error) {
            rawError = error;
        }
        if (astError !== undefined || rawError !== undefined) {
            if (
                (astError === undefined) !== (rawError === undefined)
                || !isDeepStrictEqual(
                    normalizeConversionError(astError),
                    normalizeConversionError(rawError),
                )
            ) {
                add(RuleViolation.RawAst, input);
            }
            for (const [path, error] of [['AST', astError], ['raw', rawError]] as const) {
                if (error !== undefined && !isDocumentedConversionError(error)) {
                    const normalized = normalizeConversionError(error);
                    add(RuleViolation.ErrorClass, `${path} ${normalized.className}: ${input}`);
                }
            }
            continue;
        }
        if (!astResult || !rawResult) {
            continue;
        }
        if (astResult.isConverted) {
            report.converted += 1;
        }
        let astTexts: string[];
        try {
            astTexts = astResult.result.map(adapter.generateRule);
        } catch (error) {
            add(RuleViolation.Shape, `${(error as Error).message}: ${input}`);
            continue;
        }
        if (astResult.isConverted !== rawResult.isConverted) {
            add(RuleViolation.RawAst, input);
        } else if (rawResult.isConverted && !isDeepStrictEqual(astTexts, rawResult.result)) {
            add(RuleViolation.RawAst, input);
        }
        if (!rawResult.isConverted && (rawResult.result.length !== 1 || rawResult.result[0] !== input)) {
            add(RuleViolation.NoOp, input);
        }
        if (!astResult.isConverted && (astResult.result.length !== 1 || astResult.result[0] !== node)) {
            add(RuleViolation.NoOp, input);
        }
        if (!astResult.isConverted) {
            continue;
        }
        for (const [index, outputNode] of astResult.result.entries()) {
            report.outputs += 1;
            const text = astTexts[index];
            let reparsed: AnyRule | undefined;
            let reparsedDefault: AnyRule | undefined;
            try {
                reparsed = adapter.parseRule(text);
            } catch {
                add(RuleViolation.Parseable, `${input} => ${text}`);
            }
            try {
                reparsedDefault = new RuleParserPipeline().parse(text);
            } catch {
                add(RuleViolation.Parseable, `${input} => ${text}`);
            }
            if (!reparsed || !reparsedDefault) {
                continue;
            }
            if (!validForTarget(reparsedDefault, target)) {
                add(RuleViolation.Target, `${input} => ${text}`);
            }
            try {
                const again = adapter.convertRule(reparsed, target);
                const againTexts = again.result.map(adapter.generateRule);
                if (again.isConverted || againTexts.length !== 1 || againTexts[0] !== text) {
                    add(RuleViolation.Idempotent, `${text} => ${againTexts.join('\n')}`);
                }
            } catch (error) {
                add(RuleViolation.Idempotent, `${(error as Error).message}: ${text}`);
            }
            for (const violation of convertedNodeViolations(outputNode)) {
                add(RuleViolation.Shape, `${violation}: ${input} => ${text}`);
            }
            if (!isDeepStrictEqual(outputNode, reparsed)) {
                add(RuleViolation.RoundTripAst, `${input} => ${text}`);
            }
        }
    }
    return report;
}

/**
 * Runs list-level checks through a converter adapter.
 *
 * @param adapter Converter adapter.
 * @param lines Logical input lines.
 * @param target Conversion target.
 *
 * @returns Deterministic list consistency report.
 */
export function runListConsistency(
    adapter: ConverterConsistencyAdapter,
    lines: string[],
    target = ConversionTarget.AdGuard,
): ListConsistencyReport {
    const report: ListConsistencyReport = {
        violations: zeroCounts(Object.values(ListViolation)),
        examples: [],
    };
    const add = (kind: ListViolation, input: string): void => {
        addViolation(report.violations, report.examples, kind, input);
    };
    for (const [separatorName, separator] of Object.entries({
        LF: '\n', CRLF: '\r\n', CR: '\r', FF: '\f',
    })) {
        const source = lines.join(separator);
        const raw = adapter.convertRawList(source, target);
        const perLine = lines.map((line) => {
            try {
                return adapter.convertRawRule(line, target);
            } catch {
                return undefined;
            }
        });
        const expectedLines = perLine.flatMap((result, index) => result?.result ?? [lines[index]]);
        const actualLines = raw.converted.split(/\r\n|\n|\r|\f/);
        const differences = Math.max(expectedLines.length, actualLines.length);
        let firstDifference = '';
        let differenceCount = 0;
        for (let index = 0; index < differences; index += 1) {
            if (expectedLines[index] !== actualLines[index]) {
                differenceCount += 1;
                if (firstDifference === '') {
                    firstDifference = `${index}: ${expectedLines[index]} -> ${actualLines[index]}`;
                }
            }
        }
        if (differenceCount > 0) {
            add(ListViolation.RawPerLine, `${separatorName}: ${firstDifference}`);
        }
        const expectedOriginals = lines.filter((_, index) => perLine[index]?.isConverted);
        if (!isDeepStrictEqual(raw.sourceMap.originals, expectedOriginals)) {
            add(ListViolation.SourceMap, separatorName);
        }
        const ast = adapter.convertList(adapter.parseList(source), target);
        const astLines = adapter.generateList(ast.result).split(/\r\n|\n|\r|\f/);
        if (!isDeepStrictEqual(astLines, actualLines)) {
            add(ListViolation.AstRaw, separatorName);
        }
    }
    return report;
}
