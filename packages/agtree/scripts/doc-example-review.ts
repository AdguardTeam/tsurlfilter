import { KnownIssue } from '../test/known-issues';

import { DOCUMENTATION_DEFECTS } from './doc-example-known-defects';
import {
    type ExampleExpectation,
    ExampleRole,
    type KnownChecks,
    ParseVerdict,
    RoundTripMode,
    ValidatorVerdict,
} from './doc-example-types';

/**
 * Curated role of a candidate.
 */
interface RoleReview {
    role: ExampleRole;
    reason: string;
    /**
     * Set to `false` when the names in the rule are arbitrary.
     */
    validator?: false;
}

const KB_SELECTOR_FRAGMENTS = [
    'div:remove-attr(/^data-(foo|bar)$/i)',
    '*:remove-class(ads)',
    'div:contains(/as .*banner/)',
    'div:matches-property(memoizedProps.key="null")',
    'div:remove-attr(/^on[a-z]+/)',
    '*:remove-attr(onclick)',
    'div:contains(/it .*banner/gi)',
    'div:matches-property(memoizedProps._owner.src=/ad/)',
    'div:matches-css(before, content: /block me/)',
    'div:matches-css(before, content: block me)',
    'div:matches-property("check./^unit_.{4,8}$/")',
    'div:remove-class(/^ad-/)',
    'div:matches-css(before, content: block*)',
    'a:remove-attr(href)',
    'div:matches-property("check.unit_*"=true)',
    'div:contains(banner)',
    '/regexp/',
    'div:has(> div[ad-attr]):remove()',
    'div:matches-property(check.track)',
    'div:remove-class(ads)',
    'div.banner:remove()',
    'div:contains(advertisement) { remove: true; }',
];
const KB_SELECTOR_TEMPLATES = [
    'selector { remove: true; }',
    'target:remove-class(class)',
    'target:remove-attr(attr)',
    'selector:remove()',
    'combinator = ">"',
    'pseudoClasses = pseudoClass *pseudoClass',
    ':contains(value)',
    'subject:nth-ancestor(n)',
    'subject:upward(ancestor)',
];

/**
 * Reviewed role overrides for documentation candidates.
 *
 * Keys contain exact rule text. A source prefix resolves a source-specific review.
 */
