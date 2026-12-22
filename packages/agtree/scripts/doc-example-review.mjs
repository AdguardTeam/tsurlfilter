import { DOCUMENTATION_DEFECT_TEXTS } from './doc-example-known-defects.mjs';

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
export const DOCUMENTATION_ROLE_REVIEW = {
    ...Object.fromEntries(KB_SELECTOR_FRAGMENTS.map((text) => [`KB:${text}`, {
        role: 'non-rule',
        reason: 'The text is a selector or selector argument, not a complete rule.',
    }])),
    ...Object.fromEntries(KB_SELECTOR_TEMPLATES.map((text) => [`KB:${text}`, {
        role: 'template',
        reason: 'The text is a selector or grammar template, not a concrete rule.',
    }])),
    ...Object.fromEntries(['#?#', '#@#', '#@?#', '#$#', '#@$#', '#$?#', '#@$?#', '#%#', '#@%#'].map((text) => [
        text,
        { role: 'non-rule', reason: 'The text names a cosmetic separator without a rule body.' },
    ])),
    '$@$': { role: 'non-rule', reason: 'The text names a separator.' },
    '!#include': { role: 'non-rule', reason: 'The text names a directive.' },
    '!#if': { role: 'non-rule', reason: 'The text names a directive.' },
    '!# if': { role: 'invalid-syntax', reason: 'The bare directive has no condition.' },
    '!#if adguard ||': { role: 'invalid-syntax', reason: 'The condition has no right operand.' },
    '!#if adguard||': { role: 'invalid-syntax', reason: 'The condition has no right operand.' },
    '!#if unknown_platform&&': { role: 'invalid-syntax', reason: 'The condition has no right operand.' },
    '$app=com.*.music': { role: 'invalid-semantic', reason: 'An application name cannot contain an inner wildcard.' },
    '$denyallow=~x.com': { role: 'invalid-semantic', reason: 'Negated domains are forbidden for denyallow.' },
    '$denyallow=x.*': { role: 'invalid-semantic', reason: 'Wildcard top-level domains are forbidden for denyallow.' },
    '$denyallow=/\\.(com\\|org)/': { role: 'invalid-semantic', reason: 'Regular expressions are forbidden for denyallow.' },
    '||evil.com^$method=get|~head': { role: 'invalid-semantic', reason: 'A method list cannot mix positive and negative items.' },
    '||example.com^$method=GET|POST|PUT': { role: 'doc-error', reason: 'The example uses upper-case methods although the modifier section requires lower case.' },
    '$stealth=DPI': { role: 'invalid-semantic', reason: 'Stealth option names use lower case.' },
    '$stealth=fingerprinting': { role: 'non-rule', reason: 'The text names one stealth option.' },
    '$stealth=~3p-cookie': { role: 'non-rule', reason: 'The text names one stealth option.' },
    '$stealth=webrtc': { role: 'non-rule', reason: 'The text names one stealth option.' },
    '$extension=~"userscript name"': { role: 'non-rule', reason: 'The text shows a value form without a complete rule.' },
    '$extension="userscript name\\, with \\"quote\\""': { role: 'non-rule', reason: 'The text shows value escaping without a complete rule.' },
    '$elemhide,jsinject,content,urlblock,extension': { role: 'non-rule', reason: 'The text is a modifier-name list.' },
    '$elemhide,content,jsinject,urlblock,extension': { role: 'non-rule', reason: 'The text is a modifier-name list.' },
    '||example.org^$jsonprune=expression': { role: 'template', reason: 'The value is a placeholder.' },
    '@@||example.org^$jsonprune=text': { role: 'template', reason: 'The value is a placeholder.' },
    '||example.org^$xmlprune=expression': { role: 'template', reason: 'The value is a placeholder.' },
    '@@||example.org^$xmlprune=text': { role: 'template', reason: 'The value is a placeholder.' },
    '$permissions=a=()\\,b=()': { role: 'template', reason: 'The directive names are placeholders.' },
    '@@$permissions=a=()\\,b=()': { role: 'template', reason: 'The directive names are placeholders.' },
    '@@$permissions=b=()\\,a=()': { role: 'template', reason: 'The directive names are placeholders.' },
    '@@$permissions=b=()': { role: 'template', reason: 'The directive name is a placeholder.' },
    '$rewrite=abp-resource': { role: 'non-rule', reason: 'The text names a modifier value prefix.' },
    '?$param=true': { role: 'non-rule', reason: 'The text is a URL query fragment.' },
    '||example.com^$document,subdocument,image,script,media,etc. + $popup': { role: 'non-rule', reason: 'The text combines prose with modifier names.' },
    '||example.com^$webrtc,domain=example.org': { role: 'invalid-semantic', reason: 'The webrtc modifier was removed.' },
    '@@*$webrtc,domain=example.org': { role: 'invalid-semantic', reason: 'The webrtc modifier was removed.' },
    '||example.com##.advert': { role: 'invalid-syntax', reason: 'A network domain anchor cannot form a cosmetic domain.' },
    '||example.org^$newmodifier': { role: 'invalid-semantic', reason: 'The modifier name is deliberately unknown.' },
    "example.org#%#//scriptlet('new-scriptlet', 'arg')": { role: 'invalid-semantic', reason: 'The scriptlet name is deliberately unknown.' },
    '$$script[wildcard=""banner""]': { role: 'doc-error', reason: 'The attribute quotes do not follow the documented quote-doubling grammar.' },
    '$now$': { role: 'non-rule', reason: 'The text is a special argument value.' },
    '$currentDate$': { role: 'non-rule', reason: 'The text is a special argument value.' },
    '$currentISODate$': { role: 'non-rule', reason: 'The text is a special argument value.' },
    '$remove$': { role: 'non-rule', reason: 'The text is a special argument value.' },
    '[]': { role: 'non-rule', reason: 'The text is an empty array value.' },
    'example.com##+js(href-sanitizer, a.clickTracker, ?r?u': { role: 'doc-error', reason: 'The scriptlet call lacks its closing parenthesis.' },
    '$queryjump': { role: 'non-rule', reason: 'The text names a modifier.' },
    '$rewrite=': { role: 'non-rule', reason: 'The text names a modifier.' },
    '!# snippet, another, first, etc': { role: 'template', reason: 'The snippet names are placeholders.' },
    '$header=/content/': { role: 'invalid-semantic', reason: 'Header content does not accept a regular expression.' },
    '@@*$script,header': { role: 'doc-error', reason: 'The exception omits the required header value.' },
    '||pi.pardot.com/pd.js$script,redirect=pardot': { role: 'doc-error', reason: 'The resource name differs from the documented pardot-1.0 resource.' },
    '||pacedg.com.au/pd.js$redirect=pardot': { role: 'doc-error', reason: 'The resource name differs from the documented pardot-1.0 resource.' },
    'ABPS:example.com#$#race start 2; first 1; second 2; third 3; fourth 4; race stop;': {
        validator: false,
        reason: 'The race uses arbitrary snippet names. Only the trailing-semicolon generation defect is tracked.',
    },
    'ABPS:example.com#$#race start; snippet 1 2 3; other 4 5 6; another 7 8 9; race stop;': {
        validator: false,
        reason: 'The race uses arbitrary snippet names. Only the trailing-semicolon generation defect is tracked.',
    },
    'ABPS:emoji.example.com#$#log \\u1F601': { role: 'doc-error', reason: 'The four-digit Unicode escape does not encode the claimed emoji.' },
    "ABPS:emoji.example.com#$#log '\\u1F601\\nand a new line'": { role: 'doc-error', reason: 'The four-digit Unicode escape does not encode the claimed emoji.' },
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
export const DOCUMENTED_ROUND_TRIP = {
    'example.org#@#body{remove:true;}': {
        mode: 'whitespace',
        output: 'example.org#@#body { remove: true; }',
    },
    '!#if adguard&&adguard_ext_chromium': {
        mode: 'whitespace',
        output: '!#if adguard && adguard_ext_chromium',
    },
    '!+ PLATFORM(windows,mac,android)': {
        mode: 'whitespace',
        output: '!+ PLATFORM(windows, mac, android)',
    },
    'identi.li##+js(nano-sib, , ,0.02)': {
        mode: 'whitespace',
        output: 'identi.li##+js(nano-sib, , , 0.02)',
    },
    '##aside.info {remove: true}': {
        mode: 'normalized',
        output: '##aside.info { remove: true; }',
    },
};

/**
 * Documentation examples which expose reviewed AG-63802 defects at this revision.
 */
export const REVIEWED_KNOWN_DEFECTS = new Set(DOCUMENTATION_DEFECT_TEXTS);
