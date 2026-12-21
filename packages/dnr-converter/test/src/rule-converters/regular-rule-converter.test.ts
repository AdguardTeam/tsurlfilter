import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CSP_HEADER_NAME, PERMISSIONS_POLICY_HEADER_NAME } from '../../../src/constants';
import { POPULAR_TLDS } from '../../../src/constants/popular-tlds';
import {
    type DeclarativeRule,
    DomainType,
    HeaderOperation,
    type ModifyHeaderInfo,
    RequestMethod,
    ResourceType,
    RuleActionType,
} from '../../../src/declarative-rule';
import {
    EmptyDomainsError,
    EmptyResourcesError,
    UnexpectedConversionError,
    UnrepresentableDomainsError,
    UnsupportedModifierError,
    UnsupportedRegexpError,
} from '../../../src/errors/conversion-errors';
import { ResourcesPathError } from '../../../src/errors/converter-options-errors';
import { re2Validator } from '../../../src/re2-regexp/re2-validator';
import { OPTION_NAMES } from '../../../src/rule/option-names';
import { Rule } from '../../../src/rule/rule';
import { type ConvertedRules } from '../../../src/rule-converters';
import { RegularRuleConverter } from '../../../src/rule-converters/regular-rule-converter';
import { createRuleMock } from '../../mocks/rule';

vi.mock('@adguard/scriptlets/redirects', () => ({
    getRedirectFilename: vi.fn((value) => `wrapped(${value})`),
}));

vi.mock('../../../src/utils/string', async () => ({
    ...await vi.importActual('../../../src/utils/string'),
    removeSlashes: (str: string) => `removedSlashes(${str})`,
    prepareASCII: (str: string) => `asciiPrepared(${str})`,
}));

/**
 * Test converter class used to test methods,
 * this is needed because we can't create directly
 * an instance of abstract class.
 */
class TestConverter extends RegularRuleConverter {
    /**
     * Just a stub method to satisfy abstract class requirements.
     *
     * @param filterListId Filter list ID.
     * @param rules List of {@link Rule}.
     * @param usedIds Set with already used IDs to exclude duplications in IDs.
     *
     * @throws Method not implemented error.
     */
    // eslint-disable-next-line class-methods-use-this
    public convert(
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        filterListId: number,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        rules: Rule[],
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        usedIds: Set<number>,
    ): Promise<ConvertedRules> {
        throw new Error('Method not implemented.');
    }
}

