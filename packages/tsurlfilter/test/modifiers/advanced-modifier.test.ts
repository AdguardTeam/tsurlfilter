/* eslint-disable max-len */
import { describe, expect, it } from 'vitest';

import { CookieModifier } from '../../src/modifiers/cookie-modifier';
import { CspModifier } from '../../src/modifiers/csp-modifier';
import { HTTPMethod } from '../../src/modifiers/method-modifier';
import { RedirectModifier } from '../../src/modifiers/redirect-modifier';
import { RemoveHeaderModifier } from '../../src/modifiers/remove-header-modifier';
import { RemoveParamModifier } from '../../src/modifiers/remove-param-modifier';
import { ReplaceModifier } from '../../src/modifiers/replace-modifier';
import { UrlTransformModifier } from '../../src/modifiers/url-transform-modifier';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { NetworkRuleOption } from '../../src/rules/network-rule';
import { createNetworkRule } from '../helpers/rule-creator';

describe('NetworkRule - csp rules', () => {
    it('works if csp modifier is correctly parsed', () => {
        const directive = 'frame-src \'none\'';
        const rule = createNetworkRule(`||example.org^$csp=${directive}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CspModifier);
        expect(rule.getAdvancedModifierValue()).toBe(directive);
    });

    it('works if csp modifier is correctly parsed', () => {
        const directive = 'frame-src \'none\'';
        const rule = createNetworkRule(`||example.org^$csp=${directive},subdocument`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CspModifier);
        expect(rule.getAdvancedModifierValue()).toBe(directive);
    });

    it('works if invalid csp modifier is detected', () => {
        expect(() => {
            createNetworkRule('||example.org$csp=', 0);
        }).toThrowError('Modifier value cannot be empty');

        expect(() => {
            createNetworkRule('||example.org$csp=report-uri /csp-violation-report-endpoint/', 0);
        }).toThrowError(/Forbidden CSP directive:*/);

        expect(() => {
            createNetworkRule('||example.org$csp=report-to /csp-violation-report-endpoint/', 0);
        }).toThrowError(/Forbidden CSP directive:*/);
    });
});

describe('NetworkRule - replace rules', () => {
    it('works if replace modifier is correctly parsed', () => {
        const replaceOptionText = '/text-to-be-replaced/new-text/i';
        const rule = createNetworkRule(`||example.org^$replace=${replaceOptionText}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(ReplaceModifier);
        expect(rule.getAdvancedModifierValue()).toBe(replaceOptionText);
    });

    it('works if replace modifier is correctly parsed in regexp rule', () => {
        const replaceOptionText = '/text-to-be-replaced/new-text/i';
        const rule = createNetworkRule(`/.*/$replace=${replaceOptionText},domain=example.org`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(ReplaceModifier);
        expect(rule.getAdvancedModifierValue()).toBe(replaceOptionText);
    });

    it('works if empty replace modifier is correctly parsed', () => {
        const replaceOptionText = '/banner //i';
        const rule = createNetworkRule(`||example.org^$replace=${replaceOptionText},~third-party,xmlhttprequest`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(ReplaceModifier);
        expect(rule.getAdvancedModifierValue()).toBe(replaceOptionText);
    });

    it('works for replace modifier with few replace groups', () => {
        const replaceOptionText = '/(remove ")[\\s\\S]*(" from string)/\\$1\\$2/';
        const rule = createNetworkRule(`||example.org^$replace=${replaceOptionText}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(ReplaceModifier);
        expect(rule.getAdvancedModifierValue()).toBe(replaceOptionText);
    });

    // TODO: Fix this case in AGTree
    // it('works if it throws incorrect rule', () => {
    //     expect(() => {
    //         createNetworkRule('||example.org^$replace=/1/2/3/', 0);
    //     }).toThrowError(/Cannot parse*/);
    // });
});

describe('NetworkRule - replace rules apply', () => {
    it('checks replace apply for cyrillic texts', () => {
        const input = '<title>Старый текст</title>';
        const expected = '<title>Новый текст</title>';

        const modifier = new ReplaceModifier('/старый ТЕКСТ/Новый текст/i');
        expect(modifier).toBeTruthy();

        const applyFunc = modifier.getApplyFunc();
        expect(applyFunc).toBeTruthy();
        expect(applyFunc(input)).toBe(expected);
    });

    it('checks replace apply for jsons', () => {
        const input = `
        {
            "enabled": true,
            "force_disabled": false
        }`;

        const expected = `
        {
            "enabled": false,
            "force_disabled": false
        }`;

        const modifier = new ReplaceModifier('/"enabled": true,/"enabled": false,/i');
        expect(modifier).toBeTruthy();

        const applyFunc = modifier.getApplyFunc();
        expect(applyFunc).toBeTruthy();
        expect(applyFunc(input)).toBe(expected);
    });

    it('checks replace apply for vast text', () => {
        const input = '<?xml version="1.0" encoding="utf-8"?>\n'
                + '<VAST version="2.0">\n'
                + '    <Ad id="VPAID">\n'
                + '        <InLine>\n'
                + '            <AdSystem version="3.1">LiveRail</AdSystem>\n'
                + '            <AdTitle>VPAID Ad Manager</AdTitle>\n'
                + '            <Impression></Impression>\n'
                + '            <Creatives>\n'
                + '                <Creative sequence="1">\n'
                + '                    <Linear>\n'
                + '                        <Duration>00:00:15</Duration>\n'
                + '                        <MediaFiles>\n'
                + '                            <MediaFile delivery="progressive" width="640" height="480" scalable="1" type="application/javascript" apiFramework="VPAID"><![CDATA[http://cdn-static.liverail.com/js/LiveRail.AdManager-1.0.js?LR_PUBLISHER_ID=1331&LR_AUTOPLAY=0&LR_CONTENT=1&LR_TITLE=Foo&LR_VIDEO_ID=1234&LR_VERTICALS=international_news&LR_FORMAT=application/javascript]]></MediaFile>\n'
                + '                        </MediaFiles>\n'
                + '                    </Linear>\n'
                + '                </Creative>\n'
                + '\n'
                + '                <Creative sequence="1">\n'
                + '                    <CompanionAds>\n'
                + '                        <Companion width="300" height="250">\n'
                + '                            <HTMLResource><![CDATA[<div id="lr_comp_300x250" style=" width: 300px; height: 250px; display: none;"></div>]]></HTMLResource>\n'
                + '                        </Companion>\n'
                + '                        <Companion width="300" height="60">\n'
                + '                            <HTMLResource><![CDATA[<div id="lr_comp_300x60" style=" width: 300px; height: 60px; display: none;"></div>]]></HTMLResource>\n'
                + '                        </Companion>\n'
                + '                        <Companion width="728" height="90">\n'
                + '                            <HTMLResource><![CDATA[<div id="lr_comp_728x90" style=" width: 728px; height: 90px; display: none;"></div>]]></HTMLResource>\n'
                + '                        </Companion>\n'
                + '                    </CompanionAds>\n'
                + '                </Creative>\n'
                + '            </Creatives>\n'
                + '        </InLine>\n'
                + '    </Ad>\n'
                + '</VAST>';

        const expected = '<?xml version="1.0" encoding="utf-8"?>\n'
                + '<VAST version="2.0"></VAST>';

        const modifier = new ReplaceModifier('/(<VAST[\\s\\S]*?>)[\\s\\S]*<\\/VAST>/$1<\\/VAST>/');
        expect(modifier).toBeTruthy();

        const applyFunc = modifier.getApplyFunc();
        expect(applyFunc).toBeTruthy();
        expect(applyFunc(input)).toBe(expected);
    });

    it('unescapes special characters (\n,\t,\r...) in replace', () => {
        const input = 'test';
        const expected = '\t\n\rtest';

        const modifier = new ReplaceModifier('/(test)/\\t\\n\\r\\$1/');
        const applyFunc = modifier.getApplyFunc();
        expect(applyFunc(input)).toBe(expected);
    });
});

describe('NetworkRule - replace rules with an escaped comma', () => {
    it('inserts a comma written in the replacement', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/Example Domain/Example\, Domain/`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('<h1>Example Domain</h1>')).toBe('<h1>Example, Domain</h1>');
    });

    it('reads a comma inside a quantifier', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/Example \w{4\,6}/Fix Me!/`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('<h1>Example Domain</h1>')).toBe('<h1>Fix Me!</h1>');
    });

    it('matches a literal comma in the regexp', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/Example\, Domain/Fix Me!/`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('<h1>Example, Domain</h1>')).toBe('<h1>Fix Me!</h1>');
    });

    it('matches a literal comma in a regexp with the unicode flag', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/Example\, Domain/Fix Me!/u`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('<h1>Example, Domain</h1>')).toBe('<h1>Fix Me!</h1>');
    });

    it('keeps group references and flags', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/(example)\, (domain)/\$2\, \$1/i`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('<h1>Example, Domain</h1>')).toBe('<h1>Domain, Example</h1>');
    });

    it('keeps escaped slashes and dollar signs', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/(a)\/(b)\, /\$2\/\$1\, \$/`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('a/b, c')).toBe('b/a, $c');
    });

    it('keeps an escaped backslash before an escaped comma in the regexp', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/a\\\,b/X/`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()(String.raw`a\,b a,b`)).toBe('X a,b');
    });

    it('keeps an escaped backslash before an escaped comma in the replacement', () => {
        const rule = createNetworkRule(String.raw`||example.org^$replace=/a/b\\\,c/`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(modifier).toBeInstanceOf(ReplaceModifier);
        expect(modifier.getApplyFunc()('a')).toBe(String.raw`b\\,c`);
    });

    it('applies the rule when other modifiers follow the value', () => {
        const value = String.raw`/"enabled": true\,/"enabled": false\,/i`;
        const rule = createNetworkRule(`||example.org^$replace=${value},~third-party,xmlhttprequest`, 0);

        const modifier = rule.getAdvancedModifier() as ReplaceModifier;

        expect(rule.getAdvancedModifierValue()).toBe(value);
        expect(rule.isOptionDisabled(NetworkRuleOption.ThirdParty)).toBe(true);
        expect(rule.getPermittedRequestTypes()).toBe(RequestType.XmlHttpRequest);
        expect(modifier.getApplyFunc()('{ "enabled": true, "id": 1 }')).toBe('{ "enabled": false, "id": 1 }');
    });

    it('keeps a comma that follows an escaped backslash in a value passed to the modifier', () => {
        const modifier = new ReplaceModifier(String.raw`/a\\,b/X/`);

        expect(modifier.getApplyFunc()(String.raw`a\,b a,b`)).toBe('X a,b');
    });

    it('keeps a comma that follows an escaped backslash in the replacement of a value passed to the modifier', () => {
        const modifier = new ReplaceModifier(String.raw`/a/b\\,c/`);

        expect(modifier.getApplyFunc()('a')).toBe(String.raw`b\\,c`);
    });

    it('rejects a rule with an unescaped comma in the value', () => {
        expect(() => {
            createNetworkRule(String.raw`||example.org^$replace=/Example \w{4,6}/Fix Me!/`, 0);
        }).toThrow();
    });
});

