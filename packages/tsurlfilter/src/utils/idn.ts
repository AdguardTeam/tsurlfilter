import { DomainUtils } from '@adguard/agtree';

interface ConvertedPattern {
    pattern: string;
    hostname: string;
    writtenHostname: string;
    unanchored: boolean;
}

/**
 * Hostname conversion shared by rule compilation and fast indexing.
 */
export class Idn {
    /**
     * Keep an unsafe label literal without losing matches on its safe parent.
     *
     * @param hostname A hostname or domain restriction.
     *
     * @returns Hostname for indexing and comparison.
     */
    public static normalizeHostname(hostname: string): string {
        if (!/[^\p{ASCII}]/u.test(hostname)) {
            return hostname;
        }
        if (/\p{Default_Ignorable_Code_Point}/u.test(hostname) && !/[*|/]/.test(hostname)) {
            return hostname.split(/[.\u3002\uff0e\uff61]/).map(DomainUtils.toAsciiHostname).join('.');
        }
        return DomainUtils.toAsciiHostname(hostname);
    }

    /**
     * Gets the pattern used for lookup or the URL used to parse a request.
     *
     * @param input Rule pattern or URL.
     *
     * @returns Input with a literal IDN host converted to ASCII.
     */
    public static normalizePattern(input: string): string {
        return Idn.convert(input)?.pattern ?? input;
    }

    /**
     * Converts the leading literal hostname of a basic rule or a request URL.
     * A leading slash (including regex rules) leaves the input untouched.
     *
     * @param pattern Pattern without modifiers or a request URL.
     *
     * @returns The converted pattern and hostname, or null for unchanged input.
     */
    public static convert(pattern: string): ConvertedPattern | null {
        if (!/[^\p{ASCII}]/u.test(pattern) || pattern.startsWith('/')) {
            return null;
        }

        const prefix = /^(?:\|\||(?:\|?[a-z*][a-z0-9+.*-]*)?:\/\/)/i.exec(pattern)?.[0] ?? '';
        let start = prefix.length;
        if (prefix.endsWith('://')) {
            const authority = pattern.slice(start).split(/[/\\?#^|]/, 1)[0];
            start += authority.lastIndexOf('@') + 1;
        }
        const host = pattern.slice(start).split(/[:/\\?#^|]/, 1)[0];
        // Without an anchor, a single word is a URL fragment.
        if (!prefix && (!/[.\u3002\uff0e\uff61]/.test(host) || /\p{Default_Ignorable_Code_Point}/u.test(host))) {
            return null;
        }

        const leadingDot = !prefix && /^[.\u3002\uff0e\uff61]/.test(host);
        const ascii = leadingDot ? `.${Idn.normalizeHostname(host.slice(1))}` : Idn.normalizeHostname(host);
        return ascii === host ? null : {
            hostname: ascii,
            writtenHostname: host,
            unanchored: !prefix,
            pattern: pattern.slice(0, start) + ascii + pattern.slice(start + host.length),
        };
    }

    /**
     * Extracts the host before URL parsers fold its case or interpret userinfo.
     *
     * @param url Raw request URL.
     *
     * @returns The hostname as written in the request.
     */
    public static writtenHostname(url: string): string {
        const authority = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[/\\]*/i, '').split(/[/\\?#]/, 1)[0];
        return authority.slice(authority.lastIndexOf('@') + 1).split(':', 1)[0];
    }
}
