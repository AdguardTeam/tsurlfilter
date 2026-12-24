import { describe, expect, it } from 'vitest';

import { EngineAcceptanceCommand } from '../../scripts/differential/engine-acceptance/command';
import { EngineAcceptanceComparison } from '../../scripts/differential/engine-acceptance/compare';
import {
    ENGINE_ACCEPTANCE_CASE_COUNT,
    EngineAcceptanceGenerator,
} from '../../scripts/differential/engine-acceptance/generator';
import { EngineAcceptanceReportFactory } from '../../scripts/differential/engine-acceptance/report';
import {
    AcceptanceStatus,
    type AgTreeAcceptanceAdapter,
    type AgTreeDataDecision,
    AgTreeValidatorKind,
    type EngineAcceptanceAdapter,
    type EngineAcceptanceCase,
    EngineAcceptanceCaseKind,
    type EngineAcceptanceMetadata,
    EngineAcceptanceProduct,
} from '../../scripts/differential/engine-acceptance/types';

const RELEASED_ENGINE_NAMES = [
    'all',
    'app',
    'badfilter',
    'client',
    'content',
    'cookie',
    'csp',
    'ctag',
    'denyallow',
    'dnsrewrite',
    'dnstype',
    'doc',
    'document',
    'domain',
    'elemhide',
    'empty',
    'extension',
    'first-party',
    'font',
    'genericblock',
    'generichide',
    'header',
    'hls',
    'image',
    'important',
    'jsinject',
    'jsonprune',
    'match-case',
    'media',
    'method',
    'mp4',
    'network',
    'object',
    'other',
    'permissions',
    'ping',
    'popup',
    'redirect',
    'redirect-rule',
    'referrerpolicy',
    'removeheader',
    'removeparam',
    'replace',
    'script',
    'specifichide',
    'stealth',
    'stylesheet',
    'subdocument',
    'third-party',
    'to',
    'urlblock',
    'urltransform',
    'websocket',
    'xmlhttprequest',
];

const TEST_METADATA: EngineAcceptanceMetadata = {
    command: 'pnpm test:differential:engine-acceptance',
    agTreeRevision: 'test-revision',
    agTreeDirty: false,
    agTreeDistSha256: 'test-dist-hash',
    agTreeDistStale: false,
    engineAlias: 'tsurlfilter-v7',
    engineVersion: '7.0.1',
    engineAgTreeVersion: '5.0.1',
    runtime: 'node-v22.23.5',
    os: 'test-os',
    cpu: 'test-cpu',
    inputSha256: 'test-input-hash',
};

const decision = (status: AcceptanceStatus = AcceptanceStatus.Accepted): AgTreeDataDecision => ({
    status,
    error: status === AcceptanceStatus.Accepted ? null : 'AGTree test rejection',
    kbStatement: 'KB test statement.',
    modifierData: null,
});

const agTreeAdapter = (
    select: (testCase: EngineAcceptanceCase, product: EngineAcceptanceProduct) => AgTreeDataDecision = () => decision(),
): AgTreeAcceptanceAdapter => ({
    evaluate: (testCase, product) => {
        const selected = select(testCase, product);
        return {
            [AgTreeValidatorKind.Public]: selected,
            [AgTreeValidatorKind.Table]: selected,
        };
    },
});

const engineAdapter = (
    select: (input: string) => AcceptanceStatus = () => AcceptanceStatus.Accepted,
): EngineAcceptanceAdapter => ({
    accept: (input) => {
        const status = select(input);
        return {
            status,
            error: status === AcceptanceStatus.Accepted ? null : 'Engine test rejection',
        };
    },
});

const testCase = (
    modifier: string,
    input: string,
    kind: EngineAcceptanceCaseKind = EngineAcceptanceCaseKind.SingleBlock,
): EngineAcceptanceCase => ({
    modifier,
    pairedWith: null,
    input,
    kind,
});

describe('engine-acceptance input generator', () => {
    it('generates the exact planned set with unique case identities', () => {
        const cases = EngineAcceptanceGenerator.generate(RELEASED_ENGINE_NAMES);
        const inputs = cases.map(({ input }) => input);
        const identities = cases.map(({ kind, modifier, pairedWith }) => [kind, modifier, pairedWith].join(':'));
        const composition = Object.fromEntries(
            Object.values(EngineAcceptanceCaseKind).map((kind) => [
                kind,
                cases.filter((test) => test.kind === kind).length,
            ]),
        );

        expect(cases).toHaveLength(ENGINE_ACCEPTANCE_CASE_COUNT);
        expect(ENGINE_ACCEPTANCE_CASE_COUNT).toBe(5323);
        expect(new Set(identities).size).toBe(ENGINE_ACCEPTANCE_CASE_COUNT);
        expect(new Set(inputs).size).toBe(ENGINE_ACCEPTANCE_CASE_COUNT - 1);
        expect(cases.filter(({ input }) => input === '||example.org^$~third-party')).toHaveLength(2);
        expect(composition).toEqual({
            [EngineAcceptanceCaseKind.SingleBlock]: 93,
            [EngineAcceptanceCaseKind.SingleException]: 93,
            [EngineAcceptanceCaseKind.SingleNegated]: 93,
            [EngineAcceptanceCaseKind.SingleBlockValue]: 38,
            [EngineAcceptanceCaseKind.SingleExceptionValue]: 38,
            [EngineAcceptanceCaseKind.PairBlock]: 2484,
            [EngineAcceptanceCaseKind.PairException]: 2484,
        });
        expect(EngineAcceptanceGenerator.generate(RELEASED_ENGINE_NAMES)).toEqual(cases);
    });

    it('covers every spelling, sampled value, and restricted pair exactly once', () => {
        const cases = EngineAcceptanceGenerator.generate(RELEASED_ENGINE_NAMES);
        const names = new Set(cases.filter(({ kind }) => kind === EngineAcceptanceCaseKind.SingleBlock)
            .map(({ modifier }) => modifier));
        const restricted = new Set(cases.filter(({ kind }) => kind === EngineAcceptanceCaseKind.PairBlock)
            .map(({ modifier }) => modifier));

        expect(names.size).toBe(93);
        expect(restricted.size).toBe(27);
        for (const name of names) {
            expect(cases.filter(({ modifier, kind }) => modifier === name
                && kind !== EngineAcceptanceCaseKind.PairBlock
                && kind !== EngineAcceptanceCaseKind.PairException)).toHaveLength(
                cases.some(({ modifier, kind }) => modifier === name
                    && kind === EngineAcceptanceCaseKind.SingleBlockValue) ? 5 : 3,
            );
        }
        for (const first of restricted) {
            const pairs = cases.filter(({ modifier, kind }) => modifier === first
                && kind === EngineAcceptanceCaseKind.PairBlock);
            expect(pairs).toHaveLength(names.size - 1);
            expect(new Set(pairs.map(({ pairedWith }) => pairedWith))).toEqual(
                new Set([...names].filter((name) => name !== first)),
            );
        }
        expect(cases.some(({ input }) => input.includes('client=127.0.0.1'))).toBe(true);
        expect(cases.some(({ input }) => input.includes('from=example.com'))).toBe(true);
        expect(cases.some(({ input }) => input.includes('@@||example.org^$empty='))).toBe(false);
    });
});

