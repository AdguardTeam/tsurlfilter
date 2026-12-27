/**
 * Deterministic measure that shows quadratic work.
 */
export enum QuadraticMetric {
    Allocation = 'allocation',
}

/**
 * Input shape used by the complexity checks.
 *
 * The checks count the steps of the source code and the characters that native
 * searches read. They do not see the work inside a regular expression, so a
 * shape does not protect against a slow pattern.
 */
export interface ComplexityShape {
    /**
     * Stable shape identifier.
     */
    id: string;

    /**
     * Deterministic measure that is checked in a separate file.
     */
    quadraticMetric?: QuadraticMetric;

    /**
     * Whether the input is a filter list with n lines. It is parsed only as a
     * list, with host rules.
     */
    isList?: boolean;

    /**
     * Creates one rule, or a list, whose length grows linearly with n.
     *
     * @param n Repetition count.
     *
     * @returns Source text.
     */
    generate: (n: number) => string;
}

const repeat = (text: string, n: number): string => text.repeat(n);

/**
 * Shapes that must stay linear.
 */
export const COMPLEXITY_SHAPES: readonly ComplexityShape[] = [
    {
        id: 'matches-path-class-scan',
        generate: (n) => `a.com##div:matches-path(/[${repeat(')', n)}]/)`,
    },
    {
        id: 'path-header-scan',
        generate: (n) => `[$path=${repeat('/[', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-scan',
        generate: (n) => `[$path=${repeat('/[|', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-classes-with-slash',
        generate: (n) => `[$path=${repeat('/[/|', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-mixed-classes',
        generate: (n) => `[$path=${repeat('/\\[/|/[/|', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-closed-classes',
        generate: (n) => `[$path=${repeat('/[/]x|', n)}]a.com##.ad`,
    },
    {
        id: 'header-modifiers-with-classes',
        generate: (n) => `[$${repeat('path=/[/,header=a:/[/,replace=/[/,', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-separators',
        generate: (n) => `[$path=${repeat('/a]b##c|', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-regexp-domains',
        generate: (n) => `[$path=${repeat('/a]/,|', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-domains',
        generate: (n) => `[$path=/a${repeat(']b,c', n)}]/]a.com##.ad`,
    },
    {
        id: 'path-header-list-domains-with-classes',
        generate: (n) => `[$path=${repeat('/a]/[/,b]/|', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-classes-after-end',
        generate: (n) => `[$path=/p]/${repeat('[a]/', n)}]a.com##.ad`,
    },
    {
        id: 'path-header-list-domains-with-closed-classes',
        generate: (n) => `[$path=/p]${repeat('/[x]/,', n)}(a##.ad`,
    },
    {
        id: 'replace-header-separators',
        generate: (n) => `[$${repeat('replace=/a/b##c]/,', n)}path=/a]a.com##.ad`,
    },
    {
        id: 'app-header-list-shared-regexp-end',
        generate: (n) => `[$${repeat('app=/[,', n)}app=/]/]/ ,##.ad`,
    },
    {
        id: 'scriptlet-escaped-quotes',
        quadraticMetric: QuadraticMetric.Allocation,
        generate: (n) => `a.com#%#//scriptlet('log', '${repeat("b\\'", n)}')`,
    },
    {
        id: 'network-modifier-list',
        generate: (n) => `||a.com^$${Array.from({ length: n }, (_, i) => `m${i % 10}`).join(',')}`,
    },
    {
        id: 'network-modifiers-with-values',
        generate: (n) => `||a.com^$${repeat('a=b,', n)}c`,
    },
    {
        id: 'network-many-dollar-none-valid',
        generate: (n) => `a${repeat('$/b', n)}`,
    },
    {
        id: 'network-escapes-in-pattern',
        generate: (n) => `||a.com/${repeat('\\$', n)}$script`,
    },
    {
        id: 'network-regex-values',
        generate: (n) => `||a.com^$${repeat('removeparam=/a$/,', n)}script`,
    },
    {
        id: 'network-regex-values-with-separators',
        generate: (n) => `||a.com^$${repeat('a=/a##b/,', n)}script`,
    },
    {
        id: 'network-regex-list-with-separators',
        generate: (n) => `||a.com^$domain=${repeat('/a##b/|', n)}b.com`,
    },
    {
        id: 'network-regex-list-unclosed-classes',
        generate: (n) => `||a.com^$domain=${repeat('/[a/|', n)}b.com`,
    },
    {
        id: 'network-regex-values-unclosed-classes',
        generate: (n) => `||a.com^$${repeat('removeparam=/[a,', n)}script`,
    },
    {
        id: 'network-regex-values-late-class-end',
        generate: (n) => `||a.com^$${repeat('a=/[x##y/,', n)}b=]/x`,
    },
    {
        id: 'network-regex-values-late-flags',
        generate: (n) => `||a.com^$${repeat('a=/[x,', n)}]/${repeat('g', n)}${repeat(' ', n)}x`,
    },
    {
        id: 'network-regex-values-late-flags-of-two-forms',
        generate: (n) => `||a.com^$${repeat('urlskip=/[x,removeparam=/[x,', n)}]/${repeat('g', n)}x`,
    },
    {
        id: 'network-regex-value-with-modifier-lists',
        generate: (n) => `||a.com^$removeparam=/${repeat('$a,', n)}z/`,
    },
    {
        id: 'network-regex-value-with-modifier-lists-before-a-list',
        generate: (n) => `||a.com^$removeparam=/${repeat('$a,', n)}z/,domain=${repeat('a|', n)}b`,
    },
    {
        id: 'network-replace-unclosed-classes',
        generate: (n) => `||a.com^$${repeat('replace=/[/a/,', n)}script`,
    },
    {
        id: 'network-regex-list-class-with-slash',
        generate: (n) => `||a.com^$domain=${repeat('/[/|a,b=', n)}c`,
    },
    {
        id: 'network-regex-steps-spaces',
        generate: (n) => `||a.com^$urlskip=/a/${repeat(' ', n)}+https`,
    },
    {
        id: 'network-regex-steps',
        generate: (n) => `||a.com^$urlskip=${repeat('/a##b,c/ /[a/ ', n)}+https`,
    },
    {
        id: 'cosmetic-regex-domains-with-separators',
        generate: (n) => `${repeat('/a##b/,', n)}b.com##.x`,
    },
    {
        id: 'cosmetic-regex-domains-with-flags',
        generate: (n) => `${repeat('/a##b/i ,', n)}b.com##.x`,
    },
    {
        id: 'network-regex-looking-pattern',
        generate: (n) => `${repeat('/a', n)}/`,
    },
    {
        id: 'cosmetic-domain-list',
        generate: (n) => `${Array.from({ length: n }, (_, i) => `d${i % 10}.com`).join(',')}##.x`,
    },
    {
        id: 'cosmetic-regex-domains',
        generate: (n) => `${repeat('/a/,', n)}b.com##.x`,
    },
    {
        id: 'element-hiding-long-selector',
        generate: (n) => `a.com##${repeat('div > ', n)}.x`,
    },
    {
        id: 'css-injection-declarations',
        generate: (n) => `a.com#$#.x { ${repeat('color: red; ', n)}}`,
    },
    {
        id: 'css-injection-spaces',
        generate: (n) => `#$#.ad${repeat(' ', n)}{ remove: true; debug: a${repeat(' ', n)}b${repeat(' ', n)}; }`,
    },
    {
        id: 'css-injection-spaces-in-removal',
        generate: (n) => `#$#.ad { remove${repeat(' ', n)}: true${repeat(' ', n)}!${repeat(' ', n)}important; }`,
    },
    {
        id: 'css-injection-comments',
        generate: (n) => `#$#.ad { remove: true; margin: 0${repeat('/**/ ', n)}1px; }`,
    },
    {
        id: 'css-injection-comments-in-selector',
        generate: (n) => `#$#.ad:not(${repeat('/*(*/', n)}.x)${repeat('/*{*/', n)} { color: red; }`,
    },
    {
        id: 'css-injection-unclosed-comments',
        generate: (n) => `#$#.ad:not(${repeat('/* ', n)}) { remove: true; color: rgb(${repeat('/* ', n)}); }`,
    },
    {
        id: 'css-injection-brackets',
        generate: (n) => `#$#.ad { remove: true; a: ${repeat('(', n)}${repeat(')', n)}; b: ${repeat(')', n)}; }`,
    },
    {
        id: 'css-injection-urls',
        generate: (n) => `#$#.ad { remove: true; a: ${repeat('url(/*) ', n)}; }`,
    },
    {
        id: 'css-injection-backslashes',
        generate: (n) => `#$#.ad { remove: true; a: /*${repeat('\\*', n)}/ ${repeat('\\', n)}b; }`,
    },
    {
        id: 'css-injection-quotes',
        generate: (n) => `#$#.ad:not(${repeat('"\'', n)}) { remove: true; a: ${repeat('"\'" ', n)}; }`,
    },
    {
        id: 'ubo-scriptlet-arguments',
        generate: (n) => `a.com##+js(set, ${repeat('a, ', n)}b)`,
    },
    {
        id: 'adg-scriptlet-arguments',
        generate: (n) => `a.com#%#//scriptlet('set', ${repeat("'a', ", n)}'b')`,
    },
    {
        id: 'comment',
        generate: (n) => `! ${repeat('a ', n)}`,
    },
    {
        id: 'hint-params',
        generate: (n) => `!+ PLATFORM(${repeat('a,', n)}a)`,
    },
    {
        id: 'hint-params-escaped-commas',
        generate: (n) => `!+ PLATFORM(${repeat('a\\,', n)}a)`,
    },
    {
        id: 'preprocessor-include-path',
        generate: (n) => `!#include ${repeat('a/', n)}`,
    },
    {
        id: 'agent-list',
        generate: (n) => `[${repeat('a;', n)}a]`,
    },
    {
        id: 'html-filtering',
        generate: (n) => `a.com$$div${repeat('[a="b"]', n)}`,
    },
    {
        id: 'matches-path-balanced',
        generate: (n) => `a.com##div:matches-path(/${repeat('[a]', n)}/)`,
    },
    {
        id: 'list-of-host-rules',
        isList: true,
        generate: (n) => repeat('0.0.0.0 a.com b.com\n', n),
    },
    {
        id: 'list-of-hostnames',
        isList: true,
        generate: (n) => repeat('a.com\n', n),
    },
    {
        id: 'list-of-host-rules-with-comments',
        isList: true,
        generate: (n) => repeat('0.0.0.0 a.com # b\n', n),
    },
    {
        id: 'list-of-network-rules',
        isList: true,
        generate: (n) => repeat('||a.com^$removeparam=/a/,domain=b.com|/c/\n', n),
    },
    {
        id: 'list-of-plain-network-rules',
        isList: true,
        generate: (n) => repeat('||a.com^\n', n),
    },
    {
        id: 'list-of-patterns',
        isList: true,
        generate: (n) => repeat('/ads/a_\n', n),
    },
    {
        id: 'list-of-cosmetic-rules',
        isList: true,
        generate: (n) => repeat('a.com##.ad\n[$path=/a]b.com##.ad\n', n),
    },
    {
        id: 'list-of-injections',
        isList: true,
        generate: (n) => repeat("a.com#%#//scriptlet('a', 'b')\na.com#$#a { b: c }\na.com##+js(a, b)\n", n),
    },
    {
        id: 'list-of-html-rules',
        isList: true,
        generate: (n) => repeat('a.com$$div[a="b"]\na.com##^div\n', n),
    },
    {
        id: 'list-of-comments',
        isList: true,
        generate: (n) => repeat('! a\n! Title: b\n!#if (adguard)\n!#endif\n!+ NOT_OPTIMIZED\n[Adblock Plus 2.0]\n', n),
    },
    {
        id: 'list-of-invalid-rules',
        isList: true,
        generate: (n) => repeat('||a.com^$a=\n#%#//scriptlet(\n', n),
    },
    {
        id: 'list-of-empty-lines',
        isList: true,
        generate: (n) => repeat(' \n\r\n', n),
    },
] as const;
