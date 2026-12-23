import { it } from 'vitest';

import {
    ComplianceLayer,
    type DefinedCase,
    DialectConfiguration,
    type DialectExpectation,
} from '../cases/_schema';
import type { KnownIssue } from '../known-issues';

import { formatCaseDiagnostic } from './diagnostics';
import { rangeForSubstring, type SourceRange } from './ranges';

const ALL_CONFIGURATIONS = [
    DialectConfiguration.Default,
    DialectConfiguration.AdGuard,
    DialectConfiguration.Ubo,
    DialectConfiguration.Abp,
    DialectConfiguration.AdGuardUbo,
    DialectConfiguration.AdGuardAbp,
    DialectConfiguration.UboAbp,
] as const;

/**
 * A resolved case expectation for one configuration.
 */
export interface ResolvedExpectation {
    /**
     * Expected behavior facts for a successful parse.
     */
    facts?: DefinedCase['facts'];

    /**
     * Expected coded error for an unsuccessful parse.
     */
    error?: DefinedCase['error'];

    /**
     * Expected fact source locations.
     */
    loc?: DefinedCase['loc'];

    /**
     * Effective round-trip mode.
     */
    roundTrip: DefinedCase['roundTrip'];

    /**
     * Exact generated text required for whitespace and normalized round trips.
     */
    roundTripOutput?: DefinedCase['roundTripOutput'];

    /**
     * Issue behind a known failure in every layer.
     */
    known?: KnownIssue;

    /**
     * Issue behind a known failure in AST, cursor, list, and dialect layers.
     */
    factsKnown?: KnownIssue;

    /**
     * Issue behind a known failure in the list layer only.
     */
    listKnown?: KnownIssue;

    /**
     * Issue behind a known failure in the round-trip layer.
     */
    roundTripKnown?: KnownIssue;
}

/**
 * Mutable details collected while a compliance assertion runs.
 */
export interface ComplianceRunContext {
    /**
     * Case being executed.
     */
    testCase: DefinedCase;

    /**
     * Compliance layer being exercised.
     */
    layer: ComplianceLayer;

    /**
     * Active dialect configuration.
     */
    configuration: DialectConfiguration;

    /**
     * Resolved expectation for this configuration.
     */
    expected: ResolvedExpectation;

    /**
     * Observed value included in failure diagnostics.
     */
    actual: unknown;

    /**
     * Expected error range, when applicable.
     */
    expectedRange?: SourceRange;

    /**
     * Observed error range, when available.
     */
    actualRange?: SourceRange;
}

/**
 * Minimal test API used to verify registration behavior.
 */
export interface ComplianceTestApi {
    /**
     * Registers an ordinary test.
     */
    (title: string, run: () => void): void;

    /**
     * Registers a test expected to fail.
     */
    fails(title: string, run: () => void): void;
}

/**
 * Parameters for one compliance test registration.
 */
export interface ComplianceRegistration {
    /**
     * Case to register.
     */
    testCase: DefinedCase;

    /**
     * Compliance layer to execute.
     */
    layer: ComplianceLayer;

    /**
     * Dialect configuration to execute.
     */
    configuration: DialectConfiguration;

    /**
     * Assertion callback for the resolved case.
     */
    run: (context: ComplianceRunContext) => void;
}

/**
 * Returns every supported non-empty dialect set.
 *
 * @returns Configurations to run.
 */
export function caseConfigurations(): readonly DialectConfiguration[] {
    return ALL_CONFIGURATIONS;
}

/**
 * Resolves the base or dialect-specific expectation.
 *
 * @param testCase Case to resolve.
 * @param configuration Dialect configuration.
 *
 * @returns Resolved expectation.
 */
export function expectationFor(
    testCase: DefinedCase,
    configuration: DialectConfiguration,
): ResolvedExpectation {
    const override = configuration === DialectConfiguration.Default
        ? undefined
        : testCase.dialects?.[configuration] as DialectExpectation | undefined;
    const outcome = override ?? testCase;
    return {
        facts: outcome.facts,
        error: outcome.error,
        loc: override?.loc ?? testCase.loc,
        roundTrip: override?.roundTrip ?? testCase.roundTrip,
        roundTripOutput: override?.roundTripOutput ?? testCase.roundTripOutput,
        known: override?.known ?? testCase.known,
        factsKnown: override?.factsKnown ?? testCase.factsKnown,
        listKnown: testCase.listKnown,
        roundTripKnown: override?.roundTripKnown ?? testCase.roundTripKnown,
    };
}

/**
 * Formats the standard compliance test title.
 *
 * @param testCase Case to title.
 * @param configuration Dialect configuration.
 *
 * @returns Test title.
 */
export function caseTitle(testCase: DefinedCase, configuration: DialectConfiguration): string {
    const expectation = expectationFor(testCase, configuration);
    const regression = expectation.known || expectation.factsKnown || expectation.listKnown
        || expectation.roundTripKnown || testCase.refs?.length || testCase.origin;
    return `[${testCase.id}] ${configuration} ${JSON.stringify(testCase.input)}${regression ? ' [regression]' : ''}`;
}

/**
 * Selects the known-failure marker for a compliance layer.
 *
 * @param expected Resolved case expectation.
 * @param layer Compliance layer.
 *
 * @returns Issue behind the known failure, if any.
 */
function knownFailureFor(expected: ResolvedExpectation, layer: ComplianceLayer): KnownIssue | undefined {
    if (expected.known) {
        return expected.known;
    }
    if (layer === ComplianceLayer.RoundTrip) {
        return expected.roundTripKnown;
    }
    if (layer === ComplianceLayer.List && expected.listKnown) {
        return expected.listKnown;
    }
    if (layer !== ComplianceLayer.Locations) {
        return expected.factsKnown;
    }
    return undefined;
}

/**
 * Registers one case and adds full diagnostics to its failures.
 *
 * @param registration Test registration.
 * @param testApi Vitest-compatible test API.
 */
export function registerComplianceTest(
    registration: ComplianceRegistration,
    testApi: ComplianceTestApi = it,
): void {
    const {
        testCase,
        layer,
        configuration,
        run,
    } = registration;
    const expected = expectationFor(testCase, configuration);
    const title = caseTitle(testCase, configuration);
    const context: ComplianceRunContext = {
        testCase,
        layer,
        configuration,
        expected,
        actual: 'not produced',
    };
    if (expected.error) {
        context.expectedRange = rangeForSubstring(testCase.input, expected.error.at, expected.error.occurrence ?? 1);
    }
    const callback = (): void => {
        try {
            run(context);
        } catch (error: unknown) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new Error(formatCaseDiagnostic(context, detail), { cause: error });
        }
    };
    const known = knownFailureFor(expected, layer);
    if (known) {
        testApi.fails(`${title} — remove \`known\` if this passes`, callback);
    } else {
        testApi(title, callback);
    }
}
