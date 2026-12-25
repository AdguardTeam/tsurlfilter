import escapeStringRegexp from 'escape-string-regexp';
import { describe, expect, it } from 'vitest';

import { config, setConfiguration } from '../../src/configuration';
import { CosmeticOption } from '../../src/engine/cosmetic-option';
import { Engine } from '../../src/engine/engine';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { RuleFactory } from '../../src/rules/rule-factory';

const createRequest = (url: string): Request => new Request(url, null, RequestType.Document);

/**
 * Helper function to get the rule index from the raw filter list by the rule text.
 *
 * @param rawFilterList Raw filter list.
 * @param rule Rule text.
 *
 * @returns Rule index or -1 if the rule couldn't be found.
 */
const getRawRuleIndex = (rawFilterList: string, rule: string): number => {
    return rawFilterList.search(new RegExp(`^${escapeStringRegexp(rule)}$`, 'm'));
};

describe('Engine Tests', () => {
    describe('getDocumentOrStealthExceptionRules', () => {
        it.each(['createSync', 'createAsync'] as const)(
            '%s returns stealth and document exceptions with badfilter applied',
            async (factory) => {
                const engine = await Engine[factory]({
                    filters: [{
                        id: 1,
                        content: [
                            '@@||a.org^$stealth',
                            '@@||b.org^$stealth=fingerprinting',
                            '@@||c.org^$stealth=referrer',
                            '@@||d.org^$document',
                            '@@||e.org^$stealth',
                            '@@||e.org^$stealth,badfilter',
                            '@@||f.org^$subdocument',
                            '||g.org^$document',
                            '||h.org^',
                            '@@||i.org^$doc',
                            '@@||explicit.org^$elemhide,content,urlblock,jsinject',
                            '@@||j.org^$stealth=fingerprinting',
                            '@@||j.org^$stealth=referrer,badfilter',
                        ].join('\n'),
                    }],
                });

                const texts = engine.getDocumentOrStealthExceptionRules().map((rule) => {
                    return engine.retrieveRuleText(rule.getFilterListId(), rule.getIndex());
                });

                expect(texts).toStrictEqual([
                    '@@||a.org^$stealth',
                    '@@||b.org^$stealth=fingerprinting',
                    '@@||c.org^$stealth=referrer',
                    '@@||d.org^$document',
                    '@@||i.org^$document',
                    '@@||j.org^$stealth=fingerprinting',
                ]);
            },
        );

        it.each(['createSync', 'createAsync'] as const)(
            '%s returns no rules without candidates',
            async (factory) => {
                const engine = await Engine[factory]({
                    filters: [{ id: 1, content: ['||example.org^', 'example.org##.ad'].join('\n') }],
                });

                expect(engine.getDocumentOrStealthExceptionRules()).toStrictEqual([]);
            },
        );
    });

    it('works if request matches rule', () => {
        const rules = ['||example.org^$third-party'];
        const text = rules.join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        let request = new Request('https://example.org', '', RequestType.Document);
        let result = engine.matchRequest(request);

        expect(result.basicRule).toBeNull();
        expect(result.documentRule).toBeNull();
        expect(result.replaceRules).toBeNull();
        expect(result.cspRules).toBeNull();
        expect(result.cookieRules).toBeNull();
        expect(result.stealthRules).toBeNull();

        request = new Request('https://example.org', 'https://example.org', RequestType.Document);
        result = engine.matchRequest(request);

        expect(result.basicRule).toBeNull();
        expect(result.documentRule).toBeNull();
        expect(result.replaceRules).toBeNull();
        expect(result.cspRules).toBeNull();
        expect(result.cookieRules).toBeNull();
        expect(result.stealthRules).toBeNull();
    });

    it('applies a rule outside a negated regexp $domain (F-001)', () => {
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: '/ads/banner.js$domain=~/(^|\\.)example\\.com/',
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        const excepted = engine.matchRequest(new Request(
            'https://example.com/ads/banner.js',
            'https://example.com/',
            RequestType.Script,
        ));
        expect(excepted.basicRule).toBeNull();

        const subdomain = engine.matchRequest(new Request(
            'https://sub.example.com/ads/banner.js',
            'https://sub.example.com/',
            RequestType.Script,
        ));
        expect(subdomain.basicRule).toBeNull();

        const other = engine.matchRequest(new Request(
            'https://example.org/ads/banner.js',
            'https://example.org/',
            RequestType.Script,
        ));
        expect(other.basicRule).not.toBeNull();
    });

    it('keeps a regex rule with escaped $ and no modifiers', () => {
        // Regression: `getRuleParts` treated the `-1` separator index as an
        // invalid rule and dropped `/a\$b\$c/`, while `RuleFactory` parsed it.
        const ruleText = '/a\\$b\\$c/';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: ruleText,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);
    });

    it('does not match a URL without the whitespace before the modifier separator', () => {
        // The space is a part of the pattern.
        const ruleText = '/ads/banner.js $script';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: ruleText,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        const request = new Request('https://example.com/ads/banner.js', '', RequestType.Script);
        const result = engine.matchRequest(request);

        expect(result.basicRule).toBeNull();
    });

    it('matches a regex rule ending in $/', () => {
        // Regression: `getRuleParts` split at the `$` before the final `/`,
        // so the engine loaded a rule that could never match.
        const ruleText = '/ads\\/banner\\.js$/';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: ruleText,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        const request = new Request('https://example.com/ads/banner.js', '', RequestType.Document);
        const result = engine.matchRequest(request);

        expect(result.basicRule).not.toBeNull();
    });

    it('matches a regex rule with a $ anchor before |', () => {
        // Regression: the fast split treated `$|` as the modifier separator,
        // so the engine loaded a rule that could never match.
        const ruleText = '/\\/[a-f0-9]{32}\\.js(?:$|\\?)/';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: ruleText,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        const request = new Request(
            'https://example.com/0123456789abcdef0123456789abcdef.js',
            '',
            RequestType.Document,
        );
        const result = engine.matchRequest(request);

        expect(result.basicRule).not.toBeNull();
    });

    it('matches a regex rule whose pattern contains a literal $', () => {
        // Regression: `$b` was treated as a modifier list, so the engine
        // loaded the rule with the pattern `/[a` and never matched it.
        const ruleText = '/[a$b]/';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: ruleText,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        const request = new Request('https://example.com/a', '', RequestType.Document);
        const result = engine.matchRequest(request);

        expect(result.basicRule).not.toBeNull();
    });

    it('works if frame matches rule', () => {
        const ruleText = '@@||example.org$document';
        const rules = [ruleText];
        const text = rules.join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(1);

        const request = new Request('https://example.org', '', RequestType.Document);
        const result = engine.matchRequest(request);

        expect(result.basicRule).not.toBeNull();
        // eslint-disable-next-line max-len
        expect(engine.retrieveRuleText(result.basicRule!.getFilterListId(), result.basicRule!.getIndex())).toBe(ruleText);
        expect(result.documentRule).toBeNull();

        let frameRule = engine.matchFrame('https://example.org');
        expect(frameRule).not.toBeNull();
        expect(engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex())).toBe(ruleText);

        frameRule = engine.matchFrame('https://test.com');
        expect(frameRule).toBeNull();
    });

    it('retrieveRuleText', () => {
        const rules1 = [
            '||example.org^$third-party',
            '##banner',
        ];
        const list1 = rules1.join('\n');

        const rules2 = [
            "#%#//scriptlet('set-constant', 'foo', 'bar')",
            '#@#.yay',
        ];
        const list2 = rules2.join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: list1,
                },
                {
                    id: 2,
                    content: list2,
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(4);

        // List 1
        let ruleText: string | null = engine.retrieveRuleText(1, getRawRuleIndex(list1, rules1[0]));
        expect(ruleText).not.toBeNull();
        expect(ruleText).toStrictEqual('||example.org^$third-party');

        ruleText = engine.retrieveRuleText(1, getRawRuleIndex(list1, rules1[1]));
        expect(ruleText).not.toBeNull();
        expect(ruleText).toStrictEqual('##banner');

        // List 2
        ruleText = engine.retrieveRuleText(2, getRawRuleIndex(list2, rules2[0]));
        expect(ruleText).not.toBeNull();
        expect(ruleText).toStrictEqual("#%#//scriptlet('set-constant', 'foo', 'bar')");

        ruleText = engine.retrieveRuleText(2, getRawRuleIndex(list2, rules2[1]));
        expect(ruleText).not.toBeNull();
        expect(ruleText).toStrictEqual('#@#.yay');

        // Should return null if the rule is not found, e.g. wrong filterId or ruleIndex
        ruleText = engine.retrieveRuleText(1, 9999);
        expect(ruleText).toBeNull();

        ruleText = engine.retrieveRuleText(2000, 4);
        expect(ruleText).toBeNull();
    });
});

