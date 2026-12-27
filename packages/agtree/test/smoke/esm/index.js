import {
    cssPseudoClassesCompatibilityTable,
    CssPseudoClassArgumentType,
    modifiersCompatibilityTable,
    Platform,
    RuleParserPipeline,
} from '@adguard/agtree';
import { ok } from 'assert';
import { existsSync } from 'fs';

const pipeline = new RuleParserPipeline();
const ruleNode = pipeline.parse('||example.com^');

ok(ruleNode);

const modifierData = modifiersCompatibilityTable.get('third-party', Platform.AdgExtChrome);

ok(modifierData);

const pseudoClassData = cssPseudoClassesCompatibilityTable.get('contains', Platform.AdgExtChrome);

ok(pseudoClassData?.argumentType === CssPseudoClassArgumentType.Text);
ok(!existsSync(new URL('../../../dist/testing', import.meta.url)));
ok(!existsSync(new URL('../../../dist/types/testing', import.meta.url)));

console.log('Smoke test passed');
