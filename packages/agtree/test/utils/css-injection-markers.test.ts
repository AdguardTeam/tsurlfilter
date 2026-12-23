import { describe, expect, it } from 'vitest';

import { CosmeticRuleType } from '../../src/nodes';
import { getCssInjectionMarkers } from '../../src/utils/css-injection-markers';
import { parseAst } from '../helpers/parse';

describe('getCssInjectionMarkers', () => {
    const none = { remove: false, debug: false };

    describe.each([false, true])('with parsed declarations: %s', (declarations) => {
        it.each([
            ['#$#.ad { remove: true; }', { remove: true, debug: false }],
            ['#$#.ad {remove:true;debug:true;}', { remove: true, debug: true }],
            ['#$#.ad { color: red; debug: global }', { remove: false, debug: true }],
            ['##.ad:remove()', { remove: true, debug: false }],
            ['##.ad:style(color: red)', none],
            ['#$#.ad { remove: true-ish }', none],
            ['#$#.ad { content: "; debug: true;" }', none],
            ["#$#.ad { content: '\\'; debug: true;' }", none],
            ['#$#.ad { color: red /* ; debug: true; */ }', none],
            ['#$#.ad { background: url(a;debug:true;b) }', none],
        ])('reads %s', (input, expected) => {
            const rule = parseAst(input, { bodies: { declarations } });
            if (rule.type !== CosmeticRuleType.CssInjectionRule) {
                throw new Error(`Expected a CSS-injection rule, received ${rule.type}`);
            }
            expect(getCssInjectionMarkers(rule.body)).toEqual(expected);
        });
    });
});