describe('TestEngine - postponed load rules', () => {
    const rules = ['||example.org^$third-party', 'example.org##banner'];

    it('works rules are loaded', () => {
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\n'),
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(2);
    });

    it('works rules are loaded async', async () => {
        const engine = await Engine.createAsync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\r\n'),
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(2);
    });
});

it('TestEngine - configuration', () => {
    const rules = ['||example.org^$third-party'];
    setConfiguration({
        engine: 'test-engine',
        version: 'test-version',
        verbose: true,
    });

    Engine.createSync({
        filters: [
            {
                id: 1,
                content: rules.join('\n'),
            },
        ],
    });

    expect(config.engine).toBe('test-engine');
    expect(config.version).toBe('test-version');
    expect(config.verbose).toBe(true);
});

describe('TestEngineMatchRequest - advanced modifiers', () => {
    it('works if advanced modifier rules are found', () => {
        const cspRule = '||example.org^$csp=frame-src \'none\'';
        const replaceRule = '||example.org^$replace=/text-to-be-replaced/new-text/i';
        const cookieRule = '||example.org^$cookie';
        const removeParamRule = '||example.org^$removeparam=p1';
        const rules = [cspRule, replaceRule, cookieRule, removeParamRule];

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\n'),
                },
            ],
        });

        const request = new Request('https://example.org', '', RequestType.Document);
        const result = engine.matchRequest(request);

        expect(result.basicRule).toBeNull();
        expect(result.documentRule).toBeNull();
        expect(result.replaceRules).not.toBeNull();
        expect(result.replaceRules).toHaveLength(1);
        expect(
            engine.retrieveRuleText(result.replaceRules![0].getFilterListId(), result.replaceRules![0].getIndex()),
        ).toBe(replaceRule);
        expect(result.cspRules).not.toBeNull();
        expect(result.cspRules).toHaveLength(1);
        expect(
            engine.retrieveRuleText(result.cspRules![0].getFilterListId(), result.cspRules![0].getIndex()),
        ).toBe(cspRule);
        expect(result.cookieRules).not.toBeNull();
        expect(result.cookieRules).toHaveLength(1);
        expect(
            engine.retrieveRuleText(result.cookieRules![0].getFilterListId(), result.cookieRules![0].getIndex()),
        ).toBe(cookieRule);
        expect(result.removeParamRules).not.toBeNull();
        expect(result.removeParamRules).toHaveLength(1);
        expect(
            // eslint-disable-next-line max-len
            engine.retrieveRuleText(result.removeParamRules![0].getFilterListId(), result.removeParamRules![0].getIndex()),
        ).toBe(removeParamRule);
        expect(result.stealthRules).toBeNull();
    });

    it('it excludes allowlist rules, even if there are two badfilter rules', () => {
        const redirectRule = '/fuckadblock.$script,redirect=prevent-fab-3.2.0';
        const allowlistRule = '@@/fuckadblock.min.js$domain=example.org';
        const allowlistBadfilterRule = '@@/fuckadblock.min.js$domain=example.org,badfilter';
        const badfilterRule = '/fuckadblock.min.js$badfilter';

        const text = [
            redirectRule,
            allowlistRule,
            badfilterRule,
            allowlistBadfilterRule,
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        const request = new Request(
            'https://example.org/fuckadblock.min.js',
            'https://example.org/url.html',
            RequestType.Script,
        );
        const result = engine.matchRequest(request);

        const rule = result.getBasicResult();
        expect(rule).not.toBeNull();
        expect(engine.retrieveRuleText(rule!.getFilterListId(), rule!.getIndex())).toBe(redirectRule);
        expect(result.getDocumentBlockingResult()).toBeNull();
    });
});

describe('TestEngineMatchRequest - redirect modifier', () => {
    it('checks if with redirect modifier resource type is not ignored', () => {
        const text = [
            '||ya.ru$redirect=1x1-transparent.gif,image',
            '||ya.ru$redirect=1x1-transparent.gif',
            '@@||ya.ru$redirect=1x1-transparent.gif',
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        const request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Image,
        );
        const result = engine.matchRequest(request);

        expect(result.getBasicResult()).toBeNull();
        expect(result.getDocumentBlockingResult()).toBeNull();
    });

    it('checks if with allowlist redirect modifier resource type is not ignored', () => {
        const text = [
            '||ya.ru$redirect=1x1-transparent.gif',
            '@@||ya.ru$redirect=1x1-transparent.gif,image',
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Image,
        );
        expect(engine.matchRequest(request).getBasicResult()).toBeNull();

        request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Media,
        );
        expect(engine.matchRequest(request).getBasicResult()).not.toBeNull();
    });

    it('checks that unrelated exception does not exclude other blocking rules', () => {
        const text = [
            '||ya.ru$redirect=1x1-transparent.gif',
            '@@||ya.ru$redirect=2x2-transparent.png',
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        const request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Image,
        );
        const basicResult = engine.matchRequest(request).getBasicResult();
        expect(basicResult).not.toBeNull();
        expect(
            engine.retrieveRuleText(basicResult!.getFilterListId(), basicResult!.getIndex()),
        ).toBe('||ya.ru$redirect=1x1-transparent.gif');
    });

    it('checks that it is possible to exclude all redirects with `@@$redirect` rule', () => {
        const text = [
            '||ya.ru$redirect=1x1-transparent.gif,image',
            '||ya.ru$redirect=1x1-transparent.gif',
            '||ya.ru$redirect=2x2-transparent.png',
            '@@||ya.ru$redirect',
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Image,
        );
        expect(engine.matchRequest(request).getBasicResult()).toBeNull();

        request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Media,
        );
        expect(engine.matchRequest(request).getBasicResult()).toBeNull();
    });

    it('checks that it is possible to exclude all redirects with `@@$redirect` rule - resource type', () => {
        const text = [
            '||ya.ru$redirect=1x1-transparent.gif,image',
            '||ya.ru$redirect=1x1-transparent.gif',
            '||ya.ru$redirect=2x2-transparent.png',
            '@@||ya.ru$redirect,image',
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Image,
        );
        expect(engine.matchRequest(request).getBasicResult()).toBeNull();

        request = new Request(
            'http://ya.ru/',
            null,
            RequestType.Media,
        );
        expect(engine.matchRequest(request).getBasicResult()).not.toBeNull();
    });
});

