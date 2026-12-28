/**
 * @file Constant values used by all parts of the library.
 */

// General
export const EMPTY = '';
export const SPACE = ' ';
export const TAB = '\t';

export const COLON = ':';
export const EXCLAMATION_MARK = '!';
export const COMMA = ',';
export const DOT = '.';
export const SEMICOLON = ';';

export const ASTERISK = '*';
export const AT_SIGN = '@';
export const CARET = '^';
export const DOLLAR_SIGN = '$';
export const EQUALS = '=';
export const HASHMARK = '#';
export const PIPE = '|';
export const PLUS = '+';
export const QUESTION_MARK = '?';
export const SLASH = '/';
export const UNDERSCORE = '_';

// Escape characters
export const BACKSLASH = '\\';
export const ESCAPE_CHARACTER = BACKSLASH;

// Byte order mark
export const BOM = '\uFEFF';

// Newlines
export const CR = '\r';
export const FF = '\f';
export const LF = '\n';
export const CRLF = CR + LF;
export const NEWLINE = LF;

// Quotes
export const BACKTICK_QUOTE = '`';
export const DOUBLE_QUOTE = '"';
export const SINGLE_QUOTE = '\'';

// Brackets
export const OPEN_PARENTHESIS = '(';
export const CLOSE_PARENTHESIS = ')';

export const OPEN_SQUARE_BRACKET = '[';
export const CLOSE_SQUARE_BRACKET = ']';

export const OPEN_CURLY_BRACKET = '{';
export const CLOSE_CURLY_BRACKET = '}';

// Letters used by other modules
export const SMALL_LETTER_A = 'a';
export const SMALL_LETTER_Z = 'z';

const SMALL_LETTER_D = 'd';
const SMALL_LETTER_G = 'g';
const SMALL_LETTER_I = 'i';
const SMALL_LETTER_M = 'm';
const SMALL_LETTER_S = 's';
const SMALL_LETTER_U = 'u';
const SMALL_LETTER_V = 'v';
const SMALL_LETTER_Y = 'y';

/**
 * Set of JavaScript regular expression flag letters, which may follow the
 * closing delimiter of a regexp literal, e.g. the `i` in `/example/i`.
 */
export const REGEXP_FLAGS = new Set([
    SMALL_LETTER_D,
    SMALL_LETTER_G,
    SMALL_LETTER_I,
    SMALL_LETTER_M,
    SMALL_LETTER_S,
    SMALL_LETTER_U,
    SMALL_LETTER_V,
    SMALL_LETTER_Y,
]);

export const CAPITAL_LETTER_A = 'A';
export const CAPITAL_LETTER_Z = 'Z';

// Numbers as strings
export const NUMBER_0 = '0';
export const NUMBER_9 = '9';

export const REGEX_MARKER = '/';

/**
 * Slash in a regular expression.
 */
export const ESCAPED_SLASH = ESCAPE_CHARACTER + SLASH;

export const ADG_SCRIPTLET_MASK = '//scriptlet';
export const UBO_SCRIPTLET_MASK = '+js';
export const UBO_SCRIPTLET_MASK_LEGACY = 'script:inject';
export const UBO_HTML_MASK = '^';
export const UBO_MATCHES_PATH_OPERATOR = 'matches-path';
export const UBO_RESPONSEHEADER_FN = 'responseheader';
export const ADG_PATH_MODIFIER = 'path';
export const ADG_DOMAINS_MODIFIER = 'domain';
export const ADG_APP_MODIFIER = 'app';
export const ADG_URL_MODIFIER = 'url';
export const ADG_REMOVEHEADER_MODIFIER = 'removeheader';
export const CSP_MODIFIER = 'csp';
export const DENYALLOW_MODIFIER = 'denyallow';
export const NETWORK_MODIFIER = 'network';
export const TO_MODIFIER = 'to';

// Modifiers are separated by ",". For example: "script,domain=example.com"
export const MODIFIERS_SEPARATOR = ',';
export const MODIFIER_ASSIGN_OPERATOR = '=';
export const NEGATION_MARKER = '~';

/**
 * The wildcard symbol — `*`.
 */
export const WILDCARD = ASTERISK;

/**
 * Suffix of a domain with any top-level domain, e.g. `example.*`.
 */
export const ANY_TLD_SUFFIX = DOT + WILDCARD;

/**
 * Classic domain separator.
 *
 * @example
 * ```adblock
 * ! Domains are separated by ",":
 * example.com,~example.org##.ads
 * ```
 */
export const COMMA_DOMAIN_LIST_SEPARATOR = ',';

/**
 * Modifier separator for $app, $denyallow, $domain, $method.
 *
 * @example
 * ```adblock
 * ! Domains are separated by "|":
 * ads.js^$script,domains=example.com|~example.org
 * ```
 */
export const PIPE_MODIFIER_SEPARATOR = '|';

// CSS
export const CSS_MEDIA_MARKER = '@media';
export const CSS_NOT_PSEUDO = 'not';
export const CSS_IMPORTANT = '!important';

export const HINT_MARKER = '!+';

export const NETWORK_RULE_EXCEPTION_MARKER = '@@';
export const NETWORK_RULE_SEPARATOR = '$';

export const PREPROCESSOR_MARKER = '!#';

export const SAFARI_CB_AFFINITY = 'safari_cb_affinity';
export const IF = 'if';
export const INCLUDE = 'include';

/**
 * Messages of list syntax errors.
 */
export const LIST_PARSE_ERROR_PREFIX = {
    EMPTY_ITEM: 'Empty value specified in the list',
    NO_ITEM_AFTER_NEGATION: 'Exception marker must be followed by a value',
    NO_MULTIPLE_NEGATION: 'Exception marker cannot be followed by another exception marker',
    NO_SEPARATOR_AFTER_NEGATION: 'Exception marker cannot be followed by a separator',
    NO_SEPARATOR_AT_THE_BEGINNING: 'Value list cannot start with a separator',
    NO_SEPARATOR_AT_THE_END: 'Value list cannot end with a separator',
    NO_WHITESPACE: 'White space is not allowed in the domain list',
    NO_WHITESPACE_AFTER_NEGATION: 'Exception marker cannot be followed by whitespace',
    UNCLOSED_REGEXP_LITERAL: 'Unclosed regexp literal, no closing delimiter found',
};