describe('engine-acceptance comparison', () => {
    it('maps both drift directions and emits one row for each differing verdict', () => {
        const cases = [
            testCase('a', 'a'),
            testCase('b', 'b'),
            testCase('c', 'c'),
        ];
        const rows = EngineAcceptanceComparison.compare(
            cases,
            agTreeAdapter(({ input }) => decision(
                input === 'b' ? AcceptanceStatus.Rejected : AcceptanceStatus.Accepted,
            )),
            engineAdapter((input) => (input === 'c' ? AcceptanceStatus.Rejected : AcceptanceStatus.Accepted)),
        );

        expect(rows).toHaveLength(8);
        expect(rows.map(({ input }) => input)).toEqual(['b', 'b', 'b', 'b', 'c', 'c', 'c', 'c']);
        expect(rows.map(({ engineVerdict }) => engineVerdict.status)).toEqual([
            AcceptanceStatus.Accepted,
            AcceptanceStatus.Accepted,
            AcceptanceStatus.Accepted,
            AcceptanceStatus.Accepted,
            AcceptanceStatus.Rejected,
            AcceptanceStatus.Rejected,
            AcceptanceStatus.Rejected,
            AcceptanceStatus.Rejected,
        ]);
        expect(rows.every(({ kbStatement }) => kbStatement === 'KB test statement.')).toBe(true);
    });

    it('sorts rows by modifier, input, product, and validator', () => {
        const cases = [
            testCase('z', 'z'),
            testCase('a', 'a'),
        ];
        const rows = EngineAcceptanceComparison.compare(
            cases,
            agTreeAdapter(() => decision(AcceptanceStatus.Rejected)),
            engineAdapter(),
        );

        expect(rows).toHaveLength(8);
        expect(rows.map(({ modifier }) => modifier)).toEqual(['a', 'a', 'a', 'a', 'z', 'z', 'z', 'z']);
        expect(rows.slice(0, 4).map(({ product }) => product)).toEqual([
            EngineAcceptanceProduct.Mv2,
            EngineAcceptanceProduct.Mv2,
            EngineAcceptanceProduct.Mv3,
            EngineAcceptanceProduct.Mv3,
        ]);
        expect(rows.slice(0, 2).map(({ validator }) => validator)).toEqual([
            AgTreeValidatorKind.Public,
            AgTreeValidatorKind.Table,
        ]);
    });

    it('keeps the command report-only when every comparison differs', () => {
        const result = EngineAcceptanceCommand.run({
            cases: [testCase('a', 'a')],
            agTree: agTreeAdapter(),
            engine: engineAdapter(() => AcceptanceStatus.Rejected),
            metadata: TEST_METADATA,
        });

        expect(result.exitCode).toBe(0);
        expect(result.report.summary.differences).toBe(4);
        expect(result.report.summary.comparisons).toBe(4);
    });

    it('serializes a stable register and a concise reproducible summary', () => {
        const rows = EngineAcceptanceComparison.compare(
            [testCase('a', 'a')],
            agTreeAdapter(() => decision(AcceptanceStatus.Rejected)),
            engineAdapter(),
        );
        const report = EngineAcceptanceReportFactory.create({
            cases: [testCase('a', 'a')],
            rows,
            metadata: TEST_METADATA,
        });
        const first = EngineAcceptanceReportFactory.serialize(report);
        const second = EngineAcceptanceReportFactory.serialize(
            EngineAcceptanceReportFactory.create({
                cases: [testCase('a', 'a')],
                rows: [...rows].reverse(),
                metadata: TEST_METADATA,
            }),
        );
        const markdown = EngineAcceptanceReportFactory.renderMarkdown(report);

        expect(first).toBe(second);
        expect(JSON.parse(first).rows).toHaveLength(4);
        expect(markdown).toContain('report only');
        expect(markdown).toContain('7.0.1');
        expect(markdown).toContain('test-input-hash');
        expect(markdown).toContain('Differences: 4');
    });
});
