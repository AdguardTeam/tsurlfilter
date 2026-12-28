import { modifiersCompatibilityTableData } from '../../../src/compatibility-tables/modifiers-compatibility-table-data';
import { Platform } from '../../../src/compatibility-tables/platform';
import type { ModifierDataSchema } from '../../../src/compatibility-tables/schemas';
import type { HybridCompatibilityTableRow } from '../../../src/compatibility-tables/types';

import { type EngineAcceptanceCase, EngineAcceptanceCaseKind } from './types';

/**
 * Required size of the reviewed engine-acceptance input set.
 */
export const ENGINE_ACCEPTANCE_CASE_COUNT = 5323;

/**
 * Planned count composition: 93 × 3 + 38 × 2 + 27 × 92 × 2 = 5,323.
 */
export const ENGINE_ACCEPTANCE_COUNT_FORMULA = '93 × 3 + 38 × 2 + 27 × 92 × 2 = 5,323';

/**
 * Minimal compatibility-table surface used to select restricted modifiers.
 */
export interface EngineAcceptanceModifierTable {
    /**
     * Modifier rows keyed by canonical names and aliases.
     */
    readonly rows: ReadonlyMap<string, HybridCompatibilityTableRow<ModifierDataSchema>[]>;
}

/**
 * Plausibly valid values retained from the reviewed definition.
 * Empty strings deliberately do not select value cases.
 */
const SAMPLE_VALUES: Readonly<Record<string, string>> = {
    domain: 'example.com',
    denyallow: 'example.com',
    method: 'get',
    header: 'set-cookie',
    to: 'example.com',
    csp: "script-src 'self'",
    replace: '/a/b/',
    urltransform: '/a/b/',
    cookie: 'name',
    redirect: 'noopjs',
    'redirect-rule': 'noopjs',
    removeparam: 'utm_source',
    removeheader: 'refresh',
    permissions: 'autoplay=()',
    stealth: 'searchqueries',
    app: 'test.exe',
    jsonprune: '\\$.a',
    hls: '/a/',
    referrerpolicy: 'no-referrer',
    client: '127.0.0.1',
    dnsrewrite: '1.2.3.4',
    dnstype: 'A',
    ctag: 'device_pc',
    network: '1.2.3.4',
    extension: '"ext"',
    xmlprune: '/a/',
    from: 'example.com',
    rewrite: 'abp-resource:blank-js',
    'redirect-url': 'https://example.com/',
    urlskip: '?url',
    ipaddress: '1.2.3.4',
    'header=': 'a',
    responseheader: 'refresh',
    'removeparam=': 'x',
    empty: '',
    badfilter: '',
    strict1p: '',
    strict3p: '',
    addheader: 'x-name:value',
    queryprune: 'utm_source',
    reason: 'text',
    requestheader: 'cookie:a',
    sitekey: 'abc',
    top: 'example.com',
    uritransform: '/a/b/',
};

/**
 * Engine restrictions retained from the reviewed input definition.
 * AGTree conflict rows extend this set from current compatibility data.
 */
const ENGINE_RESTRICTED_MODIFIERS: readonly string[] = [
    'header',
    'permissions',
    'removeparam',
    'urltransform',
    'removeheader',
    'to',
    'denyallow',
    'replace',
    'csp',
    'cookie',
    'redirect',
    'redirect-rule',
    'all',
    'jsonprune',
    'hls',
    'stealth',
    'badfilter',
    'document',
    'popup',
];

/**
 * Deterministic generator for the reviewed engine-acceptance input set.
 */
