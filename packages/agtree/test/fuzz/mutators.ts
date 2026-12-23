import { type SeededRandom } from './random';

/**
 * Fifteen deterministic mutation operators.
 */
export enum MutationOperator {
    CharacterInsert = 'char-insert',
    CharacterDelete = 'char-delete',
    CharacterReplace = 'char-replace',
    CharacterSwap = 'char-swap',
    TokenDuplicate = 'token-duplicate',
    TokenDelete = 'token-delete',
    TokenSwap = 'token-swap',
    SeparatorSwap = 'separator-swap',
    ListSeparatorSwap = 'list-separator-swap',
    WhitespaceInject = 'whitespace-inject',
    TruncateTail = 'truncate-tail',
    TruncateHead = 'truncate-head',
    SegmentDuplicate = 'segment-duplicate',
    DictionaryInsert = 'dictionary-insert',
    Crossover = 'crossover',
}

/**
 * Operator names in stable generation order.
 */
export const MUTATION_OPERATORS = Object.values(MutationOperator);

const ALPHABET = [
    '$', '#', ',', '(', ')', '"', "'", '\\', '[', ']', '{', '}', '|', '~', '@', ' ', '/', '!', '^', '=', ':',
    '+', '*', ';', '%', '?', '<', '>', '.', '-', '_', 'a', '0', 'é', '\u{1F600}',
];

const WHITESPACE = [' ', '\t', '\u00A0', '\uFEFF', '\u3000', '\r', '\f', '\v', '\n'];

const SEPARATORS = [
    '##', '#@#', '#?#', '#@?#', '#$#', '#@$#', '#$?#', '#@$?#', '#%#', '#@%#', '$$', '$@$',
    '##+js(', '#@#+js(', '##^', '#@#^',
];

const SEPARATOR_PATTERN = /#@?[$%?]{0,2}#(?:\+js\(|\^)?|\$@?\$/;
const LIST_SEPARATORS = [',', '|', ';', ' ', '$', '=', '~'];
const TOKEN_PATTERN = /(#@?[$%?]{0,2}#|\$@?\$|[$,|~=()[\]{}:;'"/\\^*!@+]|\s+)/;

const DICTIONARY = [
    '$domain=a.com|~b.com', ',important', '$script,third-party', '$replace=/a/b/', '$removeparam=/^a,b$/',
    '$replace=', ':style(color: red)', ':remove()', ':matches-path(/a)', ':matches-media((min-width: 1px))',
    ':has(> a)', ':not(', ':-abp-has(', ':contains(a)', '[$path=/a]', '[$domain=a.com,app=b]',
    "//scriptlet('a', 'b')", '+js(a, b)', '{ remove: true; }', '{ color: red !important; }',
    '@media (min-width: 1px) { a { color: red } }', '!+ NOT_OPTIMIZED PLATFORM(windows)',
    '!#if (adguard && !adguard_ext_safari)', '!#endif', '!#include a.txt', '!#safari_cb_affinity(all)',
    '[Adblock Plus 2.0; AdGuard]', '! Title: a', '! aglint-disable a', '127.0.0.1 a.com', '@@', '||', '^',
    '~', '*', '\\,', '\\$', '/a$/', "'", '"', '`',
];

/**
 * Text mutation implementations shared by the corpus and fuzzer.
 */
export class MutationOperators {
    /**
     * Applies one named mutation.
     *
     * @param operator Mutation operator.
     * @param random Case-local random generator.
     * @param text Input text.
     * @param other Second corpus line used by crossover.
     *
     * @returns Mutated text.
     */
    public static apply(
        operator: MutationOperator,
        random: SeededRandom,
        text: string,
        other: string,
    ): string {
        switch (operator) {
            case MutationOperator.CharacterInsert: {
                const index = random.integer(text.length + 1);
                return text.slice(0, index) + random.pick(ALPHABET) + text.slice(index);
            }
            case MutationOperator.CharacterDelete: {
                if (!text.length) { return text; }
                const index = random.integer(text.length);
                return text.slice(0, index) + text.slice(index + 1);
            }
            case MutationOperator.CharacterReplace: {
                if (!text.length) { return text; }
                const index = random.integer(text.length);
                return text.slice(0, index) + random.pick(ALPHABET) + text.slice(index + 1);
            }
            case MutationOperator.CharacterSwap: {
                if (text.length < 2) { return text; }
                const index = random.integer(text.length - 1);
                return text.slice(0, index) + text[index + 1] + text[index] + text.slice(index + 2);
            }
            case MutationOperator.TokenDuplicate: {
                const tokens = MutationOperators.tokens(text);
                if (!tokens.length) { return text; }
                const index = random.integer(tokens.length);
                tokens.splice(index, 0, tokens[index]);
                return tokens.join('');
            }
            case MutationOperator.TokenDelete: {
                const tokens = MutationOperators.tokens(text);
                if (!tokens.length) { return text; }
                tokens.splice(random.integer(tokens.length), 1);
                return tokens.join('');
            }
            case MutationOperator.TokenSwap: {
                const tokens = MutationOperators.tokens(text);
                if (tokens.length < 2) { return text; }
                const left = random.integer(tokens.length);
                const right = random.integer(tokens.length);
                [tokens[left], tokens[right]] = [tokens[right], tokens[left]];
                return tokens.join('');
            }
            case MutationOperator.SeparatorSwap: {
                const match = SEPARATOR_PATTERN.exec(text);
                if (!match) { return text; }
                return text.slice(0, match.index) + random.pick(SEPARATORS) + text.slice(match.index + match[0].length);
            }
            case MutationOperator.ListSeparatorSwap: {
                const indices: number[] = [];
                for (let index = 0; index < text.length; index += 1) {
                    if (LIST_SEPARATORS.includes(text[index])) { indices.push(index); }
                }
                if (!indices.length) { return text; }
                const index = random.pick(indices);
                return text.slice(0, index) + random.pick(LIST_SEPARATORS) + text.slice(index + 1);
            }
            case MutationOperator.WhitespaceInject: {
                const whitespace = random.pick(WHITESPACE);
                const where = random.integer(4);
                if (where === 0) { return whitespace + text; }
                if (where === 1) { return text + whitespace; }
                const index = random.integer(text.length + 1);
                return text.slice(0, index) + whitespace + text.slice(index);
            }
            case MutationOperator.TruncateTail:
                return text.length > 1 ? text.slice(0, 1 + random.integer(text.length - 1)) : text;
            case MutationOperator.TruncateHead:
                return text.length > 1 ? text.slice(1 + random.integer(text.length - 1)) : text;
            case MutationOperator.SegmentDuplicate: {
                if (text.length < 2) { return text; }
                const start = random.integer(text.length);
                const end = Math.min(text.length, start + 1 + random.integer(12));
                return text.slice(0, end) + text.slice(start, end) + text.slice(end);
            }
            case MutationOperator.DictionaryInsert: {
                const index = random.integer(text.length + 1);
                return text.slice(0, index) + random.pick(DICTIONARY) + text.slice(index);
            }
            case MutationOperator.Crossover: {
                const left = random.integer(text.length + 1);
                const right = random.integer(other.length + 1);
                return text.slice(0, left) + other.slice(right);
            }
            default: {
                const unhandled: never = operator;
                throw new Error(`Unknown mutation operator ${unhandled}`);
            }
        }
    }

    /**
     * Splits text into stable syntax tokens.
     *
     * @param text Input text.
     *
     * @returns Non-empty token strings.
     */
    private static tokens(text: string): string[] {
        return text.split(TOKEN_PATTERN).filter(Boolean);
    }
}
