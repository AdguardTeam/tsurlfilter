import { describe, expect, it } from 'vitest';

import { type AST_SCHEMA } from '../../src/ast/schema';
import {
    ALL_BODIES,
    parseAppComponent,
    parseAst,
    parseCssRuleFragment,
    parseList,
    parseMethodComponent,
    parseStealthComponent,
} from '../helpers/parse';

import { AstSchema, SCHEMA, SCHEMA_SIGNATURES } from './ast-schema';
import { InvariantChecker } from './invariants';
import { NODE_SIGNATURES } from './node-signatures';
import { LOCATED_AST, LOCATED_RULE } from './planned-located-ast';
import { SHAPE_SAMPLES } from './planned-shape-samples';

/**
 * Node types whose nodes have the planned shape today. All other types change with the new AST.
 */
const MATCHING_TYPES: ReadonlySet<string> = new Set<keyof typeof AST_SCHEMA>([
    'App',
    'AppList',
    'CssDeclaration',
    'DomainList',
    'FilterList',
    'HostnameList',
    'Method',
    'MethodList',
    'ModifierList',
    'Parameter',
    'ParameterList',
    'Parenthesis',
    'StealthOption',
    'StealthOptionList',
    'Variable',
]);

/**
 * Node types that need the new CSS and pattern parsers. The tests of these parsers will check their shape.
 */
const OTHER_PARSERS: ReadonlySet<string> = new Set<keyof typeof AST_SCHEMA>([
    'CssAtRule',
    'CssComment',
    'CssInvalid',
    'CssStylesheet',
    'NetworkPattern',
    'NetworkPatternDomainAnchor',
    'NetworkPatternStartAnchor',
    'NetworkPatternEndAnchor',
    'NetworkPatternWildcard',
    'NetworkPatternSeparator',
    'NetworkPatternVerbatim',
]);

/**
 * Node types whose text 5.x never parses: it keeps a selector list with a pseudo-element as `Raw`. The samples have
 * such a selector, so unlike the types in `OTHER_PARSERS`, these have a test of their shape. It fails until the parser
 * of selectors returns the node.
 */
const UNPARSED_TYPES: ReadonlySet<string> = new Set<keyof typeof AST_SCHEMA>(['CssPseudoElementSelector']);

/**
 * Node types that have another name in 5.x, with this name.
 */
const RENAMED_TYPES: ReadonlyMap<string, string> = new Map<keyof typeof AST_SCHEMA, string>([
    ['CssAttributeSelector', 'AttributeSelector'],
    ['CssClassSelector', 'ClassSelector'],
    ['CssComplexSelector', 'ComplexSelector'],
    ['CssIdSelector', 'IdSelector'],
    ['CssPseudoClassSelector', 'PseudoClassSelector'],
    ['CssSelectorCombinator', 'SelectorCombinator'],
    ['CssSelectorList', 'SelectorList'],
    ['CssTypeSelector', 'TypeSelector'],
]);

/**
 * Node types of 5.x that 6.0.0 does not have. Other nodes hold their data.
 */
const REMOVED_TYPES = ['CssAtRulePrelude', 'InvalidRuleError', 'UboSelector'];

/**
 * Collects every node of a tree by its type.
 *
 * @param value Part of a tree.
 * @param nodes Receives the nodes.
 */
function collect(value: unknown, nodes: Map<string, Record<string, unknown>[]>): void {
    if (typeof value !== 'object' || value === null) {
        return;
    }
    const node = value as Record<string, unknown>;
    if (typeof node.type === 'string') {
        nodes.set(node.type, [...nodes.get(node.type) ?? [], node]);
    }
    Object.values(value).forEach((child) => collect(child, nodes));
}

/**
 * Parses all samples with parsed and with unparsed components.
 *
 * @returns Nodes by type.
 */
