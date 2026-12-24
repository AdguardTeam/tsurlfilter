import escapeStringRegexp from 'escape-string-regexp';
import { describe, expect, it } from 'vitest';

import { config, setConfiguration } from '../../src/configuration';
import { CosmeticOption } from '../../src/engine/cosmetic-option';
import { Engine } from '../../src/engine/engine';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import type { NetworkRule } from '../../src/rules/network-rule';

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

describe('TestEngineMatchRequest - popup rules priority', () => {
    const blockerRegexpText = '/^https?:\\/\\/.*\\.php/$popup,domain=example.org';
    const exceptionShortcutText = '@@test.php$popup,domain=example.org';
    const exceptionRegexpText = '@@/test\\.php/$popup,domain=example.org';

    // A popup opened by window.open() arrives as a document request of a
    // freshly created tab, see RequestBlockingApi.getBlockingResponse.
    const popupRequest = new Request(
        'http://example.org/test.php',
        'http://example.org/',
        RequestType.Document,
    );

    // eslint-disable-next-line max-len
    const cannaPowerBlockerText = '/^https?:\\/\\/.*\\.(jpg|jpeg|gif|png|php|svg|ico|js|txt|css)/$popup,domain=canna-power.to';
    const cannaPowerExceptionText = '@@||canna-power.to/links.php?action=$popup,domain=canna-power.to';

    const cannaPowerRequest = new Request(
        'http://canna-power.to/links.php?action=xyz',
        'http://canna-power.to/',
        RequestType.Document,
    );

    /**
     * Helper to match the popup request against the given rules and resolve
     * the texts of the popup rule and of the basic result.
     *
     * @param rules Rule texts.
     * @param request Request to match, the example.org popup by default.
     *
     * @returns Texts of the popup rule and of the basic result, null if absent.
     */
    const matchPopupRequest = (
        rules: string[],
        request: Request = popupRequest,
    ): { popupText: string | null; basicText: string | null } => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rules.join('\n') }],
        });

        const result = engine.matchRequest(request);

        const popupRule = result.getPopupRule();
        const basicResult = result.getBasicResult();

        return {
            popupText: popupRule
                ? engine.retrieveRuleText(popupRule.getFilterListId(), popupRule.getIndex())
                : null,
            basicText: basicResult
                ? engine.retrieveRuleText(basicResult.getFilterListId(), basicResult.getIndex())
                : null,
        };
    };

    it.each([
        ['blocking rule first', [blockerRegexpText, exceptionShortcutText]],
        ['allowlist rule first', [exceptionShortcutText, blockerRegexpText]],
    ])('allowlist $popup rule unblocks a popup regardless of the rules order (%s)', (_name, rules) => {
        const { popupText, basicText } = matchPopupRequest(rules);

        expect(popupText).toBe(exceptionShortcutText);
        expect(basicText).toBe(exceptionShortcutText);
    });

    it.each([
        ['blocking rule first', [blockerRegexpText, exceptionRegexpText]],
        ['allowlist rule first', [exceptionRegexpText, blockerRegexpText]],
    ])('regexp allowlist $popup rule unblocks a popup regardless of the rules order (%s)', (_name, rules) => {
        const { popupText, basicText } = matchPopupRequest(rules);

        expect(popupText).toBe(exceptionRegexpText);
        expect(basicText).toBe(exceptionRegexpText);
    });

    it.each([
        ['blocking rule first', [cannaPowerBlockerText, cannaPowerExceptionText]],
        ['allowlist rule first', [cannaPowerExceptionText, cannaPowerBlockerText]],
    ])('canna-power case: allowlist $popup rule unblocks a popup regardless of the order (%s)', (_name, rules) => {
        const { popupText, basicText } = matchPopupRequest(rules, cannaPowerRequest);

        expect(popupText).toBe(cannaPowerExceptionText);
        expect(basicText).toBe(cannaPowerExceptionText);
    });

    it('important blocking $popup rule still blocks a popup allowed by a plain $popup exception', () => {
        const importantBlockerText = '/^https?:\\/\\/.*\\.php/$popup,important,domain=example.org';

        const { popupText, basicText } = matchPopupRequest([
            importantBlockerText,
            exceptionShortcutText,
        ]);

        expect(popupText).toBe(importantBlockerText);
        expect(basicText).toBe(importantBlockerText);
    });

    it('important allowlist $popup rule unblocks a popup blocked by an important $popup rule', () => {
        const importantBlockerText = '/^https?:\\/\\/.*\\.php/$popup,important,domain=example.org';
        const importantExceptionText = '@@test.php$popup,important,domain=example.org';

        const { popupText, basicText } = matchPopupRequest([
            importantBlockerText,
            importantExceptionText,
        ]);

        expect(popupText).toBe(importantExceptionText);
        expect(basicText).toBe(importantExceptionText);
    });

    it.each([
        ['generic rule first', ['||example.org^$popup', '||example.org^$popup,domain=example.org']],
        ['specific rule first', ['||example.org^$popup,domain=example.org', '||example.org^$popup']],
    ])('several blocking $popup rules still block the popup and the most specific one wins (%s)', (_name, rules) => {
        const specificBlockerText = '||example.org^$popup,domain=example.org';
        const { popupText, basicText } = matchPopupRequest(rules);

        expect(popupText).toBe(specificBlockerText);
        expect(basicText).toBe(specificBlockerText);
    });

    it('$all rule stays out of the popup rule slot', () => {
        const blockingAllRuleText = '||example.org^$all';
        const popupBlockerText = '||example.org^$popup,domain=example.org';

        const { popupText, basicText } = matchPopupRequest([
            blockingAllRuleText,
            popupBlockerText,
        ]);

        expect(popupText).toBe(popupBlockerText);
        expect(basicText).toBe(blockingAllRuleText);
    });

    it('$badfilter removes a $popup rule', () => {
        const { popupText, basicText } = matchPopupRequest([
            blockerRegexpText,
            `${blockerRegexpText},badfilter`,
        ]);

        expect(popupText).toBeNull();
        expect(basicText).toBeNull();
    });

    it('document-level exception still disables popup blocking', () => {
        const documentExceptionText = '@@||example.org^$document';

        const { popupText, basicText } = matchPopupRequest([
            documentExceptionText,
            blockerRegexpText,
        ]);

        expect(popupText).toBe(blockerRegexpText);
        expect(basicText).toBe(documentExceptionText);
    });

    it('$popup,third-party keeps matching as before', () => {
        const thirdPartyBlockerText = '||example.org^$popup,third-party';

        // First-party popup: the rule should not match.
        expect(matchPopupRequest([thirdPartyBlockerText])).toStrictEqual({
            popupText: null,
            basicText: null,
        });

        // Third-party popup: the rule should match.
        const thirdPartyRequest = new Request(
            'http://example.org/',
            'http://other.org/',
            RequestType.Document,
        );
        expect(matchPopupRequest([thirdPartyBlockerText], thirdPartyRequest)).toStrictEqual({
            popupText: thirdPartyBlockerText,
            basicText: thirdPartyBlockerText,
        });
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

    describe('value-less $removeparam exception from another list is disabled', () => {
        const removeFirstParameter = '$removeparam=p1';
        const removeSecondParameter = '$removeparam=p2';
        const valueLessException = '@@||example.com^$removeparam';

        /**
         * Matches a request with both parameters against a filter list with
         * generic `$removeparam` rules and its own value-less exception, and
         * user rules that disable that exception and add the given one.
         *
         * @param parameterException Exception rule for the first parameter.
         *
         * @returns Texts of the applied `$removeparam` rules.
         */
        const getAppliedRemoveParamRules = (parameterException: string): (string | null)[] => {
            const engine = Engine.createSync({
                filters: [
                    {
                        id: 1,
                        content: [removeFirstParameter, removeSecondParameter, valueLessException].join('\n'),
                    },
                    {
                        id: 2,
                        content: [`${valueLessException},badfilter`, parameterException].join('\n'),
                    },
                ],
            });

            const request = new Request(
                'https://example.com/?p1=1&p2=2',
                'https://example.com/',
                RequestType.Document,
            );

            return engine.matchRequest(request)
                .getRemoveParamRules()
                .map((rule) => engine.retrieveRuleText(rule.getFilterListId(), rule.getIndex()));
        };

        it('keeps an exception for one parameter', () => {
            const parameterException = '@@||example.com^$removeparam=p1';

            const appliedRules = getAppliedRemoveParamRules(parameterException);

            // The first parameter stays allowlisted, the second one is removed.
            expect(appliedRules).toHaveLength(2);
            expect(appliedRules).toEqual(expect.arrayContaining([
                parameterException,
                removeSecondParameter,
            ]));
        });

        it('keeps an exception for one parameter limited by $domain', () => {
            const parameterException = '@@||example.com^$removeparam=p1,domain=example.com';

            const appliedRules = getAppliedRemoveParamRules(parameterException);

            // The first parameter stays allowlisted, the second one is removed.
            expect(appliedRules).toHaveLength(2);
            expect(appliedRules).toEqual(expect.arrayContaining([
                parameterException,
                removeSecondParameter,
            ]));
        });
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

describe('Case-insensitive host matching', () => {
    it('matches a ^-anchored rule with an upper-case host', () => {
        const rule = '||EXAMPLE.COM^$removeparam=x';
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rule, ignoreUnsafe: false }],
        });

        const result = engine.matchRequest(new Request('https://example.com/a?x=1', null, RequestType.Document));

        expect(result.getRemoveParamRules()).toHaveLength(1);
        expect(
            engine.retrieveRuleText(
                result.getRemoveParamRules()[0].getFilterListId(),
                result.getRemoveParamRules()[0].getIndex(),
            ),
        ).toBe(rule);
    });

    it('matches a path rule with an upper-case host', () => {
        const rule = '||EXAMPLE.COM/path';
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rule }],
        });

        const result = engine.matchRequest(
            new Request('https://sub.example.com/path', null, RequestType.Document),
        );

        expect(result.getBasicResult()).not.toBeNull();
    });

    it('matches an upper-case $domain value', () => {
        const rule = '*$domain=EXAMPLE.COM';
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rule }],
        });

        const result = engine.matchRequest(
            new Request('https://example.org/', 'https://example.com/', RequestType.Document),
        );

        expect(result.getBasicResult()).not.toBeNull();
    });
});

