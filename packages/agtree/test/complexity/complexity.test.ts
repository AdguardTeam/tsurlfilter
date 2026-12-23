import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { measureOperations } from '../setup/measure-operations';

import { COMPLEXITY_SHAPES } from './shapes';

describe('deterministic parser complexity', () => {
    test('all 18 linear and three quadratic shapes are registered', () => {
        expect(COMPLEXITY_SHAPES).toHaveLength(21);
        expect(new Set(COMPLEXITY_SHAPES.map(({ id }) => id)).size).toBe(21);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => !quadraticMetric)).toHaveLength(18);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => quadraticMetric)).toHaveLength(3);
    });

    test('the source step counter is installed', () => {
        expect(measureOperations(() => new RuleParserPipeline().parse('||example.com^'))).toBeGreaterThan(10);
    });
});