function parseSamples(): Map<string, Record<string, unknown>[]> {
    const nodes = new Map<string, Record<string, unknown>[]>();
    for (const bodies of [{}, ALL_BODIES]) {
        const options = { locations: true, hostRules: true, bodies };
        for (const sample of SHAPE_SAMPLES) {
            collect(parseAst(sample, options), nodes);
        }
    }
    collect(parseAst('||example.com^', { ignoreNetwork: true }), nodes);
    collect(parseList('||example.com^$\n', { locations: true }, true), nodes);
    // The parser of 5.x for whole CSS rules is not used for the rules of a filter list.
    collect(parseCssRuleFragment('.ad { color: red }'), nodes);
    // The values of these modifiers stay `Raw` in a rule, so their nodes come from the component parsers.
    collect(parseAppComponent('com.example.app|~example.exe'), nodes);
    collect(parseMethodComponent('get|~post'), nodes);
    collect(parseStealthComponent('referrer|xclientdata'), nodes);
    return nodes;
}

describe('planned shape of the nodes', () => {
    const nodes = parseSamples();

    it('the samples contain every node type of the schema that 5.x has', () => {
        const missing = Object.keys(SCHEMA).filter((type) => !nodes.has(type));

        expect(missing.sort()).toEqual([...OTHER_PARSERS, ...UNPARSED_TYPES, ...RENAMED_TYPES.keys()].sort());
    });

    it.each([...RENAMED_TYPES])('%s is %s in 5.x', (_, oldName) => {
        expect(nodes.has(oldName)).toBe(true);
    });

    it('every old name belongs to one type and is gone in 6.0.0', () => {
        const oldNames = [...RENAMED_TYPES.values()];

        expect(new Set(oldNames).size).toBe(oldNames.length);
        expect(oldNames.filter((name) => Object.hasOwn(SCHEMA, name))).toEqual([]);
    });

    it('every node type of 5.x is in the schema, renamed or removed', () => {
        const known = new Set([...Object.keys(SCHEMA), ...RENAMED_TYPES.values()]);

        expect(Object.keys(NODE_SIGNATURES).filter((type) => !known.has(type)).sort()).toEqual(REMOVED_TYPES);
    });

    for (const type of Object.keys(SCHEMA).filter((name) => !OTHER_PARSERS.has(name))) {
        const check = (): void => {
            expect(nodes.has(type)).toBe(true);
            expect(nodes.get(type)?.flatMap((node) => AstSchema.checkNode(node))).toEqual([]);
        };
        if (MATCHING_TYPES.has(type)) {
            it(`${type} has the planned shape`, check);
        } else {
            it.fails(`[v6-architecture] ${type} has the planned shape — add it to MATCHING_TYPES if fixed`, check);
        }
    }

    it('the located example follows the schema', () => {
        const located = new Map<string, Record<string, unknown>[]>();
        collect(LOCATED_AST, located);
        const getText = ({ start, end }: Record<string, unknown>): string => (
            LOCATED_RULE.slice(Number(start), Number(end))
        );
        const getTexts = (type: string): string[] => (located.get(type) ?? []).map(getText);
        const texts = [...located.get('Value') ?? [], ...located.get('Raw') ?? []];

        expect([...located.values()].flat().flatMap((node) => AstSchema.checkNode(node))).toEqual([]);
        expect(InvariantChecker.checkTree(LOCATED_AST, {
            source: LOCATED_RULE,
            locations: true,
            signatures: SCHEMA_SIGNATURES,
        })).toEqual([]);
        expect(texts.map(getText))
            .toEqual(texts.map(({ value }) => value));
        expect(getTexts('Modifier')).toEqual(['script', '~third-party', 'domain=a.com|~b.com']);
        expect(getTexts('ModifierList')).toEqual(['script,~third-party,domain=a.com|~b.com']);
    });

    it.fails('[v6-architecture] the parser returns the located example', () => {
        expect(parseAst(LOCATED_RULE, { locations: true })).toEqual(LOCATED_AST);
    });
});
