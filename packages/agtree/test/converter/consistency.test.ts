import {
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { NotImplementedError } from '../../src/errors/not-implemented-error';
import { hasProduct, SYNTAX_UBO } from '../../src/utils/syntax-flags';
import { KnownIssues } from '../known-issues';
import { readFixtureLines } from '../state/fixtures';

import { ConversionTarget, currentConverterAdapter } from './consistency-adapter';
import {
    type ListConsistencyReport,
    ListViolation,
    type RuleConsistencyReport,
    RuleViolation,
    runListConsistency,
    runRuleConsistency,
} from './consistency-runner';
import knownViolations from './known-violations.json';

const known = KnownIssues.checkRecords(knownViolations);

const SYNTHETIC_INPUTS = [
    'example.com##.ad:matches-media((min-width: 800px))',
    'example.com##:matches-path(/a) .ad',
    'example.com##.ad:style(color: red)',
    'example.com##.ad:remove()',
    'example.com##+js(nowoif)',
    'example.com##^script:has-text(ads)',
    'example.com##^script:has-text(/a,b/)',
    '||example.com^$3p,xhr,css',
    '||example.com^$redirect=noop.js',
    '*$doc,ghide',
    '||example.com^$1p,frame,empty',
    'example.com#@#+js()',
    'example.com##+js(set, a.b, true)',
    'example.com#$#abp-snippet a b',
    'example.com#?#div:-abp-has(.ad)',
    'example.com##div:has-text(/ad/):style(display: none !important)',
    `example.com##${'div > '.repeat(400)}.x:style(color: red)`,
    `example.com##div[data-x="${'ab-12_'.repeat(300)}"]:style(display: none !important)`,
    `example.com##.x:style(${'color: red; '.repeat(300)})`,
];

let ruleReport: RuleConsistencyReport;
let listReport: ListConsistencyReport;

beforeAll(() => {
    ruleReport = runRuleConsistency(currentConverterAdapter, [
        ...readFixtureLines('ubo-filters'),
        ...SYNTHETIC_INPUTS,
    ]);
    listReport = runListConsistency(currentConverterAdapter, readFixtureLines('ubo-filters'));
}, 300_000);

/**
 * Registers one rule violation contract.
 *
 * @param violation Violation category.
 */
function registerRuleViolation(violation: RuleViolation): void {
    const registration = known.rule[violation as keyof typeof known.rule];
    it(registration ? `tracks ${violation} violations` : `has no ${violation} violations`, () => {
        const expected = registration?.count ?? 0;
        const issue = registration?.issue ?? 'no known issue';
        expect(
            ruleReport.violations[violation],
            `${issue}\n${ruleReport.examples.join('\n')}`,
        ).toBe(expected);
    });
}

/**
 * Registers one list violation contract.
 *
 * @param violation Violation category.
 */
function registerListViolation(violation: ListViolation): void {
    const registration = known.list[violation as keyof typeof known.list];
    it(registration ? `tracks ${violation} violations` : `has no ${violation} violations`, () => {
        const expected = registration?.count ?? 0;
        const issue = registration?.issue ?? 'no known issue';
        expect(
            listReport.violations[violation],
            `${issue}\n${listReport.examples.join('\n')}`,
        ).toBe(expected);
    });
}

describe('converter rule consistency', () => {
    it('converts a useful fixture and synthetic set', () => {
        expect(ruleReport.parsed).toBeGreaterThan(8000);
        expect(ruleReport.converted).toBeGreaterThan(0);
        expect(ruleReport.outputs).toBeGreaterThan(0);
    });

    for (const violation of Object.values(RuleViolation)) {
        registerRuleViolation(violation);
    }

    it.fails('[v6-architecture] does not invent a matches-media modifier — remove `known` if this passes', () => {
        const input = 'example.com##.ad:matches-media((min-width: 800px))';
        const result = currentConverterAdapter.convertRawRule(input, ConversionTarget.AdGuard);

        expect(result.result).not.toContain('[$matches-media=(min-width: 800px)]example.com##.ad');
    });
});

describe('converter uBO target', () => {
    it('uses the public AST converter and produces uBO syntax', () => {
        const input = 'example.org#$#body { display: none; }';
        const result = currentConverterAdapter.convertRule(
            currentConverterAdapter.parseRule(input),
            ConversionTarget.Ubo,
        );

        expect(result.isConverted).toBe(true);
        expect(result.result.map(currentConverterAdapter.generateRule)).toEqual([
            'example.org##body:style(display: none;)',
        ]);
        expect(result.result.every((rule) => hasProduct(rule.syntax, SYNTAX_UBO))).toBe(true);
    });

    const unsupportedCases: [string, () => unknown][] = [
        [
            'raw rule',
            () => currentConverterAdapter.convertRawRule('||example.com^', ConversionTarget.Ubo),
        ],
        [
            'AST list',
            () => currentConverterAdapter.convertList(
                currentConverterAdapter.parseList('||example.com^'),
                ConversionTarget.Ubo,
            ),
        ],
        [
            'raw list',
            () => currentConverterAdapter.convertRawList('||example.com^', ConversionTarget.Ubo),
        ],
    ];
    for (const [name, convert] of unsupportedCases) {
        it(`records the current ${name} uBO NotImplementedError`, () => {
            expect(convert).toThrow(NotImplementedError);
        });

        it.fails(`[v6-architecture] ${name} uBO target contract — remove \`known\` if fixed`, () => {
            expect(convert).not.toThrow();
        });
    }
});

describe('converter list consistency', () => {
    for (const violation of Object.values(ListViolation)) {
        registerListViolation(violation);
    }

    it('returns an unchanged list when no rule needs conversion', () => {
        const input = '||example.com^\n! comment';
        const result = currentConverterAdapter.convertRawList(input, ConversionTarget.AdGuard);

        expect(result.isConverted).toBe(false);
        expect(result.converted).toBe(input);
    });
});
