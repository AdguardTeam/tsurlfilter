/**
 * Shared sentinel strings used by the uBO canonical payload.
 */
export declare const UboCanonSentinel: Readonly<{
    NotExposed: '\u0000not-exposed';
    NotApplicable: '\u0000not-applicable';
}>;

/**
 * Canonical class names used by the uBO canonical payload.
 */
export declare const UboCanonClass: Readonly<{
    Comment: 'comment';
    Network: 'network';
    Cosmetic: 'cosmetic';
    Empty: 'empty';
    Ignored: 'ignored';
    Unknown: 'unknown';
}>;

/**
 * Canonical subtype names used by the uBO canonical payload.
 */
export declare const UboCanonSubtype: Readonly<{
    Comment: 'comment';
    Preparser: 'preparser';
    Hint: 'hint';
    Metadata: 'metadata';
    Network: 'network';
    Host: 'host';
    Elemhide: 'elemhide';
    Css: 'css';
    Scriptlet: 'scriptlet';
    Html: 'html';
    ResponseHeader: 'responseheader';
    Js: 'js';
}>;

/**
 * Canonical field names used by the uBO canonical payload.
 */
export declare const UboCanonField: Readonly<{
    Cls: 'cls';
    Subtype: 'subtype';
    Accepted: 'accepted';
    Exception: 'exception';
    NetPattern: 'net.pattern';
    NetIsRegex: 'net.isRegex';
    NetAnchors: 'net.anchors';
    NetModifiers: 'net.modifiers';
    NetTypes: 'net.types';
    NetDomainLists: 'net.domainLists';
    CosDomains: 'cos.domains';
    CosSeparator: 'cos.separator';
    CosBody: 'cos.body';
    CosStyle: 'cos.style';
    ScrName: 'scr.name';
    ScrArgsRaw: 'scr.argsRaw';
    ScrArgs: 'scr.args';
    ScrQuotes: 'scr.quotes';
    HtmlBody: 'html.body';
    RhHeader: 'rh.header';
    PreDirective: 'pre.directive';
    PreValue: 'pre.value';
}>;

/**
 * Parser values supplied by the sandbox child for one logical line.
 */
export interface UboCanonReader {
    /** Parsed kind. */
    kind: string;
    /** Parser flavor name, or null. */
    flavor: string | null;
    /** Whether uBO accepted the line. */
    accepted: boolean;
    /** Whether the line is an exception. */
    exception: boolean;
    /** Parser error code or thrown error name. */
    error: string | number | null;
    /** Whether uBO marked the line unsupported. */
    unsupported: boolean;
    /** Raw pattern anchors. */
    anchors?: { leftHostname: boolean; left: boolean; right: boolean };
    /** Raw pattern including anchors. */
    netPatternRaw?: string;
    /** Raw text after the network option anchor. */
    netOptionsRaw?: string;
    /** Raw option slices from parser option nodes. */
    netOptions?: string[];
    /** Raw cosmetic domain list. */
    cosmeticDomainsRaw?: string;
    /** Raw cosmetic separator. */
    cosmeticSeparator?: string;
    /** Raw cosmetic body. */
    cosmeticBodyRaw?: string;
    /** Raw HTML filtering body without the leading `^`. */
    htmlBodyRaw?: string;
    /** Response header name. */
    responseHeader?: string | null;
    /** Raw scriptlet argument text without delimiters. */
    scriptletArgsRaw?: string;
    /** Whether the anchor requires quoted arguments. */
    scriptletMustQuote?: boolean;
    /** Normalized scriptlet arguments. */
    scriptletArgs?: string[];
}

/**
 * Canonical payload emitted by the uBO sandbox child.
 */
export interface UboCanonicalPayload {
    /** Rule class. */
    cls: string;
    /** Rule subtype. */
    subtype: string;
    /** Whether the line is accepted. */
    accepted: boolean | string;
    /** Whether the rule is an exception. */
    exception: boolean | string;
    /** Raw network pattern. */
    'net.pattern': string;
    /** Whether the pattern is a regular expression. */
    'net.isRegex': boolean | string;
    /** Network anchor flags. */
    'net.anchors': { leftHostname: boolean; left: boolean; right: boolean } | string;
    /** Ordered raw modifiers. */
    'net.modifiers': [string, boolean, string | null][] | string;
    /** Content types exposed by option names. */
    'net.types': string[] | string;
    /** Ordered domain lists. */
    'net.domainLists': [string, [string, boolean][] | string][] | string;
    /** Ordered cosmetic domains. */
    'cos.domains': [string, boolean][] | string;
    /** Cosmetic separator as written. */
    'cos.separator': string;
    /** Raw cosmetic body. */
    'cos.body': string;
    /** CSS action components. */
    'cos.style': [string, string, string] | string;
    /** Scriptlet name. */
    'scr.name': string;
    /** Raw scriptlet arguments. */
    'scr.argsRaw': (string | null)[] | (string | null)[][] | string;
    /** Parsed scriptlet arguments. */
    'scr.args': (string | null)[] | (string | null)[][] | string;
    /** Quote characters for scriptlet arguments. */
    'scr.quotes': (string | null)[] | (string | null)[][] | string;
    /** Raw HTML filtering body. */
    'html.body': string;
    /** Response header name. */
    'rh.header': string;
    /** Preprocessor directive name. */
    'pre.directive': string;
    /** Raw preprocessor value. */
    'pre.value': string;
    /** Whether the line is unsupported. */
    unsupported?: boolean;
    /** Parser diagnostic. */
    error?: string;
}

/**
 * Raw uBO parser results converted to the shared canonical vocabulary.
 */
export declare class UboCanon {
    /** Builds one canonical record with shared sentinel defaults. */
    static record(text: string, read: UboCanonReader): UboCanonicalPayload;

    /** Creates the sentinel-default record. */
    static blank(): UboCanonicalPayload;

    /** Splits a domain list and keeps each regular expression as one item. */
    static domains(raw: string, separator: string): [string, boolean][];

    /** Splits an option list on top-level commas. */
    static splitList(raw: string): string[];

    /** Parses one raw option name, negation, and value. */
    static modifier(raw: string): { name: string; negated: boolean; value: string | null };
}