describe('TestEngineMatchRequest - redirect-rule modifier', () => {
    it('checks if redirect-rule is found for blocked requests only', () => {
        const text = [
            '||example.org/script.js',
            '||example.org^$redirect-rule=noopjs',
        ].join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let request = new Request(
            'https://example.org/script.js',
            null,
            RequestType.Script,
        );
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe('||example.org^$redirect-rule=noopjs');

        request = new Request(
            'https://example.org/index.js',
            null,
            RequestType.Script,
        );
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).toBeNull();
    });

    it('checks if redirect-rule is negated by allowlist $redirect rule', () => {
        const rules = [
            '||example.org/script.js',
            '||example.org^$redirect-rule=noopjs',
            '@@||example.org/script.js?unblock$redirect',
        ];

        const text = rules.join('\n');

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let request = new Request(
            'https://example.org/script.js',
            null,
            RequestType.Script,
        );
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            getRawRuleIndex(text, rules[1]),
        ).toBe(
            result.getBasicResult()!.getIndex(),
        );

        request = new Request(
            'https://example.org/index.js',
            null,
            RequestType.Script,
        );
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).toBeNull();

        request = new Request(
            'https://example.org/script.js?unblock',
            null,
            RequestType.Script,
        );
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            getRawRuleIndex(text, rules[0]),
        ).toBe(
            result.getBasicResult()!.getIndex(),
        );
    });
});

describe('TestEngineMatchRequest - document modifier', () => {
    it('respects document modifier request type in blocking rules', () => {
        const documentBlockingRuleText = '||example.org^$document';

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: documentBlockingRuleText,
                },
            ],
        });

        let request = new Request('http://example.org/', null, RequestType.Document);
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(documentBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(documentBlockingRuleText);

        request = new Request('http://other.org/', null, RequestType.Document);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).toBeNull();
        expect(result.getDocumentBlockingResult()).toBeNull();

        request = new Request('http://example.org/', null, RequestType.Image);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).toBeNull();
        expect(result.getDocumentBlockingResult()).toBeNull();
    });

    it('respects document modifier request type in blocking rules - other request types', () => {
        const documentBlockingRuleText = '||example.org^$document,script';

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: documentBlockingRuleText,
                },
            ],
        });

        let request = new Request('http://example.org/', null, RequestType.Document);
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(documentBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(documentBlockingRuleText);

        request = new Request('http://example.org/', null, RequestType.Script);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(documentBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(documentBlockingRuleText);

        request = new Request('http://example.org/', null, RequestType.Image);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).toBeNull();
        expect(result.getDocumentBlockingResult()).toBeNull();
    });
});

describe('TestEngineMatchRequest - all modifier', () => {
    it('respects $all modifier with all request types in blocking rules', () => {
        const allBlockingRuleText = '||example.org^$all';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: allBlockingRuleText,
                },
            ],
        });

        let request = new Request('http://example.org/', null, RequestType.Document);
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(allBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(allBlockingRuleText);

        request = new Request('http://other.org/', null, RequestType.Document);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).toBeNull();
        expect(result.getDocumentBlockingResult()).toBeNull();

        request = new Request('http://example.org/', null, RequestType.Image);
        result = engine.matchRequest(request);
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(allBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(allBlockingRuleText);
    });
});

describe('TestEngineMatchRequest - popup modifier', () => {
    it('match requests against basic and popup blocking rules', () => {
        const blockingRuleText = '||example.org^';
        const popupBlockingRuleText = '||example.org^$popup';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: blockingRuleText,
                },
                {
                    id: 2,
                    content: popupBlockingRuleText,
                },
            ],
        });

        // Tests matching an XMLHttpRequest; expects to match the basic blocking rule
        let request = new Request('http://example.org/', 'http://example.com/', RequestType.XmlHttpRequest);
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toEqual(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).toBeNull();

        // Tests matching a script request; expects to match the basic blocking rule
        request = new Request('http://example.org/', 'http://example.com/', RequestType.Script);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toEqual(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).toBeNull();

        // Tests matching an image request; expects to match the basic blocking rule
        request = new Request('http://example.org/', 'http://example.com/', RequestType.Image);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toEqual(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).toBeNull();

        // Tests matching a document request; expects to match the popup blocking rule
        request = new Request('http://example.org/', 'http://example.com/', RequestType.Document);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toBe(popupBlockingRuleText);
    });

    it('match requests against all and popup blocking rules', () => {
        const blockingAllRuleText = '||example.org^$all';
        const popupBlockingRuleText = '||example.org^$popup';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: blockingAllRuleText,
                },
                {
                    id: 2,
                    content: popupBlockingRuleText,
                },
            ],
        });

        // Tests matching an XMLHttpRequest; expects to match the all-encompassing blocking rule
        let request = new Request('http://example.org/', 'http://example.com/', RequestType.XmlHttpRequest);
        let result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingAllRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toEqual(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();

        // Tests matching a script request; expects to match the all-encompassing blocking rule
        request = new Request('http://example.org/', 'http://example.com/', RequestType.Script);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingAllRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toEqual(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(blockingAllRuleText);

        // Tests matching an image request; expects to match the all-encompassing blocking rule
        request = new Request('http://example.org/', 'http://example.com/', RequestType.Image);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingAllRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toEqual(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(blockingAllRuleText);

        // Tests matching a document request; expects to match the popup blocking rule
        request = new Request('http://example.org/', 'http://example.com/', RequestType.Document);
        result = engine.matchRequest(request);
        expect(result.getBasicResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(result.getBasicResult()!.getFilterListId(), result.getBasicResult()!.getIndex()),
        ).toBe(blockingAllRuleText);
        expect(
            engine.retrieveRuleText(result.getPopupRule()!.getFilterListId(), result.getPopupRule()!.getIndex()),
        ).toBe(popupBlockingRuleText);
        expect(result.getDocumentBlockingResult()).not.toBeNull();
        expect(
            engine.retrieveRuleText(
                result.getDocumentBlockingResult()!.getFilterListId(),
                result.getDocumentBlockingResult()!.getIndex(),
            ),
        ).toBe(blockingAllRuleText);
    });
});