describe('NetworkRule - cookie rules', () => {
    it('works if cookie modifier is correctly parsed', () => {
        const cookieOptionText = 'c_user';
        const rule = createNetworkRule(`||facebook.com^$third-party,cookie=${cookieOptionText}`, 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CookieModifier);
        expect(rule.getAdvancedModifierValue()).toBe(cookieOptionText);

        const cookieModifier = rule.getAdvancedModifier() as CookieModifier;
        expect(cookieModifier.isEmpty()).toBeFalsy();
        expect(cookieModifier.matches('c_user')).toBeTruthy();
        expect(cookieModifier.matches('not_c_user')).toBeFalsy();
    });

    it('works if cookie modifier is correctly parsed', () => {
        const cookieOptionText = 'c_user';
        const rule = createNetworkRule(`$cookie=${cookieOptionText}`, 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CookieModifier);
        expect(rule.getAdvancedModifierValue()).toBe(cookieOptionText);

        const cookieModifier = rule.getAdvancedModifier() as CookieModifier;
        expect(cookieModifier.isEmpty()).toBeFalsy();
        expect(cookieModifier.matches('c_user')).toBeTruthy();
        expect(cookieModifier.matches('not_c_user')).toBeFalsy();
    });

    it('works if cookie modifier regexp is correctly parsed', () => {
        const cookieOptionText = '/__utm[a-z]/';
        const rule = createNetworkRule(`$cookie=${cookieOptionText}`, 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CookieModifier);
        expect(rule.getAdvancedModifierValue()).toBe(cookieOptionText);

        const cookieModifier = rule.getAdvancedModifier() as CookieModifier;
        expect(cookieModifier.isEmpty()).toBeFalsy();
        expect(cookieModifier.matches('__utma')).toBeTruthy();
        expect(cookieModifier.matches('__utm0')).toBeFalsy();
    });

    it('works if empty cookie modifier is correctly parsed', () => {
        const rule = createNetworkRule('@@||example.org^$cookie', 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CookieModifier);
        expect(rule.getAdvancedModifierValue()).toBe('');

        const cookieModifier = rule.getAdvancedModifier() as CookieModifier;
        expect(cookieModifier.isEmpty()).toBeTruthy();
        expect(cookieModifier.matches('123')).toBeTruthy();
        expect(cookieModifier.matches('aaaa')).toBeTruthy();
    });

    it('works if cookie modifier options are correctly parsed', () => {
        const cookieOptionText = '__cfduid;maxAge=15;sameSite=lax';
        const rule = createNetworkRule(`$cookie=${cookieOptionText}`, 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(CookieModifier);
        expect(rule.getAdvancedModifierValue()).toBe(cookieOptionText);

        const cookieModifier = rule.getAdvancedModifier() as CookieModifier;
        expect(cookieModifier.isEmpty()).toBeFalsy();
        expect(cookieModifier.matches('__cfduid')).toBeTruthy();
        expect(cookieModifier.matches('aaaa')).toBeFalsy();
        expect(cookieModifier.getMaxAge()).toBe(15);
        expect(cookieModifier.getSameSite()).toBe('lax');
    });

    it('works if it throws incorrect rule', () => {
        expect(() => {
            createNetworkRule('||example.org^$cookie=__cfduid;maxAge=15;sameSite=lax;some=some', 0);
        }).toThrowError(/Unknown \$cookie option:*/);
    });
});

describe('NetworkRule - redirect rules', () => {
    it('works if redirect modifier is correctly parsed', () => {
        const redirectValue = 'noopjs';
        const rule = createNetworkRule(`||example.org/script.js$script,redirect=${redirectValue}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RedirectModifier);
        expect(rule.getAdvancedModifierValue()).toBe(redirectValue);
    });

    it('works if redirect modifier is correctly parsed - mp4', () => {
        const redirectValue = 'noopmp4-1s';
        const rule = createNetworkRule(`||example.org/test.mp4$media,redirect=${redirectValue}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RedirectModifier);
        expect(rule.getAdvancedModifierValue()).toBe(redirectValue);
    });

    it('works for click2load redirect', () => {
        const redirectValue = 'click2load.html';
        const rule = createNetworkRule(`||example.org/embed/$xmlhttprequest,other,redirect=${redirectValue}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RedirectModifier);
        expect(rule.getAdvancedModifierValue()).toBe(redirectValue);
    });

    it('works for noopvast-4.0 redirect', () => {
        const redirectValue = 'noopvast-4.0';
        const rule = createNetworkRule(`||example.org/vast.xml$subdocument,redirect=${redirectValue}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RedirectModifier);
        expect(rule.getAdvancedModifierValue()).toBe(redirectValue);
    });

    it('works if it throws empty redirect rule', () => {
        expect(() => {
            createNetworkRule('example.org/ads.js$script,redirect', 0);
        }).toThrow(new SyntaxError('Invalid $redirect rule, redirect value must not be empty'));
    });

    it('works if it throws incorrect rule', () => {
        expect(() => {
            createNetworkRule('example.org/ads.js$script,redirect=space', 0);
        }).toThrow(new SyntaxError('$redirect modifier is invalid'));
    });
});

describe('NetworkRule - redirect-rule rules', () => {
    it('works if redirect-rule modifier is correctly parsed', () => {
        const redirectValue = 'noopjs';
        const rule = createNetworkRule(`||example.org/script.js$script,redirect-rule=${redirectValue}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.isOptionEnabled(NetworkRuleOption.Redirect));
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RedirectModifier);
        expect(rule.getAdvancedModifierValue()).toBe(redirectValue);
    });

    it('works if redirect-rule modifier is correctly parsed - mp4', () => {
        const redirectValue = 'noopmp4-1s';
        const rule = createNetworkRule(`||example.org/test.mp4$media,redirect-rule=${redirectValue}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.isOptionEnabled(NetworkRuleOption.Redirect));
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RedirectModifier);
        expect(rule.getAdvancedModifierValue()).toBe(redirectValue);
    });

    it('works if it throws empty redirect-rule rule', () => {
        expect(() => {
            createNetworkRule('example.org/ads.js$script,redirect-rule', 0);
        }).toThrow(new SyntaxError('Invalid $redirect rule, redirect value must not be empty'));
    });

    it('works if it throws incorrect rule', () => {
        expect(() => {
            createNetworkRule('example.org/ads.js$script,redirect-rule=space', 0);
        }).toThrow(new SyntaxError('$redirect modifier is invalid'));
    });
});

