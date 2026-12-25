import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import type { AnyRule } from '../../src/nodes';
import {
    ParameterComponentDialect,
    parseAppComponent,
    parseAst,
    parseDeclarationComponent,
    parseDomainComponent,
    parseLogicalComponent,
    parseMethodComponent,
    parseModifierComponent,
    parseModifierListComponent,
    parseParameterComponent,
    parseScriptletComponent,
    parseSelectorComponent,
    parseSpecializedRule,
    parseStealthComponent,
    scriptletComponentSource,
} from '../helpers/parse';
import { InvariantChecker, type Violation } from '../invariants/invariants';
import { ViolationCounts } from '../invariants/violation-counts';
import {
    type SafetyCaseObserver,
    safetyError,
    type SafetyErrorSource,
    safetyViolations,
} from '../release/outcomes';

/**
 * Zero-width check settings.
 */
export interface ZeroWidthRunOptions {
    /**
     * Optional observer for complete per-input release outcomes.
     */
    observe?: SafetyCaseObserver;
}

/**
 * One zero-width parser call.
 */
interface ZeroWidthCheck {
    /**
     * Stable check name.
     */
    name: string;

    /**
     * Parser invocation.
     */
    call: () => unknown;

    /**
     * Whether returned locations cover the empty source.
     */
    locations: boolean;

    /**
     * Text that error ranges refer to. Empty by default.
     */
    errorSource?: string;
}

/**
 * Captured zero-width value and error data.
 */
interface ZeroWidthCapture {
    /**
     * Parsed value, or `null` for rejection.
     */
    value: unknown;

    /**
     * Thrown value, or `null` for acceptance.
     */
    thrown: unknown;

    /**
     * Serializable error fields.
     */
    outcome: SafetyErrorSource;
}

const COMPONENT_CHECKS: ZeroWidthCheck[] = [
    { name: 'domain', call: () => parseDomainComponent(''), locations: true },
    { name: 'modifier', call: () => parseModifierComponent(''), locations: false },
    { name: 'modifier-list', call: () => parseModifierListComponent(''), locations: false },
    { name: 'app', call: () => parseAppComponent(''), locations: false },
    { name: 'method', call: () => parseMethodComponent(''), locations: false },
    { name: 'stealth', call: () => parseStealthComponent(''), locations: false },
    { name: 'selector', call: () => parseSelectorComponent(''), locations: false },
    { name: 'declarations', call: () => parseDeclarationComponent(''), locations: false },
    { name: 'logical', call: () => parseLogicalComponent(''), locations: false },
    ...Object.values(ParameterComponentDialect).flatMap((dialect): ZeroWidthCheck[] => [
        { name: `parameters-${dialect}`, call: () => parseParameterComponent('', dialect), locations: false },
        {
            name: `scriptlet-${dialect}`,
            call: () => parseScriptletComponent('', dialect),
            locations: false,
            errorSource: scriptletComponentSource('', dialect),
        },
    ]),
];

const SELECTIONS = [
    '||example.com^$script',
    '127.0.0.1 example.com',
    'example.com##.ad',
    'example.com#$#.ad { color: red; }',
    'example.com#%#window.example = 1;',
    "example.com#%#//scriptlet('set-constant')",
    'example.com##+js(set-constant)',
    'example.com#$#snippet example',
    'example.com$$script[tag-content="example"]',
    'example.com##^script:has-text(example)',
    '! example',
    '! Title: Example',
    '[AdGuard]',
    '!+ NOT_OPTIMIZED',
    '!#if(adguard)',
];

/**
 * Captures one arbitrary zero-width parser outcome.
 *
 * @param call Parser invocation.
 *
 * @returns Value, thrown value, and serializable error fields.
 */
function captureZeroWidth(call: () => unknown): ZeroWidthCapture {
    try {
        return {
            value: call(),
            thrown: null,
            outcome: { error: null, message: null, range: null },
        };
    } catch (error) {
        return {
            value: null,
            thrown: error,
            outcome: {
                error: error instanceof Error ? error.name : typeof error,
                message: error instanceof Error ? error.message : String(error),
                range: error instanceof AdblockSyntaxError ? [error.start, error.end] : null,
            },
        };
    }
}

/**
 * Checks one arbitrary component result.
 *
 * @param check Parser invocation and location mode.
 * @param observe Optional per-input outcome observer.
 *
 * @returns Error or tree violations.
 */
function checkComponent(check: ZeroWidthCheck, observe?: SafetyCaseObserver): Violation[] {
    const captured = captureZeroWidth(check.call);
    const violations = captured.outcome.error
        ? InvariantChecker.checkError(captured.thrown, check.errorSource ?? '')
        : InvariantChecker.checkTree(captured.value, { source: '', locations: check.locations });
    observe?.({
        id: `zero-width:${check.name}`,
        accepted: captured.outcome.error === null,
        ast: captured.value,
        error: safetyError(captured.outcome),
        generated: null,
        facts: null,
        violations: safetyViolations(violations),
        auxiliary: { locations: check.locations },
    });
    return violations;
}

/**
 * Checks one forced specialized parser on an empty range.
 *
 * @param selectionText Valid grammar-selection text.
 * @param observe Optional per-input outcome observer.
 *
 * @returns Error or rule violations.
 */
function checkSpecialized(selectionText: string, observe?: SafetyCaseObserver): Violation[] {
    const selection = parseAst(selectionText, { hostRules: true });
    const captured = captureZeroWidth(() => parseSpecializedRule('', selection));
    let generated: string | null = null;
    let violations: Violation[];
    if (captured.outcome.error) {
        violations = InvariantChecker.checkError(captured.thrown, '');
    } else {
        const result = InvariantChecker.checkRule(captured.value as AnyRule, {
            source: '',
            locations: false,
            reparse: () => parseSpecializedRule('', selection),
        });
        violations = result.violations;
        generated = result.generated;
    }
    observe?.({
        id: `zero-width:specialized-${selection.type}:${selectionText}`,
        accepted: captured.outcome.error === null,
        ast: captured.value,
        error: safetyError(captured.outcome),
        generated,
        facts: null,
        violations: safetyViolations(violations),
        auxiliary: { selectionText },
    });
    return violations;
}

/**
 * Runs every zero-width component and specialized-parser check.
 *
 * @param settings Zero-width run settings.
 *
 * @returns Exact violation counts by parser kind.
 */
export function runZeroWidthChecks(settings: ZeroWidthRunOptions = {}): ViolationCounts {
    const counts = new ViolationCounts();
    for (const check of COMPONENT_CHECKS) {
        counts.add(`fuzz:zero-width:${check.name}`, checkComponent(check, settings.observe), check.name);
    }
    for (const selectionText of SELECTIONS) {
        const selection = parseAst(selectionText, { hostRules: true });
        counts.add(
            `fuzz:zero-width:specialized-${selection.type}`,
            checkSpecialized(selectionText, settings.observe),
            selectionText,
        );
    }
    return counts;
}
