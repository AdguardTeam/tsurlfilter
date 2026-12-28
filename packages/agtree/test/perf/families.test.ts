import { describe, expect, it } from 'vitest';

import { AgTreeFamilyClassifier } from '../../scripts/perf/agtree-family';
import {
    BENCHMARK_DATASET_FAMILIES,
    BenchmarkFamily,
    CoarseFamily,
    ConsensusClassifier,
} from '../../scripts/perf/families';
import { RegexFamilyHeuristic } from '../../scripts/perf/family-heuristic';
import { type AnyRule, CosmeticRuleType, RuleCategory } from '../../src/nodes';
import { SYNTAX_ADG } from '../../src/vocabulary/syntax-flags';

describe('benchmark family consensus', () => {
    it('accepts exact agreement and excludes other disagreements', () => {
        const plain = {
            coarse: CoarseFamily.Network,
            family: BenchmarkFamily.NetworkPlain,
            overlays: [],
        };
        const regex = {
            coarse: CoarseFamily.Network,
            family: BenchmarkFamily.NetworkRegex,
            overlays: [],
        };

        expect(ConsensusClassifier.resolve(plain, { ...plain })).toMatchObject({
            family: BenchmarkFamily.NetworkPlain,
            disputed: null,
        });
        expect(ConsensusClassifier.resolve(plain, {
            coarse: CoarseFamily.Network,
            family: BenchmarkFamily.NetworkModifier1,
            overlays: [],
        })).toMatchObject({ family: null });
        expect(ConsensusClassifier.resolve(plain, regex)).toMatchObject({
            family: null,
            disputed: 'net.plain|net.regex',
        });
    });

    it('uses uBO only to resolve regex-versus-plain network ties', () => {
        const plain = {
            coarse: CoarseFamily.Network,
            family: BenchmarkFamily.NetworkPlain,
            overlays: [],
        };
        const regex = {
            coarse: CoarseFamily.Network,
            family: BenchmarkFamily.NetworkRegex,
            overlays: [],
        };

        expect(ConsensusClassifier.resolve(plain, regex, {
            coarse: CoarseFamily.Network,
            regex: true,
        }).family).toBe(BenchmarkFamily.NetworkRegex);
        expect(ConsensusClassifier.resolve(regex, plain, {
            coarse: CoarseFamily.Network,
            regex: false,
        }).family).toBe(BenchmarkFamily.NetworkPlain);
        expect(ConsensusClassifier.resolve(regex, plain, {
            coarse: CoarseFamily.Comment,
            regex: false,
        }).family).toBeNull();
    });

    it('requires independent agreement for overlay membership', () => {
        const base = {
            coarse: CoarseFamily.Network,
            family: BenchmarkFamily.NetworkModifier1,
            overlays: [BenchmarkFamily.NetworkRedirect],
        };
        const result = ConsensusClassifier.resolve(base, {
            ...base,
            overlays: [BenchmarkFamily.NetworkCsp],
        });

        expect(result.family).toBe(BenchmarkFamily.NetworkModifier1);
        expect(result.overlays).toEqual([]);
        expect(result.overlayDisputed).toEqual([
            BenchmarkFamily.NetworkRedirect,
            BenchmarkFamily.NetworkCsp,
        ]);
    });

    it('accepts null slots in scriptlet parameter lists', () => {
        const node = {
            category: RuleCategory.Cosmetic,
            type: CosmeticRuleType.ScriptletInjectionRule,
            syntax: SYNTAX_ADG,
            exception: false,
            domains: { children: [] },
            body: {
                children: [{
                    children: [
                        { value: 'log', quoteType: 'single' },
                        null,
                        { value: 'argument', quoteType: 'single' },
                    ],
                }],
            },
        } as unknown as AnyRule;
        const classifier = new AgTreeFamilyClassifier({ parse: () => node });

        expect(() => classifier.classify("example.com#%#//scriptlet('log', , 'argument')")).not.toThrow();
        expect(classifier.classify("example.com#%#//scriptlet('log', , 'argument')").overlays)
            .toContain(BenchmarkFamily.ScriptletQuoted);
    });

    it('covers every primary family and overlay exactly once', () => {
        expect(new Set(BENCHMARK_DATASET_FAMILIES).size).toBe(BENCHMARK_DATASET_FAMILIES.length);
        expect(BENCHMARK_DATASET_FAMILIES).toEqual(expect.arrayContaining([
            BenchmarkFamily.Empty,
            BenchmarkFamily.ConfigComment,
            BenchmarkFamily.Invalid,
            BenchmarkFamily.NetworkHost,
            BenchmarkFamily.CosmeticElementHidingExtended,
            BenchmarkFamily.ScriptletAbp,
            BenchmarkFamily.NetworkDomains10,
            BenchmarkFamily.CosmeticModifiers,
            BenchmarkFamily.ScriptletArguments4,
            BenchmarkFamily.Long512,
            BenchmarkFamily.Long4096,
            BenchmarkFamily.NonAscii,
            BenchmarkFamily.InCondition,
            BenchmarkFamily.Hinted,
        ]));
        expect(BENCHMARK_DATASET_FAMILIES).toHaveLength(47);
    });
});