describe('NetworkRule - removeparam rules', () => {
    it('works if removeparam modifier is correctly parsed', () => {
        let rule = createNetworkRule('$removeparam=param', 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RemoveParamModifier);
        expect(rule.getAdvancedModifierValue()).toBe('param');

        rule = createNetworkRule('$removeparam=/p1|p2/', 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RemoveParamModifier);
        expect(rule.getAdvancedModifierValue()).toBe('/p1|p2/');

        rule = createNetworkRule('$removeparam=/p1|p2|p3|p4/i', 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RemoveParamModifier);
        expect(rule.getAdvancedModifierValue()).toBe('/p1|p2|p3|p4/i');

        rule = createNetworkRule('||example.org^$removeparam', 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RemoveParamModifier);
        expect(rule.getAdvancedModifierValue()).toBe('');

        rule = createNetworkRule('||amazon.*$removeparam=*entries*', 0);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(RemoveParamModifier);
        expect(rule.getAdvancedModifierValue()).toBe('*entries*');
    });

    it('works if query parameters are correctly filtered', () => {
        const rule = createNetworkRule('$removeparam=p1', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const comPage = 'http://example.com/page';
        expect(modifier.removeParameters(`${comPage}`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1&p2=2`)).toBe(`${comPage}?p0=0&p2=2`);
    });

    it('works if query parameters are correctly filtered with regexp', () => {
        const rule = createNetworkRule('$removeparam=/p1|p2|p3|p4_|\\$p5.*/i', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const comPage = 'http://example.com/page';
        expect(modifier.removeParameters(`${comPage}`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1&p2=2&p3=3`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1&P2=2&P3=3`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p4_=4`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p4=4`)).toBe(`${comPage}?p0=0&p4=4`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p4_1=4`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&%24p5=0&$p5=0&p5=0`)).toBe(`${comPage}?p0=0&p5=0`);
    });

    it('works if query parameters are removed by naked rule', () => {
        const rule = createNetworkRule('||example.org^$removeparam', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const comPage = 'http://example.com/page';
        expect(modifier.removeParameters(`${comPage}`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1`)).toBe(`${comPage}`);
        // A `?` inside the fragment is not a query delimiter.
        expect(modifier.removeParameters(`${comPage}#route?p0=0`)).toBe(`${comPage}#route?p0=0`);
        expect(modifier.removeParameters(`${comPage}#route`)).toBe(`${comPage}#route`);
        // A real query string is removed and the fragment is preserved.
        expect(modifier.removeParameters(`${comPage}?p0=0#route`)).toBe(`${comPage}#route`);
        expect(modifier.removeParameters(`${comPage}?p0=0#route?p1=1`)).toBe(`${comPage}#route?p1=1`);
    });

    it('works if inverted removeparam is applied correctly', () => {
        const rule = createNetworkRule('$removeparam=~p0', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const comPage = 'http://example.com/page';
        expect(modifier.removeParameters(`${comPage}`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1&p2=2&p3=3`)).toBe(`${comPage}?p0=0`);
    });

    it('works if inverted regex removeparam is applied correctly', () => {
        const rule = createNetworkRule('$removeparam=~/p0|\\$p4.*/', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const comPage = 'http://example.com/page';
        expect(modifier.removeParameters(`${comPage}`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p01=0&p1=1&p2=2&p3=3`)).toBe(`${comPage}?p01=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=2&p2=2&p3=3&%24p4=0&$p4=0&p4=0`)).toBe(`${comPage}?p0=0&%24p4=0&$p4=0`);
    });

    it('does not remove unmatched parameters', () => {
        let rule = createNetworkRule('$removeparam=p1', 0);
        let modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const url = 'https://l-stat.livejournal.net/js/??.comments.js?v=1619510974';
        expect(modifier.removeParameters(url)).toBe(url);

        rule = createNetworkRule('$removeparam=/comments/', 0);
        modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(url)).toBe('https://l-stat.livejournal.net/js/');
    });

    it('preserves empty query string', () => {
        const url = 'https://example.org/path/file.js';

        let rule = createNetworkRule('$removeparam=p1', 0);
        let modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(`${url}?`)).toBe(`${url}?`);

        rule = createNetworkRule('example.org$removeparam', 0);
        modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(`${url}?`)).toBe(url);
    });

    it('doesnt apply to "?&" urls', () => {
        const url = 'https://example.org/path==.json';

        let rule = createNetworkRule('$removeparam=asg', 0);
        let modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(`${url}?&test=1`)).toBe(`${url}?&test=1`);

        modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(`${url}?t1=1&&t2=2`)).toBe(`${url}?t1=1&&t2=2`);

        rule = createNetworkRule('example.org$removeparam', 0);
        modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(`${url}?&test=1`)).toBe(url);

        modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(`${url}?&test=1&`)).toBe(url);
    });

    it('checks invalid parameters in removeparam', () => {
        expect(() => {
            createNetworkRule('||amazon.*$removeparam=/*entries*/', 0);
        }).toThrowError(/Invalid regular expression:*/);
    });

    it('preserves url hash', () => {
        const url = 'https://example.org?p1=1&p2=2#h1=1';

        let rule = createNetworkRule('$removeparam=p1', 0);
        let modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(url)).toBe('https://example.org?p2=2#h1=1');

        rule = createNetworkRule('$removeparam=p2', 0);
        modifier = rule.getAdvancedModifier() as RemoveParamModifier;
        expect(modifier.removeParameters(url)).toBe('https://example.org?p1=1#h1=1');
    });

    it('respects case by default', () => {
        const rule = createNetworkRule('$removeparam=P1', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const comPage = 'http://example.com/page';
        expect(modifier.removeParameters(`${comPage}`)).toBe(`${comPage}`);
        expect(modifier.removeParameters(`${comPage}?p0=0`)).toBe(`${comPage}?p0=0`);
        expect(modifier.removeParameters(`${comPage}?p0=0&p1=1`)).toBe(`${comPage}?p0=0&p1=1`);
    });

    // https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3076
    it('preserves parameters in encoded URLs', () => {
        const rule = createNetworkRule('$removeparam=utm_campaign', 0);
        const modifier = rule.getAdvancedModifier() as RemoveParamModifier;

        const encodedUrl = `https://redirect.com/path?url=${encodeURIComponent('https://example.com?utm_source=test&utm_campaign=123')}`;

        // Should preserve the encoded URL intact
        expect(modifier.removeParameters(encodedUrl)).toBe(encodedUrl);

        // Should only remove top-level utm_campaign
        const mixedUrl = `https://redirect.com/path?utm_campaign=remove&url=${encodeURIComponent('https://example.com?utm_campaign=keep')}`;
        expect(modifier.removeParameters(mixedUrl))
            .toBe(`https://redirect.com/path?url=${encodeURIComponent('https://example.com?utm_campaign=keep')}`);
    });
});

