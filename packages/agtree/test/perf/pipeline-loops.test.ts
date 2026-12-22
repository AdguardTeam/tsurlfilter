/* eslint-disable max-classes-per-file, class-methods-use-this, jsdoc/require-jsdoc */
import { describe, expect, it } from 'vitest';

import { PipelineLayer } from '../../scripts/perf/pipeline';
import { PipelineLoopFactory } from '../../scripts/perf/pipeline-loops';

class FakeTokenizer {
    public offset = 0;

    public tokenCount = 1;

    public source = '';

    public setSource(source: string): void {
        this.source = source;
    }

    public tokenize(): void {}

    public eof(): boolean {
        return true;
    }
}

class FakeRuleParser {
    public parseStructural(): { kind: number; ctx: object; isHostCandidate: boolean } {
        return { kind: 0, ctx: {}, isHostCandidate: false };
    }

    public parse(): { type: number } {
        return { type: 1 };
    }

    public parseFromCurrentCtx(): { type: number } {
        return { type: 1 };
    }
}

describe('prepared pipeline list loops', () => {
    it('processes every chunk in a requested range and accumulates totals', () => {
        const scanned: string[] = [];
        const parsed: string[] = [];
        const converted: string[] = [];
        const module = {
            RuleParserPipeline: FakeRuleParser,
            RuleKind: { Network: 0, Cosmetic: 1 },
            FilterListScanner: class {
                public scan(text: string, onRule: (kind: number) => void): void {
                    scanned.push(text);
                    onRule(0);
                }
            },
            FilterListPipeline: class {
                public parse(text: string): { children: number[] } {
                    parsed.push(text);
                    return { children: [1] };
                }
            },
            RawFilterListConverter: {
                convertToAdg(text: string): { converted: string; errors: string[] } {
                    converted.push(text);
                    return { converted: text, errors: [] };
                },
            },
        };
        const chunks = [
            { from: 0, to: 2, text: '! a\n! b' },
            { from: 2, to: 4, text: '||c\n||d' },
        ];
        const loops = PipelineLoopFactory.create(module as never, FakeTokenizer as never, [], chunks, 2);

        expect(loops.get(PipelineLayer.Scanner)!.run(0, 4)).toBe(4);
        expect(loops.get(PipelineLayer.ListParse)!.run(0, 4)).toBe(4);
        expect(loops.get(PipelineLayer.Conversion)!.run(2, 4)).toBe('||c\n||d'.length + 1);
        expect(scanned).toEqual(['! a\n! b', '||c\n||d']);
        expect(parsed).toEqual(['! a\n! b', '||c\n||d']);
        expect(converted).toEqual(['||c\n||d']);
    });
});
