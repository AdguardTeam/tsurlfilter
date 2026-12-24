import { expect, test } from 'vitest';

import { RuleGenerator } from '../../src/generator';
import { CosmeticRuleType, NodeType } from '../../src/nodes';
import { getCssInjectionMarkers } from '../../src/utils/css-injection-markers';
import { parseAst } from '../helpers/parse';

/**
 * Number of repetitions. Quadratic work takes more than 10 seconds for them,
 * and linear work much less than one second.
 */
const SIZE = 200_000;
const MAX_TIME = 3_000;

// The operation counters do not see the work inside a regular expression. The
// declarations are longer than the parser allows, so they are set directly.
test.each([
    ['white space in a debug value', `remove: true; debug: a${' '.repeat(SIZE)}b;`],
    ['white space in a removal', `remove${' '.repeat(SIZE)}: true${' '.repeat(SIZE)}!${' '.repeat(SIZE)}x;`],
    ['white space at the start', `/**/${' '.repeat(SIZE)}a: b; ${' '.repeat(SIZE)}`],
    ['short comments', `remove: true; margin: 0${'/**/ '.repeat(SIZE)}1px;`],
    ['unclosed comments', `remove: true; color: rgb(${'/* '.repeat(SIZE)}`],
    ['open brackets', `remove: true; a: ${'('.repeat(SIZE)}/**/;`],
    ['closing brackets', `remove: true; a: ${')'.repeat(SIZE)}/**/;`],
    ['unquoted URLs', `remove: true; a: ${'url(/*) '.repeat(SIZE)};`],
    ['spaces after url(', `remove: true; a: ${`url(${' '.repeat(100)}`.repeat(SIZE / 100)};!`],
    ['backslashes', `remove: true; a: /*${'\\*'.repeat(SIZE)}/ ${'\\'.repeat(SIZE)}b;`],
    ['quotes', `remove: true; a: ${'"\'" '.repeat(SIZE)}/**/;`],
    ['semicolons', `remove: true${';'.repeat(SIZE)}/**/`],
])('reads and generates a large block with %s', (_, declarations) => {
    const rule = parseAst('#$#.ad { remove: true; }');
    if (rule.type !== CosmeticRuleType.CssInjectionRule) {
        throw new Error(`Expected a CSS-injection rule, received ${rule.type}`);
    }
    rule.body.declarationList = { type: NodeType.Raw, value: declarations };

    const start = performance.now();
    getCssInjectionMarkers(rule.body);
    RuleGenerator.generate(rule);
    expect(performance.now() - start).toBeLessThan(MAX_TIME);
}, 120_000);
