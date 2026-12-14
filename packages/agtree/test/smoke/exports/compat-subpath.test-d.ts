import { expectAssignable } from 'tsd';

import { RuleParser, defaultParserOptions } from '@adguard/agtree/compat';

// The v4 shim is importable from its own subpath.
expectAssignable<typeof RuleParser>(RuleParser);
expectAssignable<object>(defaultParserOptions);

// ... and still from the `./parser` subpath, which `@adguard/scriptlets` v2
// imports the shim from. It is deprecated there, not removed.
import {
    RuleParser as ParserFromParserSubpath,
    defaultParserOptions as DefaultsFromParserSubpath,
} from '@adguard/agtree/parser';

expectAssignable<typeof RuleParser>(ParserFromParserSubpath);
expectAssignable<object>(DefaultsFromParserSubpath);

void ParserFromParserSubpath;
void DefaultsFromParserSubpath;
