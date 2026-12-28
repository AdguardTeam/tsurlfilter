import { createParserContext, initParserContext, type ParserContext } from '../../src/structural/context';
import { Tokenizer } from '../../src/tokenizer/tokenizer';

const TOKEN_CAPACITY = 1024;

/**
 * Tokenizes a source into a new parser context, for tests that call the parser of a part of a rule.
 *
 * @param source Source to tokenize.
 * @param minDataSlots Minimum length of the data buffer.
 *
 * @returns Initialized parser context.
 */
export function createTokenizedContext(source: string, minDataSlots = 0): ParserContext {
    const tokenizer = new Tokenizer(TOKEN_CAPACITY);
    tokenizer.setSource(source);
    const ctx = createParserContext(TOKEN_CAPACITY);
    if (ctx.data.length < minDataSlots) {
        ctx.data = new Int32Array(minDataSlots);
    }
    initParserContext(ctx, source, tokenizer);
    return ctx;
}
