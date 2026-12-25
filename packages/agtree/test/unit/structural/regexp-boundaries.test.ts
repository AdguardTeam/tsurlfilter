/**
 * @file Rules in which a separator, a bracket or a comma can belong to a regexp.
 */

/* eslint-disable max-len */
import { describe, expect, it } from 'vitest';

import { outlineRule } from '../../helpers/outline';
import { generateRule, parseAst } from '../../helpers/parse';

describe('regexps and separators of a rule', () => {
    it.each<[string, unknown, string?]>([
        ['[$path=/[a],~domain=/b##c/]##.ad', { type: 'ElementHidingRule', modifiers: ['path=/[a]', '~domain=/b##c/ (DomainList)'], body: { selectorList: '.ad' } }],
        ['[$path=/[a],domain=/b##c/]##.ad', { type: 'ElementHidingRule', modifiers: ['path=/[a]', 'domain=/b##c/ (DomainList)'], body: { selectorList: '.ad' } }],
        ['[$~path=/a]b##/]##.ad', {
            type: 'ElementHidingRule', modifiers: ['~path=/a'], domains: ['b'], body: { selectorList: '/]##.ad' },
        }],
        ['[$path=/a]b.com##/]a.com##.ad', {
            type: 'ElementHidingRule', modifiers: ['path=/a'], domains: ['b.com'], body: { selectorList: '/]a.com##.ad' },
        }],
        ['[$path=/p,domain=/a]b.com##/]##.ad', { type: 'ElementHidingRule', modifiers: ['path=/p', 'domain=/a]b.com##/ (DomainList)'], body: { selectorList: '.ad' } }],
        ['[$replace=/a]##/c/]##.ad', { type: 'ElementHidingRule', modifiers: ['replace=/a]##/c/'], body: { selectorList: '.ad' } }],
        ['[$domain=/a]##/i]##.ad', { type: 'ElementHidingRule', modifiers: ['domain=/a]##/i (DomainList)'], body: { selectorList: '.ad' } }],
        ['[$domain=/a]##/iz]##.ad', { type: 'ElementHidingRule', modifiers: ['domain=/a (DomainList)'], body: { selectorList: '/iz]##.ad' } }],
        ['[$domain=/[##]/]a.com##.ad', {
            type: 'ElementHidingRule', modifiers: ['domain=/[##]/ (DomainList)'], domains: ['a.com'], body: { selectorList: '.ad' },
        }],
        ['[$a ]##.ad', 'White space is not allowed next to a separator of the modifier list'],
        ['[$path=/a ]##.ad', { type: 'ElementHidingRule', modifiers: ['path=/a '], body: { selectorList: '.ad' } }],
        ['[$ path=/a]##.ad', 'White space is not allowed next to a separator of the modifier list'],
        ['[$path =/a]##.ad', 'White space is not allowed next to a separator of the modifier list'],
        ['[$~ path=/a]##.ad', 'White space is not allowed next to a separator of the modifier list'],
        ['[$]path=##.ad', 'AdGuard modifier list [$...] is empty'],
        ['[$a.com|#domain=/[##]/', 'Unclosed AdGuard modifier list: missing ]'],
        ['[$domain=i]##path=a^/]a.com##.ad', { type: 'ElementHidingRule', modifiers: ['domain=i (DomainList)'], body: { selectorList: 'path=a^/]a.com##.ad' } }],
        ['[$path=/] ]$$div', { type: 'HtmlFilteringRule', modifiers: ['path=/] '], body: 'div' }],
        ['a.com, /a##b/##.ad', { type: 'ElementHidingRule', domains: ['a.com', '/a##b/'], body: { selectorList: '.ad' } }, 'a.com,/a##b/##.ad'],
        ['a.com,~ /a##b/##.ad', { type: 'ElementHidingRule', domains: ['a.com', '~/a##b/'], body: { selectorList: '.ad' } }, 'a.com,~/a##b/##.ad'],
        ['/a/,/b##c/##.ad', { type: 'ElementHidingRule', domains: ['/a/', '/b##c/'], body: { selectorList: '.ad' } }],
        ['/a##b/,/c##d/##.ad', { type: 'ElementHidingRule', domains: ['/a##b/', '/c##d/'], body: { selectorList: '.ad' } }],
        ['/a##b/i ##.ad', { type: 'ElementHidingRule', domains: ['/a##b/i'], body: { selectorList: '.ad' } }, '/a##b/i##.ad'],
        ['/a[/,##b]/##.ad', { type: 'ElementHidingRule', domains: ['/a[/,##b]/'], body: { selectorList: '.ad' } }],
        ['/[/,/[/,##]b/##.ad', { type: 'ElementHidingRule', domains: ['/[/,/[/,##]b/'], body: { selectorList: '.ad' } }],
        ['/,/##/##.ad', { type: 'ElementHidingRule', domains: ['/,/'], body: { selectorList: '/##.ad' } }],
        ['/##[/##/a.com/##.ad', { type: 'ElementHidingRule', domains: ['/##[/'], body: { selectorList: '/a.com/##.ad' } }],
        ['/[##]/]#@# #?#/a/', { type: 'ElementHidingRule', domains: ['/['], body: { selectorList: ']/]#@# #?#/a/' } }],
        ['||a^$removeparam=/a##b/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['removeparam=/a##b/ (Regex)'] }],
        ['||a^$removeparam=/a##b/i,script', { type: 'NetworkRule', pattern: '||a^', modifiers: ['removeparam=/a##b/i (Regex)', 'script'] }],
        ['||a^$removeparam=/a##b/x', { type: 'ElementHidingRule', domains: ['||a^$removeparam=/a'], body: { selectorList: 'b/x' } }],
        ['||a^$removeparam=/a/,cookie=/b##c/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['removeparam=/a/ (Regex)', 'cookie=/b##c/ (Regex)'] }],
        ['||a^$removeparam=/a##b/,cookie=/b##c/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['removeparam=/a##b/ (Regex)', 'cookie=/b##c/ (Regex)'] }],
        ['||a^$urlskip=/a##b/ +https', { type: 'NetworkRule', pattern: '||a^', modifiers: ['urlskip=/a##b/ +https'] }],
        ['||a^$urlskip=/a##b/|x', { type: 'ElementHidingRule', domains: ['||a^$urlskip=/a'], body: { selectorList: 'b/|x' } }],
        ['||a^$urlskip=/[,domain=/[,]/|x', { type: 'NetworkRule', pattern: '||a^', modifiers: ['urlskip=/[', 'domain=/[,]/|x (DomainList)'] }],
        ['||a^$path=a\\,b=/##/', { type: 'ElementHidingRule', domains: ['||a^$path=a\\,b=/'], body: { selectorList: '/' } }],
        ['||a^$x=a:/##/', { type: 'ElementHidingRule', domains: ['||a^$x=a:/'], body: { selectorList: '/' } }],
        ['||a^$header=a:/##/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['header=a:/##/'] }],
        ['||a^$header=a:/b,c/,script', { type: 'NetworkRule', pattern: '||a^', modifiers: ['header=a:/b,c/', 'script'] }],
        ['||a^$header=a,script', { type: 'NetworkRule', pattern: '||a^', modifiers: ['header=a', 'script'] }],
        ['||a^$header=[ ', { type: 'NetworkRule', pattern: '||a^', modifiers: ['header=['] }, '||a^$header=['],
        ['||a^$csp=a$b=/##/', { type: 'NetworkRule', pattern: '||a^$csp=a', modifiers: ['b=/##/ (Regex)'] }],
        ['b |/[##]/', { type: 'ElementHidingRule', domains: ['b |/['], body: { selectorList: ']/' } }],
        ['||a^$x=/,(', 'Modifier name cannot be empty'],
        ["||a^$replace='a,b'", { type: 'NetworkRule', pattern: '||a^', modifiers: ["replace='a,b'"] }],
        ["||a^$replace='a,b',script", { type: 'NetworkRule', pattern: '||a^', modifiers: ["replace='a,b'", 'script'] }],
        ['||a^$replace=/a[/,]/,/i,script', { type: 'NetworkRule', pattern: '||a^', modifiers: ['replace=/a[/,]/,/i', 'script'] }],
        ['||a^$replace=/a/b,c/,script', { type: 'NetworkRule', pattern: '||a^', modifiers: ['replace=/a/b,c/', 'script'] }],
        ['||a^$replace=/b[/,]/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['replace=/b[/,]/'] }],
        ['||a^$replace=/|//##/g,domain=/a/', { type: 'ElementHidingRule', domains: ['||a^$replace=/|//'], body: { selectorList: '/g,domain=/a/' } }],
        ['||a^$~replace=/a\\/,/b/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['~replace=/a\\/,/b/'] }],
        ['/.\\/$hls=~/', { type: 'NetworkRule', pattern: '/.\\/$hls=~/' }],
        ['||a^ $a', 'White space is not allowed next to a separator of the modifier list'],
        ['/a/ $script', 'White space is not allowed next to a separator of the modifier list'],
        ['||a^$a=/b/c|/d/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['a=/b/c|/d/'] }],
        ['||a^$a=/b/c/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['a=/b/c/ (Regex)'] }],
        ['||a^$a=/b/ig', { type: 'NetworkRule', pattern: '||a^', modifiers: ['a=/b/ig (Regex)'] }],
        ['||a^$a=/b/z', { type: 'NetworkRule', pattern: '||a^', modifiers: ['a=/b/z'] }],
        ['||a^$a=/', { type: 'NetworkRule', pattern: '||a^', modifiers: ['a=/'] }],
        ['||a^$~header=.||,replace=#],~header=:', { type: 'NetworkRule', pattern: '||a^', modifiers: ['~header=.||', 'replace=#]', '~header=:'] }],
        ['/)/$to=/##\\,domain=\\/,~x=i/|(:', { type: 'NetworkRule', pattern: '/)/', modifiers: ['to=/##\\,domain=\\/,~x=i/|(: (DomainList)'] }],
        ['||a^$~path=, jsonprune=/##b^\\,/', 'Modifier value cannot be empty'],
        ['/##/,/##/##.ad', { type: 'ElementHidingRule', domains: ['/##/', '/##/'], body: { selectorList: '.ad' } }],
        ['||a^$x=/##/|##', 'Element hiding rule has empty body'],
        ['||a^$x=/##/,y=##', 'Element hiding rule has empty body'],
        ['||a^$x=/,y=b', { type: 'NetworkRule', pattern: '||a^', modifiers: ['x=/', 'y=b'] }],
        ['[$path=/a,b|/c]##.ad/]##.ad', 'Unexpected text after the modifier name'],
    ])('reads %s', (rule, expected, generated = rule) => {
        expect(outlineRule(rule)).toEqual(expected);
        if (typeof expected !== 'string') {
            expect(generateRule(parseAst(rule))).toBe(generated);
        }
    });
});
