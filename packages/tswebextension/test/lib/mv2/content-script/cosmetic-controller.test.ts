/**
 * @vitest-environment jsdom
 */

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CosmeticResult } from '@adguard/tsurlfilter';

import * as SendMessageModule from '../../../../src/lib/common/content-script/send-app-message';
import { type ContentScriptCosmeticData } from '../../../../src/lib/common/cosmetic-api';
import { MessageType } from '../../../../src/lib/common/message-constants';
import { CosmeticApi } from '../../../../src/lib/mv2/background/cosmetic-api';
import { CosmeticController } from '../../../../src/lib/mv2/content-script/cosmetic-controller';
import { createCosmeticRule } from '../../../helpers/rule-creator';

vi.mock('../../../../src/lib/common/content-script/send-app-message', () => {
    const module = vi.importActual('../../../../src/lib/common/content-script/send-app-message');
    return module;
});

/**
 * Creates cosmetic result for elemhide rules.
 *
 * @param rules Element hiding rules.
 *
 * @returns Element hiding rules cosmetic result.
 */
const getElemhideCosmeticResult = (rules: string[]): CosmeticResult => {
    const cosmeticResult = new CosmeticResult();
    rules.forEach((rule, index) => {
        cosmeticResult.elementHiding.append(createCosmeticRule(rule, 0, index));
    });
    return cosmeticResult;
};

/**
 * Returns cosmetic data based on `rules`.
 *
 * @param rules Element hiding rules.
 * @param areHitsStatsCollected Flag for hits counter.
 *
 * @returns Cosmetic data object.
 */
const getCosmeticData = (rules: string[], areHitsStatsCollected: boolean): ContentScriptCosmeticData => {
    const cosmeticResult = getElemhideCosmeticResult(rules);
    const extCssRules = CosmeticApi.getExtCssRules(
        cosmeticResult,
        {
            areHitsStatsCollected,
        },
    );
    return {
        isAppStarted: true,
        areHitsStatsCollected,
        extCssRules,
        nativeCssSelectors: null,
    };
};