describe('TestEngineCosmeticResult - elemhide', () => {
    const specificRuleContent = 'banner_specific';
    const specificRule = `example.org##${specificRuleContent}`;

    const genericRuleContent = 'banner_generic';
    const genericRule = `##${genericRuleContent}`;

    const genericDisabledRuleContent = 'banner_generic_disabled';
    const genericDisabledRule = `##${genericDisabledRuleContent}`;
    const specificDisablingRule = `example.org#@#${genericDisabledRuleContent}`;

    const extCssSpecificRuleText = '.ext_css_specific[-ext-contains=test]';
    const extCssSpecificRule = `example.org##${extCssSpecificRuleText}`;
    const extCssGenericRuleText = '.ext_css_generic[-ext-contains=test]';
    const extCssGenericRule = `##${extCssGenericRuleText}`;

    const rules = [
        specificRule,
        specificDisablingRule,
        genericRule,
        genericDisabledRule,
        extCssSpecificRule,
        extCssGenericRule,
    ];

    const engine = Engine.createSync({
        filters: [
            {
                id: 1,
                content: rules.join('\n'),
            },
        ],
    });

    it('works if returns correct cosmetic elemhide result', () => {
        let result = engine.getCosmeticResult(createRequest('https://an-other-domain.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.elementHiding.generic.length).toEqual(2);
        expect(result.elementHiding.specific.length).toEqual(0);
        expect(result.elementHiding.genericExtCss.length).toBe(1);
        expect(result.elementHiding.specificExtCss.length).toBe(0);

        result = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.elementHiding.generic.length).toEqual(1);
        expect(result.elementHiding.specific.length).toEqual(1);
        expect(result.elementHiding.genericExtCss.length).toBe(1);
        expect(result.elementHiding.specificExtCss.length).toBe(1);

        result = engine.getCosmeticResult(
            createRequest('http://example.org'),
            CosmeticOption.CosmeticOptionGenericCSS & CosmeticOption.CosmeticOptionSpecificCSS,
        );

        expect(result.elementHiding.generic.length).toEqual(0);
        expect(result.elementHiding.specific.length).toEqual(0);
        expect(result.elementHiding.genericExtCss.length).toBe(0);
        expect(result.elementHiding.specificExtCss.length).toBe(0);

        result = engine.getCosmeticResult(
            createRequest('http://example.org'),
            CosmeticOption.CosmeticOptionGenericCSS
            | CosmeticOption.CosmeticOptionSpecificCSS,
        );

        expect(result.elementHiding.generic.length).toEqual(1);
        expect(result.elementHiding.specific.length).toEqual(1);
        expect(result.elementHiding.genericExtCss.length).toBe(1);
        expect(result.elementHiding.specificExtCss.length).toBe(1);
    });
});

describe('TestEngineCosmeticResult - cosmetic css', () => {
    const cssRuleText = '.cosmetic { visibility: hidden; }';
    const specificCssRule = `example.org#$#${cssRuleText}`;
    const genericCssRule = `#$#${cssRuleText}`;
    const extCssCssRuleText = ':upward(.ext-css-cosmetic) { visibility: hidden; }';
    const extCssSpecificCssRule = `example.org#$#${extCssCssRuleText}`;
    const extCssGenericCssRule = `#$#${extCssCssRuleText}`;

    const rules = [
        specificCssRule,
        genericCssRule,
        extCssSpecificCssRule,
        extCssGenericCssRule,
    ];

    const engine = Engine.createSync({
        filters: [
            {
                id: 1,
                content: rules.join('\n'),
            },
        ],
    });

    it('works if returns correct cosmetic css result', () => {
        let result = engine.getCosmeticResult(createRequest('https://an-other-domain.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.CSS.generic.length).toEqual(1);
        expect(result.CSS.specific.length).toEqual(0);
        expect(result.CSS.genericExtCss.length).toBe(1);
        expect(result.CSS.specificExtCss.length).toBe(0);

        result = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.CSS.generic.length).toEqual(1);
        expect(result.CSS.specific.length).toEqual(1);
        expect(result.CSS.genericExtCss.length).toBe(1);
        expect(result.CSS.specificExtCss.length).toBe(1);

        result = engine.getCosmeticResult(
            createRequest('http://example.org'),
            CosmeticOption.CosmeticOptionSpecificCSS & CosmeticOption.CosmeticOptionGenericCSS,
        );

        expect(result.CSS.generic.length).toEqual(0);
        expect(result.CSS.specific.length).toEqual(0);
        expect(result.CSS.genericExtCss.length).toBe(0);
        expect(result.CSS.specificExtCss.length).toBe(0);

        result = engine.getCosmeticResult(
            createRequest('http://example.org'),
            CosmeticOption.CosmeticOptionGenericCSS | CosmeticOption.CosmeticOptionSpecificCSS,
        );

        expect(result.CSS.generic.length).toEqual(1);
        expect(result.CSS.specific.length).toEqual(1);
        expect(result.CSS.genericExtCss.length).toBe(1);
        expect(result.CSS.specificExtCss.length).toBe(1);
    });
});

describe('TestEngineCosmeticResult - js', () => {
    const jsRuleText = 'window.__gaq = undefined;';
    const specificJsRule = `example.org#%#${jsRuleText}`;
    const genericJsRule = `#%#${jsRuleText}`;

    const rules = [
        specificJsRule,
        genericJsRule,
    ];

    // https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2650
    it('matches wildcard cosmetic rules with private domains (com.ru)', () => {
        const hidingRule = 'flightradar24.*##body';
        const jsRule = 'flightradar24.*#%#alert(1);';
        const rawFilterList = [hidingRule, jsRule].join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rawFilterList,
                },
            ],
        });
        const result = engine.getCosmeticResult(
            createRequest('https://flightradar24.com.ru/faq/'),
            CosmeticOption.CosmeticOptionAll,
        );

        expect(result.JS.specific.length).toEqual(1);
        expect(
            getRawRuleIndex(rawFilterList, jsRule),
        ).toBe(
            result.JS.specific[0].getIndex(),
        );

        expect(result.elementHiding.specific.length).toEqual(1);
        expect(
            getRawRuleIndex(rawFilterList, hidingRule),
        ).toBe(
            result.elementHiding.specific[0].getIndex(),
        );
    });

    it('works if returns correct cosmetic js result', () => {
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\n'),
                },
            ],
        });

        let result = engine.getCosmeticResult(createRequest('https://an-other-domain.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.JS.generic.length).toEqual(1);
        expect(result.JS.specific.length).toEqual(0);

        result = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.JS.generic.length).toEqual(1);
        expect(result.JS.specific.length).toEqual(1);

        result = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionJS);

        expect(result.JS.generic.length).toEqual(1);
        expect(result.JS.specific.length).toEqual(1);
    });

    it('works javascript rules are ignored with filter list setting', () => {
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\n'),
                    ignoreJS: true,
                },
            ],
        });

        let result = engine.getCosmeticResult(createRequest('https://an-other-domain.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.JS.generic.length).toEqual(0);
        expect(result.JS.specific.length).toEqual(0);

        result = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionAll);

        expect(result.JS.generic.length).toEqual(0);
        expect(result.JS.specific.length).toEqual(0);

        result = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionJS);

        expect(result.JS.generic.length).toEqual(0);
        expect(result.JS.specific.length).toEqual(0);
    });
});

