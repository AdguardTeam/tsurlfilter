import { describe, expect, it } from 'vitest';

import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import type { AnyNode, AnyRule } from '../../src/nodes';
import goldenAst from '../golden/ast.json';
import {
    ParameterComponentDialect,
    parseAppComponent,
    parseAst,
    parseDeclarationComponent,
    parseDomainComponent,
    parseList,
    parseLogicalComponent,
    parseMethodComponent,
    parseModifierComponent,
    parseParameterComponent,
    parseSelectorComponent,
    parseStealthComponent,
} from '../helpers/parse';
import { KnownIssue } from '../known-issues';

import { InvariantChecker, InvariantId } from './invariants';
import { NODE_SIGNATURES } from './node-signatures';
import { ViolationCounts } from './violation-counts';

describe('shared invariant checker', () => {
    it('accepts documented zero-width syntax errors', () => {
        expect(InvariantChecker.checkError(new AdblockSyntaxError('empty', 2, 2), 'abcd')).toEqual([]);
    });

    it('rejects an undocumented error and an invalid range', () => {
        expect(InvariantChecker.checkError(new Error('bad'), 'abcd')[0]?.invariant)
            .toBe(InvariantId.ErrorClass);
        expect(InvariantChecker.checkError(new AdblockSyntaxError('bad', -1, 5), 'abcd')[0]?.invariant)
            .toBe(InvariantId.ErrorRange);
    });

    it('finds own undefined values, null array entries, and holes', () => {
        const children = [null, { type: 'Value', value: 'y' }];
        delete children[1];
        children.push({ type: 'Value', value: 'z' });
        const violations = InvariantChecker.checkTree({
            type: 'Value',
            value: 'x',
            kind: undefined,
            children,
        }, { source: 'x', locations: false });
        expect(violations.map((violation) => violation.invariant))
            .toContain(InvariantId.PlainAst);
    });

    it('checks key order against the committed catalog', () => {
        const violations = InvariantChecker.checkTree({
            value: 'x',
            type: 'Value',
        }, { source: 'x', locations: false });
        expect(violations.map((violation) => violation.invariant))
            .toContain(InvariantId.Signature);
    });

    it('covers every signature found in the literal golden ASTs', () => {
        const unknown: string[] = [];
        const visit = (value: unknown): void => {
            if (!value || typeof value !== 'object') {
                return;
            }
            if (Array.isArray(value)) {
                value.forEach(visit);
                return;
            }
            const object = value as Record<string, unknown>;
            if (typeof object.type === 'string') {
                const keys = Object.keys(object).filter((key) => key !== 'start' && key !== 'end' && key !== 'raws');
                if (!NODE_SIGNATURES[object.type]?.some((signature) => signature.join(',') === keys.join(','))) {
                    unknown.push(`${object.type}: ${keys.join(',')}`);
                }
            }
            Object.values(object).forEach(visit);
        };
        visit(goldenAst);
        expect(unknown).toEqual([]);
    });

    it('fails when a known count rises or falls', () => {
        const key = `${InvariantId.Clone}|self-test/NetworkRule`;
        const known = [{
            invariant: InvariantId.Clone,
            family: 'self-test/NetworkRule',
            count: 2,
            issue: KnownIssue.LibraryDefect,
        }];
        expect(ViolationCounts.compare(new Map([[key, 2]]), known)).toEqual([]);
        expect(ViolationCounts.compare(new Map([[key, 3]]), known)).toHaveLength(1);
        expect(ViolationCounts.compare(new Map([[key, 1]]), known)).toHaveLength(1);
        expect(ViolationCounts.compare(new Map(), known)).toHaveLength(1);
    });

    it('reports only counts above the allowance for a part of the inputs', () => {
        const key = `${InvariantId.Clone}|self-test/NetworkRule`;
        const known = [{
            invariant: InvariantId.Clone,
            family: 'self-test/NetworkRule',
            count: 2,
            issue: KnownIssue.LibraryDefect,
        }];
        const compare = (count: number): string[] => (
            ViolationCounts.compare(new Map([[key, count]]), known, undefined, true)
        );
        expect(compare(1)).toEqual([]);
        expect(compare(2)).toEqual([]);
        expect(compare(3)).toHaveLength(1);
        expect(ViolationCounts.compare(new Map([[key, 1]]), [], undefined, true)).toHaveLength(1);
    });

    it('keeps the issue of a known violation in new baseline records', () => {
        const counts = new ViolationCounts();
        const violation = InvariantChecker.violation(InvariantId.Clone, 'NetworkRule', 'detail');
        counts.add('known', [violation], 'input');
        counts.add('new', [violation], 'input');
        const known = [{
            invariant: InvariantId.Clone,
            family: 'known/NetworkRule',
            count: 5,
            issue: KnownIssue.V6Architecture,
        }];
        expect(counts.records(known).map(({ family, count, issue }) => ({ family, count, issue }))).toEqual([
            { family: 'known/NetworkRule', count: 1, issue: KnownIssue.V6Architecture },
            { family: 'new/NetworkRule', count: 1, issue: KnownIssue.LibraryDefect },
        ]);
    });

    it('keeps corpus option scopes inside the corpus namespace', () => {
        const differences = new ViolationCounts().differences(':default/');
        expect(differences.length).toBeGreaterThan(0);
        expect(differences.every((difference) => difference.includes('|corpus:'))).toBe(true);
        expect(ViolationCounts.matchesScope('fuzz:random:default/NetworkRule', ':default/')).toBe(false);
    });

    it('creates deterministic signatures', () => {
        const first = InvariantChecker.violation(InvariantId.RoundTrip, 'NetworkRule', '"abc" at 123');
        const second = InvariantChecker.violation(InvariantId.RoundTrip, 'NetworkRule', '"xyz" at 987');
        expect(first.signature).toBe(second.signature);
    });

    it('keeps edit classes in structurally different signatures', () => {
        const insertion = InvariantChecker.violation(InvariantId.RoundTrip, 'NetworkRule', '"abc" -> "abcd"');
        const substitution = InvariantChecker.violation(InvariantId.RoundTrip, 'NetworkRule', '"abc" -> "xyz"');
        expect(insertion.signature).not.toBe(substitution.signature);
    });

    it.each([
        ['bc', 'leading-deletion'],
        ['zabc', 'leading-insertion'],
        ['azbc', 'middle-insertion'],
        ['ac', 'middle-deletion'],
        ['abcd', 'trailing-insertion'],
        ['ab', 'trailing-deletion'],
    ])('classifies the contiguous edit from abc to %s', (actual, editClass) => {
        const violation = InvariantChecker.violation(
            InvariantId.RoundTrip,
            'NetworkRule',
            `${JSON.stringify('abc')} -> ${JSON.stringify(actual)}`,
        );
        expect(violation.signature).toContain(editClass);
    });

    it('separates all 16 former edit-signature collisions', () => {
        const cases: [string, string, string][] = [
            ['NetworkRule', 'abc', 'bc'],
            ['NetworkRule', 'abc', 'zabc'],
            ['NetworkRule', 'abc', 'azbc'],
            ['NetworkRule', 'abc', 'ac'],
            ['NetworkRule', 'abc', 'abcd'],
            ['NetworkRule', 'abc', 'ab'],
            ['NetworkRule', '||example.com^$script', '||example.com^$scrip'],
            ['NetworkRule', '||example.com^$domain=a.com', '||example.com^$domain=a.co'],
            ['NetworkRule', '||example.com^$script', '||example.com^$domain'],
            ['NetworkRule', '||example.com^$domain=a.com', '||example.com^$domain=b.com'],
            ['NetworkRule', '||example.com^$script', '||other.com^$script'],
            ['CssInjectionRule', 'example.com#$#.ad { color: red; }', 'example.com#$#.ad { color: red }'],
            ['CssInjectionRule', 'example.com#$#.ad { color: red; }', 'example.com#$#.banner { color: red; }'],
            ['CssInjectionRule', 'example.com#$#.ad { color: red; }', 'example.com#$#.ad { color: blue; }'],
            ['CommentRule', '! hello', '! goodbye'],
            ['ScriptletInjectionRule', 'example.com##+js(set-constant)', 'example.com##+js(no-set-timeout)'],
        ];
        const signatures = cases.map(([type, expected, actual]) => InvariantChecker.violation(
            InvariantId.RoundTrip,
            type,
            `${JSON.stringify(expected)} -> ${JSON.stringify(actual)}`,
        ).signature);
        expect(new Set(signatures).size).toBe(cases.length);
    });

    it.each([
        ['||example.com^$script', '||example.com^script'],
        ['||example.com^$script', '||example.com$script'],
    ])('classifies the edit from %s to %s at the modifier separator', (expected, actual) => {
        const violation = InvariantChecker.violation(
            InvariantId.RoundTrip,
            'NetworkRule',
            `${JSON.stringify(expected)} -> ${JSON.stringify(actual)}`,
        );
        expect(violation.signature).toContain('middle-deletion@modifier-separator');
    });

    it('keeps a pattern edit that does not touch the modifier separator', () => {
        const violation = InvariantChecker.violation(
            InvariantId.RoundTrip,
            'NetworkRule',
            `${JSON.stringify('||example.com^$script')} -> ${JSON.stringify('||example.co^$script')}`,
        );
        expect(violation.signature).toContain('middle-deletion@network-pattern');
    });

    it('accepts the produced attribute-selector shape', () => {
        const input = "[foo='bar' i]";
        const ast = parseSelectorComponent(input);
        const violations = InvariantChecker.checkTree(ast, { source: input, locations: false });
        expect(violations.filter((violation) => violation.invariant === InvariantId.Signature)).toEqual([]);
    });

    it.each([
        'example.com##body:not(:matches-media((min-width: 750px))):style(color: red)',
        'example.com##body:not(:matches-media((min-width: 750px))):remove()',
    ])('accepts negated media-query body shapes for %s', (input) => {
        const ast = parseAst(input, { bodies: { selectors: true, declarations: true, html: true } });
        const violations = InvariantChecker.checkTree(ast, { source: input, locations: false });
        expect(violations.filter((violation) => violation.invariant === InvariantId.Signature)).toEqual([]);
    });

    it('accepts UboSelector with selector and optional modifiers', () => {
        const selector = { type: 'Value', value: '.ad' } as const;
        const withoutModifiers = { type: 'UboSelector', selector };
        const withModifiers = {
            type: 'UboSelector',
            selector,
            modifiers: { type: 'ModifierList', children: [] },
        };
        for (const root of [withoutModifiers, withModifiers]) {
            const violations = InvariantChecker.checkTree(root, { source: '', locations: false });
            expect(violations.filter((violation) => violation.invariant === InvariantId.Signature)).toEqual([]);
        }
    });

    it('rejects invalid roots and active cycles without rejecting shared acyclic objects', () => {
        for (const root of [null, undefined, [], 'rule']) {
            const violations = InvariantChecker.checkTree(root, { source: '', locations: false });
            expect(violations.map((violation) => violation.invariant)).toContain(InvariantId.PlainAst);
        }
        const cyclic: Record<string, unknown> = { type: 'Value', value: 'x' };
        cyclic.self = cyclic;
        const cyclicViolations = InvariantChecker.checkTree(cyclic, { source: 'x', locations: false });
        expect(cyclicViolations.map((violation) => violation.invariant)).toContain(InvariantId.PlainAst);
        const shared = { value: 'shared' };
        const acyclicViolations = InvariantChecker.checkTree(
            { left: shared, right: shared },
            { source: '', locations: false },
        );
        expect(acyclicViolations.map((violation) => violation.invariant)).not.toContain(InvariantId.PlainAst);
    });

    it('keeps rule checks safe on cycles and permits shared acyclic nodes', () => {
        const cyclic = parseAst('||example.com^') as AnyRule & Record<string, unknown>;
        cyclic.self = cyclic;
        const result = InvariantChecker.checkRule(cyclic, {
            source: '||example.com^',
            locations: false,
            reparse: (text) => parseAst(text),
        });
        const invariants = result.violations.map((violation) => violation.invariant);
        expect(invariants).toContain(InvariantId.PlainAst);
        expect(invariants).toContain(InvariantId.Walk);
        expect(invariants).toContain(InvariantId.Clone);

        const sharedRule = parseAst('! shared');
        const sharedList = parseList('! one\n! two');
        sharedList.children = [sharedRule, sharedRule];
        expect(InvariantChecker.checkTree(sharedList, { source: '! shared', locations: false })).toEqual([]);
        expect(InvariantChecker.checkWalk(sharedList)).toEqual([]);
        expect(InvariantChecker.checkClone(sharedList)).toEqual([]);
    });

    it('checks a shared located node against each current parent', () => {
        const shared = {
            type: 'Value', value: 'x', start: 1, end: 2,
        };
        const root = {
            left: {
                type: 'Value', value: 'left', start: 0, end: 3, child: shared,
            },
            right: {
                type: 'Value', value: 'right', start: 2, end: 3, child: shared,
            },
        };
        const violations = InvariantChecker.checkTree(root, { source: 'abcd', locations: true });
        const locations = violations.filter((violation) => violation.invariant === InvariantId.Locations);
        expect(locations).toHaveLength(1);
        expect(locations[0].detail).toContain('$.right.child');

        root.right.start = 0;
        const valid = InvariantChecker.checkTree(root, { source: 'abcd', locations: true });
        expect(valid.filter((violation) => violation.invariant === InvariantId.Locations)).toEqual([]);
    });

    it('walks and clones filter lists and standalone component roots', () => {
        const roots: AnyNode[] = [
            parseList('! one\n! two'),
            parseAppComponent('Example.exe|~Bad.exe'),
            parseMethodComponent('get|~post'),
            parseStealthComponent('referrer|~dpi'),
            parseDomainComponent('example.com|~example.org'),
            parseSelectorComponent('.ad, #banner'),
            parseDeclarationComponent('color: red;'),
            parseLogicalComponent('adguard && !adguard_ext_safari'),
        ];
        for (const root of roots) {
            expect(InvariantChecker.checkWalk(root), root.type).toEqual([]);
            expect(InvariantChecker.checkClone(root), root.type).toEqual([]);
        }
    });

    it('dispatches every public parser result and component clone correctly', () => {
        const rule = parseAst('||example.com^');
        expect(InvariantChecker.checkClone(rule)[0]?.detail).not.toContain('Unknown rule category');
        const listRoots = [
            parseDomainComponent('example.com|~example.org'),
            parseAppComponent('Example.exe|~Bad.exe'),
            parseMethodComponent('get|~post'),
            parseStealthComponent('referrer|~dpi'),
        ];
        const publicRoots: AnyNode[] = [parseList('! one\n! two'), ...listRoots];
        for (const root of publicRoots) {
            expect(InvariantChecker.checkClone(root), root.type).toEqual([]);
        }

        const modifier = parseModifierComponent('domain=example.com');
        expect(InvariantChecker.checkClone(modifier)[0]?.detail).not.toContain('Unknown rule category');

        const parameter = parseParameterComponent("'set-constant'", ParameterComponentDialect.Ubo).children[0];
        expect(parameter).not.toBeNull();
        expect(InvariantChecker.checkClone(parameter!)).toEqual([]);
        for (const root of listRoots) {
            for (const child of root.children) {
                expect(InvariantChecker.checkClone(child), child.type).toEqual([]);
            }
        }
    });
});
