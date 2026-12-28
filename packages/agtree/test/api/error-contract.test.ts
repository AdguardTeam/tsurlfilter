import { describe, expect, it } from 'vitest';

import type { LimitName } from '../../contract';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { CapacityOverflowError } from '../../src/errors/capacity-overflow-error';

const MAX_TOKENS: LimitName = 'maxTokens';

describe('error of an exceeded limit', () => {
    it.fails('[v6-architecture] the parser throws it with a code — remove `fails` if this passes', () => {
        let thrown: unknown;
        try {
            new RuleParserPipeline({ tokenCapacity: 1, grow: false }).parse('||example.com^');
        } catch (error) {
            thrown = error;
        }

        expect(thrown).toMatchObject({ code: 'LimitExceeded', limit: MAX_TOKENS });
    });

    it.fails('[v6-architecture] has its limit, maximum and actual value — remove `fails` if this passes', () => {
        const error = new CapacityOverflowError('tokens', 1025, 1024) as unknown as Record<string, unknown>;

        expect(error).toMatchObject({
            code: 'LimitExceeded',
            limit: MAX_TOKENS,
            max: 1024,
            actual: 1025,
        });
    });
});
