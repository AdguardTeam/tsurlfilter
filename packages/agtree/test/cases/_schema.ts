import * as z from 'zod';

import { RoundTripMode } from '../../scripts/doc-example-types';
import { CosmeticRuleType, NetworkRuleType, RuleCategory } from '../../src/nodes';
import { AdblockSyntax } from '../../src/utils/adblockers';
import { type JiraKey, KnownIssue } from '../known-issues';

const JIRA_KEY_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;
const CASE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/;
const ORIGIN_PATTERN = /^(?:fuzz:seed=[^,]+,case=\d+|ubo-diff:.+|released-diff:.+|docs:.+|ubo:.+|adguard-engine:.+)$/;

/**
 * Compliance layers which execute the same cases.
 */
export enum ComplianceLayer {
    Ast = 'ast',
    Cursor = 'cursor',
    List = 'list',
    RoundTrip = 'roundtrip',
    Dialects = 'dialects',
    Locations = 'locations',
}

/**
 * Dialect sets used by the compliance runners.
 */
export enum DialectConfiguration {
    Default = 'default',
    AdGuard = 'adguard',
    Ubo = 'ubo',
    Abp = 'abp',
    AdGuardUbo = 'adguard+ubo',
    AdGuardAbp = 'adguard+abp',
    UboAbp = 'ubo+abp',
}

/**
 * Product or product group used by a semantic expectation.
 */
export enum ValidationPlatform {
    AdgAny = 'AdgAny',
    AdgOsWindows = 'AdgOsWindows',
    AdgOsLinux = 'AdgOsLinux',
    AdgOsMac = 'AdgOsMac',
    AdgOsAndroid = 'AdgOsAndroid',
    AdgExtChrome = 'AdgExtChrome',
    AdgExtFirefox = 'AdgExtFirefox',
    AdgExtChromeMv3 = 'AdgExtChromeMv3',
    AdgCbAndroid = 'AdgCbAndroid',
    AdgCbIos = 'AdgCbIos',
    AdgCbSafari = 'AdgCbSafari',
    UboAny = 'UboAny',
    UboExtChrome = 'UboExtChrome',
    UboExtFirefox = 'UboExtFirefox',
    AbpAny = 'AbpAny',
}

/**
 * Semantic compatibility check kind.
 */
export enum ValidationKind {
    Rule = 'rule',
    Modifier = 'modifier',
    Scriptlet = 'scriptlet',
    Redirect = 'redirect',
}

/**
 * Expected semantic verdict.
 */
export enum ValidationVerdict {
    Ok = 'ok',
    Warning = 'warning',
    Error = 'error',
}

/**
 * Conversion target dialect.
 */
export enum ConversionTarget {
    AdGuard = 'adg',
}

/**
 * Rule types for which a rule-level semantic check exists.
 */
const VALIDATED_RULE_TYPES: ReadonlySet<string> = new Set([
    NetworkRuleType.NetworkRule,
    CosmeticRuleType.ScriptletInjectionRule,
]);

const knownIssueSchema = z.nativeEnum(KnownIssue, {
    errorMap: () => ({ message: 'Known must be a name from test/known-issues.ts' }),
});

/**
 * Round-trip mode as written in a case file.
 */
type RoundTripValue = `${RoundTripMode}`;

/**
 * Checks the generated text that a round-trip mode requires.
 *
 * @param input Rule text.
 * @param mode Round-trip mode.
 * @param output Expected generated text.
 *
 * @returns Error message, or `undefined` if the mode and the text fit together.
 */
const roundTripIssue = (
    input: string,
    mode: RoundTripMode,
    output: string | undefined,
): string | undefined => {
    if (mode === RoundTripMode.Exact || mode === RoundTripMode.None) {
        return output === undefined
            ? undefined
            : 'roundTripOutput is allowed only for whitespace and normalized round trips';
    }
    if (output === undefined) {
        return 'Whitespace and normalized round trips require an exact roundTripOutput';
    }
    const onlyWhitespace = input.replace(/\s+/g, '') === output.replace(/\s+/g, '');
    if (mode === RoundTripMode.Whitespace && !onlyWhitespace) {
        return 'A whitespace round trip cannot change other characters, use normalized';
    }
    if (mode === RoundTripMode.Normalized && onlyWhitespace) {
        return 'A normalized round trip changes more than whitespace, use whitespace';
    }
    return undefined;
};