describe('$urlblock modifier', () => {
    it('should not have higher priority than important', () => {
        const important = '||example.com$important';
        const urlblock = '@@||example.org$urlblock';

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: [important, urlblock].join('\n'),
                },
            ],
        });

        const frameRule = engine.matchFrame('http://example.org');
        expect(frameRule).not.toBeNull();
        expect(
            engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex()),
        ).toBe(urlblock);

        const request = new Request('http://example.com/image.png', 'http://example.org', RequestType.Image);
        const result = engine.matchRequest(request, frameRule);
        const basicResult = result.getBasicResult();
        expect(basicResult).toBeTruthy();
        expect(
            engine.retrieveRuleText(basicResult!.getFilterListId(), basicResult!.getIndex()),
        ).toEqual(important);
        expect(result.getDocumentBlockingResult()).toBeNull();
    });
});

describe('$badfilter modifier', () => {
    it('checks badfilter rule negates network rule', () => {
        const rules = [
            '$script,domain=example.com|example.org',
            '$script,domain=example.com,badfilter',
        ];
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\n'),
                },
            ],
        });

        expect(engine.getRulesCount()).toBe(2);

        let request = new Request('https://example.com', 'https://example.com', RequestType.Script);
        let result = engine.matchRequest(request);
        expect(result.basicRule).toBeNull();

        request = new Request('https://example.org', 'https://example.org', RequestType.Script);
        result = engine.matchRequest(request);
        expect(result.basicRule).not.toBeNull();
    });

    it('does not negate a rule with a different value-bearing modifier value', () => {
        const rules = [
            '||example.org^$removeparam=foo',
            '||example.org^$removeparam=bar,badfilter',
        ];
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rules.join('\n'),
                },
            ],
        });

        const request = new Request('https://example.org', 'https://example.org', RequestType.Document);
        const result = engine.matchRequest(request);

        expect(result.getRemoveParamRules()).toHaveLength(1);
        expect(result.getRemoveParamRules()[0].getAdvancedModifierValue()).toBe('foo');
    });
});

describe('$genericblock modifier', () => {
    it('disables network generic rules', () => {
        const genericblockRule = '@@||domain.com^$genericblock';
        const networkGenericRule = '||example.org^';
        const networkNegatedGenericRule = '||domain.com^$domain=~example.com';

        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: [
                        networkGenericRule,
                        networkNegatedGenericRule,
                        genericblockRule,
                    ].join('\n'),
                },
            ],
        });

        const frameRule = engine.matchFrame('https://domain.com');
        expect(frameRule).not.toBeNull();
        expect(
            engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex()),
        ).toBe(genericblockRule);

        const result = engine.matchRequest(new Request(
            'https://example.org',
            'https://domain.com',
            RequestType.Script,
        ), frameRule);

        expect(result.basicRule).toBeNull();
        expect(
            engine.retrieveRuleText(result.documentRule!.getFilterListId(), result.documentRule!.getIndex()),
        ).toBe(genericblockRule);
    });
});

describe('Match subdomains', () => {
    it('should find css rules for subdomains', () => {
        const specificHidingRule = 'example.org##div';
        const specificHidingRuleSubdomain = 'sub.example.org##h1';
        const rules = [
            specificHidingRule,
            specificHidingRuleSubdomain,
        ];
        const text = rules.join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let res = engine.getCosmeticResult(createRequest('https://www.example.org/'), CosmeticOption.CosmeticOptionAll);
        expect(res).toBeDefined();

        expect(res.elementHiding.specific).toHaveLength(1);
        expect(
            getRawRuleIndex(text, specificHidingRule),
        ).toBe(
            res.elementHiding.specific[0].getIndex(),
        );

        res = engine.getCosmeticResult(createRequest('https://sub.example.org'), CosmeticOption.CosmeticOptionAll);
        expect(res).toBeDefined();
        expect(res.elementHiding.specific).toHaveLength(2);

        expect(
            res.elementHiding.specific.map((rule) => rule.getIndex()),
        ).toContain(
            getRawRuleIndex(text, specificHidingRule),
        );

        expect(
            res.elementHiding.specific.map((rule) => rule.getIndex()),
        ).toContain(
            getRawRuleIndex(text, specificHidingRuleSubdomain),
        );
    });

    it('should find css rules with www only for domains with www', () => {
        const specificHidingRuleWithWww = 'www.i.ua###Premium';
        const specificHidingRuleWithoutWww = 'i.ua###Premium';
        const rules = [
            specificHidingRuleWithWww,
            specificHidingRuleWithoutWww,
        ];
        const text = rules.join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let res = engine.getCosmeticResult(createRequest('https://i.ua'), CosmeticOption.CosmeticOptionAll);
        expect(res.elementHiding.specific).toHaveLength(1);
        expect(
            getRawRuleIndex(text, specificHidingRuleWithoutWww),
        ).toBe(
            res.elementHiding.specific[0].getIndex(),
        );

        res = engine.getCosmeticResult(createRequest('https://mail.i.ua'), CosmeticOption.CosmeticOptionAll);
        expect(res.elementHiding.specific).toHaveLength(1);
        expect(
            getRawRuleIndex(text, specificHidingRuleWithoutWww),
        ).toBe(
            res.elementHiding.specific[0].getIndex(),
        );

        // both rules match
        res = engine.getCosmeticResult(createRequest('https://www.i.ua'), CosmeticOption.CosmeticOptionAll);
        expect(res.elementHiding.specific).toHaveLength(2);
    });

    it('should find js rules for subdomains', () => {
        const scriptletRule = 'example.org#%#//scriptlet("abort-on-property-read", "alert")';
        const subDomainScriptletRule = 'sub.example.org#%#//scriptlet("abort-on-property-read", "alert")';
        const otherSubDomainScriptletRule = 'other-sub.example.org#%#//scriptlet("abort-on-property-read", "alert")';

        const rules = [
            scriptletRule,
            subDomainScriptletRule,
            otherSubDomainScriptletRule,
        ];
        const text = rules.join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        const resOne = engine.getCosmeticResult(
            createRequest('https://example.org/test'),
            CosmeticOption.CosmeticOptionAll,
        );
        expect(resOne).toBeDefined();
        expect(resOne.JS.specific).toHaveLength(1);
        expect(
            getRawRuleIndex(text, scriptletRule),
        ).toBe(
            resOne.JS.specific[0].getIndex(),
        );

        const resTwo = engine.getCosmeticResult(
            createRequest('https://sub.example.org/test'),
            CosmeticOption.CosmeticOptionAll,
        );
        expect(resTwo).toBeDefined();
        expect(resTwo.JS.specific).toHaveLength(2);
        const indexes = resTwo.JS.specific.map((rule) => rule.getIndex());
        expect(indexes).toContain(getRawRuleIndex(text, scriptletRule));
        expect(indexes).toContain(getRawRuleIndex(text, subDomainScriptletRule));
        expect(indexes).not.toContain(getRawRuleIndex(text, otherSubDomainScriptletRule));
    });

    it('should match rules with tld domain only', () => {
        const hidingRule = 'org##body';
        const rules = [hidingRule];
        const text = rules.join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });

        let res = engine.getCosmeticResult(createRequest('http://example.org'), CosmeticOption.CosmeticOptionAll);
        expect(res.elementHiding.specific).toHaveLength(1);
        expect(
            getRawRuleIndex(text, hidingRule),
        ).toBe(
            res.elementHiding.specific[0].getIndex(),
        );

        res = engine.getCosmeticResult(createRequest('https://www.example.org/'), CosmeticOption.CosmeticOptionAll);
        expect(res.elementHiding.specific).toHaveLength(1);
        expect(
            getRawRuleIndex(text, hidingRule),
        ).toBe(
            res.elementHiding.specific[0].getIndex(),
        );
    });
});