describe('Port in domain-anchored patterns', () => {
    it('returns a $removeparam rule for a matching port', () => {
        const rule = '||example.com:8080^$removeparam=x';
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rule, ignoreUnsafe: false }],
        });

        const result = engine.matchRequest(
            new Request('https://example.com:8080/a?x=1', null, RequestType.Document),
        );

        expect(result.getRemoveParamRules()).toHaveLength(1);
        expect(
            engine.retrieveRuleText(
                result.getRemoveParamRules()[0].getFilterListId(),
                result.getRemoveParamRules()[0].getIndex(),
            ),
        ).toBe(rule);
    });

    it('finds a path-like rule after a separator through the engine', () => {
        const rule = '||example.com^Path:8080^$match-case';
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rule }],
        });

        expect(
            engine.matchRequest(
                new Request('https://example.com/Path:8080/', null, RequestType.Document),
            ).getBasicResult(),
        ).not.toBeNull();
        expect(
            engine.matchRequest(
                new Request('https://example.com/path:8080/', null, RequestType.Document),
            ).getBasicResult(),
        ).toBeNull();
    });

    it('finds a rule with a port and a path through the engine', () => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: '||example.com:8080/path' }],
        });

        expect(
            engine.matchRequest(
                new Request('https://example.com:8080/path', null, RequestType.Document),
            ).getBasicResult(),
        ).not.toBeNull();
        expect(
            engine.matchRequest(
                new Request('https://example.com:9090/path', null, RequestType.Document),
            ).getBasicResult(),
        ).toBeNull();
        expect(
            engine.matchRequest(
                new Request('https://example.com:8080/other', null, RequestType.Document),
            ).getBasicResult(),
        ).toBeNull();
    });

    it('applies $badfilter to a rule with a port', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '||example.com:8080^',
                    '||example.com:8080^$badfilter',
                ].join('\n'),
            }],
        });

        expect(
            engine.matchRequest(
                new Request('https://example.com:8080/a', null, RequestType.Document),
            ).getBasicResult(),
        ).toBeNull();
    });

    it('matches credentials userinfo without matching a host in userinfo', () => {
        const engine = Engine.createSync({
            filters: [{ id: 1, content: '||example.com:8080^' }],
        });

        expect(
            engine.matchRequest(
                new Request('https://user:pw@example.com:8080/a', null, RequestType.Document),
            ).getBasicResult(),
        ).not.toBeNull();
        expect(
            engine.matchRequest(
                new Request('https://example.com:8080@evil.com/a', null, RequestType.Document),
            ).getBasicResult(),
        ).toBeNull();
    });

    it('does not let a port allowlist match a host in userinfo', () => {
        const rules = ['||evil.com^', '@@||example.com:8080^'];
        const engine = Engine.createSync({
            filters: [{ id: 1, content: rules.join('\n') }],
        });

        const result = engine.matchRequest(
            new Request('https://example.com:8080@evil.com/a', null, RequestType.Document),
        );
        const basicRule = result.getBasicResult();

        expect(basicRule).not.toBeNull();
        expect(basicRule!.isAllowlist()).toBe(false);
        expect(engine.retrieveRuleText(basicRule!.getFilterListId(), basicRule!.getIndex())).toBe('||evil.com^');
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
        // If createAsync correctly yields to the event loop, this macrotask
        // will run during engine creation, before createAsync resolves.
        let macrotaskRanDuringCreation = false;
        const asyncEnginePromise = Engine.createAsync({
            filters: [{ id: 1, content: rules.join('\n') }],
        });

        // This setTimeout callback is a macrotask. It will only execute
        // between other tasks — i.e. only if createAsync actually yields
        // to the event loop.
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
        // With fewer rules than CHUNK_SIZE, no event-loop yield occurs during
        // the scanning loop, so the macrotask should not have run yet.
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

describe('Cosmetic exceptions and network blocking', () => {
    const blockingRuleText = '||ads.example.com^';
    const cosmeticExceptionRuleText = '@@||example.com^$generichide';

    /**
     * Returns the text of the basic result rule of the match.
     *
     * @param engine Engine to match the request with.
     * @param request Request to match.
     * @param frameRule Frame rule to pass to the engine, if the case needs one.
     *
     * @returns Converted rule text (read back from the filter list) or `null`.
     */
    const getBasicResultText = (
        engine: Engine,
        request: Request,
        frameRule?: NetworkRule | null,
    ): string | null => {
        const basicResult = engine.matchRequest(request, frameRule).getBasicResult();

        if (!basicResult) {
            return null;
        }

        return engine.retrieveRuleText(basicResult.getFilterListId(), basicResult.getIndex());
    };

    // Only document and subdocument requests are listed: a cosmetic modifier
    // without an explicit request type restricts its rule to those two types
    // (`network-rule.ts`, `setRequestType(Document|SubDocument)`), so for any
    // other type the rule is not matched at all and the case cannot fail. A
    // modifier with an explicit type, e.g. `$generichide,script`, is matched
    // against that type too — see the separate case below.
    // The document row asserts the engine decision only: MV2 deliberately does
    // not block the main frame with rules that do not permit document requests
    // (`request-blocking-api.ts`, `getPermittedRequestTypes` check).
    it.each([
        ['document', RequestType.Document],
        ['subdocument', RequestType.SubDocument],
    ])('keeps the blocking rule for a %s request', (_name, requestType) => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [blockingRuleText, cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            requestType,
        );

        expect(getBasicResultText(engine, request)).toBe(blockingRuleText);
    });

    it.each([
        '@@||example.com^$elemhide',
        '@@||example.com^$specifichide',
        '@@||example.com^$jsinject',
    ])('keeps the blocking rule with the %s exception', (exceptionRule) => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [blockingRuleText, exceptionRule].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.SubDocument,
        );

        expect(getBasicResultText(engine, request)).toBe(blockingRuleText);
    });

    it('keeps the blocking rule when it comes from another filter list', () => {
        const engine = Engine.createSync({
            filters: [
                { id: 1, content: blockingRuleText },
                { id: 2, content: cosmeticExceptionRuleText },
            ],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.SubDocument,
        );

        expect(getBasicResultText(engine, request)).toBe(blockingRuleText);
    });

    it.each([
        ['a domain-scoped blocking rule', '||ads.example.com^$domain=example.com', cosmeticExceptionRuleText],
        ['an $important cosmetic exception', blockingRuleText, '@@||example.com^$generichide,important'],
    ])('keeps the blocking rule next to %s', (_name, blockingRule, exceptionRule) => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [blockingRule, exceptionRule].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.SubDocument,
        );

        expect(getBasicResultText(engine, request)).toBe(blockingRule);
    });

    it('still disables generic cosmetic rules of the document', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: ['||example.com^', cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://example.com/nastaveni-souhlasu',
            null,
            RequestType.Document,
        );

        expect(engine.matchRequest(request).getCosmeticOption()).toEqual(
            CosmeticOption.CosmeticOptionSpecificCSS
            | CosmeticOption.CosmeticOptionJS
            | CosmeticOption.CosmeticOptionHtml,
        );
    });

    it('reports the cosmetic exception when it outranks an allowlist rule', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: ['@@||ads.example.com^', cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.SubDocument,
        );

        // Both rules are allowlist rules, and the cosmetic exception has the
        // higher priority, so it is the one reported.
        expect(getBasicResultText(engine, request)).toBe(cosmeticExceptionRuleText);
    });

    it('keeps the blocking rule for a request type named by a cosmetic modifier', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: ['||ads.example^', '@@||ads.example^$generichide,script'].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example/a.js',
            'https://example.com/',
            RequestType.Script,
        );

        // An explicit request type lifts the document-only restriction of the
        // cosmetic modifier, so the exception matches a script request too.
        expect(getBasicResultText(engine, request)).toBe('||ads.example^');
    });

    it('keeps a $content exception as the rule that decides the request', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: ['||ads.example.com^', '@@||example.com^$content'].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/',
            RequestType.SubDocument,
        );

        // `$content` is stored in the cosmetic exception group, but it is kept in
        // `basicRule` on purpose: the `$replace` handling relies on it, so it
        // still decides the request.
        expect(getBasicResultText(engine, request)).toBe('@@||example.com^$content');
    });

    it('keeps the document-level allowlist of the frame next to a cosmetic exception', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '@@||example.org^$urlblock',
                    '@@||ads.net^$generichide,domain=example.org',
                    '||ads.net^$cookie',
                ].join('\n'),
            }],
        });

        const frameRule = engine.matchFrame('https://example.org/');
        const request = new Request(
            'https://ads.net/frame',
            'https://example.org/',
            RequestType.SubDocument,
        );

        const result = engine.matchRequest(request, frameRule);

        // The cosmetic exception must not replace the document-level allowlist
        // in the basic result: request blocking and the filtering log read
        // `getBasicResult()` to report the rule that decides the request.
        expect(getBasicResultText(engine, request, frameRule)).toBe('@@||example.org^$urlblock');
        expect(result.getCookieRules()).toHaveLength(0);
    });

    it('keeps the $content exception as the frame rule next to a hidden $document allowlist', () => {
        const contentExceptionRule = '@@||example.org^$content,important';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '||ads.net^',
                    '||ads.net^$cookie=track',
                    '@@||example.org^$document',
                    contentExceptionRule,
                ].join('\n'),
            }],
        });

        const frameUrl = 'https://example.org/';
        const frameRule = engine.matchFrame(frameUrl);
        expect(engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex()))
            .toBe(contentExceptionRule);

        const request = new Request('https://ads.net/track', frameUrl, RequestType.Script);
        const result = engine.matchRequest(request, frameRule);

        expect(result.getCookieRules()).toEqual([]);
        // The hidden `$document` allowlist is what skipped the blocking rule,
        // so it is reported as the basic result.
        expect(getBasicResultText(engine, request, frameRule)).toBe('@@||example.org^$document');
    });

    it.each([
        ['$urlblock first', ['@@||example.org^$urlblock', '@@||example.org^$generichide,genericblock']],
        ['$generichide,genericblock first', ['@@||example.org^$generichide,genericblock', '@@||example.org^$urlblock']],
    ])('keeps the generic cosmetic exception of the frame next to %s', (_name, allowlists) => {
        const cosmeticExceptionRule = '@@||example.org^$generichide,genericblock';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '||ads.net^$cookie=track',
                    ...allowlists,
                ].join('\n'),
            }],
        });

        const frameUrl = 'https://example.org/';
        const frameRule = engine.matchFrame(frameUrl);
        expect(engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex()))
            .toBe(cosmeticExceptionRule);

        const request = new Request('https://ads.net/frame', frameUrl, RequestType.SubDocument);
        const result = engine.matchRequest(request, frameRule);

        expect(result.getCosmeticOption())
            .toBe(CosmeticOption.CosmeticOptionAll ^ CosmeticOption.CosmeticOptionGenericCSS);
        expect(result.getCookieRules()).toEqual([]);
    });

    it.each([
        ['$genericblock first', ['@@||example.org^$genericblock', '@@||example.org^$content']],
        ['$content first', ['@@||example.org^$content', '@@||example.org^$genericblock']],
    ])('keeps the hidden $genericblock allowlist next to %s', (_name, allowlists) => {
        const genericblockRule = '@@||example.org^$genericblock';
        const contentExceptionRule = '@@||example.org^$content';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '||ads.net^',
                    ...allowlists,
                ].join('\n'),
            }],
        });

        const frameUrl = 'https://example.org/';
        const frameRule = engine.matchFrame(frameUrl);
        expect(engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex()))
            .toBe(contentExceptionRule);

        const request = new Request('https://ads.net/x', frameUrl, RequestType.Script);
        const result = engine.matchRequest(request, frameRule);

        // The hidden `$genericblock` allowlist is what skipped the generic
        // blocking rule, so it is reported as the basic result.
        expect(getBasicResultText(engine, request, frameRule)).toBe(genericblockRule);
        expect(result.getCosmeticOption())
            .toBe(CosmeticOption.CosmeticOptionAll ^ CosmeticOption.CosmeticOptionHtml);
    });

    it('does not leak hidden allowlist rules between frames or cached requests', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '||ads.net^',
                    '@@||example.org/a^$document',
                    '@@||example.org^$content,important',
                ].join('\n'),
            }],
        });

        const request = (frameUrl: string) => new Request(
            'https://ads.net/script.js',
            frameUrl,
            RequestType.Script,
        );

        const frameA = 'https://example.org/a';
        const frameRuleA = engine.matchFrame(frameA);
        expect(getBasicResultText(engine, request(frameA), frameRuleA))
            .toBe('@@||example.org/a^$document');

        const frameB = 'https://example.org/b';
        const frameRuleB = engine.matchFrame(frameB);
        expect(getBasicResultText(engine, request(frameB), frameRuleB)).toBe('||ads.net^');
    });

    it('keeps a specific blocking rule next to a hidden $genericblock allowlist', () => {
        const blockingRule = '||ads.net^$domain=example.org';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    blockingRule,
                    '@@||example.org^$genericblock',
                    '@@||example.org^$content',
                ].join('\n'),
            }],
        });

        const frameUrl = 'https://example.org/';
        const frameRule = engine.matchFrame(frameUrl);
        const request = new Request('https://ads.net/script.js', frameUrl, RequestType.Script);

        expect(getBasicResultText(engine, request, frameRule)).toBe(blockingRule);
    });

    it('does not reuse cached results for frame rules from different filter lists', () => {
        const engine = Engine.createSync({
            filters: [
                { id: 1, content: '@@||example.org/a^$urlblock' },
                {
                    id: 2,
                    content: [
                        '@@||example.org/b^$content',
                        '||ads.net^',
                    ].join('\n'),
                },
            ],
        });

        const request = (frameUrl: string) => new Request(
            'https://ads.net/script.js',
            frameUrl,
            RequestType.Script,
        );

        const frameA = 'https://example.org/a';
        const frameRuleA = engine.matchFrame(frameA);
        expect(getBasicResultText(engine, request(frameA), frameRuleA))
            .toBe('@@||example.org/a^$urlblock');

        const frameB = 'https://example.org/b';
        const frameRuleB = engine.matchFrame(frameB);
        expect(getBasicResultText(engine, request(frameB), frameRuleB)).toBe('||ads.net^');
    });

    it('keeps the $content exception of the frame next to a $urlblock allowlist', () => {
        const contentExceptionRule = '@@||example.org^$content,important';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [
                    '||ads.net^$replace=/a/b/',
                    '@@||example.org^$urlblock',
                    contentExceptionRule,
                ].join('\n'),
            }],
        });

        const frameUrl = 'https://example.org/';
        const frameRule = engine.matchFrame(frameUrl);
        expect(engine.retrieveRuleText(frameRule!.getFilterListId(), frameRule!.getIndex()))
            .toBe(contentExceptionRule);

        const request = new Request('https://ads.net/frame', frameUrl, RequestType.SubDocument);
        const result = engine.matchRequest(request, frameRule);

        expect(result.getCosmeticOption())
            .toBe(CosmeticOption.CosmeticOptionAll ^ CosmeticOption.CosmeticOptionHtml);
        expect(getBasicResultText(engine, request, frameRule)).toBe(contentExceptionRule);
    });

    it.each([
        ['the blocking rule comes first', ['||example.com^$popup', '@@||example.com^$popup,important']],
        ['the exception comes first', ['@@||example.com^$popup,important', '||example.com^$popup']],
    ])('keeps the higher priority popup rule when %s', (_name, rules) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content: rules.join('\n') }] });

        const request = new Request('https://example.com/popup', 'https://example.org/', RequestType.Document);
        const popupRule = engine.matchRequest(request).getPopupRule();

        // The popup slot keeps the highest priority rule, not the last matched
        // one, so the order of the rules does not decide whether the popup of an
        // excepted site is closed.
        expect(engine.retrieveRuleText(popupRule!.getFilterListId(), popupRule!.getIndex()))
            .toBe('@@||example.com^$popup,important');
    });

    it('keeps an $important blocking rule blocking', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: ['||ads.example.com^$important', cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.SubDocument,
        );

        expect(getBasicResultText(engine, request)).toBe('||ads.example.com^$important');
    });

    it.each([
        // The engine normalizes the resource name: `noop.js` becomes `noopjs`.
        ['a redirect rule', ['||ads.example.com^$redirect=noop.js'], '||ads.example.com^$redirect=noopjs'],
        [
            'a redirect rule over a blocking rule',
            ['||ads.example.com^', '||ads.example.com^$redirect=noop.js'],
            '||ads.example.com^$redirect=noopjs',
        ],
        ['a popup rule', ['||ads.example.com^$popup'], '||ads.example.com^$popup'],
    ])('does not suppress %s', (_name, rules, expected) => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [...rules, cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.Document,
        );

        expect(getBasicResultText(engine, request)).toBe(expected);
    });

    it('does not suppress $replace rules', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: ['||ads.example.com^$replace=/X/Y/', cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://ads.example.com/hit',
            'https://example.com/nastaveni-souhlasu',
            RequestType.Document,
        );

        // `null` means «allow the request, the response will be modified».
        expect(getBasicResultText(engine, request)).toBeNull();
    });

    it('keeps the document-level exception of the frame next to a cosmetic exception', () => {
        const frameRuleText = '@@||example.org^$document';
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [cosmeticExceptionRuleText, frameRuleText].join('\n'),
            }],
        });

        const frameUrl = 'https://example.org/page';
        const frameRule = engine.matchFrame(frameUrl);
        const request = new Request('https://ads.example.com/hit', frameUrl, RequestType.SubDocument);
        const basicResult = engine.matchRequest(request, frameRule).getBasicResult();

        expect(basicResult).not.toBeNull();
        expect(
            engine.retrieveRuleText(basicResult!.getFilterListId(), basicResult!.getIndex()),
        ).toBe(frameRuleText);
        // The filtering-disabled state of the frame is what gates `$csp`, `$header`
        // and `$cookie` rules for its sub-requests.
        expect(basicResult!.isFilteringDisabled()).toBe(true);
    });

    it('returns the cosmetic exception when no rule blocks the request', () => {
        const engine = Engine.createSync({
            filters: [{
                id: 1,
                content: [cosmeticExceptionRuleText].join('\n'),
            }],
        });

        const request = new Request(
            'https://example.com/nastaveni-souhlasu',
            null,
            RequestType.Document,
        );

        expect(getBasicResultText(engine, request)).toBe(cosmeticExceptionRuleText);
    });
});