const factSchema = z.object({
    kind: z.nativeEnum(RuleCategory),
    type: z.string().min(1),
    syntax: z.nativeEnum(AdblockSyntax),
    pattern: z.string().optional(),
    domains: z.array(z.string()).optional(),
    args: z.array(z.string()).optional(),
    modifiers: z.array(z.string()).optional(),
    body: z.string().optional(),
    marker: z.string().optional(),
    exception: z.boolean().optional(),
}).strict();

const errorSchema = z.object({
    code: z.string().min(1),
    at: z.string().min(1),
    occurrence: z.number().int().refine((value) => value !== 0, 'Error occurrence must be non-zero').optional(),
}).strict();

const locationSchema = z.record(
    z.string(),
    z.tuple([
        z.string().min(1),
        z.number().int().refine((value) => value !== 0, 'Location occurrence must be non-zero'),
    ]),
);

const optionsSchema = z.object({
    locations: z.boolean().optional(),
    hostRules: z.boolean().optional(),
    ignoreCosmetic: z.boolean().optional(),
    ignoreNetwork: z.boolean().optional(),
    bodies: z.object({
        selectors: z.boolean().optional(),
        declarations: z.boolean().optional(),
        html: z.boolean().optional(),
    }).strict().optional(),
}).strict();

const validationExpectationSchema = z.object({
    kind: z.nativeEnum(ValidationKind),
    name: z.string().min(1).optional(),
    platform: z.nativeEnum(ValidationPlatform),
    verdict: z.nativeEnum(ValidationVerdict),
    message: z.string().min(1).optional(),
    known: knownIssueSchema.optional(),
}).strict().superRefine((value, context) => {
    if (value.kind !== ValidationKind.Rule && !value.name) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Compatibility checks require a name',
            path: ['name'],
        });
    }
    if (value.kind !== ValidationKind.Rule && (value.message || value.verdict === ValidationVerdict.Warning)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Diagnostics and warnings require a rule-level check',
            path: ['verdict'],
        });
    }
});

const conversionExpectationSchema = z.object({
    target: z.nativeEnum(ConversionTarget),
    output: z.array(z.string()).optional(),
    error: z.literal(true).optional(),
    isConverted: z.boolean().optional(),
    known: knownIssueSchema.optional(),
}).strict().superRefine((value, context) => {
    if (Boolean(value.output) === Boolean(value.error)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Exactly one of conversion output or error is required',
        });
    }
});

const dialectExpectationSchema = z.object({
    facts: factSchema.optional(),
    error: errorSchema.optional(),
    loc: locationSchema.optional(),
    roundTrip: z.nativeEnum(RoundTripMode).optional(),
    roundTripOutput: z.string().optional(),
    known: knownIssueSchema.optional(),
    factsKnown: knownIssueSchema.optional(),
    roundTripKnown: knownIssueSchema.optional(),
}).strict().superRefine((value, context) => {
    if (Boolean(value.facts) === Boolean(value.error)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Exactly one of facts or error is required',
        });
    }
});