describe('$specifichide modifier', () => {
    it('should not allowlist generic rules', () => {
        const elemhideRule = 'example.org##div';
        const cosmeticRule = 'example.org#$#div { display: none !important; }';
        const genericCosmeticRule = '#$#div { display: none !important; }';
        const genericElemhideRule = '##div';
        const genericCssRuleWithExclusion = '~google.com#$#div { display: none !important }';
        const specifichideRule = '@@||example.org^$specifichide';
        const text = [
            elemhideRule,
            cosmeticRule,
            genericCosmeticRule,
            genericElemhideRule,
            genericCssRuleWithExclusion,
            specifichideRule,
        ].join('\n');
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });
        const request = new Request('http://example.org', '', RequestType.Document);
        const result = engine.matchRequest(request);
        const cosmeticResult = engine.getCosmeticResult(createRequest('http://example.org'), result.getCosmeticOption());
        expect(cosmeticResult).toBeTruthy();
        expect(cosmeticResult.elementHiding.specific).toHaveLength(0);
        expect(cosmeticResult.elementHiding.generic).toHaveLength(1);
        // expect(cosmeticResult.elementHiding.generic[0].getText()).toBe(genericElemhideRule);
        expect(cosmeticResult.elementHiding.generic).toHaveLength(1);
        expect(
            getRawRuleIndex(text, genericElemhideRule),
        ).toBe(
            cosmeticResult.elementHiding.generic[0].getIndex(),
        );
        expect(cosmeticResult.CSS.specific).toHaveLength(0);
        expect(cosmeticResult.CSS.generic).toHaveLength(2);

        const cssGenericRules = cosmeticResult.CSS.generic;

        const genericCssRuleWithExclusionIndex = getRawRuleIndex(text, genericCssRuleWithExclusion);
        expect(
            cssGenericRules.some(
                (rule) => rule.getIndex() === genericCssRuleWithExclusionIndex,
            ),
        ).toBeTruthy();

        const genericCosmeticRuleIndex = getRawRuleIndex(text, genericCosmeticRule);
        expect(
            cssGenericRules.some(
                (rule) => rule.getIndex() === genericCosmeticRuleIndex,
            ),
        ).toBeTruthy();
    });
});

describe('Stealth cookie rules', () => {
    it('allowlists stealth cookie rules', () => {
        const stealthCookieRule = '$cookie=/.+/;maxAge=60';
        let rules = [stealthCookieRule];
        let text = rules.join('\n');
        let engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });
        let request = new Request('http://example.org', '', RequestType.Document);
        let result = engine.matchRequest(request);
        let cookieRules = result.getCookieRules();
        expect(
            engine.retrieveRuleText(cookieRules[0].getFilterListId(), cookieRules[0].getIndex()),
        ).toBe(stealthCookieRule);

        const allowlistRule = '@@||example.org^$stealth,removeparam,cookie';
        rules = [stealthCookieRule, allowlistRule];
        text = rules.join('\n');
        engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                },
            ],
        });
        request = new Request('http://example.org', '', RequestType.Document);
        result = engine.matchRequest(request);
        cookieRules = result.getCookieRules();
        expect(
            engine.retrieveRuleText(cookieRules[0].getFilterListId(), cookieRules[0].getIndex()),
        ).toBe(allowlistRule);
    });
});

describe('Unsafe rules can be ignored', () => {
    it('allowlists stealth cookie rules', () => {
        const rule = '||example.org^$removeparam=foo';
        const rules = [rule];
        const text = rules.join('\n');
        let engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                    ignoreUnsafe: true,
                },
            ],
        });
        let request = new Request('http://example.org', '', RequestType.Document);
        let result = engine.matchRequest(request);
        let removeParamRules = result.getRemoveParamRules();
        expect(removeParamRules).toHaveLength(0);

        engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: text,
                    ignoreUnsafe: false,
                },
            ],
        });
        request = new Request('http://example.org', '', RequestType.Document);
        result = engine.matchRequest(request);
        removeParamRules = result.getRemoveParamRules();
        expect(removeParamRules).toHaveLength(1);
        expect(
            engine.retrieveRuleText(removeParamRules[0].getFilterListId(), removeParamRules[0].getIndex()),
        ).toEqual(rule);
    });
});

describe('TestEngineMatchRequest - removeparam regexp with an escaped $', () => {
    it('applies a rule whose regexp value ends with an escaped $ (F-003)', () => {
        const rule = '||example.com^$removeparam=/^id\\$$/';
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rule,
                },
            ],
        });

        const result = engine.matchRequest(new Request(
            'https://example.com/page?id=1&id2=2',
            'https://example.com/',
            RequestType.Document,
        ));

        const removeParamRules = result.getRemoveParamRules();
        expect(removeParamRules).toHaveLength(1);
        expect(
            engine.retrieveRuleText(removeParamRules[0].getFilterListId(), removeParamRules[0].getIndex()),
        ).toEqual(rule);
    });

    it('applies a rule whose regexp value has an unescaped $$', () => {
        const rule = '||example.com^$removeparam=/^id$$/';
        const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });

        const result = engine.matchRequest(new Request(
            'https://example.com/page?id=1',
            'https://example.com/',
            RequestType.Document,
        ));

        expect(result.getRemoveParamRules()).toHaveLength(1);
    });

    it.each([
        ['[$path=/a|b##c/]example.com##.ad', 'https://example.com/a'],
        ['/^example##|example\\.com$/##.ad', 'https://example.com/'],
    ])('finds the cosmetic rule %s', (rule, url) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });
        const request = new Request(url, null, RequestType.Document);

        const { elementHiding } = engine.getCosmeticResult(request, CosmeticOption.CosmeticOptionAll);
        expect([...elementHiding.generic, ...elementHiding.specific]).toHaveLength(1);
    });
});