describe('NetworkRule - mv3 validity', () => {
    it('check $removeparam mv3 validity', () => {
        expect(() => {
            new RemoveParamModifier('p1|p2');
        }).toThrowError(/Unsupported option*/);

        const mv3GoodModifier = new RemoveParamModifier('p3');
        expect(mv3GoodModifier.getValue()).toEqual('p3');
        expect(mv3GoodModifier.getMV3Validity()).toBeTruthy();

        const mv3BadModifier = new RemoveParamModifier('~p4');
        expect(mv3BadModifier.getMV3Validity()).toBeFalsy();

        const mv3BadModifier2 = new RemoveParamModifier('/P5/i');
        expect(mv3BadModifier2.getMV3Validity()).toBeFalsy();
    });

    it('check $removeheader validity', () => {
        const mv3GoodModifier = new RemoveHeaderModifier('location', false);
        expect(mv3GoodModifier.getValue()).toEqual('location');
        expect(mv3GoodModifier.isValid).toBeTruthy();

        const mv3BadModifier = new RemoveHeaderModifier('origin', false);
        expect(mv3BadModifier.isValid).toBeFalsy();

        const mv3BadModifier2 = new RemoveHeaderModifier('content-type', false);
        expect(mv3BadModifier2.isValid).toBeFalsy();
    });
});

