import { type Request } from '../request';

import { SimpleRegex } from './simple-regex';

/**
 * A plain hostname without a path, a wildcard, an anchor, or a port.
 */
const PLAIN_HOSTNAME_REGEXP = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

/**
 * Removes the brackets of a bracketed IPv6 literal.
 *
 * @param hostname Hostname possibly written as a bracketed IPv6 literal.
 *
 * @returns Hostname without the surrounding brackets.
 */
const stripHostBrackets = (hostname: string): string => (
    hostname.startsWith('[') && hostname.endsWith(']')
        ? hostname.slice(1, -1)
        : hostname
);

/**
 * Rule pattern class.
 *
 * This class parses rule pattern text to simple fields.
 */
export class Pattern {
    /**
     * Original pattern text.
     */
    public readonly pattern: string;

    /**
     * Shortcut string.
     */
    public readonly shortcut: string;

    /**
     * If this pattern already prepared indicator.
     */
    private prepared: boolean | undefined;

    /**
     * Parsed hostname.
     */
    private hostname: string | undefined;

    /**
     * Parsed hostname port.
     */
    private port: string | undefined;

    /**
     * Parsed regex for the path after a domain-anchored host with a port.
     */
    private pathRegex: RegExp | undefined;

    /**
     * Parsed regular expression.
     */
    private regex: RegExp | undefined;

    /**
     * Invalid regex flag.
     */
    private regexInvalid: boolean | undefined;

    /**
     * Domain specific pattern flag.
     */
    private patternDomainSpecific: boolean | undefined;

    /**
     * Path-independent pattern flag.
     */
    private pathIndependent: boolean | undefined;

    /**
     * If true, pattern and shortcut are the same.
     * In this case, we don't actually need to use `matchPattern`
     * if shortcut was already matched.
     */
    private patternShortcut: boolean | undefined;

    /**
     * If pattern is match-case regex.
     */
    private readonly matchcase: boolean | undefined;

    /**
     * Constructor.
     *
     * @param pattern Pattern.
     * @param matchcase Flag for case-sensitive matching, default is false.
     */
    constructor(pattern: string, matchcase = false) {
        this.pattern = pattern;
        this.shortcut = SimpleRegex.extractShortcut(this.pattern);
        this.matchcase = matchcase;
    }

    /**
     * Checks if this rule pattern matches the specified request.
     *
     * @param request Request to check.
     * @param shortcutMatched If true, it means that the request already matches
     * this pattern's shortcut and we don't need to match it again.
     *
     * @returns True if pattern matches.
     */
    public matchPattern(request: Request, shortcutMatched: boolean): boolean {
        this.prepare();

        if (this.patternShortcut) {
            return shortcutMatched || this.matchShortcut(request.urlLowercase);
        }

        if (this.hostname) {
            // If we have a `||example.org^` rule, it's easier to match
            // against the request's hostname only without matching
            // a regular expression.
            const hostname = stripHostBrackets(request.hostname);
            const hostnameMatches = hostname === this.hostname
                || (// First light check without new string memory allocation
                    hostname.endsWith(this.hostname)
                    // Strict check
                    && hostname.endsWith(`.${this.hostname}`));
            if (!hostnameMatches) {
                return false;
            }
            if (this.port !== undefined) {
                const { port, path } = Pattern.parseUrlAuthority(request.url);
                if (port !== this.port) {
                    return false;
                }
                if (this.pathRegex) {
                    return this.pathRegex.test(path);
                }
            }
            return true;
        }

        // If the regular expression is invalid, just return false right away.
        if (this.regexInvalid || !this.regex) {
            return false;
        }

        // This is needed for DNS filtering only, not used in browser blocking.
        if (this.shouldMatchHostname(request)) {
            return this.regex.test(request.hostname);
        }

        // The engine matches the whole URL: a cut at a fixed length would let
        // an end-anchored pattern match at the cut and hide a match that sits
        // past it.
        return this.regex.test(request.url);
    }

