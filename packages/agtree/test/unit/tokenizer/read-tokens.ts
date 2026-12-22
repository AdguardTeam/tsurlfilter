import type { TokenType } from '../../../src/tokenizer/token-types';
import type { Tokenizer } from '../../../src/tokenizer/tokenizer';

/**
 * Token type and its source text.
 */
export type Token = [type: TokenType, value: string];

/**
 * Reads the tokens of the last tokenizer run.
 *
 * @param tokenizer Tokenizer to read.
 * @param start Source offset where the run started.
 *
 * @returns Tokens in source order.
 */
export function readTokens(tokenizer: Tokenizer, start = 0): Token[] {
    const tokens: Token[] = [];
    let tokenStart = start;
    for (let index = 0; index < tokenizer.tokenCount; index += 1) {
        const tokenEnd = tokenizer.ends[index];
        tokens.push([tokenizer.types[index], tokenizer.source.slice(tokenStart, tokenEnd)]);
        tokenStart = tokenEnd;
    }
    return tokens;
}