export const DOCUMENTATION_ROLE_REVIEW: Readonly<Record<string, RoleReview>> = {
    ...Object.fromEntries(
        KB_SELECTOR_FRAGMENTS.map((text) => [
            `KB:${text}`,
            {
                role: ExampleRole.NonRule,
                reason: 'The text is a selector or selector argument, not a complete rule.',
            },
        ]),
    ),
    ...Object.fromEntries(
        KB_SELECTOR_TEMPLATES.map((text) => [
            `KB:${text}`,
            {
                role: ExampleRole.Template,
                reason: 'The text is a selector or grammar template, not a concrete rule.',
            },
        ]),
    ),
    ...Object.fromEntries(
        ['#?#', '#@#', '#@?#', '#$#', '#@$#', '#$?#', '#@$?#', '#%#', '#@%#'].map((text) => [
            text,
            { role: ExampleRole.NonRule, reason: 'The text names a cosmetic separator without a rule body.' },
        ]),
    ),
    '$@$': { role: ExampleRole.NonRule, reason: 'The text names a separator.' },
    '!#include': { role: ExampleRole.NonRule, reason: 'The text names a directive.' },
    '!#if': { role: ExampleRole.NonRule, reason: 'The text names a directive.' },
    '!# if': { role: ExampleRole.Rule, reason: 'A line with a space after the marker is a plain comment.' },
    '!+ HINT_NAME1(PARAMS) HINT_NAME2(PARAMS)': {
        role: ExampleRole.Template,
        reason: 'The hint names are placeholders.',
    },
    '!#if adguard ||': { role: ExampleRole.InvalidSyntax, reason: 'The condition has no right operand.' },
    '!#if adguard||': { role: ExampleRole.InvalidSyntax, reason: 'The condition has no right operand.' },
    '!#if unknown_platform&&': { role: ExampleRole.InvalidSyntax, reason: 'The condition has no right operand.' },
    '$app=com.*.music': {
        role: ExampleRole.InvalidSemantic,
        reason: 'An application name cannot contain an inner wildcard.',
    },
    '$denyallow=~x.com': { role: ExampleRole.InvalidSemantic, reason: 'Negated domains are forbidden for denyallow.' },
    '$denyallow=x.*': {
        role: ExampleRole.InvalidSemantic,
        reason: 'Wildcard top-level domains are forbidden for denyallow.',
    },
    '$denyallow=/\\.(com\\|org)/': {
        role: ExampleRole.InvalidSemantic,
        reason: 'Regular expressions are forbidden for denyallow.',
    },
    '||evil.com^$method=get|~head': {
        role: ExampleRole.InvalidSemantic,
        reason: 'A method list cannot mix positive and negative items.',
    },
    '||example.com^$method=GET|POST|PUT': {
        role: ExampleRole.DocError,
        reason: 'The example uses upper-case methods although the modifier section requires lower case.',
    },
    '$stealth=DPI': { role: ExampleRole.InvalidSemantic, reason: 'Stealth option names use lower case.' },
    '$stealth=fingerprinting': { role: ExampleRole.NonRule, reason: 'The text names one stealth option.' },
    '$stealth=~3p-cookie': { role: ExampleRole.NonRule, reason: 'The text names one stealth option.' },
    '$stealth=webrtc': { role: ExampleRole.NonRule, reason: 'The text names one stealth option.' },
    '$extension=~"userscript name"': {
        role: ExampleRole.NonRule,
        reason: 'The text shows a value form without a complete rule.',
    },
    '$extension="userscript name\\, with \\"quote\\""': {
        role: ExampleRole.NonRule,
        reason: 'The text shows value escaping without a complete rule.',
    },
    '$elemhide,jsinject,content,urlblock,extension': {
        role: ExampleRole.NonRule,
        reason: 'The text is a modifier-name list.',
    },
    '$elemhide,content,jsinject,urlblock,extension': {
        role: ExampleRole.NonRule,
        reason: 'The text is a modifier-name list.',
    },
    '||example.org^$hls=/regexp/options': { role: ExampleRole.Template, reason: 'The value is a placeholder.' },
    '$removeparam=/regexp/[options]': { role: ExampleRole.Template, reason: 'The value is a placeholder.' },
    '||example.org^$jsonprune=expression': { role: ExampleRole.Template, reason: 'The value is a placeholder.' },
    '@@||example.org^$jsonprune=text': { role: ExampleRole.Template, reason: 'The value is a placeholder.' },
    '||example.org^$xmlprune=expression': { role: ExampleRole.Template, reason: 'The value is a placeholder.' },
    '@@||example.org^$xmlprune=text': { role: ExampleRole.Template, reason: 'The value is a placeholder.' },
    '$permissions=a=()\\,b=()': { role: ExampleRole.Template, reason: 'The directive names are placeholders.' },
    '@@$permissions=a=()\\,b=()': { role: ExampleRole.Template, reason: 'The directive names are placeholders.' },
    '@@$permissions=b=()\\,a=()': { role: ExampleRole.Template, reason: 'The directive names are placeholders.' },
    '@@$permissions=b=()': { role: ExampleRole.Template, reason: 'The directive name is a placeholder.' },
    '$rewrite=abp-resource': { role: ExampleRole.NonRule, reason: 'The text names a modifier value prefix.' },
    '?$param=true': { role: ExampleRole.NonRule, reason: 'The text is a URL query fragment.' },
    '||example.com^$document,subdocument,image,script,media,etc. + $popup': {
        role: ExampleRole.NonRule,
        reason: 'The text combines prose with modifier names.',
    },
    '||example.com^$webrtc,domain=example.org': {
        role: ExampleRole.InvalidSemantic,
        reason: 'The webrtc modifier was removed.',
    },
    '@@*$webrtc,domain=example.org': { role: ExampleRole.InvalidSemantic, reason: 'The webrtc modifier was removed.' },
    '||example.com##.advert': {
        role: ExampleRole.InvalidSyntax,
        reason: 'A network domain anchor cannot form a cosmetic domain.',
    },
    '||example.org^$newmodifier': {
        role: ExampleRole.InvalidSemantic,
        reason: 'The modifier name is deliberately unknown.',
    },
    "example.org#%#//scriptlet('new-scriptlet', 'arg')": {
        role: ExampleRole.InvalidSemantic,
        reason: 'The scriptlet name is deliberately unknown.',
    },
    '$$script[wildcard=""banner""]': {
        role: ExampleRole.DocError,
        reason: 'The attribute quotes do not follow the documented quote-doubling grammar.',
    },
    $now$: { role: ExampleRole.NonRule, reason: 'The text is a special argument value.' },
    $currentDate$: { role: ExampleRole.NonRule, reason: 'The text is a special argument value.' },
    $currentISODate$: { role: ExampleRole.NonRule, reason: 'The text is a special argument value.' },
    $remove$: { role: ExampleRole.NonRule, reason: 'The text is a special argument value.' },
    '[]': { role: ExampleRole.NonRule, reason: 'The text is an empty array value.' },
    'example.com##+js(href-sanitizer, a.clickTracker, ?r?u': {
        role: ExampleRole.DocError,
        reason: 'The scriptlet call lacks its closing parenthesis.',
    },
    $queryjump: { role: ExampleRole.NonRule, reason: 'The text names a modifier.' },
    '$rewrite=': { role: ExampleRole.NonRule, reason: 'The text names a modifier.' },
    '!# snippet, another, first, etc': { role: ExampleRole.Template, reason: 'The snippet names are placeholders.' },
    '$header=/content/': {
        role: ExampleRole.InvalidSemantic,
        reason: 'Header content does not accept a regular expression.',
    },
    '@@*$script,header': { role: ExampleRole.DocError, reason: 'The exception omits the required header value.' },
    '||pi.pardot.com/pd.js$script,redirect=pardot': {
        role: ExampleRole.DocError,
        reason: 'The resource name differs from the documented pardot-1.0 resource.',
    },
    '||pacedg.com.au/pd.js$redirect=pardot': {
        role: ExampleRole.DocError,
        reason: 'The resource name differs from the documented pardot-1.0 resource.',
    },
    'ABPS:example.com#$#race start 2; first 1; second 2; third 3; fourth 4; race stop;': {
        role: ExampleRole.Rule,
        validator: false,
        reason: 'The race uses arbitrary snippet names.',
    },
    'ABPS:example.com#$#race start; snippet 1 2 3; other 4 5 6; another 7 8 9; race stop;': {
        role: ExampleRole.Rule,
        validator: false,
        reason: 'The race uses arbitrary snippet names.',
    },
    'ABPS:emoji.example.com#$#log \\u1F601': {
        role: ExampleRole.DocError,
        reason: 'The four-digit Unicode escape does not encode the claimed emoji.',
    },
    "ABPS:emoji.example.com#$#log '\\u1F601\\nand a new line'": {
        role: ExampleRole.DocError,
        reason: 'The four-digit Unicode escape does not encode the claimed emoji.',
    },
};