describe('Async engine creation', () => {
    it('should create engine and match rules same as sync', async () => {
        const rules = [
            '||example.org^$third-party',
            'example.org##banner',
        ];
        const options = {
            filters: [{ id: 1, content: rules.join('\n') }],
        };

        const syncEngine = Engine.createSync(options);
        const asyncEngine = await Engine.createAsync(options);

        expect(asyncEngine.getRulesCount()).toBe(syncEngine.getRulesCount());

        const request = new Request('http://example.org', 'http://other.org', RequestType.Document);
        const syncResult = syncEngine.matchRequest(request);
        const asyncResult = asyncEngine.matchRequest(request);

        expect(asyncResult.getBasicResult()).not.toBeNull();
        expect(
            asyncEngine.retrieveRuleText(
                asyncResult.getBasicResult()!.getFilterListId(),
                asyncResult.getBasicResult()!.getIndex(),
            ),
        ).toBe(
            syncEngine.retrieveRuleText(
                syncResult.getBasicResult()!.getFilterListId(),
                syncResult.getBasicResult()!.getIndex(),
            ),
        );
    });

    it('should yield to the event loop via macrotasks when rule count exceeds CHUNK_SIZE', async () => {
        // Generate enough rules to trigger at least one yield (CHUNK_SIZE = 5000).
        const ruleCount = 5500;
        const rules: string[] = [];
        for (let i = 0; i < ruleCount; i += 1) {
            rules.push(`||example${i}.org^`);
        }

        // Schedule a macrotask that sets a flag.
        // If createAsync correctly yields via setTimeout, this macrotask
        // will run during engine creation, before createAsync resolves.
        let macrotaskRanDuringCreation = false;
        const asyncEnginePromise = Engine.createAsync({
            filters: [{ id: 1, content: rules.join('\n') }],
        });

        // This setTimeout callback is a macrotask. It will only execute
        // between other macrotasks — i.e. only if createAsync actually
        // yields to the event loop via setTimeout.
        setTimeout(() => {
            macrotaskRanDuringCreation = true;
        }, 0);

        const engine = await asyncEnginePromise;

        expect(engine.getRulesCount()).toBe(ruleCount);
        expect(macrotaskRanDuringCreation).toBe(true);
    });

    it('should not yield when rule count is below CHUNK_SIZE', async () => {
        const ruleCount = 100;
        const rules: string[] = [];
        for (let i = 0; i < ruleCount; i += 1) {
            rules.push(`||small${i}.org^`);
        }

        let macrotaskRanDuringCreation = false;
        const asyncEnginePromise = Engine.createAsync({
            filters: [{ id: 1, content: rules.join('\n') }],
        });

        setTimeout(() => {
            macrotaskRanDuringCreation = true;
        }, 0);

        const engine = await asyncEnginePromise;

        expect(engine.getRulesCount()).toBe(ruleCount);
        // With fewer rules than CHUNK_SIZE, no setTimeout-based yield occurs
        // during the scanning loop, so the macrotask should not have run yet.
        expect(macrotaskRanDuringCreation).toBe(false);
    });
});

describe('$path cosmetic modifier', () => {
    it('$generichide should not disable path modifier rules', () => {
        const rulesLocal = [
            '[$path=/subpage1]example.org##.ad-banner',
            '@@||example.org^$generichide',
        ];
        const engine = Engine.createSync({
            filters: [
                {
                    id: 1,
                    content: rulesLocal.join('\n'),
                },
            ],
        });

        const result = engine.getCosmeticResult(
            createRequest('http://example.org/subpage1'),
            CosmeticOption.CosmeticOptionAll,
        );
        expect(result.elementHiding.specific.length).toEqual(1);
    });

    it('should aggregate conversion errors from multiple filter lists', () => {
        // '##^:has-text()' triggers a converter exception; using it in two separate filters
        // verifies that Engine collects errors from all lists and tags each with the correct filterId.
        const engine = Engine.createSync({
            filters: [
                { id: 1, content: '##^:has-text()' },
                { id: 2, content: ['||valid.com^', '##^:min-text-length(abc)'].join('\n') },
            ],
        });

        const errors = engine.getConversionErrors();

        expect(errors).toHaveLength(2);

        const errFromFilter1 = errors.find((e) => e.filterId === 1);
        expect(errFromFilter1).toBeDefined();
        expect(errFromFilter1!.rule).toBe('##^:has-text()');
        expect(errFromFilter1!.message).toContain('has-text');

        const errFromFilter2 = errors.find((e) => e.filterId === 2);
        expect(errFromFilter2).toBeDefined();
        expect(errFromFilter2!.rule).toBe('##^:min-text-length(abc)');
        expect(errFromFilter2!.message).toContain('min-text-length');
    });
});

it('should return empty conversion errors when all rules are valid', () => {
    const engine = Engine.createSync({
        filters: [
            { id: 1, content: '||example.com^' },
            { id: 2, content: '||example.org^' },
        ],
    });

    const errors = engine.getConversionErrors();
    expect(errors).toHaveLength(0);
});

describe('Domain-scoped rules on trailing underscore labels', () => {
    it.each([
        ['https://lorenne_.wehype.app/', true],
        ['https://a.lorenne_.wehype.app/', true],
        ['https://athenawarqueen.wehype.app/?game=battlefield-6', true],
        ['https://bobajenny.wehype.app/guild-wars-2', true],
        ['https://lorenne_.example.org/', false],
        ['https://example.org/', false],
    ])('matches the intended rules on %s', (url, matches) => {
        const css = [
            'div[aria-label="Your Privacy Matters"] { display: none !important; }',
            'body { padding-right: 0 !important; overflow: auto !important; }',
        ];
        const js = 'window.__underscoreRule = true;';
        const scriptlet = "//scriptlet('set-constant', '__underscoreScriptlet', 'true')";
        const genericJs = 'window.__genericRule = true;';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    ...css.map((content) => `wehype.app#$#${content}`),
                    `wehype.app#%#${js}`,
                    `wehype.app#%#${scriptlet}`,
                    `#%#${genericJs}`,
                ].join('\n'),
            }],
        });
        const result = engine.getCosmeticResult(
            createRequest(url),
            CosmeticOption.CosmeticOptionAll,
        );
        expect(result.CSS.specific.map((rule) => rule.getContent()).sort())
            .toEqual(matches ? [...css].sort() : []);
        expect(result.JS.specific.map((rule) => rule.getContent()).sort())
            .toEqual(matches ? [js, scriptlet].sort() : []);
        expect(result.JS.generic.map((rule) => rule.getContent())).toEqual([genericJs]);
    });
});

