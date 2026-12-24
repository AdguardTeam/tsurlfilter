/**
 * Deterministic measure that shows quadratic work.
 */
export enum QuadraticMetric {
    Steps = 'steps',
    Allocation = 'allocation',
}

/**
 * Input shape used by the complexity checks.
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
     * Creates one rule whose length grows linearly with n.
     *
     * @param n Repetition count.
     *
     * @returns Rule source text.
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
        quadraticMetric: QuadraticMetric.Steps,
        generate: (n) => `a.com##div:matches-path(/[${repeat(')', n)}]/)`,
    },
    {
        id: 'path-header-scan',
        quadraticMetric: QuadraticMetric.Steps,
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
        generate: (n) => `||a.com^$${repeat('a=/[x,', n)}]/${repeat('g', n)}x`,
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
        id: 'network-dollar-in-pattern',
        generate: (n) => `||example.com/\\$${repeat('a', n)}\\$`,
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
] as const;
