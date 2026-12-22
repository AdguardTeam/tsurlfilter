import { BenchmarkFamily, ConsensusClassifier, type FamilyClassification } from './families';

// eslint-disable-next-line max-len -- The independent pseudo-class grammar is clearer as one expression.
const EXTENDED_PSEUDO = /:(?:has|has-text|contains|-abp-has|-abp-contains|-abp-properties|xpath|upward|nth-ancestor|matches-css(?:-before|-after)?|matches-attr|matches-property|matches-path|matches-media|min-text-length|watch-attr|if|if-not|others|remove-attr|remove-class)\(/;
const COSMETIC_SEPARATOR = /^(\[\$(?:[^\]\\]|\\.)*\])?([^\s#]*?)(#@?\$\?#|#@?\$#|#@?%#|#@?\?#|#@?#|\$@?\$)/;
const MODIFIER_START = /^~?[a-z0-9][a-z0-9_-]*(?:=|,|$)/i;
// eslint-disable-next-line max-len -- The complete metadata key list must stay visible.
const METADATA = /^[!#]\s*(?:title|description|version|expires|homepage|licen[cs]e|checksum|last\s*modified|time\s*updated)\s*:/i;
const AGENT = /^\[(?:\s*(?:Adblock(?:\s+Plus)?|AdGuard|uBlock(?:\s+Origin)?|uBO|ABP)[^\]]*)\]$/i;
const PREPROCESSOR = /^!#(?:if|else|endif|include|safari_cb_affinity)(?:\b|\()/;
const HOST_ADDRESS = /^(?:\d{1,3}(?:\.\d{1,3}){3}|::1?|::)\s+\S/;
const PLAIN_HOSTNAME = /^(?:localhost|(?:[a-z0-9_~-]+\.)+[a-z0-9_~-]+)$/i;

/**
 * One raw modifier used by the independent classifier.
 */
interface HeuristicModifier {
    /**
     * Lowercase name without a negation marker.
     */
    name: string;

    /**
     * Raw value, or undefined for a valueless modifier.
     */
    value?: string;
}

/**
 * Independent regex and string heuristic. It does not invoke AGTree.
 */
export class RegexFamilyHeuristic {
    /**
     * Classifies one source line and computes independent overlays.
     *
     * @param raw Source line without a line terminator.
     *
     * @returns Candidate primary family and overlays.
     */
    public static classify(raw: string): FamilyClassification {
        const text = raw.trim();
        const overlays = RegexFamilyHeuristic.commonOverlays(raw);
        if (text === '') {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Empty, overlays);
        }
        if (PREPROCESSOR.test(text)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Preprocessor, overlays);
        }
        if (text.startsWith('!+')) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Hint, overlays);
        }
        if (AGENT.test(text)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Agent, overlays);
        }
        if (METADATA.test(text)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Metadata, overlays);
        }
        if (text.startsWith('!')) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Comment, overlays);
        }
        const cosmetic = COSMETIC_SEPARATOR.exec(text);
        if (text.startsWith('#') && !(cosmetic && cosmetic.index === 0 && cosmetic[2] === '' && !cosmetic[1])) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Comment, overlays);
        }
        if (text === '@@' || (/[$](?:,)?$/.test(text) && text.includes('||'))) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Invalid, overlays);
        }
        if (cosmetic) {
            return RegexFamilyHeuristic.classifyCosmetic(text, cosmetic, overlays);
        }
        return RegexFamilyHeuristic.classifyNetwork(text, overlays);
    }

    /**
     * Creates a classifier result with its coarse class.
     *
     * @param family Primary family.
     * @param overlays Candidate overlays.
     *
     * @returns Complete classification.
     */
    private static result(family: BenchmarkFamily, overlays: BenchmarkFamily[]): FamilyClassification {
        return { coarse: ConsensusClassifier.coarseOf(family), family, overlays };
    }

    /**
     * Computes overlays shared by every family.
     *
     * @param text Exact source text.
     *
     * @returns Common overlays.
     */
    private static commonOverlays(text: string): BenchmarkFamily[] {
        const overlays: BenchmarkFamily[] = [];
        if (text.length >= 512) {
            overlays.push(BenchmarkFamily.Long512);
        }
        if (text.length >= 4096) {
            overlays.push(BenchmarkFamily.Long4096);
        }
        if (Array.from(text).some((character) => character.charCodeAt(0) > 0x7F)) {
            overlays.push(BenchmarkFamily.NonAscii);
        }
        return overlays;
    }

    /**
     * Classifies cosmetic and scriptlet syntax.
     *
     * @param text Trimmed source line.
     * @param match Cosmetic separator match.
     * @param overlays Common overlays.
     *
     * @returns Candidate family and overlays.
     */
    private static classifyCosmetic(
        text: string,
        match: RegExpExecArray,
        overlays: BenchmarkFamily[],
    ): FamilyClassification {
        const separator = match[3];
        const domains = match[2];
        const body = text.slice(match[0].length);
        const exception = separator.includes('@');
        const domainCount = domains ? domains.split(',').length : 0;
        if (body.trim() === ''
            || (body.includes('+js(') && !body.endsWith(')'))
            || (body.startsWith('//scriptlet(') && !body.endsWith(')'))) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Invalid, overlays);
        }
        if (match[1]) {
            overlays.push(BenchmarkFamily.CosmeticModifiers);
        }
        if (domainCount >= 10) {
            overlays.push(BenchmarkFamily.CosmeticDomains10);
        }
        if (separator === '$$' || separator === '$@$') {
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticHtml, overlays);
        }
        if (separator.includes('%')) {
            if (body.startsWith('//scriptlet(')) {
                RegexFamilyHeuristic.scriptletOverlays(body, overlays);
                return RegexFamilyHeuristic.result(
                    exception ? BenchmarkFamily.ScriptletException : BenchmarkFamily.ScriptletAdg,
                    overlays,
                );
            }
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticJs, overlays);
        }
        if (separator.includes('$')) {
            if (!/\}\s*$/.test(body) && /^[a-z0-9-]+(?:\s|$)/i.test(body)) {
                RegexFamilyHeuristic.scriptletOverlays(body, overlays);
                return RegexFamilyHeuristic.result(
                    exception ? BenchmarkFamily.ScriptletException : BenchmarkFamily.ScriptletAbp,
                    overlays,
                );
            }
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticCss, overlays);
        }
        if (body.startsWith('+js(')) {
            RegexFamilyHeuristic.scriptletOverlays(body, overlays);
            return RegexFamilyHeuristic.result(
                exception ? BenchmarkFamily.ScriptletException : BenchmarkFamily.ScriptletUbo,
                overlays,
            );
        }
        if (body.startsWith('^')) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticHtml, overlays);
        }
        if (/:(?:style|remove)\((?:[^()]|\([^()]*\))*\)$/.test(body) || /\{[^}]*\}\s*$/.test(body)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticCss, overlays);
        }
        if (body.length >= 100 || (body.match(/[ >+~]/g) ?? []).length >= 4) {
            overlays.push(BenchmarkFamily.CosmeticComplexSelector);
        }
        if (exception) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticElementHidingException, overlays);
        }
        if (separator.includes('?') || EXTENDED_PSEUDO.test(body)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.CosmeticElementHidingExtended, overlays);
        }
        return RegexFamilyHeuristic.result(
            domainCount === 0
                ? BenchmarkFamily.CosmeticElementHidingGeneric
                : BenchmarkFamily.CosmeticElementHidingSpecific,
            overlays,
        );
    }

    /**
     * Classifies hosts and network rules.
     *
     * @param text Trimmed source line.
     * @param overlays Common overlays.
     *
     * @returns Candidate family and overlays.
     */
    private static classifyNetwork(text: string, overlays: BenchmarkFamily[]): FamilyClassification {
        if (HOST_ADDRESS.test(text)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkHost, overlays);
        }
        let exception = false;
        let rest = text;
        if (rest.startsWith('@@')) {
            exception = true;
            rest = rest.slice(2);
        }
        let pattern = rest;
        let modifierText = '';
        for (let index = 0; index < rest.length; index += 1) {
            if (rest[index] === '$' && rest[index - 1] !== '\\'
                && MODIFIER_START.test(rest.slice(index + 1))) {
                pattern = rest.slice(0, index);
                modifierText = rest.slice(index + 1);
                break;
            }
        }
        if (/(?:^|,)[^,=]*domain=$/.test(modifierText)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.Invalid, overlays);
        }
        const modifiers = RegexFamilyHeuristic.modifiers(modifierText);
        RegexFamilyHeuristic.networkOverlays(modifierText, modifiers, overlays);
        if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkRegex, overlays);
        }
        if (exception) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkException, overlays);
        }
        if (modifiers.length === 0 && PLAIN_HOSTNAME.test(pattern)) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkHost, overlays);
        }
        if (modifiers.length === 0) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkPlain, overlays);
        }
        if (modifiers.length === 1) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkModifier1, overlays);
        }
        if (modifiers.length <= 3) {
            return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkModifier2To3, overlays);
        }
        return RegexFamilyHeuristic.result(BenchmarkFamily.NetworkModifier4Plus, overlays);
    }

    /**
     * Adds independent network overlays.
     *
     * @param modifierText Raw modifier list.
     * @param modifiers Parsed raw modifiers.
     * @param overlays Destination overlays.
     */
    private static networkOverlays(
        modifierText: string,
        modifiers: HeuristicModifier[],
        overlays: BenchmarkFamily[],
    ): void {
        for (const modifier of modifiers) {
            const { value } = modifier;
            if (['domain', 'from', 'to', 'denyallow'].includes(modifier.name) && value !== undefined) {
                if (value.split('|').length >= 10) {
                    overlays.push(BenchmarkFamily.NetworkDomains10);
                }
                if (/(?:^|\|)~?\//.test(value)) {
                    overlays.push(BenchmarkFamily.NetworkRegexDomain);
                }
            } else if (value?.startsWith('/')) {
                overlays.push(BenchmarkFamily.NetworkRegexValue);
            }
            if (['redirect', 'redirect-rule', 'rewrite'].includes(modifier.name)) {
                overlays.push(BenchmarkFamily.NetworkRedirect);
            }
            if (modifier.name === 'csp') {
                overlays.push(BenchmarkFamily.NetworkCsp);
            }
            if (['removeparam', 'queryprune'].includes(modifier.name)) {
                overlays.push(BenchmarkFamily.NetworkRemoveparam);
            }
            if (modifier.name === 'replace') {
                overlays.push(BenchmarkFamily.NetworkReplace);
            }
        }
        if (/\\[,$]/.test(modifierText)) {
            overlays.push(BenchmarkFamily.NetworkEscapedDelimiter);
        }
    }

    /**
     * Adds independent scriptlet argument overlays.
     *
     * @param body Scriptlet body.
     * @param overlays Destination overlays.
     */
    private static scriptletOverlays(body: string, overlays: BenchmarkFamily[]): void {
        let parameters: string[];
        if (body.startsWith('//scriptlet(') || body.startsWith('+js(')) {
            const open = body.indexOf('(');
            const close = body.lastIndexOf(')');
            const list = close > open ? body.slice(open + 1, close) : '';
            parameters = list.trim() === '' ? [] : RegexFamilyHeuristic.splitParameters(list, ',');
        } else {
            const firstSnippet = body.split(';')[0];
            parameters = RegexFamilyHeuristic.splitParameters(firstSnippet.trim(), 'whitespace');
        }
        const argumentCount = Math.max(0, parameters.length - 1);
        if (argumentCount === 0) {
            overlays.push(BenchmarkFamily.ScriptletArguments0);
        } else if (argumentCount >= 4) {
            overlays.push(BenchmarkFamily.ScriptletArguments4);
        }
        if (parameters.slice(1).some((parameter) => /^['"]/.test(parameter.trim()))) {
            overlays.push(BenchmarkFamily.ScriptletQuoted);
        }
        if (/\\[,'"\\]/.test(body)) {
            overlays.push(BenchmarkFamily.ScriptletEscaped);
        }
        if (/^['"]?trusted-/.test(parameters[0]?.trim() ?? '')) {
            overlays.push(BenchmarkFamily.ScriptletTrusted);
        }
    }

    /**
     * Parses modifiers while preserving escaped delimiters and regex values.
     *
     * @param text Raw modifier list.
     *
     * @returns Raw modifier records.
     */
    private static modifiers(text: string): HeuristicModifier[] {
        if (!text) {
            return [];
        }
        return RegexFamilyHeuristic.splitParameters(text, ',', true).map((part) => {
            const normalized = part.trim().replace(/^~/, '');
            const equals = normalized.indexOf('=');
            return {
                name: (equals === -1 ? normalized : normalized.slice(0, equals)).toLowerCase(),
                value: equals === -1 ? undefined : normalized.slice(equals + 1),
            };
        }).filter((modifier) => modifier.name !== '');
    }

    /**
     * Splits arguments without interpreting their grammar.
     *
     * @param text Raw parameter list.
     * @param separator Comma or whitespace splitting mode.
     * @param regexAware Whether slash-delimited values can contain commas.
     *
     * @returns Raw nonempty parameters.
     */
    private static splitParameters(
        text: string,
        separator: ',' | 'whitespace',
        regexAware = false,
    ): string[] {
        const output: string[] = [];
        let current = '';
        let quote = '';
        let escaped = false;
        let inRegex = false;
        const push = (): void => {
            if (current.trim() !== '') {
                output.push(current.trim());
            }
            current = '';
        };
        for (let index = 0; index < text.length; index += 1) {
            const character = text[index];
            if (escaped) {
                current += character;
                escaped = false;
            } else if (character === '\\') {
                current += character;
                escaped = true;
            } else if (quote) {
                current += character;
                if (character === quote) {
                    quote = '';
                }
            } else if (character === '\'' || character === '"') {
                current += character;
                quote = character;
            } else if (regexAware && character === '/' && (text[index - 1] === '=' || text[index - 1] === '|')) {
                current += character;
                inRegex = true;
            } else if (regexAware && character === '/' && inRegex) {
                current += character;
                inRegex = false;
            } else if (!inRegex && (separator === ',' ? character === ',' : /\s/.test(character))) {
                push();
            } else {
                current += character;
            }
        }
        push();
        return output;
    }
}
