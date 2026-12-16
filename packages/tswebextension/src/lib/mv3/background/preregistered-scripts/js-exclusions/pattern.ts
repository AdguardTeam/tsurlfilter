import { SimpleRegex } from '@adguard/tsurlfilter';

import { type PatternParse, PatternReach } from './types';

/**
 * Separator between the scheme and the authority of an absolute pattern.
 */
const SCHEME_SEPARATOR = '://';

/**
 * Prefix of the protocol-relative form `//host…`.
 */
const PROTOCOL_RELATIVE = '//';

/**
 * A pattern that starts with a scheme, with a wildcard scheme or with the
 * protocol-relative `//`. A pattern without `|` is a substring search whatever
 * the scheme, so all of them are read the same way.
 */
const SCHEME_PREFIX = /^(?:[\w*+.-]*:\/\/|\/\/)/;

/**
 * Schemes a preregistered document can be loaded over: the registration uses
 * the `*` scheme wildcard, so an exclusion anchored to one of them still lies
 * inside its `matches`.
 */
const DOCUMENT_SCHEMES = new Set(['http', 'https']);

/**
 * Scheme wildcard of an exclusion that covers both document schemes.
 */
export const ANY_SCHEME = '*';

/**
 * Narrows a `|`-anchored scheme to the document schemes it matches.
 *
 * The engine expands `*` in a scheme to `.*`, so `|*://`, `|http*://` and
 * `|h*ps://` all reach a document, while a literal scheme reaches one only when
 * it is http or https.
 *
 * @param rawScheme Scheme as written, possibly with `*`.
 *
 * @returns `*` when both document schemes match, the single scheme when only
 * one does, `undefined` when none can.
 */
const narrowDocumentScheme = (rawScheme: string): string | undefined => {
    const scheme = rawScheme.toLowerCase();
    const glob = new RegExp(
        `^${scheme.split('*').map((part) => SimpleRegex.escapeRegexSpecials(part)).join('.*')}$`,
    );
    const matched = [...DOCUMENT_SCHEMES].filter((candidate) => glob.test(candidate));

    if (matched.length === 0) {
        return undefined;
    }

    return matched.length === DOCUMENT_SCHEMES.size ? ANY_SCHEME : matched[0];
};

/**
 * Reads what a pattern can reach: `||host…`, `|scheme://host…`, `://host…`,
 * `scheme://host…`, `*://host…` and `//host…` are read for a host. A bare
 * token (optionally preceded by a dot) is read as a host if it has multiple
 * nonempty labels of `\w`, `*`, `%`, `-`, or is a nonempty token of those
 * characters followed by `:`, `/`, `^`, `?` or `#`. Only `||host…` and
 * `|scheme://host…` pin the host; the other forms are substring searches.
 * Bare single-label tokens and bare tokens followed by `:` retain a hostless
 * fallback when their scope is `Other`.
 *
 * The scheme of a `|`-anchored pattern is decided here and nowhere else: a
 * document is loaded over http(s) only, so an anchor to another scheme, to a
 * protocol-relative prefix or to a path can never match one. A wildcard scheme
 * is narrowed to the document schemes it matches, because the engine expands
 * its `*` to `.*`.
 *
 * @param pattern Rule pattern.
 *
 * @returns What the pattern reaches (see {@link PatternParse}).
 */
export const parsePattern = (pattern: string): PatternParse => {
    let rest: string;
    let allowSubdomains = false;
    let scheme = ANY_SCHEME;
    let rawScheme = ANY_SCHEME;
    let anchored = true;
    let hostlessFallback = false;

    if (pattern.startsWith(SimpleRegex.MASK_START_URL)) {
        rest = pattern.slice(SimpleRegex.MASK_START_URL.length);
        allowSubdomains = true;
    } else if (pattern.startsWith(SimpleRegex.MASK_PIPE)) {
        const pipeAnchored = pattern.slice(SimpleRegex.MASK_PIPE.length);

        // A document URL starts with its scheme, so neither a path nor a
        // protocol-relative prefix can start one.
        if (pipeAnchored.startsWith('/')) {
            return { kind: PatternReach.Unreachable };
        }

        const schemeIndex = pipeAnchored.indexOf(SCHEME_SEPARATOR);
        if (schemeIndex < 0) {
            // Plain text: `|http` prefixes every http(s) URL, so it reaches
            // any page while naming no host.
            return { kind: PatternReach.Hostless };
        }

        rawScheme = pipeAnchored.slice(0, schemeIndex);

        const narrowed = narrowDocumentScheme(rawScheme);
        if (narrowed === undefined) {
            return { kind: PatternReach.Unreachable };
        }
        scheme = narrowed;

        rest = pipeAnchored.slice(schemeIndex + SCHEME_SEPARATOR.length);
    } else if (SCHEME_PREFIX.test(pattern)) {
        // `://host…`, `scheme://host…`, a wildcard scheme (`*://`, `http*://`)
        // and the protocol-relative `//host…` are substring searches: the
        // engine tests the text against the whole URL, so it also matches the
        // same text inside the query of another page of the host. A wildcard
        // scheme reaches a document too, so it must not be read as a host-less
        // pattern that applies nothing.
        anchored = false;
        const separatorIndex = pattern.indexOf(SCHEME_SEPARATOR);
        rawScheme = separatorIndex < 0 ? ANY_SCHEME : pattern.slice(0, separatorIndex);
        rest = pattern.slice(separatorIndex < 0
            ? PROTOCOL_RELATIVE.length
            : separatorIndex + SCHEME_SEPARATOR.length);
    } else {
        // A bare `host/path` or `.host/path` is a substring search, not a host
        // anchor: the same text can sit inside a longer host or a query. The
        // leading dot is not special in the engine either, it is part of the
        // substring, so it still requires a label before the host part.
        anchored = false;
        // A boundary lets a single-label host or a host with a port name the
        // registration too; a lone word without one stays a host-less pattern.
        // The leading dot is stripped only to read the host token.
        const bare = pattern.startsWith('.') ? pattern.slice(1) : pattern;
        const [firstToken = ''] = bare.split(/[:/^?#]/);
        const boundary = bare[firstToken.length];
        const multiLabelHost = /^[\w*%-]+(\.[\w*%-]+)+$/.test(firstToken);
        if (!multiLabelHost && !(boundary && /^[\w*%-]+$/.test(firstToken))) {
            return { kind: PatternReach.Hostless };
        }
        // A bare pattern is a substring search, so its text may occur in another
        // host's URL. Retain hostless handling for single-label and colon-delimited
        // tokens when the host token does not reach the hostname.
        hostlessFallback = !multiLabelHost || boundary === ':';
        rest = bare;
    }

    const host = rest.split(/[:/^?#]/)[0];
    if (!host) {
        return { kind: PatternReach.Hostless };
    }

    return {
        kind: PatternReach.Host,
        host: {
            host,
            allowSubdomains,
            rest: rest.slice(host.length),
            scheme,
            rawScheme,
            anchored,
            hostlessFallback,
        },
    };
};