/**
 * Third-party prose and non-rule code excluded by the short-rule-text approval.
 */
export const THIRD_PARTY_EXCLUDED_EXAMPLES = new Set([
    'ABP:76df256924',
    'ABPO:0e7eb6648c',
    'ABPO:10ebb7dfde',
    'ABPO:5a5e7ca6c5',
    'ABPO:60ba4b2daa',
    'ABPO:c2b7df6201',
    'ABPO:f923c2b277',
    'RES:2bc2962f9b',
    'RES:92ce2849de',
    'RES:956dff70a6',
]);

/**
 * Reviewed generator normalizations which are permitted by the syntax contract.
 */
export const DOCUMENTED_ROUND_TRIP: Readonly<
Record<
string,
{
    mode: RoundTripMode.Whitespace | RoundTripMode.Normalized;
    output: string;
}
>
> = {
    // A host rule without an IP address gets the address 0.0.0.0.
    'ads.example.com': {
        mode: RoundTripMode.Normalized,
        output: '0.0.0.0 ads.example.com',
    },
    '## .ad': {
        mode: RoundTripMode.Whitespace,
        output: '##.ad',
    },
    'example.org#@#body{remove:true;}': {
        mode: RoundTripMode.Whitespace,
        output: 'example.org#@#body { remove: true; }',
    },
    '!#if adguard&&adguard_ext_chromium': {
        mode: RoundTripMode.Whitespace,
        output: '!#if adguard && adguard_ext_chromium',
    },
    '!+ PLATFORM(windows,mac,android)': {
        mode: RoundTripMode.Whitespace,
        output: '!+ PLATFORM(windows, mac, android)',
    },
    'identi.li##+js(nano-sib, , ,0.02)': {
        mode: RoundTripMode.Whitespace,
        output: 'identi.li##+js(nano-sib, , , 0.02)',
    },
    '##aside.info {remove: true}': {
        mode: RoundTripMode.Whitespace,
        output: '##aside.info { remove: true }',
    },
};

/**
 * Concrete examples of modifiers which the documentation marks as deprecated.
 */
export const DEPRECATED_MODIFIER_EXAMPLES: ReadonlySet<string> = new Set([
    '||example.org^$empty',
    '||example.com/videos/$mp4',
]);

/**
 * Behavior of AGTree for examples which are wrong in the documentation.
 */
export const DOC_ERROR_EXPECTATIONS: Readonly<Record<string, ExampleExpectation>> = {
    // The HTML body stays raw by default, so the wrong quotes are not an error.
    '$$script[wildcard=""banner""]': { parse: ParseVerdict.Ok, type: 'HtmlFilteringRule' },
    'example.com##+js(href-sanitizer, a.clickTracker, ?r?u': { parse: ParseVerdict.Error },
    '||example.com^$method=GET|POST|PUT': {
        parse: ParseVerdict.Ok,
        type: 'NetworkRule',
        validator: ValidatorVerdict.Error,
    },
    '@@*$script,header': {
        parse: ParseVerdict.Ok,
        type: 'NetworkRule',
        validator: ValidatorVerdict.Error,
    },
};

/**
 * Returns the checks of an example which currently fail.
 *
 * @param source Source identifier.
 * @param text Example text.
 *
 * @returns Known issues by failing check, or `undefined` when every check passes.
 */
export function knownChecksFor(source: string, text: string): KnownChecks | undefined {
    const checks = DOCUMENTATION_DEFECTS[`${source}:${text}`] ?? DOCUMENTATION_DEFECTS[text];
    return checks && Object.fromEntries(checks.map((check) => [check, KnownIssue.LibraryDefect]));
}
