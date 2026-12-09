import * as parser from '@adguard/agtree/parser';
import { StructuralRuleParser, DomainListParser } from '@adguard/agtree/parser';
import { ok } from 'assert';

// Ensure the names are exported.
// The `./parser` subpath was remapped in the AGTree v5 migration
// (parser-legacy → new structural parser), so it is smoke-tested explicitly.
ok(StructuralRuleParser.parse);
ok(DomainListParser.parse);

// The v4 compat shim is still exported here: `@adguard/scriptlets` v2 imports
// it from this subpath. New code should import it from
// `@adguard/agtree/compat` instead.
ok('RuleParser' in parser);
ok('defaultParserOptions' in parser);
ok(parser.RuleParser.parse);

console.log('Smoke test passed in parser.ts');