export class EngineAcceptanceGenerator {
    /**
     * Generates every single form and every restricted pair.
     *
     * @param engineNames Modifier names exposed by the released engine.
     * @param table Current AGTree modifier data.
     *
     * @returns Exactly 5,323 case identities and 5,322 unique rule texts in a stable order.
     *
     * @throws Error if the reviewed count or uniqueness contract changes.
     */
    public static generate(
        engineNames: readonly string[],
        table: EngineAcceptanceModifierTable = modifiersCompatibilityTableData,
    ): EngineAcceptanceCase[] {
        // Without the modifiers that only the DNS products have. TSUrlFilter knows four of them, so these are in
        // `engineNames`
        const agTreeNames = [...table.rows]
            .filter(([name, rows]) => name !== '_' && rows.some(({ flatMap }) => (
                [...flatMap.keys()].some((platform) => !Platform.parse(platform).isDns)
            )))
            .map(([name]) => name);
        const names = [...new Set([
            ...engineNames.filter((name) => name !== '_'),
            ...agTreeNames,
        ])].sort(EngineAcceptanceGenerator.compareText);
        const restricted = new Set(ENGINE_RESTRICTED_MODIFIERS);
        for (const [name, rows] of table.rows) {
            const hasConflicts = rows.some((row) => {
                const data = row.flatMap.get('adg_ext_chrome') ?? row.flatMap.get('adg_os_windows');
                return Boolean(data?.conflicts);
            });
            if (hasConflicts) {
                restricted.add(name);
            }
        }

        const cases: EngineAcceptanceCase[] = [];
        for (const modifier of names) {
            EngineAcceptanceGenerator.add(cases, modifier, null, EngineAcceptanceCaseKind.SingleBlock);
            EngineAcceptanceGenerator.add(cases, modifier, null, EngineAcceptanceCaseKind.SingleException);
            EngineAcceptanceGenerator.add(cases, modifier, null, EngineAcceptanceCaseKind.SingleNegated);
            if (SAMPLE_VALUES[modifier]) {
                EngineAcceptanceGenerator.add(cases, modifier, null, EngineAcceptanceCaseKind.SingleBlockValue);
                EngineAcceptanceGenerator.add(
                    cases,
                    modifier,
                    null,
                    EngineAcceptanceCaseKind.SingleExceptionValue,
                );
            }
        }

        for (const modifier of [...restricted].sort(EngineAcceptanceGenerator.compareText)) {
            for (const pairedWith of names) {
                if (pairedWith === modifier) {
                    continue;
                }
                EngineAcceptanceGenerator.add(cases, modifier, pairedWith, EngineAcceptanceCaseKind.PairBlock);
                EngineAcceptanceGenerator.add(cases, modifier, pairedWith, EngineAcceptanceCaseKind.PairException);
            }
        }

        const caseIdentities = cases.map(
            ({ kind, modifier, pairedWith }) => [kind, modifier, pairedWith].join('\u0000'),
        );
        if (new Set(caseIdentities).size !== cases.length) {
            throw new Error('Engine-acceptance generator produced duplicate case identities');
        }
        const uniqueInputs = new Set(cases.map(({ input }) => input));
        const seen = new Set<string>();
        const collisions = cases.filter(({ input }) => {
            if (seen.has(input)) {
                return true;
            }
            seen.add(input);
            return false;
        });
        // The reviewed set has one alias collision: `$third-party` negated and
        // the `$~third-party` alias in blocking form have identical text.
        if (uniqueInputs.size !== ENGINE_ACCEPTANCE_CASE_COUNT - 1
            || collisions.length !== 1
            || collisions[0].modifier !== '~third-party'
            || collisions[0].kind !== EngineAcceptanceCaseKind.SingleBlock) {
            throw new Error(`Unexpected engine-acceptance input collisions: ${JSON.stringify(collisions)}`);
        }
        if (cases.length !== ENGINE_ACCEPTANCE_CASE_COUNT) {
            throw new Error(
                `Engine-acceptance generator produced ${cases.length} inputs, expected ${ENGINE_ACCEPTANCE_CASE_COUNT}`,
            );
        }
        return cases;
    }

    /**
     * Adds one generated input.
     *
     * @param cases Mutable output list.
     * @param modifier Primary modifier spelling.
     * @param pairedWith Second modifier spelling, if present.
     * @param kind Generated rule form.
     */
    private static add(
        cases: EngineAcceptanceCase[],
        modifier: string,
        pairedWith: string | null,
        kind: EngineAcceptanceCaseKind,
    ): void {
        const exception = kind === EngineAcceptanceCaseKind.SingleException
            || kind === EngineAcceptanceCaseKind.SingleExceptionValue
            || kind === EngineAcceptanceCaseKind.PairException ? '@@' : '';
        const negated = kind === EngineAcceptanceCaseKind.SingleNegated ? '~' : '';
        const first = `${negated}${EngineAcceptanceGenerator.withValue(modifier, kind)}`;
        const second = pairedWith === null ? '' : `,${EngineAcceptanceGenerator.withValue(pairedWith, kind)}`;
        cases.push({
            modifier,
            pairedWith,
            input: `${exception}||example.org^$${first}${second}`,
            kind,
        });
    }

    /**
     * Adds the reviewed sample value for value-bearing forms.
     *
     * @param modifier Modifier spelling.
     * @param kind Generated rule form.
     *
     * @returns Modifier text with a value when selected.
     */
    private static withValue(modifier: string, kind: EngineAcceptanceCaseKind): string {
        if (kind === EngineAcceptanceCaseKind.SingleBlockValue
            || kind === EngineAcceptanceCaseKind.SingleExceptionValue) {
            return `${modifier}=${SAMPLE_VALUES[modifier]}`;
        }
        if ((kind === EngineAcceptanceCaseKind.PairBlock || kind === EngineAcceptanceCaseKind.PairException)
            && SAMPLE_VALUES[modifier]) {
            return `${modifier}=${SAMPLE_VALUES[modifier]}`;
        }
        return modifier;
    }

    /**
     * Compares text by code units without locale-dependent ordering.
     *
     * @param left First value.
     * @param right Second value.
     *
     * @returns Standard sort comparison result.
     */
    private static compareText(left: string, right: string): number {
        if (left === right) {
            return 0;
        }
        return left < right ? -1 : 1;
    }
}
