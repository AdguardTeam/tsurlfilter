/* eslint-disable no-underscore-dangle */
import { expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { measureOperations } from '../../setup/measure-operations';

test('the default project does not instrument source modules', () => {
    new RuleParserPipeline().parse('||example.com^');
    expect(globalThis.__agtreeOps?.n ?? 0).toBe(0);
    expect(measureOperations(() => new RuleParserPipeline().parse('||example.org^'))).toBe(0);
});