describe('RuleConverter', () => {
    const webAccessibleResourcesPath = '/war';
    let converter: TestConverter;
    beforeEach(() => {
        converter = new TestConverter(webAccessibleResourcesPath);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('catchConversionError', () => {
        const index = 1;
        const id = 1;
        const rule = createRuleMock({ index });
        const expectedMessage = `Non-categorized error during a conversion rule (index - ${index}, id - ${id})`;

        it('should return conversion error as-is', () => {
            const conversionError = new UnsupportedModifierError('Test unsupported modifier error', {} as Rule);
            // @ts-expect-error Accessing private member for test purposes
            const error = RegularRuleConverter.catchConversionError(rule, id, conversionError);

            expect(error).toEqual(conversionError);
        });

        it('should wrap other error types into unexpected conversion error', () => {
            // @ts-expect-error Accessing private member for test purposes
            const error = RegularRuleConverter.catchConversionError(rule, id, 'Test error');

            expect(error).toBeInstanceOf(UnexpectedConversionError);
            expect(error.message).toBe(expectedMessage);
            expect(error.rule).toBe(rule);
        });

        it('should include error as cause if provided error is instance of Error', () => {
            const originalError = new Error('Original error');
            // @ts-expect-error Accessing private member for test purposes
            const error = RegularRuleConverter.catchConversionError(rule, id, originalError);

            expect(error).toBeInstanceOf(UnexpectedConversionError);
            expect(error.message).toBe(expectedMessage);
            expect(error.cause).toEqual(originalError);
            expect(error.rule).toBe(rule);
        });
    });

    describe('generateId', () => {
        it('should generate unique ID', () => {
            const usedIds = new Set<number>();
            const rule = createRuleMock({
                getRuleTextHash(salt) {
                    return salt ?? 1;
                },
            });

            // @ts-expect-error Accessing private member for test purposes
            const id1 = RegularRuleConverter.generateId(rule, usedIds);
            expect(id1).toBe(1);
            expect(usedIds.has(id1)).toBe(true);
            expect(usedIds.size).toBe(1);

            // @ts-expect-error Accessing private member for test purposes
            const id2 = RegularRuleConverter.generateId(rule, usedIds);
            expect(id2).not.toBe(id1);
            expect(id2).toBe(2);
            expect(usedIds.has(id2)).toBe(true);
            expect(usedIds.size).toBe(2);

            // @ts-expect-error Accessing private member for test purposes
            const id3 = RegularRuleConverter.generateId(rule, usedIds);
            expect(id3).not.toBe(id1);
            expect(id3).not.toBe(id2);
            expect(id3).toBe(3);
            expect(usedIds.has(id3)).toBe(true);
            expect(usedIds.size).toBe(3);
        });
    });

    describe('isCompatibleWithAllowAllRequests', () => {
        it('returns true if rule contains only main_frame and/or sub_frame resource types', () => {
            const networkRule1 = createRuleMock({
                permittedResourceTypes: [ResourceType.MainFrame, ResourceType.SubFrame],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result1 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule1);
            expect(result1).toBe(true);

            const networkRule2 = createRuleMock({
                permittedResourceTypes: [ResourceType.MainFrame],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result2 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule2);
            expect(result2).toBe(true);

            const networkRule3 = createRuleMock({
                permittedResourceTypes: [ResourceType.SubFrame],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result3 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule3);
            expect(result3).toBe(true);
        });

        it('returns false if rule contains other resource types', () => {
            const networkRule1 = createRuleMock({
                permittedResourceTypes: [ResourceType.Script],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result1 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule1);
            expect(result1).toBe(false);

            const networkRule2 = createRuleMock({
                permittedResourceTypes: [ResourceType.MainFrame, ResourceType.Script],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result2 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule2);
            expect(result2).toBe(false);

            const networkRule3 = createRuleMock({
                permittedResourceTypes: [ResourceType.SubFrame, ResourceType.Script],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result3 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule3);
            expect(result3).toBe(false);

            const networkRule4 = createRuleMock({
                permittedResourceTypes: [ResourceType.MainFrame, ResourceType.SubFrame, ResourceType.Script],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result4 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule4);
            expect(result4).toBe(false);
        });

        it('returns true if rule has no permitted resource types defined', () => {
            const networkRule3 = createRuleMock({
                permittedResourceTypes: [],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result3 = RegularRuleConverter.isCompatibleWithAllowAllRequests(networkRule3);
            expect(result3).toBe(true);
        });
    });

    describe('checkRuleApplication', () => {
        it('returns EmptyResourcesError if resource types are empty', async () => {
            const rule = createRuleMock();
            const declarativeRule: DeclarativeRule = {
                id: 2,
                condition: { resourceTypes: [] },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(EmptyResourcesError);
        });

        it('returns EmptyDomainsError if permitted domains exists and initiator domains are empty', async () => {
            const networkRule1 = createRuleMock({
                permittedDomains: ['example.com'],
            });
            const declarativeRule1: DeclarativeRule = {
                id: 1,
                condition: {},
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result1 = await RegularRuleConverter.checkRuleApplication(networkRule1, declarativeRule1);
            expect(result1).toBeInstanceOf(EmptyDomainsError);

            const networkRule2 = createRuleMock({
                permittedDomains: ['example.com'],
            });
            const declarativeRule2: DeclarativeRule = {
                id: 1,
                condition: { initiatorDomains: [] },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result2 = await RegularRuleConverter.checkRuleApplication(networkRule2, declarativeRule2);
            expect(result2).toBeInstanceOf(EmptyDomainsError);
        });

        it('returns EmptyDomainsError if permitted $to domains exist and request domains are empty', async () => {
            const rule = createRuleMock({
                // A non-TLD wildcard is dropped by `prepareDeclarativeDomains()`.
                permittedToDomains: ['foo*'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {},
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(EmptyDomainsError);
        });

        it('does not report an empty $to list that contains a bare wildcard', async () => {
            const rule = createRuleMock({
                permittedToDomains: ['*'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {},
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeNull();
        });

        it('returns EmptyDomainsError if a permitted $to list loses every entry beside a negated list', async () => {
            const rule = createRuleMock({
                // A non-TLD wildcard is dropped by `prepareDeclarativeDomains()`.
                permittedToDomains: ['foo*'],
                restrictedToDomains: ['example.com'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: { excludedRequestDomains: ['example.com'] },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(EmptyDomainsError);
        });

        it('returns UnrepresentableDomainsError if a permitted $to list loses a regexp value', async () => {
            const rule = createRuleMock({
                permittedToDomains: ['example.com', '/foo/'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: { requestDomains: ['example.com'] },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(UnrepresentableDomainsError);
        });

        it('does not report a permitted $to wildcard that matches no host', async () => {
            const rule = createRuleMock({
                permittedToDomains: ['example.com', 'foo*'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: { requestDomains: ['example.com'] },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeNull();
        });

        it('does not report a permitted $to list that contains a bare wildcard and a regexp', async () => {
            const rule = createRuleMock({
                permittedToDomains: ['*', '/foo/'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {},
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeNull();
        });

        it('returns UnrepresentableDomainsError if a restricted $to list contains a regexp value', async () => {
            const rule = createRuleMock({
                restrictedToDomains: ['/foo/'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {},
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(UnrepresentableDomainsError);
        });

        it('does not report a restricted $to wildcard that matches no host', async () => {
            const rule = createRuleMock({
                restrictedToDomains: ['foo*'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {},
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeNull();
        });

        it('returns UnrepresentableDomainsError if a permitted $to regexp is lost beside a negated list', async () => {
            const rule = createRuleMock({
                permittedToDomains: ['example.com', '/foo/'],
                restrictedToDomains: ['evil.com'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {
                    requestDomains: ['example.com'],
                    excludedRequestDomains: ['evil.com'],
                },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(UnrepresentableDomainsError);
        });

        it('returns UnsupportedRegexpError if regex is unsupported', async () => {
            vi.spyOn(re2Validator, 'isRegexSupported').mockImplementationOnce(async () => {
                throw new Error('Unsupported regexp');
            });

            const rule = createRuleMock();
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: { regexFilter: '/some-regex/' },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeInstanceOf(UnsupportedRegexpError);
        });

        it('returns null if no issues found', async () => {
            vi.spyOn(re2Validator, 'isRegexSupported').mockResolvedValueOnce(true);

            const rule = createRuleMock({
                permittedDomains: ['example.com'],
            });
            const declarativeRule: DeclarativeRule = {
                id: 1,
                condition: {
                    resourceTypes: [ResourceType.Script],
                    regexFilter: '/some-regex/',
                    initiatorDomains: ['example.com'],
                },
                action: { type: RuleActionType.Block },
            };
            // @ts-expect-error Accessing private member for test purposes
            const result = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
            expect(result).toBeNull();
        });
    });

    describe('getAction', () => {
        it('returns AllowAllRequests action if compatible', () => {
            const rule = createRuleMock({
                allowlist: true,
                isFilteringDisabled: true,
                permittedResourceTypes: [ResourceType.MainFrame, ResourceType.SubFrame],
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = converter.getAction(rule);
            expect(action).toEqual({ type: RuleActionType.AllowAllRequests });
        });

        it('returns Allow action if rule is allowlisted', () => {
            const rule = createRuleMock({
                allowlist: true,
                isFilteringDisabled: false,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = converter.getAction(rule);
            expect(action).toEqual({ type: RuleActionType.Allow });
        });

        it('uses getRedirectAction if Redirect option is enabled', () => {
            const getRedirectActionSpy = vi.spyOn(converter, 'getRedirectAction').mockReturnValueOnce({});
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REDIRECT],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getRedirectActionSpy).toHaveBeenCalledTimes(1);
            expect(getRedirectActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({
                type: RuleActionType.Redirect,
                redirect: {},
            });
        });

        it('returns Block action if Redirect option is enabled but couldn\'t generate action', () => {
            const getRedirectActionSpy = vi.spyOn(converter, 'getRedirectAction').mockReturnValueOnce(null);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REDIRECT],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getRedirectActionSpy).toHaveBeenCalledTimes(1);
            expect(getRedirectActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({ type: RuleActionType.Block });
        });

        it('uses getRemoveParamRedirectAction if RemoveParam option is enabled', () => {
            const getRemoveParamRedirectActionSpy = vi
                .spyOn(RegularRuleConverter, 'getRemoveParamRedirectAction')
                .mockReturnValueOnce({} as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledTimes(1);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({
                type: RuleActionType.Redirect,
                redirect: {},
            });
        });

        it('returns Block action if RemoveParam option is enabled but couldn\'t generate action', () => {
            // Wiring test only: for real rules getRemoveParamRedirectAction()
            // never returns null while $removeparam is enabled (a value-less
            // modifier yields a strip-all redirect, an undecodable value
            // throws), so this branch is reachable only by mocking.
            const getRemoveParamRedirectActionSpy = vi
                .spyOn(RegularRuleConverter, 'getRemoveParamRedirectAction')
                .mockReturnValueOnce(null as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledTimes(1);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({ type: RuleActionType.Block });
        });

        it('uses getModifyHeadersAction if ModifyHeaders option is enabled', () => {
            const getRemoveParamRedirectActionSpy = vi.spyOn(RegularRuleConverter, 'getModifyHeadersAction');
            const requestHeaders: ModifyHeaderInfo[] = [{
                header: 'Test-Request-Header',
                operation: HeaderOperation.Remove,
            }];
            const responseHeaders: ModifyHeaderInfo[] = [{
                header: 'Test-Response-Header',
                operation: HeaderOperation.Remove,
            }];

            // Case 1: Request headers has precedence over response headers
            getRemoveParamRedirectActionSpy.mockReturnValueOnce({
                requestHeaders,
                responseHeaders,
            } as any);
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result1 = converter.getAction(networkRule1);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledTimes(1);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledWith(networkRule1);
            expect(result1).toEqual({
                type: RuleActionType.ModifyHeaders,
                requestHeaders,
            });

            // Case 2: Only response headers are present
            getRemoveParamRedirectActionSpy.mockReturnValueOnce({
                responseHeaders,
            } as any);
            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result2 = converter.getAction(networkRule2);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledTimes(2);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledWith(networkRule2);
            expect(result2).toEqual({
                type: RuleActionType.ModifyHeaders,
                responseHeaders,
            });
        });

        it('returns Block action if ModifyHeaders option is enabled but couldn\'t generate action', () => {
            const getRemoveParamRedirectActionSpy = vi
                .spyOn(RegularRuleConverter, 'getModifyHeadersAction')
                .mockReturnValueOnce(null as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledTimes(1);
            expect(getRemoveParamRedirectActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({ type: RuleActionType.Block });
        });

        it('uses getAddingCspHeadersAction if Csp option is enabled', () => {
            const getAddingCspHeadersActionSpy = vi
                .spyOn(RegularRuleConverter, 'getAddingCspHeadersAction')
                .mockReturnValueOnce({} as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.CSP],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getAddingCspHeadersActionSpy).toHaveBeenCalledTimes(1);
            expect(getAddingCspHeadersActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({
                type: RuleActionType.ModifyHeaders,
                responseHeaders: [{}],
            });
        });

        it('returns Block action if Csp option is enabled but couldn\'t generate action', () => {
            const getAddingCspHeadersActionSpy = vi
                .spyOn(RegularRuleConverter, 'getAddingCspHeadersAction')
                .mockReturnValueOnce(null as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.CSP],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getAddingCspHeadersActionSpy).toHaveBeenCalledTimes(1);
            expect(getAddingCspHeadersActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({ type: RuleActionType.Block });
        });

        it('uses getAddingPermissionsHeadersAction if Permissions option is enabled', () => {
            const getAddingPermissionsHeadersActionSpy = vi
                .spyOn(RegularRuleConverter, 'getAddingPermissionsHeadersAction')
                .mockReturnValueOnce({} as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.PERMISSIONS],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getAddingPermissionsHeadersActionSpy).toHaveBeenCalledTimes(1);
            expect(getAddingPermissionsHeadersActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({
                type: RuleActionType.ModifyHeaders,
                responseHeaders: [{}],
            });
        });

        it('returns Block action if Permissions option is enabled but couldn\'t generate action', () => {
            const getAddingPermissionsHeadersActionSpy = vi
                .spyOn(RegularRuleConverter, 'getAddingPermissionsHeadersAction')
                .mockReturnValueOnce(null as any);
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.PERMISSIONS],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getAddingPermissionsHeadersActionSpy).toHaveBeenCalledTimes(1);
            expect(getAddingPermissionsHeadersActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({ type: RuleActionType.Block });
        });

        it('uses getRemovingCookieHeadersAction if Cookie option is enabled', () => {
            const getRemovingCookieHeadersActionSpy = vi.spyOn(RegularRuleConverter, 'getRemovingCookieHeadersAction');
            const requestHeaders: ModifyHeaderInfo[] = [{
                header: 'Test-Request-Header',
                operation: HeaderOperation.Remove,
            }];
            const responseHeaders: ModifyHeaderInfo[] = [{
                header: 'Test-Response-Header',
                operation: HeaderOperation.Remove,
            }];

            // Case 1: Both headers provided
            getRemovingCookieHeadersActionSpy.mockReturnValueOnce({
                requestHeaders,
                responseHeaders,
            } as any);
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result1 = converter.getAction(networkRule1);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledTimes(1);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledWith(networkRule1);
            expect(result1).toEqual({
                type: RuleActionType.ModifyHeaders,
                requestHeaders,
                responseHeaders,
            });

            // Case 2: Only request headers provided
            getRemovingCookieHeadersActionSpy.mockReturnValueOnce({
                requestHeaders,
            } as any);
            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result2 = converter.getAction(networkRule2);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledTimes(2);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledWith(networkRule2);
            expect(result2).toEqual({
                type: RuleActionType.ModifyHeaders,
                requestHeaders,
            });

            // Case 3: Only response headers provided
            getRemovingCookieHeadersActionSpy.mockReturnValueOnce({
                responseHeaders,
            } as any);
            const networkRule3 = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result3 = converter.getAction(networkRule3);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledTimes(3);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledWith(networkRule3);
            expect(result3).toEqual({
                type: RuleActionType.ModifyHeaders,
                responseHeaders,
            });

            // Case 4: None of the headers provided
            getRemovingCookieHeadersActionSpy.mockReturnValueOnce({} as any);
            const networkRule4 = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result4 = converter.getAction(networkRule4);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledTimes(4);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledWith(networkRule4);
            expect(result4).toEqual({ type: RuleActionType.ModifyHeaders });
        });

        it('returns Block action if Cookie option is enabled but couldn\'t generate action', () => {
            const getRemovingCookieHeadersActionSpy = vi
                .spyOn(RegularRuleConverter, 'getRemovingCookieHeadersAction')
                .mockReturnValueOnce(null as any);

            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            // @ts-expect-error Accessing private member for test purposes
            const result = converter.getAction(rule);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledTimes(1);
            expect(getRemovingCookieHeadersActionSpy).toHaveBeenCalledWith(rule);
            expect(result).toEqual({ type: RuleActionType.Block });
        });

        it('returns Block action by default', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = converter.getAction(rule);
            expect(action).toEqual({ type: RuleActionType.Block });
        });
    });

    describe('getRedirectAction', () => {
        it('returns null if option is not enabled', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = converter.getRedirectAction(rule);
            expect(action).toBeNull();
        });

        it('returns null if advanced modifier value is empty or null', () => {
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REDIRECT],
                advancedModifierValue: null,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action1 = converter.getRedirectAction(networkRule1);
            expect(action1).toBeNull();

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REDIRECT],
                advancedModifierValue: '',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action2 = converter.getRedirectAction(networkRule2);
            expect(action2).toBeNull();
        });

        it('throws ResourcesPathError if web accessible resources path is empty', () => {
            const converterWithoutWar = new TestConverter();
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REDIRECT],
                advancedModifierValue: 'redirect-file.html',
            });
            expect(() => {
                // @ts-expect-error Accessing private member for test purposes
                converterWithoutWar.getRedirectAction(rule);
            }).toThrow(ResourcesPathError);
        });

        it('correctly generates redirect action', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REDIRECT],
                advancedModifierValue: 'redirect-file.html',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = converter.getRedirectAction(rule);
            expect(action).toEqual({
                extensionPath: `${webAccessibleResourcesPath}/wrapped(redirect-file.html)`,
            });
        });
    });

    describe('getRemoveParamRedirectAction', () => {
        it('returns null if option is not enabled', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemoveParamRedirectAction(rule);
            expect(action).toBeNull();
        });

        it('returns strip-all query removal if advanced modifier value is null', () => {
            // `Rule` stores a value-less `$removeparam` as `''`, but `null`
            // must be handled the same way: a `$removeparam` rule must never
            // degrade into a blocking rule.
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: null,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemoveParamRedirectAction(rule);
            expect(action).toEqual({
                transform: {
                    query: '',
                },
            });
        });

        it('returns correct query removal if advanced modifier value is empty', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: '',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemoveParamRedirectAction(rule);
            expect(action).toEqual({
                transform: {
                    query: '',
                },
            });
        });

        it('returns correct query removal if advanced modifier value is provided', () => {
            // Case 1: Decoding URI component is not needed
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'param',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action1 = RegularRuleConverter.getRemoveParamRedirectAction(networkRule1);
            expect(action1).toEqual({
                transform: {
                    queryTransform: {
                        removeParams: ['param'],
                    },
                },
            });

            // Case 2: Decoding URI component is not needed
            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'param$@',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action2 = RegularRuleConverter.getRemoveParamRedirectAction(networkRule2);
            expect(action2).toEqual({
                transform: {
                    queryTransform: {
                        removeParams: [decodeURIComponent('param$@')],
                    },
                },
            });
        });

        it('splits pipe-separated values into multiple removeParams', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'utm_source|utm_medium',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemoveParamRedirectAction(rule);
            expect(action).toEqual({
                transform: {
                    queryTransform: {
                        removeParams: ['utm_source', 'utm_medium'],
                    },
                },
            });
        });

        it('splits pipe-separated values with URI encoding', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'utm_source|utm_medium|fbclid$@',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemoveParamRedirectAction(rule);
            expect(action).toEqual({
                transform: {
                    queryTransform: {
                        removeParams: ['utm_source', 'utm_medium', decodeURIComponent('fbclid$@')],
                    },
                },
            });
        });

        it('handles single value unchanged (no pipe)', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'fbclid',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemoveParamRedirectAction(rule);
            expect(action).toEqual({
                transform: {
                    queryTransform: {
                        removeParams: ['fbclid'],
                    },
                },
            });
        });

        it('throws UnsupportedModifierError if a param value cannot be URI-decoded', () => {
            // `%zz` is not valid percent-encoding, so decodeURIComponent() throws.
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: '%zz',
            });
            expect(() => {
                // @ts-expect-error Accessing private member for test purposes
                RegularRuleConverter.getRemoveParamRedirectAction(rule);
            }).toThrow(UnsupportedModifierError);
        });

        it('throws UnsupportedModifierError if any pipe-separated segment cannot be URI-decoded', () => {
            // Second segment contains invalid percent-encoding.
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'utm_source|%zz',
            });
            expect(() => {
                // @ts-expect-error Accessing private member for test purposes
                RegularRuleConverter.getRemoveParamRedirectAction(rule);
            }).toThrow(UnsupportedModifierError);
        });
    });

    describe('getModifyHeadersAction', () => {
        it('returns null if option is not enabled', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getModifyHeadersAction(rule);
            expect(action).toBeNull();
        });

        it('returns request headers if both (response and request) or only (request) headers provided', () => {
            const requestHeaderNameToRemove = 'Test-Request-Header';
            const responseHeaderNameToRemove = 'Test-Response-Header';
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
                requestHeaderNameToRemove,
                responseHeaderNameToRemove,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action1 = RegularRuleConverter.getModifyHeadersAction(networkRule1);
            expect(action1).toEqual({
                requestHeaders: [{
                    header: requestHeaderNameToRemove,
                    operation: HeaderOperation.Remove,
                }],
            });

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
                requestHeaderNameToRemove,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action2 = RegularRuleConverter.getModifyHeadersAction(networkRule2);
            expect(action2).toEqual({
                requestHeaders: [{
                    header: requestHeaderNameToRemove,
                    operation: HeaderOperation.Remove,
                }],
            });
        });

        it('returns response headers if only response headers provided', () => {
            const responseHeaderNameToRemove = 'Test-Response-Header';
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
                responseHeaderNameToRemove,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getModifyHeadersAction(rule);
            expect(action).toEqual({
                responseHeaders: [{
                    header: responseHeaderNameToRemove,
                    operation: HeaderOperation.Remove,
                }],
            });
        });

        it('returns null if neither request nor response headers provided', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getModifyHeadersAction(rule);
            expect(action).toBeNull();
        });
    });

    describe('getRemovingCookieHeadersAction', () => {
        it('returns null if option is not enabled', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemovingCookieHeadersAction(rule);
            expect(action).toBeNull();
        });

        it('returns correct headers to remove cookies', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getRemovingCookieHeadersAction(rule);
            expect(action).toEqual({
                requestHeaders: [{
                    header: 'Cookie',
                    operation: HeaderOperation.Remove,
                }],
                responseHeaders: [{
                    header: 'Set-Cookie',
                    operation: HeaderOperation.Remove,
                }],
            });
        });
    });

    describe('getAddingCspHeadersAction', () => {
        it('returns null if option is not enabled', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getAddingCspHeadersAction(rule);
            expect(action).toBeNull();
        });

        it('returns null if advanced modifier value is empty or null', () => {
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.CSP],
                advancedModifierValue: null,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action1 = RegularRuleConverter.getAddingCspHeadersAction(networkRule1);
            expect(action1).toBeNull();

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.CSP],
                advancedModifierValue: '',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action2 = RegularRuleConverter.getAddingCspHeadersAction(networkRule2);
            expect(action2).toBeNull();
        });

        it('returns correct header to add CSP', () => {
            const testCspValue = "default-src 'self'";
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.CSP],
                cspDirective: testCspValue,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getAddingCspHeadersAction(rule);
            expect(action).toEqual({
                operation: HeaderOperation.Append,
                header: CSP_HEADER_NAME,
                value: testCspValue,
            });
        });
    });

    describe('getAddingPermissionsHeadersAction', () => {
        it('returns null if option is not enabled', () => {
            const rule = createRuleMock();
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getAddingPermissionsHeadersAction(rule);
            expect(action).toBeNull();
        });

        it('returns null if advanced modifier value is empty or null', () => {
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.PERMISSIONS],
                advancedModifierValue: null,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action1 = RegularRuleConverter.getAddingPermissionsHeadersAction(networkRule1);
            expect(action1).toBeNull();

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.PERMISSIONS],
                advancedModifierValue: '',
            });
            // @ts-expect-error Accessing private member for test purposes
            const action2 = RegularRuleConverter.getAddingPermissionsHeadersAction(networkRule2);
            expect(action2).toBeNull();
        });

        it('returns correct header to add Permissions Policy', () => {
            const testPermissionsValue = 'geolocation=(self)';
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.PERMISSIONS],
                advancedModifierValue: testPermissionsValue,
            });
            // @ts-expect-error Accessing private member for test purposes
            const action = RegularRuleConverter.getAddingPermissionsHeadersAction(rule);
            expect(action).toEqual({
                header: PERMISSIONS_POLICY_HEADER_NAME,
                operation: HeaderOperation.Append,
                value: testPermissionsValue,
            });
        });
    });

    describe('areDomainConditionsRepresentable', () => {
        it('returns true for plain domains and wildcard TLD domains', () => {
            const rule = createRuleMock({
                permittedDomains: ['example.com', 'example.*'],
                restrictedDomains: ['excluded.example'],
                permittedToDomains: ['target.example'],
                restrictedToDomains: ['excluded-target.example'],
                denyAllowDomains: ['denyallow.example'],
            });

            expect(RegularRuleConverter.areDomainConditionsRepresentable(rule)).toBe(true);
        });

        it.each([
            ['permittedDomains', createRuleMock({ permittedDomains: ['/example\\.com/'] })],
            ['restrictedDomains', createRuleMock({ restrictedDomains: ['foo.*.example'] })],
            ['permittedToDomains', createRuleMock({ permittedToDomains: ['/example\\.com/'] })],
            ['restrictedToDomains', createRuleMock({ restrictedToDomains: ['foo.*.example'] })],
            ['denyAllowDomains', createRuleMock({ denyAllowDomains: ['/example\\.com/'] })],
        ])('returns false for an unrepresentable %s value', (field, rule) => {
            expect(RegularRuleConverter.areDomainConditionsRepresentable(rule)).toBe(false);
        });

        it.each([
            ['permittedDomains', createRuleMock({ permittedDomains: ['example.com:8080'] })],
            ['restrictedDomains', createRuleMock({ restrictedDomains: ['example.com:8080'] })],
            ['permittedToDomains', createRuleMock({ permittedToDomains: ['example.com:8080'] })],
            ['restrictedToDomains', createRuleMock({ restrictedToDomains: ['example.com:8080'] })],
            ['denyAllowDomains', createRuleMock({ denyAllowDomains: ['example.com:8080'] })],
        ])('returns false for a port in %s', (field, rule) => {
            expect(RegularRuleConverter.areDomainConditionsRepresentable(rule)).toBe(false);
        });
    });

    describe('getCondition', () => {
        it('correctly specifies urlFilter', () => {
            const rule = createRuleMock({
                pattern: 'example.com/path',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('asciiPrepared(example.com)/path');
        });

        it('percent-encodes a non-ASCII suffix in urlFilter', () => {
            const rule = createRuleMock({
                pattern: '||example.com/путь',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('||asciiPrepared(example.com)/%D0%BF%D1%83%D1%82%D1%8C');
        });

        it('percent-encodes a non-ASCII path in an unanchored pattern', () => {
            const rule = createRuleMock({
                pattern: 'example.com/путь',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('asciiPrepared(example.com)/%D0%BF%D1%83%D1%82%D1%8C');
        });

        it('converts a non-ASCII hostname in an unanchored pattern to punycode', () => {
            const rule = createRuleMock({
                pattern: 'пример.рф^',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('asciiPrepared(xn--e1afmkfd.xn--p1ai)^');
        });

        it('converts a non-ASCII hostname after a wildcard subdomain to punycode', () => {
            const rule = createRuleMock({
                pattern: '||*.пример.рф^',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('*.asciiPrepared(xn--e1afmkfd.xn--p1ai)^');
        });

        it('converts a non-ASCII hostname after a scheme to punycode', () => {
            const rule = createRuleMock({
                pattern: '|https://пример.рф/путь|',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('|https://asciiPrepared(xn--e1afmkfd.xn--p1ai)/%D0%BF%D1%83%D1%82%D1%8C|');
        });

        it('converts an anchored hostname with an internal wildcard part by part', () => {
            const rule = createRuleMock({
                pattern: '||foo*.пример.рф^',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('||asciiPrepared(foo)*asciiPrepared(.пример.рф)^');
        });

        it('keeps a wildcard after a non-ASCII hostname a separator', () => {
            const rule = createRuleMock({
                pattern: '||пример.рф*/путь',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('||asciiPrepared(пример.рф)*/%D0%BF%D1%83%D1%82%D1%8C');
        });

        it('percent-encodes a wildcard suffix of an unanchored pattern', () => {
            const rule = createRuleMock({
                pattern: 'page*новости.html',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('page*%D0%BD%D0%BE%D0%B2%D0%BE%D1%81%D1%82%D0%B8.html');
        });

        it('lowercases the hostname before the punycode conversion', () => {
            const rule = createRuleMock({
                pattern: '||ПРИМЕР.рф^',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('||asciiPrepared(xn--e1afmkfd.xn--p1ai)^');
        });

        it('applies browser IDNA mapping to a Unicode hostname with $match-case', () => {
            const rule = createRuleMock({
                pattern: '||ПРИМЕР.рф^',
                isRegexRule: false,
                enabledOptions: [OPTION_NAMES.MATCH_CASE],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('||asciiPrepared(xn--e1afmkfd.xn--p1ai)^');
        });

        it('percent-encodes a non-ASCII leading segment without a dot', () => {
            const rule = createRuleMock({
                pattern: 'путь^',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('%D0%BF%D1%83%D1%82%D1%8C^');
        });

        it('percent-encodes a non-ASCII param name in the $removeparam regexp', () => {
            const rule = createRuleMock({
                pattern: '||example.com/path^',
                isRegexRule: false,
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'ф',
            });
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.urlFilter).toBeUndefined();
            expect(condition.regexFilter).toContain('%D1%84=');
        });

        it('keeps the native $removeparam condition for a pattern without a path', () => {
            const rule = createRuleMock({
                pattern: '||example.com^',
                isRegexRule: false,
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'foo',
            });
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.regexFilter).toBeUndefined();
            expect(condition.urlFilter).toBe('||asciiPrepared(example.com)^*^foo=');
        });

        it('keeps the native $removeparam condition for a scheme-anchored pattern without a path', () => {
            const rule = createRuleMock({
                pattern: '|https://example.com^',
                isRegexRule: false,
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'foo',
            });
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.regexFilter).toBeUndefined();
            expect(condition.urlFilter).toMatch(/\^\*\^foo=$/);
        });

        it('percent-encodes a non-ASCII param name in the native $removeparam condition', () => {
            const rule = createRuleMock({
                pattern: '||example.com^',
                isRegexRule: false,
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
                advancedModifierValue: 'ф',
            });
            const condition = RegularRuleConverter.getCondition(rule, false);

            expect(condition.urlFilter).toBe('||asciiPrepared(example.com)^*^%D1%84=');
        });

        it('removes || from ||* prefix from urlFilter', () => {
            const rule = createRuleMock({
                pattern: '||*example.com/path',
                isRegexRule: false,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.urlFilter).toBe('*asciiPrepared(example.com)/path');
        });

        it('correctly specifies regexFilter', () => {
            const rule = createRuleMock({
                pattern: '/some-regex-pattern/',
                isRegexRule: true,
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.regexFilter).toBe('asciiPrepared(removedSlashes(/some-regex-pattern/))');
        });

        it.each([
            String.raw`||example.org^$domain=/a\\/`,
            String.raw`||example.org^$domain=/^example\.org$/`,
        ])('drops a regexp $domain value from initiatorDomains: %s', (text) => {
            const [rule] = Rule.createFromText(0, 0, text);
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.initiatorDomains).toBeUndefined();
        });

        it('drops a negated regexp $domain value from excludedInitiatorDomains', () => {
            const [rule] = Rule.createFromText(0, 0, String.raw`||example.org^$domain=~/^example\.org$/`);
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.excludedInitiatorDomains).toBeUndefined();
        });

        it('keeps a plain $domain value in initiatorDomains', () => {
            const [rule] = Rule.createFromText(0, 0, '||example.org^$domain=example.com');
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.initiatorDomains).toEqual(['example.com']);
        });

        it('keeps the `www.` prefix of $domain values', () => {
            const [rule] = Rule.createFromText(0, 0, '||example.com^$domain=www.example.com|~www.example.org');
            const condition = RegularRuleConverter.getCondition(rule);

            expect(condition.initiatorDomains).toEqual(['www.example.com']);
            expect(condition.excludedInitiatorDomains).toEqual(['www.example.org']);
        });

        it('correctly specifies domainType (third-party)', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.THIRD_PARTY],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.domainType).toBe(DomainType.ThirdParty);
        });

        it('correctly specifies domainType (first-party)', () => {
            const rule = createRuleMock({
                disabledOptions: [OPTION_NAMES.THIRD_PARTY],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.domainType).toBe(DomainType.FirstParty);
        });

        it('should skip initiatorDomains if permitted domains are not specified or empty', () => {
            const networkRule1 = createRuleMock();
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.initiatorDomains).toBeUndefined();

            const networkRule2 = createRuleMock({
                permittedDomains: [],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.initiatorDomains).toBeUndefined();
        });

        it('correctly specifies initiatorDomains by skipping regex permitted domains', () => {
            const rule = createRuleMock({
                permittedDomains: ['example.com', '/.*\\.example\\.org/'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).toEqual(['example.com']);
        });

        it('should skip excludedInitiatorDomains if restricted domains are not specified or empty', () => {
            const networkRule1 = createRuleMock();
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.excludedInitiatorDomains).toBeUndefined();

            const networkRule2 = createRuleMock({
                restrictedDomains: [],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.excludedInitiatorDomains).toBeUndefined();
        });

        it('correctly specifies excludedInitiatorDomains', () => {
            const rule = createRuleMock({
                restrictedDomains: ['example.com'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.excludedInitiatorDomains).toEqual(['example.com']);
        });

        it('expands wildcard TLD permitted domains into popular TLDs', () => {
            const rule = createRuleMock({
                permittedDomains: ['example.*'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).toContain('example.com');
            expect(condition.initiatorDomains).toContain('example.org');
            expect(condition.initiatorDomains).toHaveLength(POPULAR_TLDS.length);
        });

        it('drops an excluded entry from initiatorDomains', () => {
            const rule = createRuleMock({
                permittedDomains: ['example.*'],
                restrictedDomains: ['example.com'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).not.toContain('example.com');
            expect(condition.initiatorDomains).toContain('example.org');
            expect(condition.initiatorDomains).toHaveLength(POPULAR_TLDS.length - 1);
            expect(condition.excludedInitiatorDomains).toEqual(['example.com']);
        });

        it('keeps the overlap when every permitted entry is excluded', () => {
            const rule = createRuleMock({
                permittedDomains: ['example.com'],
                restrictedDomains: ['example.com'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).toEqual(['example.com']);
            expect(condition.excludedInitiatorDomains).toEqual(['example.com']);
        });

        it('expands wildcard TLD restricted domains and skips regex domains', () => {
            const rule = createRuleMock({
                restrictedDomains: ['a.com', 'b.*', '/(^|\\.)c\\.(com|org)$/'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.excludedInitiatorDomains).toContain('a.com');
            expect(condition.excludedInitiatorDomains).toContain('b.com');
            // Regex domain must not leak into the DNR condition.
            expect(condition.excludedInitiatorDomains?.some((d) => d.includes('/'))).toBe(false);
        });

        it('skips non-TLD wildcard domains of a hand-built rule, which parsing already rejects', () => {
            // `Rule.createFromText()` now rejects such a value, so the skip only
            // guards a hand-built `Rule` object; DNR cannot represent it anyway.
            const rule = createRuleMock({
                permittedDomains: ['example.com', 'foo.*.bar'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).toEqual(['example.com']);
        });

        it('skips a wildcard TLD domain with another wildcard before it', () => {
            // `*.example.*` would expand into invalid DNR domains such as
            // `*.example.com`, which contain a wildcard.
            const rule = createRuleMock({
                permittedDomains: ['example.com', '*.example.*'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).toEqual(['example.com']);
        });

        it('should skip requestDomains if permitted to domains are not specified or empty', () => {
            const networkRule1 = createRuleMock();
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.requestDomains).toBeUndefined();

            const networkRule2 = createRuleMock({
                permittedToDomains: [],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.requestDomains).toBeUndefined();
        });

        it('correctly specifies requestDomains', () => {
            const rule = createRuleMock({
                permittedToDomains: ['example.com'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.requestDomains).toEqual(['example.com']);
        });

        it('keeps requestDomains beside a restricted $to list', () => {
            const rule = createRuleMock({
                permittedToDomains: ['evil.com'],
                restrictedToDomains: ['sub.one.evil.com'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.requestDomains).toEqual(['evil.com']);
            expect(condition.excludedRequestDomains).toEqual(['sub.one.evil.com']);
        });

        it('keeps the permitted $to list beside a restricted value that DNR cannot represent', () => {
            // `checkRuleApplication()` reports the lost restricted value.
            const rule = createRuleMock({
                permittedToDomains: ['example.com'],
                restrictedToDomains: ['/foo/'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.requestDomains).toEqual(['example.com']);
            expect(condition.excludedRequestDomains).toBeUndefined();
        });

        it('keeps the permitted $to list beside a restricted wildcard that matches no host', () => {
            const rule = createRuleMock({
                permittedToDomains: ['evil.com'],
                restrictedToDomains: ['foo*'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.requestDomains).toEqual(['evil.com']);
            expect(condition.excludedRequestDomains).toBeUndefined();
        });

        it('correctly specifies excludedRequestDomains if both (deny allow and restricted to) or only provided', () => {
            const networkRule1 = createRuleMock({
                denyAllowDomains: ['example1.com'],
                restrictedToDomains: ['example2.com'],
            });
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.excludedRequestDomains).toEqual(['example1.com']);

            const networkRule2 = createRuleMock({
                denyAllowDomains: ['example1.com'],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.excludedRequestDomains).toEqual(['example1.com']);
        });

        it('correctly specifies excludedRequestDomains if only restricted domains are specified', () => {
            const rule = createRuleMock({
                restrictedToDomains: ['example.com'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.excludedRequestDomains).toEqual(['example.com']);
        });

        it('drops an unrepresentable wildcard $denyallow of a hand-built rule', () => {
            // `Rule.createFromText()` rejects every wildcard in `$denyallow`;
            // the skip only guards a hand-built `Rule` object.
            const rule = createRuleMock({
                denyAllowDomains: ['*.example.com'],
            });

            expect(RegularRuleConverter.getCondition(rule).excludedRequestDomains).toBeUndefined();
        });

        it('lowercases every domain condition', () => {
            const rule = createRuleMock({
                permittedDomains: ['Example.COM', 'Sub.Example.COM'],
                restrictedDomains: ['Excluded.Example'],
                permittedToDomains: ['Target.Example'],
                denyAllowDomains: ['DenyAllow.Example'],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.initiatorDomains).toEqual(['example.com', 'sub.example.com']);
            expect(condition.excludedInitiatorDomains).toEqual(['excluded.example']);
            expect(condition.requestDomains).toEqual(['target.example']);
            expect(condition.excludedRequestDomains).toEqual(['denyallow.example']);
        });

        it('should skip excludedResourceTypes if restricted resource types are empty', () => {
            const rule = createRuleMock();
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.excludedResourceTypes).toBeUndefined();
        });

        it('correctly specifies excludedResourceTypes', () => {
            const networkRule1 = createRuleMock({
                restrictedResourceTypes: [ResourceType.Font, ResourceType.Image],
            });
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.excludedResourceTypes).toEqual([
                ResourceType.Font,
                ResourceType.Image,
                ResourceType.MainFrame,
            ]);

            const networkRule2 = createRuleMock({
                restrictedResourceTypes: [ResourceType.MainFrame, ResourceType.Image],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.excludedResourceTypes).toEqual([
                ResourceType.MainFrame,
                ResourceType.Image,
            ]);
        });

        it('should skip resourceTypes if permitted resource types are empty', () => {
            const rule = createRuleMock();
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.resourceTypes).toBeUndefined();
        });

        it('should skip resourceTypes if excludedResourceTypes already specified', () => {
            const rule = createRuleMock({
                restrictedResourceTypes: [ResourceType.Media],
                permittedResourceTypes: [ResourceType.Font],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.resourceTypes).toBeUndefined();
        });

        it('correctly specifies resourceTypes', () => {
            const rule = createRuleMock({
                permittedResourceTypes: [ResourceType.Font, ResourceType.Image],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.resourceTypes).toEqual([ResourceType.Font, ResourceType.Image]);
        });

        it('should skip requestMethods if permitted methods are empty', () => {
            const rule = createRuleMock();
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.requestMethods).toBeUndefined();
        });

        it('correctly specifies requestMethods', () => {
            const rule = createRuleMock({
                permittedMethods: [RequestMethod.Get, RequestMethod.Connect],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.requestMethods).toEqual([RequestMethod.Get, RequestMethod.Connect]);
        });

        it('should skip excludedRequestMethods if restricted methods are empty', () => {
            const rule = createRuleMock();
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.excludedRequestMethods).toBeUndefined();
        });

        it('correctly specifies excludedRequestMethods', () => {
            const rule = createRuleMock({
                restrictedMethods: [RequestMethod.Get, RequestMethod.Connect],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.excludedRequestMethods).toEqual([RequestMethod.Get, RequestMethod.Connect]);
        });

        it('should skip isUrlFilterCaseSensitive if match case option is not enabled', () => {
            const rule = createRuleMock();
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.isUrlFilterCaseSensitive).toBeUndefined();
        });

        it('correctly specifies isUrlFilterCaseSensitive', () => {
            const rule = createRuleMock({
                enabledOptions: [OPTION_NAMES.MATCH_CASE],
            });
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.isUrlFilterCaseSensitive).toBe(true);
        });

        it('skips ResourceType.MainFrame in resourceTypes if popup option is not enabled', () => {
            const rule = createRuleMock();
            const condition = RegularRuleConverter.getCondition(rule);
            expect(condition.resourceTypes).toBeUndefined();
        });

        it('correctly specifies ResourceType.MainFrame in resourceTypes if popup option is enabled', () => {
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.POPUP],
            });
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.resourceTypes).toEqual([ResourceType.MainFrame]);

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.POPUP],
                permittedResourceTypes: [ResourceType.Font],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.resourceTypes).toEqual([ResourceType.Font, ResourceType.MainFrame]);

            const networkRule3 = createRuleMock({
                enabledOptions: [OPTION_NAMES.POPUP],
                permittedResourceTypes: [ResourceType.MainFrame, ResourceType.Font],
            });
            const condition3 = RegularRuleConverter.getCondition(networkRule3);
            expect(condition3.resourceTypes).toEqual([ResourceType.MainFrame, ResourceType.Font]);
        });

        it('correctly specifies all resourceTypes for different options', () => {
            const allResourceTypes = Object.values(ResourceType);

            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEHEADER],
            });
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.resourceTypes).toEqual(allResourceTypes);

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.CSP],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.resourceTypes).toEqual(allResourceTypes);

            const networkRule3 = createRuleMock({
                enabledOptions: [OPTION_NAMES.COOKIE],
            });
            const condition3 = RegularRuleConverter.getCondition(networkRule3);
            expect(condition3.resourceTypes).toEqual(allResourceTypes);

            const networkRule4 = createRuleMock({
                enabledOptions: [OPTION_NAMES.TO],
            });
            const condition4 = RegularRuleConverter.getCondition(networkRule4);
            expect(condition4.resourceTypes).toEqual(allResourceTypes);

            const networkRule5 = createRuleMock({
                enabledOptions: [OPTION_NAMES.METHOD],
            });
            const condition5 = RegularRuleConverter.getCondition(networkRule5);
            expect(condition5.resourceTypes).toEqual(allResourceTypes);

            const networkRule6 = createRuleMock({
                enabledOptions: [OPTION_NAMES.URLTRANSFORM],
            });
            const condition6 = RegularRuleConverter.getCondition(networkRule6);
            expect(condition6.resourceTypes).toEqual(allResourceTypes);

            const networkRule7 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
            });
            const condition7 = RegularRuleConverter.getCondition(networkRule7);
            expect(condition7.resourceTypes).toBeUndefined();
        });

        it('correctly specifies document resourceTypes for different options', () => {
            const documentResourceTypes = [ResourceType.MainFrame, ResourceType.SubFrame];

            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.REMOVEPARAM],
            });
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.resourceTypes).toEqual(documentResourceTypes);

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.PERMISSIONS],
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.resourceTypes).toEqual(documentResourceTypes);

            const networkRule3 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
            });
            const condition3 = RegularRuleConverter.getCondition(networkRule3);
            expect(condition3.resourceTypes).toBeUndefined();
        });

        it('correctly specifies responseHeaders', () => {
            const networkRule1 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
                headerModifierMatcher: {
                    header: 'Test-Header',
                    value: null,
                    isRegExp: false,
                },
            });
            const condition1 = RegularRuleConverter.getCondition(networkRule1);
            expect(condition1.responseHeaders).toEqual([{
                header: 'Test-Header',
            }]);

            const networkRule2 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
                headerModifierMatcher: {
                    header: 'Test-Header',
                    value: null,
                    isRegExp: false,
                },
            });
            const condition2 = RegularRuleConverter.getCondition(networkRule2);
            expect(condition2.responseHeaders).toEqual([{
                header: 'Test-Header',
            }]);

            const networkRule3 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
                headerModifierMatcher: {
                    header: 'Test-Header',
                    value: 'Header-Value',
                    isRegExp: false,
                },
            });
            const condition3 = RegularRuleConverter.getCondition(networkRule3);
            expect(condition3.responseHeaders).toEqual([{
                header: 'Test-Header',
                values: ['Header-Value'],
            }]);

            const networkRule4 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
                headerModifierMatcher: null,
            });
            const condition4 = RegularRuleConverter.getCondition(networkRule4);
            expect(condition4.responseHeaders).toBeUndefined();

            const networkRule5 = createRuleMock({
                enabledOptions: [OPTION_NAMES.HEADER],
                headerModifierMatcher: {
                    header: 'Test-Header',
                    value: 'regexp',
                    isRegExp: true,
                },
            });
            const condition5 = RegularRuleConverter.getCondition(networkRule5);
            expect(condition5.responseHeaders).toEqual([{
                header: 'Test-Header',
            }]);
        });
    });

    describe('convertRule', () => {
        const id = 1;
        const priority = 999;
        const rule = createRuleMock({ priority });

        it('should throw an conversion error if it\'s not applicable', async () => {
            const regexRule = createRuleMock({
                priority,
                pattern: '/regex-pattern/',
                isRegexRule: true,
            });
            vi.spyOn(re2Validator, 'isRegexSupported').mockImplementationOnce(async () => {
                throw new Error('Unsupported regexp');
            });
            await expect(async () => {
                // @ts-expect-error Accessing private member for test purposes
                await converter.convertRule(id, regexRule);
            }).rejects.toThrowError(UnsupportedRegexpError);
        });

        it('correctly converts rule', async () => {
            // @ts-expect-error Accessing private member for test purposes
            const result = await converter.convertRule(id, rule);
            expect(result).toEqual({
                id,
                priority,
                action: { type: RuleActionType.Block },
                condition: {},
            });
        });
    });

    describe('additional main_frame rule', () => {
        const filterListId = 1;

        /**
         * Converts a single rule text into declarative rules.
         *
         * @param text Rule text.
         * @param index Rule index.
         *
         * @returns Converted declarative rules.
         */
        const convert = async (text: string, index = 0): Promise<DeclarativeRule[]> => {
            const [rule] = Rule.createFromText(filterListId, index, text);
            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, [rule], new Set<number>());
            expect(result.errors).toHaveLength(0);
            return result.declarativeRules;
        };

        it('drops $reason without changing the converted rule', async () => {
            const withReason = await convert('||example.com^$document,reason="Tracker, ads"');
            const withoutReason = await convert('||example.com^$document');

            expect(withReason).toHaveLength(withoutReason.length);
            expect(withReason.map(({ action, condition, priority }) => ({ action, condition, priority })))
                .toEqual(withoutReason.map(({ action, condition, priority }) => ({ action, condition, priority })));
        });

        it('keeps modifiers after a quoted $reason that ends with a backslash', async () => {
            const rules = await convert(String.raw`||example.com^$document,reason="C:\\",domain=example.org`);

            expect(rules.length).toBeGreaterThan(0);
            expect(rules[0].condition.initiatorDomains).toEqual(['example.org']);
        });

        it('keeps modifiers after an unquoted $reason that ends with a backslash', async () => {
            const rules = await convert(String.raw`||example.com^$document,reason=Path\\,domain=example.org`);

            expect(rules.length).toBeGreaterThan(0);
            expect(rules[0].condition.initiatorDomains).toEqual(['example.org']);
        });

        it('keeps modifiers after a $reason that starts with a slash and ends with a backslash', async () => {
            const rules = await convert(String.raw`||example.com^$document,reason=/foo/\\,domain=example.org`);

            expect(rules.length).toBeGreaterThan(0);
            expect(rules[0].condition.initiatorDomains).toEqual(['example.org']);
        });

        it('adds a main_frame rule with requestDomains for a document CSP rule', async () => {
            const rules = await convert("*$document,csp=script-src-attr 'none',domain=example.com");

            expect(rules).toHaveLength(2);
            expect(rules[0].condition).toMatchObject({
                initiatorDomains: ['example.com'],
                resourceTypes: [ResourceType.MainFrame],
            });
            expect(rules[1].condition).toMatchObject({
                resourceTypes: [ResourceType.MainFrame],
                requestDomains: ['example.com'],
            });
            expect(rules[1].condition.initiatorDomains).toBeUndefined();
            expect(rules[1].action).toEqual(rules[0].action);
            expect(rules[1].priority).toBe(rules[0].priority);
            expect(rules[1].id).not.toBe(rules[0].id);
        });

        it('moves excluded domains to excludedRequestDomains', async () => {
            const rules = await convert('*$document,domain=~example.com');

            expect(rules).toHaveLength(2);
            expect(rules[0].condition.excludedInitiatorDomains).toEqual(['example.com']);
            expect(rules[1].condition).toMatchObject({
                resourceTypes: [ResourceType.MainFrame],
                excludedRequestDomains: ['example.com'],
            });
            expect(rules[1].condition.initiatorDomains).toBeUndefined();
            expect(rules[1].condition.excludedInitiatorDomains).toBeUndefined();
        });

        it('keeps permitted and excluded domains in the additional rule', async () => {
            const rules = await convert('*$document,domain=example.com|~sub.example.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].condition.requestDomains).toEqual(['example.com']);
            expect(rules[1].condition.excludedRequestDomains).toEqual(['sub.example.com']);
        });

        it('adds a rule for an excluded-only list with a domain-specific pattern', async () => {
            const rules = await convert('||example.com^$document,domain=~foo.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].condition).toMatchObject({
                resourceTypes: [ResourceType.MainFrame],
                excludedRequestDomains: ['foo.com'],
            });
            expect(rules[1].condition.initiatorDomains).toBeUndefined();
        });

        it('merges $denyallow exclusions into the additional rule', async () => {
            const rules = await convert('*$document,denyallow=foo.com,domain=example.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].condition).toMatchObject({
                requestDomains: ['example.com'],
                excludedRequestDomains: ['foo.com'],
                resourceTypes: [ResourceType.MainFrame],
            });
        });

        it('merges a negated $to into the additional rule', async () => {
            const rules = await convert('*$document,to=~foo.com,domain=example.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].condition).toMatchObject({
                requestDomains: ['example.com'],
                excludedRequestDomains: ['foo.com'],
            });
        });

        it('keeps a permitted $to when $domain has only excluded domains', async () => {
            const rules = await convert('*$document,to=foo.com,domain=~bar.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].condition).toMatchObject({
                requestDomains: ['foo.com'],
                excludedRequestDomains: ['bar.com'],
            });
        });

        it('reports an unrepresentable permitted $to instead of widening the rule', async () => {
            const [rule] = Rule.createFromText(filterListId, 0, '*$document,to=/foo/,domain=example.com');
            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, [rule], new Set<number>());

            expect(result.declarativeRules).toHaveLength(0);
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toBeInstanceOf(EmptyDomainsError);
        });

        it('reports an unrepresentable permitted $to of an excluded-only domain list', async () => {
            const [rule] = Rule.createFromText(filterListId, 0, '*$document,to=/foo/,domain=~bar.com');
            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, [rule], new Set<number>());

            expect(result.declarativeRules).toHaveLength(0);
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toBeInstanceOf(EmptyDomainsError);
        });

        it('keeps a permitted $to wildcard that matches every host', async () => {
            // A bare `*` matches every host in MV2, so no `requestDomains`
            // keeps its meaning; see AG-62981.
            const rules = await convert('*$document,to=*,domain=example.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('does not add a rule when an unrepresentable $denyallow is set', async () => {
            // A non-TLD wildcard is already rejected by `Rule.createFromText()`;
            // a regexp is another unrepresentable value that parsing accepts.
            const rules = await convert('*$document,denyallow=/foo/,domain=example.com');

            expect(rules).toHaveLength(1);
        });

        it('does not add a rule when $domain contains a regex', async () => {
            const rules = await convert('*$document,domain=example.com|~/^ads\\./');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('adds a rule for an allowlist document rule', async () => {
            const rules = await convert('@@$document,domain=example.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].action).toEqual({ type: RuleActionType.AllowAllRequests });
            expect(rules[1].condition).toEqual({
                resourceTypes: [ResourceType.MainFrame],
                requestDomains: ['example.com'],
            });
        });

        it('does not add a rule for a domain-specific pattern', async () => {
            const rules = await convert("||example.com^$csp=frame-src 'none',domain=foo.com");

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.initiatorDomains).toEqual(['foo.com']);
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('does not add a rule when a domain-specific pattern has permitted domains', async () => {
            const rules = await convert('||example.com^$document,domain=example.com|~sub.example.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.initiatorDomains).toEqual(['example.com']);
            expect(rules[0].condition.excludedInitiatorDomains).toEqual(['sub.example.com']);
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('does not add a rule when $third-party is set', async () => {
            const rules = await convert('*$document,third-party,domain=example.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition).toMatchObject({
                domainType: DomainType.ThirdParty,
                initiatorDomains: ['example.com'],
                resourceTypes: [ResourceType.MainFrame],
            });
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('does not add a rule when $~third-party is set', async () => {
            const rules = await convert('*$document,~third-party,domain=example.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition).toMatchObject({
                domainType: DomainType.FirstParty,
                initiatorDomains: ['example.com'],
                resourceTypes: [ResourceType.MainFrame],
            });
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('does not add a rule when permitted $to and $domain are both set', async () => {
            const rules = await convert('*$document,to=foo.com,domain=example.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.requestDomains).toEqual(['foo.com']);
        });

        it('does not add a rule when the rule does not target main_frame', async () => {
            const rules = await convert('*$script,domain=foo.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('does not add a rule for a regex pattern', async () => {
            vi.spyOn(re2Validator, 'isRegexSupported').mockResolvedValue(true);

            const rules = await convert('/banner\\d+/$document,domain=foo.com');

            expect(rules).toHaveLength(1);
            expect(rules[0].condition.requestDomains).toBeUndefined();
        });

        it('adds a rule for an excluded-only list with a regex pattern', async () => {
            vi.spyOn(re2Validator, 'isRegexSupported').mockResolvedValue(true);

            const rules = await convert('/banner\\d+/$document,domain=~foo.com');

            expect(rules).toHaveLength(2);
            expect(rules[1].condition).toMatchObject({
                resourceTypes: [ResourceType.MainFrame],
                excludedRequestDomains: ['foo.com'],
            });
        });

        it('maps both rules to the source rule', async () => {
            const index = 7;
            const [rule] = Rule.createFromText(
                filterListId,
                index,
                "*$document,csp=script-src-attr 'none',domain=example.com",
            );

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, [rule], new Set<number>());

            expect(result.sourceMapValues).toEqual(result.declarativeRules.map(({ id }) => ({
                declarativeRuleId: id,
                sourceRuleIndex: index,
                filterId: filterListId,
            })));
        });
    });

    describe('convertRules', () => {
        it('should return empty result for empty rules array', async () => {
            const filterListId = 1;
            const rules: Rule[] = [];
            const usedIds = new Set<number>();

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(result).toEqual({
                declarativeRules: [],
                errors: [],
                sourceMapValues: [],
            });
        });

        it('should successfully convert multiple valid rules', async () => {
            const filterListId = 1;
            const rule1 = createRuleMock({
                index: 0,
                getRuleTextHash: (salt?: number) => (salt ? 100 + salt : 100),
            });
            const rule2 = createRuleMock({
                index: 1,
                getRuleTextHash: (salt?: number) => (salt ? 200 + salt : 200),
            });
            const rules = [rule1, rule2];
            const usedIds = new Set<number>();

            // Mock convertRule to return valid declarative rules
            const mockDeclarativeRule1: DeclarativeRule = {
                id: 100,
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };
            const mockDeclarativeRule2: DeclarativeRule = {
                id: 200,
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };

            const convertRuleSpy = vi.spyOn(converter, 'convertRule')
                .mockResolvedValueOnce(mockDeclarativeRule1 as never)
                .mockResolvedValueOnce(mockDeclarativeRule2 as never);

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(convertRuleSpy).toHaveBeenCalledTimes(2);
            expect(convertRuleSpy).toHaveBeenCalledWith(100, rule1);
            expect(convertRuleSpy).toHaveBeenCalledWith(200, rule2);
            expect(result).toEqual({
                declarativeRules: [mockDeclarativeRule1, mockDeclarativeRule2],
                sourceMapValues: [

                    {
                        declarativeRuleId: 100,
                        sourceRuleIndex: 0,
                        filterId: filterListId,
                    },
                    {
                        declarativeRuleId: 200,
                        sourceRuleIndex: 1,
                        filterId: filterListId,
                    },
                ],
                errors: [],
            });
            expect(usedIds.has(100)).toBe(true);
            expect(usedIds.has(200)).toBe(true);
        });

        it('should handle conversion errors and continue processing other rules', async () => {
            const filterListId = 1;
            const rule1 = createRuleMock({
                index: 0,
                getRuleTextHash: (salt?: number) => (salt ? 100 + salt : 100),
            });
            const rule2 = createRuleMock({
                index: 1,
                getRuleTextHash: (salt?: number) => (salt ? 200 + salt : 200),
            });
            const rule3 = createRuleMock({
                index: 2,
                getRuleTextHash: (salt?: number) => (salt ? 300 + salt : 300),
            });
            const rules = [rule1, rule2, rule3];
            const usedIds = new Set<number>();

            const mockDeclarativeRule1: DeclarativeRule = {
                id: 100,
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };
            const mockDeclarativeRule3: DeclarativeRule = {
                id: 300,
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };

            const conversionError = new UnsupportedModifierError('Test error', rule2);

            const convertRuleSpy = vi.spyOn(converter, 'convertRule')
                .mockResolvedValueOnce(mockDeclarativeRule1 as never)
                .mockRejectedValueOnce(conversionError as never)
                .mockResolvedValueOnce(mockDeclarativeRule3 as never);

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(convertRuleSpy).toHaveBeenCalledTimes(3);
            expect(result).toEqual({
                declarativeRules: [mockDeclarativeRule1, mockDeclarativeRule3],
                sourceMapValues: [
                    {
                        declarativeRuleId: 100,
                        filterId: filterListId,
                        sourceRuleIndex: 0,
                    },
                    {
                        declarativeRuleId: 300,
                        filterId: filterListId,
                        sourceRuleIndex: 2,
                    },
                ],
                errors: [conversionError],
            });
        });

        it('should handle non-conversion errors and wrap them', async () => {
            const filterListId = 1;
            const rule1 = createRuleMock({
                index: 0,
                getRuleTextHash: (salt?: number) => (salt ? 100 + salt : 100),
            });
            const rules = [rule1];
            const usedIds = new Set<number>();

            const genericError = new Error('Generic error');

            const convertRuleSpy = vi.spyOn(converter, 'convertRule')
                .mockRejectedValueOnce(genericError);

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(convertRuleSpy).toHaveBeenCalledTimes(1);

            expect(result.declarativeRules).toHaveLength(0);
            expect(result.sourceMapValues).toHaveLength(0);
            expect(result.errors).toHaveLength(1);

            const wrappedError = result.errors[0];
            expect(wrappedError).toBeInstanceOf(UnexpectedConversionError);
            expect(wrappedError.message).toBe('Non-categorized error during a conversion rule (index - 0, id - 100)');
            expect(wrappedError.cause).toBe(genericError);
        });

        it('should generate unique IDs when hash collisions occur', async () => {
            const filterListId = 1;
            const rule1 = createRuleMock({
                index: 0,
                getRuleTextHash: (salt?: number) => (salt ? 100 + salt : 100),
            });
            const rule2 = createRuleMock({
                index: 1,
                getRuleTextHash: (salt?: number) => (salt ? 100 + salt : 100), // Same hash as rule1
            });
            const rules = [rule1, rule2];
            const usedIds = new Set<number>();

            const mockDeclarativeRule1: DeclarativeRule = {
                id: 100,
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };
            const mockDeclarativeRule2: DeclarativeRule = {
                id: 101, // Should be 100 + 1 due to collision
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };

            const convertRuleSpy = vi.spyOn(converter, 'convertRule')
                .mockResolvedValueOnce(mockDeclarativeRule1 as never)
                .mockResolvedValueOnce(mockDeclarativeRule2 as never);

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(convertRuleSpy).toHaveBeenCalledWith(100, rule1);
            expect(convertRuleSpy).toHaveBeenCalledWith(101, rule2);

            expect(result.declarativeRules).toHaveLength(2);
            expect(result.sourceMapValues).toHaveLength(2);
            expect(result.errors).toHaveLength(0);

            expect(usedIds.has(100)).toBe(true);
            expect(usedIds.has(101)).toBe(true);
        });

        it('should preserve existing used IDs and avoid collisions', async () => {
            const filterListId = 1;
            const rule1 = createRuleMock({
                index: 0,
                getRuleTextHash: (salt?: number) => (salt ? 100 + salt : 100),
            });
            const rules = [rule1];
            const usedIds = new Set<number>([100, 101, 102]); // Pre-populate with used IDs

            const mockDeclarativeRule1: DeclarativeRule = {
                id: 103, // Should be 100 + 3 due to collisions with existing IDs
                action: { type: RuleActionType.Block },
                condition: {},
                priority: 1,
            };

            const convertRuleSpy = vi.spyOn(converter, 'convertRule')
                .mockResolvedValueOnce(mockDeclarativeRule1 as never);

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(convertRuleSpy).toHaveBeenCalledWith(103, rule1);
            expect(result.declarativeRules).toHaveLength(1);
            expect(result.sourceMapValues).toHaveLength(1);
            expect(result.errors).toHaveLength(0);

            expect(usedIds.has(103)).toBe(true);
            expect(usedIds.size).toBe(4); // Original 3 + new 1
        });

        it('should handle mixed success and error scenarios correctly', async () => {
            const filterListId = 42;
            const rule1 = createRuleMock({
                index: 10,
                getRuleTextHash: (salt?: number) => (salt ? 1000 + salt : 1000),
            });
            const rule2 = createRuleMock({
                index: 11,
                getRuleTextHash: (salt?: number) => (salt ? 2000 + salt : 2000),
            });
            const rule3 = createRuleMock({
                index: 12,
                getRuleTextHash: (salt?: number) => (salt ? 3000 + salt : 3000),
            });
            const rules = [rule1, rule2, rule3];
            const usedIds = new Set<number>();

            const mockDeclarativeRule1: DeclarativeRule = {
                id: 1000,
                action: { type: RuleActionType.Allow },
                condition: { urlFilter: 'example.com' },
                priority: 2,
            };
            const mockDeclarativeRule4: DeclarativeRule = {
                id: 4000,
                action: { type: RuleActionType.Block },
                condition: { regexFilter: '.*\\.ads\\.' },
                priority: 1,
            };

            const emptyResourcesError = new EmptyResourcesError('Empty resources', rule2, {} as DeclarativeRule);

            const convertRuleSpy = vi.spyOn(converter, 'convertRule')
                .mockResolvedValueOnce(mockDeclarativeRule1 as never) // rule1: success
                .mockRejectedValueOnce(emptyResourcesError) // rule2: error
                .mockResolvedValueOnce(mockDeclarativeRule4 as never); // rule4: success

            // @ts-expect-error Accessing protected member for test purposes
            const result = await converter.convertRules(filterListId, rules, usedIds);

            expect(convertRuleSpy).toHaveBeenCalledTimes(3);

            // Should have 2 successful conversions
            expect(result.declarativeRules).toHaveLength(2);
            expect(result.declarativeRules).toContain(mockDeclarativeRule1);
            expect(result.declarativeRules).toContain(mockDeclarativeRule4);

            // Should have 2 source map entries (for successful conversions only)
            expect(result.sourceMapValues).toHaveLength(2);
            expect(result.sourceMapValues).toContainEqual({
                declarativeRuleId: 1000,
                sourceRuleIndex: 10,
                filterId: 42,
            });
            expect(result.sourceMapValues).toContainEqual({
                declarativeRuleId: 4000,
                sourceRuleIndex: 12,
                filterId: 42,
            });

            // Should have 1 error (from rule2)
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toBe(emptyResourcesError);

            // Should have correct used IDs
            expect(usedIds.has(1000)).toBe(true);
            expect(usedIds.has(2000)).toBe(true); // ID was generated even though conversion failed
            expect(usedIds.has(3000)).toBe(true);
        });
    });

    describe('groupConvertedRules', () => {
        it('should group similar rules using createRuleTemplate and combineRulePair', () => {
            // Mock declarative rules
            const rule1: DeclarativeRule = {
                id: 1,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const rule2: DeclarativeRule = {
                id: 2,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const rule3: DeclarativeRule = {
                id: 3,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'different.com' },
            };

            // Mock source mappings
            const sourceMapValues = [
                { declarativeRuleId: 1, sourceRuleIndex: 0, filterId: 1 },
                { declarativeRuleId: 2, sourceRuleIndex: 1, filterId: 1 },
                { declarativeRuleId: 3, sourceRuleIndex: 2, filterId: 1 },
            ];

            const converted: ConvertedRules = {
                declarativeRules: [rule1, rule2, rule3],
                sourceMapValues,
                errors: [],
            };

            // Mock template creation function - rules with same urlFilter get same template
            const createRuleTemplate = vi.fn((rule: DeclarativeRule) => rule.condition?.urlFilter || '');

            // Mock combine function - creates new rule with combined ID
            const combineRulePair = vi.fn((sourceRule: DeclarativeRule, ruleToMerge: DeclarativeRule) => ({
                ...sourceRule,
                id: sourceRule.id + ruleToMerge.id, // Simple combination logic for testing
            }));

            // @ts-expect-error Accessing protected static method for testing purposes
            const result = RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            // Should have 2 rules: one combined (rule1 + rule2) and one standalone (rule3)
            expect(result.declarativeRules).toHaveLength(2);

            // Should have called createRuleTemplate once per rule
            expect(createRuleTemplate).toHaveBeenCalledTimes(3);

            // Should have called combineRulePair once (rule1 + rule2)
            expect(combineRulePair).toHaveBeenCalledTimes(1);
            expect(combineRulePair).toHaveBeenCalledWith(rule1, rule2);

            // Should preserve errors from original
            expect(result.errors).toEqual([]);

            // Should have 3 source mappings (one for each original rule)
            expect(result.sourceMapValues).toHaveLength(3);
        });

        it('should handle case with no similar rules', () => {
            const rule1: DeclarativeRule = {
                id: 1,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const rule2: DeclarativeRule = {
                id: 2,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'different.com' },
            };

            const sourceMapValues = [
                { declarativeRuleId: 1, sourceRuleIndex: 0, filterId: 1 },
                { declarativeRuleId: 2, sourceRuleIndex: 1, filterId: 1 },
            ];

            const converted: ConvertedRules = {
                declarativeRules: [rule1, rule2],
                sourceMapValues,
                errors: [],
            };

            const createRuleTemplate = vi.fn((rule: DeclarativeRule) => rule.condition?.urlFilter || '');
            const combineRulePair = vi.fn();

            // @ts-expect-error Accessing protected static method for testing purposes
            const result = RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            // Should have 2 rules (no grouping occurred)
            expect(result.declarativeRules).toHaveLength(2);

            // Should not have called combineRulePair
            expect(combineRulePair).not.toHaveBeenCalled();

            // Should have 2 source mappings unchanged
            expect(result.sourceMapValues).toHaveLength(2);
            expect(result.sourceMapValues).toEqual(sourceMapValues);
        });

        it('should handle missing source mapping and add error', () => {
            const rule1: DeclarativeRule = {
                id: 1,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const rule2: DeclarativeRule = {
                id: 2,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            // Missing source mapping for rule2
            const sourceMapValues = [
                { declarativeRuleId: 1, sourceRuleIndex: 0, filterId: 1 },
            ];

            const converted: ConvertedRules = {
                declarativeRules: [rule1, rule2],
                sourceMapValues,
                errors: [],
            };

            const createRuleTemplate = vi.fn((rule: DeclarativeRule) => rule.condition?.urlFilter || '');
            const combineRulePair = vi.fn();

            // @ts-expect-error Accessing protected static method for testing purposes
            const result = RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            // Should have 1 rule (only rule1 processed successfully)
            expect(result.declarativeRules).toHaveLength(1);

            // Should have 1 error for missing source mapping
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toBeInstanceOf(Error);
            expect(result.errors[0].message).toContain('Cannot find source for converted rule');

            // Should have 1 source mapping (only for rule1)
            expect(result.sourceMapValues).toHaveLength(1);
        });

        it('should preserve existing errors from converted input', () => {
            const rule1: DeclarativeRule = {
                id: 1,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const existingError = new Error('Existing conversion error');
            const sourceMapValues = [
                { declarativeRuleId: 1, sourceRuleIndex: 0, filterId: 1 },
            ];

            const converted: ConvertedRules = {
                declarativeRules: [rule1],
                sourceMapValues,
                errors: [existingError],
            };

            const createRuleTemplate = vi.fn((rule: DeclarativeRule) => rule.condition?.urlFilter || '');
            const combineRulePair = vi.fn();

            // @ts-expect-error Accessing protected static method for testing purposes
            const result = RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            // Should preserve existing error
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toBe(existingError);
        });

        it('should update source mapping with combined rule ID', () => {
            const rule1: DeclarativeRule = {
                id: 100,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const rule2: DeclarativeRule = {
                id: 200,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const sourceMapValues = [
                { declarativeRuleId: 100, sourceRuleIndex: 0, filterId: 1 },
                { declarativeRuleId: 200, sourceRuleIndex: 1, filterId: 2 },
            ];

            const converted: ConvertedRules = {
                declarativeRules: [rule1, rule2],
                sourceMapValues,
                errors: [],
            };

            const createRuleTemplate = vi.fn((rule: DeclarativeRule) => rule.condition?.urlFilter || '');

            // Mock combine function that creates rule with ID 999
            const combineRulePair = vi.fn((sourceRule: DeclarativeRule) => ({
                ...sourceRule,
                id: 999,
            }));

            // @ts-expect-error Accessing protected static method for testing purposes
            const result = RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            // Should have 1 combined rule
            expect(result.declarativeRules).toHaveLength(1);
            expect(result.declarativeRules[0].id).toBe(999);
            expect(result.sourceMapValues).toHaveLength(2);
            expect(result.sourceMapValues[0].declarativeRuleId).toBe(100);
            expect(result.sourceMapValues[1].declarativeRuleId).toBe(999);

            // Other source mapping properties should be preserved
            expect(result.sourceMapValues[0].sourceRuleIndex).toBe(0);
            expect(result.sourceMapValues[0].filterId).toBe(1);
            expect(result.sourceMapValues[1].sourceRuleIndex).toBe(1);
            expect(result.sourceMapValues[1].filterId).toBe(2);
        });

        it('should handle empty declarative rules array', () => {
            const converted: ConvertedRules = {
                declarativeRules: [],
                sourceMapValues: [],
                errors: [],
            };

            const createRuleTemplate = vi.fn();
            const combineRulePair = vi.fn();

            // @ts-expect-error Accessing protected static method for testing purposes
            const result = RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            expect(result.declarativeRules).toHaveLength(0);
            expect(result.sourceMapValues).toHaveLength(0);
            expect(result.errors).toHaveLength(0);
            expect(createRuleTemplate).not.toHaveBeenCalled();
            expect(combineRulePair).not.toHaveBeenCalled();
        });

        it('should not modify original rules (deep copy behavior)', () => {
            const originalRule1: DeclarativeRule = {
                id: 1,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const originalRule2: DeclarativeRule = {
                id: 2,
                priority: 1,
                action: { type: RuleActionType.Block },
                condition: { urlFilter: 'example.com' },
            };

            const sourceMapValues = [
                { declarativeRuleId: 1, sourceRuleIndex: 0, filterId: 1 },
                { declarativeRuleId: 2, sourceRuleIndex: 1, filterId: 1 },
            ];

            const converted: ConvertedRules = {
                declarativeRules: [originalRule1, originalRule2],
                sourceMapValues,
                errors: [],
            };

            // Store original values for comparison
            const originalRule1Copy = { ...originalRule1 };
            const originalRule2Copy = { ...originalRule2 };

            const createRuleTemplate = vi.fn((rule: DeclarativeRule) => rule.condition?.urlFilter || '');

            // Mock combine function that modifies the returned rule
            const combineRulePair = vi.fn((sourceRule: DeclarativeRule) => ({
                ...sourceRule,
                id: 999,
                priority: 999,
            }));

            // @ts-expect-error Accessing protected static method for testing purposes
            RegularRuleConverter.groupConvertedRules(converted, createRuleTemplate, combineRulePair);

            // Original rules should remain unchanged
            expect(originalRule1).toEqual(originalRule1Copy);
            expect(originalRule2).toEqual(originalRule2Copy);
        });
    });
});