    /**
     * Checks if this rule pattern matches the specified relative path string.
     * This method is used in cosmetic rules to implement the $path modifier matching logic.
     *
     * @param path Path to check.
     *
     * @returns True if pattern matches.
     */
    public matchPathPattern(path: string): boolean {
        this.prepare();

        if (this.hostname) {
            return false;
        }

        const pathIsEmptyString = this.pattern === '';
        // No-value $path should match root URL
        if (pathIsEmptyString && path === '/') {
            return true;
        }
        if (!pathIsEmptyString && this.patternShortcut) {
            return this.matchShortcut(path);
        }

        // If the regular expression is invalid, just return false right away.
        if (this.regexInvalid || !this.regex) {
            return false;
        }

        return this.regex.test(path);
    }

    /**
     * Simply checks if shortcut is a substring of the URL.
     *
     * @param str Shortcut to check.
     *
     * @returns True if the shortcut is a substring of the URL.
     */
    private matchShortcut(str: string): boolean {
        return str.indexOf(this.shortcut) >= 0;
    }

    /**
     * Prepares this pattern.
     */
    private prepare(): void {
        if (this.prepared) {
            return;
        }
        this.prepared = true;

        // If shortcut and pattern are the same, we don't need to actually compile
        // a regex and can simply use matchShortcut instead,
        // except for the $match-case modifier
        if (this.pattern === this.shortcut && !this.matchcase) {
            this.patternShortcut = true;
            return;
        }

        // Rules like `/example/*` are rather often in the real-life filters,
        // we might want to process them. `$match-case` keeps the regex: a
        // substring search would ignore the case.
        if (!this.matchcase
            && this.pattern.startsWith(this.shortcut)
            && this.pattern.length === this.shortcut.length + 1
            && this.pattern.endsWith('*')) {
            this.patternShortcut = true;
            return;
        }

        if (this.pattern.startsWith(SimpleRegex.MASK_START_URL)
            && this.pattern.endsWith(SimpleRegex.MASK_SEPARATOR)
            && this.pattern.indexOf('*') < 0
            && this.pattern.indexOf('/') < 0) {
            const hostname = this.pattern
                .slice(SimpleRegex.MASK_START_URL.length, this.pattern.length - SimpleRegex.MASK_SEPARATOR.length)
                .toLowerCase();
            const hostWithPort = SimpleRegex.parseHostWithPort(hostname);
            // `:digits` after pattern syntax, as in `||example.com^Path:8080^`,
            // is not a port, so the host part must be plain.
            if (hostWithPort && SimpleRegex.isPlainHost(hostWithPort.host)) {
                // `Request.hostname` has no port, so match the parsed host and port.
                this.hostname = stripHostBrackets(hostWithPort.host);
                this.port = hostWithPort.port;
                return;
            }
            if (SimpleRegex.isPlainHost(hostname)) {
                // DNS names are case-insensitive, so normalize the hostname
                // before matching. A bracketed IPv6 literal loses its brackets
                // to match the hostname parsed from the request URL.
                this.hostname = stripHostBrackets(hostname);
                return;
            }
        }

        const hostWithPortPath = Pattern.parseHostWithPortPath(this.pattern);
        if (hostWithPortPath) {
            this.hostname = hostWithPortPath.hostname;
            this.port = hostWithPortPath.port;
            this.pathRegex = new RegExp(
                SimpleRegex.patternToRegexp(`${SimpleRegex.MASK_PIPE}${hostWithPortPath.path}`),
                this.matchcase ? '' : 'i',
            );
            return;
        }

        this.compileRegex();
    }

    /**
     * Parses a domain-anchored pattern with a plain host and explicit port
     * followed by a path, such as `||example.com:8080/path`.
     *
     * @param pattern Pattern text.
     *
     * @returns Hostname, port and path, or null for another pattern.
     */
    private static parseHostWithPortPath(pattern: string): { hostname: string; port: string; path: string } | null {
        if (!pattern.startsWith(SimpleRegex.MASK_START_URL)) {
            return null;
        }

        const pathIndex = pattern.indexOf(SimpleRegex.MASK_BACKSLASH);
        if (pathIndex < 0) {
            return null;
        }

        const hostWithPort = pattern
            .slice(SimpleRegex.MASK_START_URL.length, pathIndex)
            .toLowerCase();
        const parsed = SimpleRegex.parseHostWithPort(hostWithPort);
        if (!parsed || !SimpleRegex.isPlainHost(parsed.host)) {
            return null;
        }

        return {
            hostname: stripHostBrackets(parsed.host),
            port: parsed.port,
            path: pattern.slice(pathIndex),
        };
    }

