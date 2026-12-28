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

import { NetworkRuleOption } from '@adguard/tsurlfilter';

import { CookieController } from '../../../../src/lib/common/content-script/cookie-controller';
import { createNetworkRule } from '../../../helpers/rule-creator';
import { getNetworkRuleFields } from '../background/helpers/rule-fields';

describe('Cookie Controller Tests', () => {
    const onAppliedCallback = vi.fn(() => {});

    // The controller reads the cookies every second and cannot be stopped.
    // A real timer could fire after jsdom is torn down and fail the run with
    // `document is not defined`.
    beforeEach(() => {
        vi.useFakeTimers();
        onAppliedCallback.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('checks apply simple rule', () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=user_one', 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: false,
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        controller.apply(rulesData);
        expect(onAppliedCallback).not.toBeCalled();

        document.cookie = 'user_one=test';

        controller.apply(rulesData);
        expect(onAppliedCallback).toHaveBeenCalled();
    });

    it('checks to not apply non-matching rule', () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=user', 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: false,
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        controller.apply(rulesData);
        expect(onAppliedCallback).not.toBeCalled();

        document.cookie = 'not_user=test';
        controller.apply(rulesData);
        expect(onAppliedCallback).not.toBeCalled();

        document.cookie = 'user_not=test';
        controller.apply(rulesData);
        expect(onAppliedCallback).not.toBeCalled();
    });

    it('checks apply wildcard rule', () => {
        const rules = [
            createNetworkRule('||example.org^$cookie', 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: false,
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        document.cookie = 'user_one=test';
        controller.apply(rulesData);

        expect(onAppliedCallback).toHaveBeenCalled();
    });

    it('checks apply regexp rule', () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=/user/', 1),
            createNetworkRule('||example.org^$cookie=/not_match/', 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: false,
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        document.cookie = 'user_one=test';
        controller.apply(rulesData);

        expect(onAppliedCallback).toHaveBeenCalled();
    });

    it('checks not apply allowlisted rule', () => {
        const rules = [
            createNetworkRule('$cookie=/pick|other/,domain=example.org', 1, 0),
            createNetworkRule('@@||example.org^$cookie=pick', 1, 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: false,
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        controller.apply(rulesData);
        expect(onAppliedCallback).not.toBeCalled();

        document.cookie = 'pick=test';
        controller.apply(rulesData);
        expect(onAppliedCallback).toHaveBeenLastCalledWith(expect.objectContaining({
            cookieName: 'pick',
            cookieValue: 'test',
            ruleIndex: 1,
        }));

        document.cookie = 'other=test';
        controller.apply(rulesData);
        expect(onAppliedCallback).toHaveBeenLastCalledWith(expect.objectContaining({
            cookieName: 'other',
            cookieValue: 'test',
            ruleIndex: 0,
        }));
    });

    it('checks apply important blocking rule', () => {
        const rules = [
            createNetworkRule('@@||example.org^$cookie', 1, 0),
            createNetworkRule('||example.org^$cookie,important', 1, 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: false,
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        document.cookie = 'user_one=test';
        controller.apply(rulesData);

        expect(onAppliedCallback).toHaveBeenLastCalledWith(expect.objectContaining({
            ruleIndex: 1,
        }));
    });

    it('check third-party rules are skipped for first-party cookies', () => {
        const rules = [
            createNetworkRule('||example.org^$third-party,cookie=/user/', 1),
        ];

        const rulesData = rules.map((rule) => ({
            match: rule.getAdvancedModifierValue()!,
            isThirdParty: rule.isOptionEnabled(NetworkRuleOption.ThirdParty),
            ...getNetworkRuleFields(rule),
        }));

        const controller = new CookieController(onAppliedCallback);
        document.cookie = 'user_one=test';
        controller.apply(rulesData);

        expect(onAppliedCallback).not.toBeCalled();
    });
});