const caseSchema = z.object({
    id: z.string().regex(CASE_ID_PATTERN, 'Case id must use <family>-<topic>-NNN'),
    input: z.string(),
    spec: z.array(z.string().min(1)),
    facts: factSchema.optional(),
    error: errorSchema.optional(),
    loc: locationSchema.optional(),
    roundTrip: z.nativeEnum(RoundTripMode).default(RoundTripMode.Exact),
    roundTripOutput: z.string().optional(),
    dialects: z.object({
        adguard: dialectExpectationSchema.optional(),
        ubo: dialectExpectationSchema.optional(),
        abp: dialectExpectationSchema.optional(),
        'adguard+ubo': dialectExpectationSchema.optional(),
        'adguard+abp': dialectExpectationSchema.optional(),
        'ubo+abp': dialectExpectationSchema.optional(),
    }).strict().optional(),
    known: knownIssueSchema.optional(),
    factsKnown: knownIssueSchema.optional(),
    listKnown: knownIssueSchema.optional(),
    roundTripKnown: knownIssueSchema.optional(),
    options: optionsSchema.optional(),
    refs: z.array(z.union([
        knownIssueSchema,
        z.string().regex(JIRA_KEY_PATTERN, 'Reference must be a known issue or a Jira key'),
    ])).optional(),
    origin: z.string().regex(ORIGIN_PATTERN, 'Origin has an invalid format').optional(),
    validation: z.array(validationExpectationSchema).optional(),
    conversion: conversionExpectationSchema.optional(),
}).strict().superRefine((value, context) => {
    if (Boolean(value.facts) === Boolean(value.error)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Exactly one of facts or error is required',
        });
    }
    if (value.spec.length === 0 && !value.known && !value.refs?.length && !value.origin) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'An empty spec is allowed only for a regression case',
        });
    }
    const roundTripMessage = roundTripIssue(value.input, value.roundTrip, value.roundTripOutput);
    if (roundTripMessage) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: roundTripMessage,
            path: ['roundTripOutput'],
        });
    }
    if (
        value.validation?.some((expectation) => expectation.kind === ValidationKind.Rule)
        && !VALIDATED_RULE_TYPES.has(value.facts?.type ?? '')
    ) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Rule-level validation is available only for network and scriptlet rules',
            path: ['validation'],
        });
    }
    for (const [dialect, expectation] of Object.entries(value.dialects ?? {})) {
        const roundTrip = expectation?.roundTrip ?? value.roundTrip;
        const message = roundTripIssue(
            value.input,
            roundTrip,
            expectation?.roundTripOutput ?? value.roundTripOutput,
        );
        if (message) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                message,
                path: ['dialects', dialect, 'roundTripOutput'],
            });
        }
    }
    if (value.error && !value.input.includes(value.error.at)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Error at must be a substring of input',
            path: ['error', 'at'],
        });
    }
    for (const [path, [substring]] of Object.entries(value.loc ?? {})) {
        if (!value.input.includes(substring)) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Location substring must occur in input',
                path: ['loc', path],
            });
        }
    }
    for (const [dialect, expectation] of Object.entries(value.dialects ?? {})) {
        if (expectation?.error && !value.input.includes(expectation.error.at)) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Error at must be a substring of input',
                path: ['dialects', dialect, 'error', 'at'],
            });
        }
        for (const [path, [substring]] of Object.entries(expectation?.loc ?? {})) {
            if (!value.input.includes(substring)) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'Location substring must occur in input',
                    path: ['dialects', dialect, 'loc', path],
                });
            }
        }
    }
});

/**
 * Behavior facts extracted from a rule.
 */
export type Facts = z.infer<typeof factSchema>;

/**
 * Expected coded syntax error.
 */
export type ErrorExpectation = z.infer<typeof errorSchema>;

/**
 * Planned parse options used by cases.
 */
export type CaseOptions = z.infer<typeof optionsSchema>;

/**
 * Semantic compatibility expectation checked independently of parsing.
 */
export type ValidationExpectation = z.infer<typeof validationExpectationSchema>;

/**
 * Conversion expectation checked independently of parsing.
 */
export type ConversionExpectation = z.infer<typeof conversionExpectationSchema>;

/**
 * Fields shared by successful and unsuccessful syntax cases.
 */
interface CaseBase {
    /**
     * Unique case identifier.
     */
    id: string;

    /**
     * Rule or list source text.
     */
    input: string;

    /**
     * Specification or documentation anchors covered by the case.
     */
    spec: string[];

    /**
     * Expected fact source locations.
     */
    loc?: Record<string, [string, number]>;

    /**
     * Expected generator round-trip mode.
     */
    roundTrip?: RoundTripValue;

    /**
     * Exact generated text required for whitespace and normalized round trips.
     */
    roundTripOutput?: string;

    /**
     * Dialect-specific outcome and metadata overrides.
     */
    dialects?: Partial<Record<Exclude<DialectConfiguration, DialectConfiguration.Default>, DialectExpectation>>;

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

    /**
     * Planned parser options for the case.
     */
    options?: CaseOptions;

    /**
     * Related known issues or Jira keys.
     */
    refs?: (KnownIssue | JiraKey)[];

    /**
     * Regression provenance.
     */
    origin?: string;

    /**
     * Semantic compatibility checks for the case.
     */
    validation?: ValidationExpectation[];

    /**
     * Expected conversion result for the case.
     */
    conversion?: ConversionExpectation;
}

/**
 * One dialect-specific result.
 */
