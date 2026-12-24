import { describe, expect, it } from 'vitest';

import { CosmeticRuleType } from '../../src/nodes';
import { getCssInjectionMarkers } from '../../src/utils/css-injection-markers';
import { parseAst } from '../helpers/parse';

describe('getCssInjectionMarkers', () => {
    const none = { remove: false, debug: false, globalDebug: false };

    describe.each([false, true])('with parsed declarations: %s', (declarations) => {
        it.each([
            ['#$#.ad { remove: true; }', { ...none, remove: true }],
            ['#$#.ad {remove:true;debug:true;}', { ...none, remove: true, debug: true }],
            ['#$#.ad { color: red; debug: global }', { ...none, debug: true, globalDebug: true }],
            ['##.ad:remove()', { ...none, remove: true }],
            ['##.ad:style(color: red)', none],
            ['#$#.ad { remove: true-ish }', none],
            ['#$#.ad { content: "; debug: true;" }', none],
            ["#$#.ad { content: '\\'; debug: true;' }", none],
            ['#$#.ad { color: red /* ; debug: true; */ }', none],
            ['#$#.ad { background: url(a;debug:true;b) }', none],
            ['#$#.ad { width: calc((;debug:true;)); }', none],
            ['#$#.ad { background: url(a/*b); debug: true; }', { ...none, debug: true }],
            // Extended CSS compares the value exactly, and the first declaration counts
            ['#$#.ad { debug: true !important; }', none],
            ['#$#.ad { debug: true /* c */; }', none],
            ['#$#.ad { debug: /* c */ true; }', none],
            ['#$#.ad { debug: true-ish; debug: true; }', none],
            ['#$#.ad { debug : true ; debug: global; }', { ...none, debug: true }],
            ['#$#.ad { DEBUG: true; }', none],
            ['#$#.ad { remove: true !important; debug: true; }', { ...none, remove: true, debug: true }],
            ['#$#.ad { remove: true /* c */; }', { ...none, remove: true }],
            ['#$#.ad { /* c */ debug/* c */: true; }', { ...none, debug: true }],
            // A bracket without a pair changes nothing
            ['#$#.ad { a: b); debug: true; }', { ...none, debug: true }],
            ['#$#.ad { a: b]; remove: true; }', { ...none, remove: true }],
            ['#$#.ad { a: rgb(0 /* ( */, 0, 0); debug: true; }', { ...none, debug: true }],
            ['#$#.ad { a: { b: c; debug: true; } }', none],
        ])('reads %s', (input, expected) => {
            const rule = parseAst(input, { bodies: { declarations } });
            if (rule.type !== CosmeticRuleType.CssInjectionRule) {
                throw new Error(`Expected a CSS-injection rule, received ${rule.type}`);
            }
            expect(getCssInjectionMarkers(rule.body)).toEqual(expected);

            // The declarations are enough, the flag of the body is not needed
            if (rule.body.declarationList) {
                expect(getCssInjectionMarkers({ ...rule.body, remove: undefined })).toEqual(expected);
            }
        });
    });
});
