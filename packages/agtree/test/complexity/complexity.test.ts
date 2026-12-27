import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { measureOperations } from '../setup/measure-operations';

import { COMPLEXITY_SHAPES } from './shapes';

describe('deterministic parser complexity', () => {
    test('every shape has its own id and only one is quadratic', () => {
        expect(new Set(COMPLEXITY_SHAPES.map(({ id }) => id)).size).toBe(COMPLEXITY_SHAPES.length);
        expect(COMPLEXITY_SHAPES.filter(({ quadraticMetric }) => quadraticMetric)).toHaveLength(1);
    });

    test('the source step counter is installed', () => {
        expect(measureOperations(() => new RuleParserPipeline().parse('||example.com^'))).toBeGreaterThan(10);
    });
});