describe('rules that AdGuard converts', () => {
    it.each([
        'example.com#$#unknown-snippet a',
        'example.com#$#log a; unknown-snippet b',
        'example.com#$#unknown-snippet b; log a',
    ])('does not load %s and keeps the next CSS rule', (snippetRule) => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: `${snippetRule}\nexample.com#$#.x { color: red; }` }],
        });
        const result = engine.getCosmeticResult(createRequest('https://example.com/'), CosmeticOption.CosmeticOptionAll);

        expect(result.CSS.specific.map((rule) => rule.getContent())).toEqual(['.x { color: red; }']);
        expect(result.JS.specific).toEqual([]);
        expect(engine.getConversionErrors()).toMatchObject([{ filterId: 1, rule: snippetRule }]);
    });

    // The body of these rules is not CSS, and one wrong selector disables the
    // whole style sheet
    it.each([
        String.raw`##+js(aeld, , \)`,
        String.raw`##+js(set, a, \)`,
        '##+js(trusted-set-cookie, a, b)',
        '#$#log \\',
        '##.a:not(:matches-media(not print)):style(color: red)',
        '##.a:has-text(a):matches-media(print):style(color: red)',
        '##.a:matches-media(print):remove()',
        '##.a:style(;)',
        '##.a:others()',
        '##.a:not(:matches-media(print, screen))',
        '##.a:not(:matches-media(only screen))',
        '##^script:others()',
        '##^script:min-text-length(x)',
    ].flatMap((rule) => [
        rule,
        `example.com${rule}`,
        // The exception rule is alone, because it would disable the blocking rule
        rule.replace(/#(?=[#$])/, '#@'),
    ]).concat('~example.org##^responseheader(x)'))('does not load %s and keeps the rules next to it', (rule) => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: `##.x\n${rule}\nexample.com##.y` }],
        });
        const result = engine.getCosmeticResult(createRequest('https://example.com/'), CosmeticOption.CosmeticOptionAll);
        const loaded = [result.elementHiding, result.CSS, result.JS, result.Html]
            .flatMap((list) => Object.values(list).flat())
            .map((loadedRule) => loadedRule.getContent());

        expect(loaded).toEqual(['.x', '.y']);
        expect(engine.getConversionErrors()).toMatchObject([{ rule }]);
        expect(RuleFactory.createRule(rule, 1)).toBeNull();
    });

    it.each([
        ['##.a:matches-media(print)', '@media print { .a { display: none !important; } }'],
        ['##.a:not(:matches-media(print))', '@media not print { .a { display: none !important; } }'],
        [
            '##.a:not(:matches-media(screen and (hover))):style(color: red)',
            '@media not screen and (hover) { .a { color: red } }',
        ],
    ])('loads %s as a CSS rule', (rule, content) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });
        const result = engine.getCosmeticResult(createRequest('https://example.com/'), CosmeticOption.CosmeticOptionAll);

        expect(result.CSS.generic.map((loadedRule) => loadedRule.getContent())).toEqual([content]);
        expect(result.elementHiding.generic).toEqual([]);
        expect(engine.getConversionErrors()).toEqual([]);
    });

    it.each([
        ['/a,b', '/a,b/c', '/a/b'],
        ['/a]b', '/a]b', '/ab'],
        [String.raw`/\/[a,b]\//`, '/a/', '/c/'],
    ])('applies a rule with :matches-path(%s) to the same pages', (path, matching, other) => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: `example.com##.ad:matches-path(${path})` }],
        });
        const count = (url: string): number => engine
            .getCosmeticResult(createRequest(url), CosmeticOption.CosmeticOptionAll).elementHiding.specific.length;

        expect(count(`https://example.com${matching}`)).toBe(1);
        expect(count(`https://example.com${other}`)).toBe(0);
        expect(count(`https://example.org${matching}`)).toBe(0);
    });

    it.each([
        // The domain ends at the slash
        [String.raw`/example\.org\/a/`, ['https://example.org/x/a']],
        // The slash is in a group, so it cannot divide the regular expression
        [
            String.raw`/^example\.(org|com)(\/|$)/`,
            ['https://example.org/', 'https://example.org/x/a', 'https://example.com/a'],
        ],
    ])('applies a rule with the domain %s to the right pages', (domain, expected) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: `${domain}##.ad` }] });
        const pages = [
            'https://example.org/',
            'https://example.org/x/a',
            'https://example.com/a',
            'https://example.org.example.com/a',
        ].filter((url) => engine
            .getCosmeticResult(createRequest(url), CosmeticOption.CosmeticOptionAll).elementHiding.specific.length > 0);

        expect(pages).toEqual(expected);
    });
});

describe('$domain values', () => {
    it.each([
        ['x.org | ab.com', true],
        ['x.org| ab.com', true],
        ['~a.ab.com | ab.com', true],
        ['x.org | AB.com', true],
        ['x.org | ab.*', true],
        [String.raw`/^[a-z]{1,2}\.com$/`, true],
        [String.raw`/^(ab|cd)\.com$/`, true],
        [String.raw`x.org | /^[a-z]{1,2}\.com$/`, true],
        ['x.org | y.org', false],
        [String.raw`/^[a-z]{3,4}\.com$/`, false],
    ])('finds a rule with $domain=%s', (list, isFound) => {
        for (const rule of [
            `$script,domain=${list}`,
            `$domain=${list},script`,
            `/ads$script,domain=${list}`,
            `$script,app=com.domain.app|x,domain=${list}`,
        ]) {
            const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });
            const request = new Request('https://example.net/ads.js', 'https://ab.com/', RequestType.Script);

            expect(engine.matchRequest(request).basicRule !== null, rule).toBe(isFound);
        }

        for (const rule of [`[$domain=${list}]##.ad`, `[$path=/domain,domain=${list}]##.ad`]) {
            const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });
            const request = new Request('https://ab.com/domain', null, RequestType.Document);
            const { elementHiding } = engine.getCosmeticResult(request, CosmeticOption.CosmeticOptionAll);

            expect(elementHiding.generic.length + elementHiding.specific.length, rule).toBe(isFound ? 1 : 0);
        }
    });

    it('does not take the text of another value for $domain', () => {
        const rule = '$xmlhttprequest,replace=/a,domain=x.org/b/,domain=ab.com';
        const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });
        const request = new Request('https://example.net/', 'https://ab.com/', RequestType.XmlHttpRequest);

        expect(engine.matchRequest(request).getReplaceRules()).toHaveLength(1);
    });

    it.each([
        '||example.net^$script,domain=ab.com,domain=x.org',
        '||example.net^$script,domain=x.org,domain=ab.com',
        '||example.net^$script,from=ab.com,from=x.org',
        '||example.net^$script,domain=x.org,from=ab.com',
    ])('does not load %s, which has different $domain lists', (rule) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });

        for (const source of ['https://ab.com/', 'https://x.org/']) {
            const request = new Request('https://example.net/ads.js', source, RequestType.Script);
            expect(engine.matchRequest(request).basicRule).toBeNull();
        }
        expect(engine.getConversionErrors()).toHaveLength(1);
    });

    it.each([
        '||example.net^$script,domain=ab.com,domain=ab.com',
        '||example.net^$script,from=ab.com,from=ab.com',
        '||example.net^$script,domain=ab.com,from=ab.com',
    ])('loads %s, which has the same $domain list twice', (rule) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: rule }] });
        const request = new Request('https://example.net/ads.js', 'https://ab.com/', RequestType.Script);

        expect(engine.matchRequest(request).basicRule).not.toBeNull();
        expect(engine.getConversionErrors()).toHaveLength(0);
    });

    it('finds a rule with a very long $domain list', () => {
        const domains = Array.from({ length: 10_000 }, (_, i) => `a${i}.com`);
        const engine = Engine.createSync({ filters: [{ id: 1, content: `$script,domain=${domains.join('|')}` }] });
        const request = new Request('https://example.net/ads.js', 'https://a9999.com/', RequestType.Script);

        expect(engine.matchRequest(request).basicRule).not.toBeNull();
    });
});
