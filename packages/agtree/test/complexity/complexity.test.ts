import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { measureOperations } from '../setup/measure-operations';

import { COMPLEXITY_SHAPES } from './shapes';

describe('deterministic parser complexity', () => {
    test('all 50 shapes are registered', () => {
        expect(COMPLEXITY_SHAPES).toHaveLength(50);
        expect(new Set(COMPLEXITY_SHAPES.map(({ id }) => id)).size).toBe(50);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => !quadraticMetric)).toHaveLength(47);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => quadraticMetric)).toHaveLength(3);
    });

    test('the source step counter is installed', () => {
        expect(measureOperations(() => new RuleParserPipeline().parse('||example.com^'))).toBeGreaterThan(10);
    });
});
