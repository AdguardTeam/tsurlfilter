import * as compat from '@adguard/agtree/compat';
import { ok } from 'assert';

// The v4 shim has its own subpath; `./parser` re-exports it only for
// `@adguard/scriptlets` v2, which imports it from there.
ok(compat.RuleParser.parse);
ok(compat.defaultParserOptions);

const rule = compat.RuleParser.parse('||example.com^');
ok(rule?.type === 'NetworkRule');

console.log('Smoke test passed in compat.ts');
