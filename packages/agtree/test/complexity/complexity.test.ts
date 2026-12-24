import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { measureOperations } from '../setup/measure-operations';

import { COMPLEXITY_SHAPES } from './shapes';

describe('deterministic parser complexity', () => {
    test('all 57 shapes are registered', () => {
        expect(COMPLEXITY_SHAPES).toHaveLength(57);
        expect(new Set(COMPLEXITY_SHAPES.map(({ id }) => id)).size).toBe(57);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => !quadraticMetric)).toHaveLength(54);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => quadraticMetric)).toHaveLength(3);
    });

    test('the source step counter is installed', () => {
        expect(measureOperations(() => new RuleParserPipeline().parse('||example.com^'))).toBeGreaterThan(10);
    });
});