// The controller cannot be stopped, and its `CssHitsCounter` and `ExtendedCss`
// schedule a timer after every DOM change. A real timer could fire after jsdom
// is torn down and fail the run with `document is not defined`.
beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('invalid native CSS selectors are handled gracefully', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <div id="target" class="ad_banner" style="display: block">ad content</div>
            <div id="valid-target" class="ad_popup" style="display: block">popup content</div>
        `;

        global.CSS = {
            supports: vi.fn((condition: string) => {
                const match = condition.match(/^selector\((.+)\)$/);
                if (!match) {
                    return false;
                }
                const selector = match[1];
                // Known invalid patterns
                if (selector.includes('#.') || selector.includes('.#')) {
                    return false;
                }
                return true;
            }),
        } as unknown as typeof CSS;
    });

    afterEach(() => {
        document.body.innerHTML = '';
        document.head.querySelectorAll('style').forEach((el) => el.remove());
        // @ts-ignore Clean up global mock
        delete global.CSS;
    });

    it('applies valid selectors and skips invalid ones without error', async () => {
        const validSelectors = ['.ad_banner', '.ad_popup'];
        const invalidSelector = '#.broken';

        const cosmeticData: ContentScriptCosmeticData = {
            isAppStarted: true,
            areHitsStatsCollected: false,
            extCssRules: null,
            nativeCssSelectors: [...validSelectors, invalidSelector],
        };

        vi.spyOn(SendMessageModule, 'sendAppMessage').mockResolvedValue(cosmeticData);

        const cosmeticController = new CosmeticController();
        cosmeticController.init();

        // Wait for the cosmetic controller to process
        await vi.advanceTimersByTimeAsync(20);

        const styleElements = document.head.querySelectorAll('style');
        const injectedStyles = Array.from(styleElements)
            .map((el) => el.textContent)
            .join('\n');

        for (const selector of validSelectors) {
            expect(injectedStyles).toContain(selector);
        }

        expect(injectedStyles).not.toContain(invalidSelector);
    });
});

describe('some extended css rules are invalid', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <div id="headerOff" class="ad_header" style="display: block">test text</div>
            <div id="bannerOff" style="display: block"></div>

            <div id="headerOn" class="ad_header" style="display: block">test text</div>
            <div id="bannerOn" style="display: block"></div>
        `;
    });

    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('no hits counter', async () => {
        const rules = [
            '#?##bannerOff:remove()',
            '#?#.ad_header:contains(text)',
        ];

        // Mocking the sendAppMessage function
        vi.spyOn(SendMessageModule, 'sendAppMessage').mockResolvedValue(getCosmeticData(rules, false));

        const cosmeticController = new CosmeticController();
        cosmeticController.init();

        expect(cosmeticController).toBeDefined();

        // Wait for the cosmetic controller to process
        await vi.advanceTimersByTimeAsync(20);

        const headerElement = document.getElementById('headerOff');
        if (!headerElement) {
            throw new Error('#headerOff element is required');
        }

        const headerDisplayStyleValue = headerElement.style.getPropertyValue('display');
        expect(headerDisplayStyleValue).toEqual('none');
    });

    it('hits counter enabled', async () => {
        const rules = [
            '#?##bannerOn:remove()',
            '#?#.ad_header:contains(text)',
        ];

        // Mocking the sendAppMessage function
        const sendAppMessage = vi.spyOn(SendMessageModule, 'sendAppMessage')
            .mockResolvedValue(getCosmeticData(rules, true));

        const cosmeticController = new CosmeticController();
        cosmeticController.init();

        expect(cosmeticController).toBeDefined();

        // Wait for the cosmetic controller to process
        await vi.advanceTimersByTimeAsync(20);

        const headerElement = document.getElementById('headerOn');
        if (!headerElement) {
            throw new Error('#headerOn element is required');
        }

        const headerDisplayStyleValue = headerElement.style.getPropertyValue('display');
        expect(headerDisplayStyleValue).toEqual('none');

        // The counter reports a rule with the first element that the rule affects
        expect(sendAppMessage).toHaveBeenCalledWith({
            type: MessageType.SaveCssHitsStats,
            payload: [{ filterId: 0, ruleIndex: 0, element: '<div id="bannerOn" style="display: block">' }],
        });
        expect(sendAppMessage).toHaveBeenCalledWith({
            type: MessageType.SaveCssHitsStats,
            payload: [{
                filterId: 0,
                ruleIndex: 1,
                element: '<div id="headerOff" class="ad_header" style="display: block">',
            }],
        });
    });
});

describe('uBO action pseudo-classes are applied by the content script', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <a id="link" href="https://example.org/" onclick="void 0" class="ads ad-1 other">link</a>
        `;
    });

    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('remove-attr and remove-class are applied, styles of action rules are ignored', async () => {
        const rules = [
            'example.org##a:remove-attr(href)',
            'example.org##a:remove-attr(/^on[a-z]+$/)',
            'example.org##a:remove-class(ads)',
            'example.org##a:remove-class(/^ad-[0-9]+$/)',
        ];

        // Mocking the sendAppMessage function
        vi.spyOn(SendMessageModule, 'sendAppMessage').mockResolvedValue(getCosmeticData(rules, false));

        const cosmeticController = new CosmeticController();
        cosmeticController.init();

        expect(cosmeticController).toBeDefined();

        // Wait for the cosmetic controller to process
        await vi.advanceTimersByTimeAsync(20);

        const linkElement = document.getElementById('link');
        if (!linkElement) {
            throw new Error('#link element is required');
        }

        expect(linkElement.hasAttribute('href')).toBe(false);
        expect(linkElement.hasAttribute('onclick')).toBe(false);
        expect(linkElement.classList.contains('ads')).toBe(false);
        expect(linkElement.classList.contains('ad-1')).toBe(false);
        // Unrelated classes and the element itself are kept
        expect(linkElement.classList.contains('other')).toBe(true);
        expect(linkElement.style.getPropertyValue('display')).toEqual('');
    });
});