    /**
     * Extracts the port and the part after the authority from a URL.
     *
     * The scheme list mirrors `SimpleRegex.REGEX_START_URL`. For a scheme
     * outside `http(s)`/`ws(s)`, returns an empty port and the whole URL as
     * the path.
     *
     * @param url Request URL.
     *
     * @returns Port digits, or an empty string, and the URL without scheme and
     * authority, or the whole URL for another scheme.
     */
    private static parseUrlAuthority(url: string): { port: string; path: string } {
        const authority = /^(?:https?|wss?):\/\/(?:[^/\\?#]*@)?(?:\[[^\]]*\]|[^:/\\?#]*)(?::(\d+))?/i.exec(url);
        if (!authority) {
            return { port: '', path: url };
        }
        return {
            port: authority[1] ?? '',
            path: url.slice(authority[0].length),
        };
    }

    /**
     * Compiles this pattern regex.
     */
    private compileRegex(): void {
        const regexText = SimpleRegex.patternToRegexp(this.pattern);
        try {
            let flags = 'i';
            if (this.matchcase) {
                flags = '';
            }
            this.regex = new RegExp(regexText, flags);
        } catch (e) {
            this.regexInvalid = true;
        }
    }

    /**
     * Checks if we should match hostnames and not the URL
     * this is important for the cases when we use urlfilter for DNS-level blocking
     * Note, that even though we may work on a DNS-level, we should still sometimes match full URL instead.
     *
     * @param request Request to check.
     *
     * @returns True if the hostname should be matched.
     */
    private shouldMatchHostname(request: Request): boolean {
        if (!request.isHostnameRequest) {
            return false;
        }

        return !this.isPatternDomainSpecific();
    }

    /**
     * In case pattern starts with the following it targets some specific domain.
     *
     * @returns True if the pattern targets a specific domain.
     */
    public isPatternDomainSpecific(): boolean {
        if (this.patternDomainSpecific === undefined) {
            this.patternDomainSpecific = this.pattern.startsWith(SimpleRegex.MASK_START_URL)
                || this.pattern.startsWith('http://')
                || this.pattern.startsWith('https:/')
                || this.pattern.startsWith('://');
        }

        return this.patternDomainSpecific;
    }

    /**
     * Checks if this pattern matches the whole host regardless of the path and
     * the query.
     *
     * A path-independent pattern is the full wildcard (`*`), an empty pattern,
     * a lone pipe (`|` or `||`), or a domain-anchored host pattern
     * (`||example.com` or `||example.com^`) without a path, a wildcard, or an
     * end-of-URL anchor. Such a pattern matches every URL of the host, so its
     * match does not depend on the current path. Every other pattern may target
     * a path or a full URL, so this method returns `false` for it.
     *
     * The empty pattern, `|`, `||` and `*` are the same pattern for
     * {@link SimpleRegex.patternToRegexp}: all four compile to
     * {@link SimpleRegex.REGEX_ANY_CHARACTER}.
     *
     * @returns True if the pattern is path-independent.
     */
    public isPathIndependent(): boolean {
        if (this.pathIndependent === undefined) {
            this.pathIndependent = Pattern.isPathIndependentPattern(this.pattern);
        }

        return this.pathIndependent;
    }

    /**
     * Checks if a pattern text matches the whole host regardless of the path
     * and the query.
     *
     * @param pattern Pattern text.
     *
     * @returns True if the pattern is path-independent.
     */
    private static isPathIndependentPattern(pattern: string): boolean {
        if (
            pattern === ''
            || pattern === SimpleRegex.MASK_ANY_CHARACTER
            || pattern === SimpleRegex.MASK_PIPE
            || pattern === SimpleRegex.MASK_START_URL
        ) {
            return true;
        }

        if (!pattern.startsWith(SimpleRegex.MASK_START_URL)) {
            return false;
        }

        let hostname = pattern.slice(SimpleRegex.MASK_START_URL.length);
        if (hostname.endsWith(SimpleRegex.MASK_SEPARATOR)) {
            hostname = hostname.slice(0, -1);
        }

        // A plain hostname only: no path, wildcard, or anchor characters left.
        return PLAIN_HOSTNAME_REGEXP.test(hostname);
    }
}
