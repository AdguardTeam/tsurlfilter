import { expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { reportPerformance } from '../baseline';
import { measureAllocation } from '../measure-allocation';

/**
 * Measures what the structural parser allocates for one rule.
 *
 * @param rule Rule source.
 *
 * @returns Allocated bytes of 1,000 runs.
 */
async function measureRule(rule: string): Promise<number> {
    const parser = new RuleParserPipeline();
    const measurement = await measureAllocation(() => {
        for (let index = 0; index < 1_000; index += 1) {
            parser.parseStructural(rule);
        }
    });
    reportPerformance({ kind: 'structural-rule', rule, ...measurement });
    expect(measurement).toMatchObject({ stable: true });

    return measurement.bytes;
}

test('a regexp in $replace allocates as much as a plain value', async () => {
    const withRegexp = await measureRule('||example.com^$replace=/a/b/');

    expect(withRegexp).toBe(await measureRule('||example.com^$replace=abbbb'));
});

test.each([
    ['an element hiding rule', 'example.com##.ad'],
    ['an element hiding rule with $path', '[$path=/page]example.com##.ad'],
    ['an element hiding rule with $url', '[$url=/page]example.com##.ad'],
])('%s allocates as much as a network rule', async (_, rule) => {
    expect(await measureRule(rule)).toBe(await measureRule('||example.com^'));
});