describe('independent regex heuristic', () => {
    it.each([
        ['', BenchmarkFamily.Empty],
        ['! ordinary comment', BenchmarkFamily.Comment],
        ['! Title: Example', BenchmarkFamily.Metadata],
        ['!+ PLATFORM(windows)', BenchmarkFamily.Hint],
        ['!#if adguard', BenchmarkFamily.Preprocessor],
        ['[Adblock Plus 2.0]', BenchmarkFamily.Agent],
        ['||example.com^', BenchmarkFamily.NetworkPlain],
        ['||example.com^$script', BenchmarkFamily.NetworkModifier1],
        ['||example.com^$script,image', BenchmarkFamily.NetworkModifier2To3],
        ['@@||example.com^', BenchmarkFamily.NetworkException],
        ['/example\\.com/', BenchmarkFamily.NetworkRegex],
        ['0.0.0.0 example.com', BenchmarkFamily.NetworkHost],
        ['##.advert', BenchmarkFamily.CosmeticElementHidingGeneric],
        ['example.com##.advert', BenchmarkFamily.CosmeticElementHidingSpecific],
        ['example.com#?#.advert:has-text(ad)', BenchmarkFamily.CosmeticElementHidingExtended],
        ['example.com#@#.advert', BenchmarkFamily.CosmeticElementHidingException],
        ['example.com#$#.advert { display: none; }', BenchmarkFamily.CosmeticCss],
        ['example.com$$script', BenchmarkFamily.CosmeticHtml],
        ["example.com#%#//scriptlet('log')", BenchmarkFamily.ScriptletAdg],
        ['example.com##+js(log)', BenchmarkFamily.ScriptletUbo],
        ["example.com#$#log 'arg'", BenchmarkFamily.ScriptletAbp],
        ["example.com#@%#//scriptlet('log')", BenchmarkFamily.ScriptletException],
    ])('classifies %s independently', (line, family) => {
        expect(RegexFamilyHeuristic.classify(line).family).toBe(family);
    });

    it('marks common overlays and obvious malformed input', () => {
        const long = `||example.com/${'é'.repeat(512)}^$replace=/a\\,b/`;
        expect(RegexFamilyHeuristic.classify(long).overlays).toEqual(expect.arrayContaining([
            BenchmarkFamily.Long512,
            BenchmarkFamily.NonAscii,
            BenchmarkFamily.NetworkReplace,
            BenchmarkFamily.NetworkEscapedDelimiter,
        ]));
        expect(RegexFamilyHeuristic.classify('example.com##').family).toBe(BenchmarkFamily.Invalid);
        expect(RegexFamilyHeuristic.classify('||example.com^$domain=').family).toBe(BenchmarkFamily.Invalid);
    });
});
