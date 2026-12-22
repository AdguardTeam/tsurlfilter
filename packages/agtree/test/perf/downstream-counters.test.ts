/* eslint-disable max-classes-per-file, class-methods-use-this --
 * Synthetic parser classes need only their public API.
 */

import { describe, expect, it } from 'vitest';

import { DownstreamCounters } from '../../scripts/perf/downstream-counters';

describe('downstream parser counters', () => {
    it('counts only the explicit count phase and leaves timed runs unaffected', () => {
        /**
         * Synthetic current pipeline with nested public calls.
         */
        class RuleParserPipeline {
            /**
             * Returns the prepared source.
             *
             * @param source Source text.
             *
             * @returns Source text.
             */
            public parseStructural(source: string): string {
                return source;
            }

            /**
             * Returns the source as a synthetic AST.
             *
             * @param source Source text.
             *
             * @returns Source text.
             */
            public parseFromCurrentCtx(source: string): string {
                return source;
            }

            /**
             * Runs nested structural and AST methods.
             *
             * @param source Source text.
             *
             * @returns Source text.
             */
            public parse(source: string): string {
                this.parseStructural(source);
                return this.parseFromCurrentCtx(source);
            }
        }
        const counters = DownstreamCounters.instrumentCurrent({ RuleParserPipeline });
        const parser = new RuleParserPipeline();

        parser.parse('||example.com^');
        parser.parseStructural('example.org##.banner');

        expect(counters.readAndReset()).toEqual({ structuralParses: 2, astBuilds: 1 });
        expect(counters.readAndReset()).toEqual({ structuralParses: 0, astBuilds: 0 });

        counters.disable();
        parser.parse('||timed.example.com^');
        expect(counters.readAndReset()).toEqual({ structuralParses: 0, astBuilds: 0 });

        counters.runEnabled(() => {
            parser.parse('||counted.example.com^');
            parser.parseStructural('counted.example.org##.banner');
        });
        expect(counters.readAndReset()).toEqual({ structuralParses: 2, astBuilds: 1 });

        parser.parse('||timed-after-count.example.com^');
        expect(counters.readAndReset()).toEqual({ structuralParses: 0, astBuilds: 0 });
    });

    it('fails explicitly when a required current instrumentation target is removed', () => {
        /**
         * Synthetic pipeline with a removed structural target.
         */
        class RuleParserPipeline {
            /**
             * Returns the source without structural parsing.
             *
             * @param source Source text.
             *
             * @returns Source text.
             */
            public parse(source: string): string {
                return source;
            }
        }

        expect(() => DownstreamCounters.instrumentCurrent({ RuleParserPipeline })).toThrow(/target|parseStructural/i);
    });

    it('fails explicitly when a required legacy parser target is renamed', () => {
        /**
         * Synthetic parser with a renamed required export.
         */
        class RenamedParser {
            /**
             * Returns the parsed source.
             *
             * @param source Source text.
             *
             * @returns Source text.
             */
            public static parse(source: string): string {
                return source;
            }
        }

        expect(() => DownstreamCounters.instrumentLegacy(
            { RuleParser: RenamedParser },
            { RuleParser: RenamedParser },
        )).toThrow(/target|NetworkRuleParser|CosmeticRuleParser/i);
    });

    it('counts each legacy parser call once even when root and parser entries share a class', () => {
        /**
         * Synthetic legacy static parser.
         */
        class RuleParser {
            /**
             * Returns the parsed source.
             *
             * @param source Source text.
             *
             * @returns Source text.
             */
            public static parse(source: string): string {
                return source;
            }
        }
        /**
         * Synthetic required network parser export.
         */
        class NetworkRuleParser extends RuleParser {}
        /**
         * Synthetic required cosmetic parser export.
         */
        class CosmeticRuleParser extends RuleParser {}
        const counters = DownstreamCounters.instrumentLegacy(
            { RuleParser, NetworkRuleParser, CosmeticRuleParser },
            { RuleParser, NetworkRuleParser, CosmeticRuleParser },
        );

        expect(RuleParser.parse('||example.com^')).toBe('||example.com^');
        expect(counters.readAndReset()).toEqual({ structuralParses: null, astBuilds: 1 });
    });
});