describe('NetworkRule - urltransform rules', () => {
    it('works if urltransform modifier is correctly parsed', () => {
        const optionText = '/\\/old\\//\\/new\\//';
        const rule = createNetworkRule(`||example.org^$urltransform=${optionText}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(UrlTransformModifier);
        expect(rule.getAdvancedModifierValue()).toBe(optionText);
    });

    it('works if urltransform modifier is correctly parsed in regexp rule', () => {
        const optionText = '/\\/old\\//\\/new\\//i';
        const rule = createNetworkRule(`/.*/$urltransform=${optionText},domain=example.org`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(UrlTransformModifier);
        expect(rule.getAdvancedModifierValue()).toBe(optionText);
    });

    it('works if empty urltransform modifier is correctly parsed for allowlist', () => {
        const rule = createNetworkRule('@@||example.org^$urltransform', 0);
        expect(rule).toBeTruthy();
        expect(rule.isAllowlist()).toBe(true);
        expect(rule.getAdvancedModifier()).toBeInstanceOf(UrlTransformModifier);
        expect(rule.getAdvancedModifierValue()).toBe('');
    });

    it('throws if urltransform modifier has no value in blocking rule', () => {
        expect(() => createNetworkRule('||example.org^$urltransform', 0)).toThrow(
            'Invalid $urltransform rule, urltransform value must not be empty',
        );
    });

    it('works if urltransform with capture groups is parsed', () => {
        const optionText = '/(pref\\/).*\\/(suf)/\\$1\\$2/i';
        const rule = createNetworkRule(`||example.org^$urltransform=${optionText}`, 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(UrlTransformModifier);
        expect(rule.getAdvancedModifierValue()).toBe(optionText);
    });

    it('works if urltransform is compatible with third-party and important', () => {
        const rule = createNetworkRule('||example.org^$urltransform=/X/Y/,third-party,important', 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(UrlTransformModifier);
    });

    it('works if urltransform is compatible with domain modifier', () => {
        const rule = createNetworkRule('||example.org^$urltransform=/X/Y/,domain=example.com', 0);
        expect(rule).toBeTruthy();
        expect(rule.getAdvancedModifier()).toBeInstanceOf(UrlTransformModifier);
    });

    it('does not throw if urltransform is combined with replace', () => {
        // Since both are advanced modifiers, the second one overwrites advancedModifier.
        // The Urltransform bit is still set in enabledOptions though.
        // Currently, $replace does not have a compatibility validator, so this doesn't throw.
        // This test documents the current behavior.
        const rule = createNetworkRule('||example.org^$urltransform=/X/Y/,replace=/A/B/', 0);
        // advancedModifier is overwritten by ReplaceModifier
        expect(rule.getAdvancedModifier()).toBeInstanceOf(ReplaceModifier);
    });

    it('applies urltransform with ^ and \\$ anchors from testcases rule', () => {
        // Testcases rule: ||httpbin.agrd.dev^$urltransform=/^\/status\/500\$/\/status\/200/
        const rule = createNetworkRule(
            '||httpbin.agrd.dev^$urltransform=/^\\/status\\/500\\$/\\/status\\/200/',
            0,
        );
        expect(rule).toBeTruthy();
        const modifier = rule.getAdvancedModifier() as UrlTransformModifier;
        expect(modifier).toBeInstanceOf(UrlTransformModifier);
        // Exact path match: /status/500 → /status/200
        expect(modifier.applyToUrl('https://httpbin.agrd.dev/status/500'))
            .toBe('https://httpbin.agrd.dev/status/200');
        // $ anchor prevents matching /status/500/extra
        expect(modifier.applyToUrl('https://httpbin.agrd.dev/status/500/extra'))
            .toBe('https://httpbin.agrd.dev/status/500/extra');
        // ^ anchor prevents matching /prefix/status/500
        expect(modifier.applyToUrl('https://httpbin.agrd.dev/prefix/status/500'))
            .toBe('https://httpbin.agrd.dev/prefix/status/500');
    });

    it('throws if urltransform is combined with removeparam', () => {
        // removeparam has a compatibility validator that detects the Urltransform bit
        expect(() => {
            createNetworkRule('||example.org^$urltransform=/X/Y/,removeparam=p1', 0);
        }).toThrow();
    });

    it('marks rule as unsafe', () => {
        const rule = createNetworkRule('||example.org^$urltransform=/X/Y/', 0);
        expect(rule.isUnsafe()).toBe(true);
    });

    it('origin-changing rule does not match POST requests by default', () => {
        // Testcases rule_2: ||example.org^$urltransform=/^https:\/\/example.org/https:\/\/httpbin.agrd.dev/
        const rule = createNetworkRule(
            '||example.org^$urltransform=/^https:\\/\\/example.org/https:\\/\\/httpbin.agrd.dev/',
            0,
        );
        const modifier = rule.getAdvancedModifier() as UrlTransformModifier;

        // The modifier itself transforms URLs correctly
        expect(modifier.applyToUrl('https://example.org/status/200'))
            .toBe('https://httpbin.agrd.dev/status/200');

        // But the rule should only match GET requests by default
        const getReq = new Request('https://example.org/status/200', 'https://testcases.agrd.dev/', RequestType.XmlHttpRequest, HTTPMethod.GET);
        const postReq = new Request('https://example.org/post', 'https://testcases.agrd.dev/', RequestType.XmlHttpRequest, HTTPMethod.POST);

        expect(rule.match(getReq)).toBe(true);
        expect(rule.match(postReq)).toBe(false);
    });

    it('applies urltransform with an escaped comma when other modifiers follow the value', () => {
        const optionText = String.raw`/\/list\/(\d{1\,3})\,(\d+)/\/list\/\$2\,\$1/`;
        const rule = createNetworkRule(`||example.org^$urltransform=${optionText},important`, 0);
        const modifier = rule.getAdvancedModifier() as UrlTransformModifier;

        expect(modifier).toBeInstanceOf(UrlTransformModifier);
        expect(rule.getAdvancedModifierValue()).toBe(optionText);
        expect(rule.isOptionEnabled(NetworkRuleOption.Important)).toBe(true);
        expect(modifier.applyToUrl('https://example.org/list/12,3456')).toBe('https://example.org/list/3456,12');
    });
});