export type DialectExpectation = {
    /**
     * Expected source locations.
     */
    loc?: Record<string, [string, number]>;
    /**
     * Round-trip mode.
     */
    roundTrip?: RoundTripValue;
    /**
     * Expected generated text.
     */
    roundTripOutput?: string;
    /**
     * Issue behind a known failure in every layer.
     */
    known?: KnownIssue;

    /**
     * Issue behind a known failure in AST, cursor, list, and dialect layers.
     */
    factsKnown?: KnownIssue;

    /**
     * Issue behind a known failure in the round-trip layer.
     */
    roundTripKnown?: KnownIssue;
} & ({
    /**
     * Expected behavior facts.
     */
    facts: Facts;
    /**
     * Expected error.
     */
    error?: never;
} | {
    /**
     * Expected behavior facts.
     */
    facts?: never;
    /**
     * Expected error.
     */
    error: ErrorExpectation;
});

/**
 * Machine-checked syntax case.
 */
export type Case = CaseBase & ({
    /**
     * Expected behavior facts.
     */
    facts: Facts;
    /**
     * Expected error.
     */
    error?: never;
} | {
    /**
     * Expected behavior facts.
     */
    facts?: never;
    /**
     * Expected error.
     */
    error: ErrorExpectation;
});

/**
 * Case after schema defaults are applied.
 */
export type DefinedCase = Case & {
    /**
     * Round-trip mode.
     */
    roundTrip: RoundTripValue;
};

/**
 * Optional catalog checks supplied by later stages.
 */
export interface CatalogOptions {
    /**
     * Specification identifiers allowed in case references.
     */
    specIds?: ReadonlySet<string>;

    /**
     * Fact keys covered by golden tests instead of two cases.
     */
    goldenFactKeys?: ReadonlySet<string>;
}

/**
 * Validates and defines one case group.
 *
 * @param group Group name used in validation errors.
 * @param cases Cases to validate.
 *
 * @returns Cases with defaults applied.
 */
export function defineCases(group: string, cases: readonly Case[]): DefinedCase[] {
    const parsed = z.array(caseSchema).parse(cases) as DefinedCase[];
    const ids = new Set<string>();
    const inputs = new Set<string>();
    for (const testCase of parsed) {
        if (ids.has(testCase.id)) {
            throw new Error(`${group}: duplicate id ${testCase.id}`);
        }
        if (inputs.has(testCase.input)) {
            throw new Error(`${group}: duplicate input ${JSON.stringify(testCase.input)}`);
        }
        ids.add(testCase.id);
        inputs.add(testCase.input);
    }
    return parsed;
}

/**
 * Validates uniqueness, references and fact-key coverage across a catalog.
 *
 * @param groups Case groups indexed by group name.
 * @param options Optional matrix and golden registrations.
 *
 * @returns The validated catalog.
 */
export function defineCaseCatalog(
    groups: Readonly<Record<string, readonly Case[]>>,
    options: CatalogOptions = {},
): Record<string, DefinedCase[]> {
    const catalog: Record<string, DefinedCase[]> = {};
    const ids = new Set<string>();
    const inputs = new Set<string>();
    const factKeys = new Map<string, number>();
    for (const [group, cases] of Object.entries(groups)) {
        const defined = defineCases(group, cases);
        catalog[group] = defined;
        for (const testCase of defined) {
            if (ids.has(testCase.id)) {
                throw new Error(`Duplicate id ${testCase.id}`);
            }
            if (inputs.has(testCase.input)) {
                throw new Error(`Duplicate input ${JSON.stringify(testCase.input)}`);
            }
            ids.add(testCase.id);
            inputs.add(testCase.input);
            for (const spec of testCase.spec) {
                if (options.specIds && !options.specIds.has(spec)) {
                    throw new Error(`${testCase.id}: unknown spec ${spec}`);
                }
            }
            const caseFactKeys = new Set<string>(Object.keys(testCase.facts ?? {}));
            for (const expectation of Object.values(testCase.dialects ?? {})) {
                for (const key of Object.keys(expectation?.facts ?? {})) {
                    caseFactKeys.add(key);
                }
            }
            for (const key of caseFactKeys) {
                factKeys.set(key, (factKeys.get(key) ?? 0) + 1);
            }
        }
    }
    for (const [key, count] of factKeys) {
        if (count < 2 && !options.goldenFactKeys?.has(key)) {
            throw new Error(`Fact key ${key} needs two cases or a golden test`);
        }
    }
    return catalog;
}
