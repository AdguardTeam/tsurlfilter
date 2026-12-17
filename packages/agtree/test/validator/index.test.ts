import { sprintf } from 'sprintf-js';
import { describe, expect, test } from 'vitest';

import {
    type AnyPlatform,
    GenericPlatform,
    getHumanReadablePlatformName,
    modifiersCompatibilityTable,
    redirectsCompatibilityTable,
    SpecificPlatform,
} from '../../src/compatibility-tables';
import { type RedirectDataSchema } from '../../src/compatibility-tables/schemas';
import { type Modifier } from '../../src/nodes';
import { LIST_PARSE_ERROR_PREFIX } from '../../src/parser/misc/list-items-parser';
import { ModifierParser } from '../../src/parser/misc/modifier-parser';
import { StringUtils } from '../../src/utils/string';
import { modifierValidator } from '../../src/validator';
import { VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';

/**
 * Returns modifier AST node for given rawModifier.
 *
 * @param rawModifier String or modifier AST node.
 *
 * @returns Parsed Modifier or null if given modifier is invalid.
 *
 * @throws If given `rawModifier` cannot be parsed into Modifier.
 */
const getModifier = (rawModifier: string | Modifier): Modifier => {
    let modifier: Modifier;
    if (StringUtils.isString(rawModifier)) {
        // no try..catch used here in purpose
        modifier = ModifierParser.parse(rawModifier);
    } else {
        modifier = rawModifier;
    }
    return modifier;
};

describe('ModifierValidator', () => {
    describe('exists', () => {
        describe('modifier as string type', () => {
            const existentModifiers = [
                'app',
                'badfilter',
                'cname',
                'content',
                'cookie',
                'csp',
                'denyallow',
                'document',
                'domain',
                'elemhide',
                'first-party',
                'extension',
                'font',
                'genericblock',
                'generichide',
                'header',
                'hls',
                'image',
                'important',
                'inline-font',
                'inline-script',
                'jsinject',
                'jsonprune',
                'match-case',
                'media',
                'method',
                'network',
                'object',
                'other',
                'permissions',
                'ping',
                'popup',
                'redirect-rule',
                'redirect',
                'referrerpolicy',
                'rewrite',
                'removeheader',
                'removeparam',
                'replace',
                'script',
                'specifichide',
                'stealth',
                'stylesheet',
                'subdocument',
                'third-party',
                'to',
                'urlblock',
                'websocket',
                'xmlhttprequest',
                // not supported by Adg and Ubo but supported by Abp
                'webrtc',
                // noop
                '_',
                // aliases are supported
                '3p',
                'ghide',
                'from',
                'frame',
                // negated modifiers are supported
                '~third-party',
                // not supported by Adg but supported by Ubo
                'popunder',
                'strict1p',
                'strict3p',
                // deprecated modifiers are existent as well (because they are supported)
                // and should be skipped during validation
                'empty',
                'mp4',
                // removed modifiers are not supported but they exist
                // and should be skipped during the validation
                'object-subrequest',
            ];
            test.each(existentModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                expect(modifierValidator.exists(modifier)).toBeTruthy();
            });

            const unsupportedModifiers = [
                'invalid',
                'protobuf',
                // few modifiers are not supported
                'third-party,important',
            ];
            test.each(unsupportedModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                expect(modifierValidator.exists(modifier)).toBeFalsy();
            });
        });

        describe('modifier as Modifier type', () => {
            // 'loc' properties is skipped as not required for this test
            const supportedModifiers = [
                // app=com.test.app
                {
                    type: 'Modifier',
                    name: {
                        type: 'Value',
                        value: 'app',
                    },
                    value: {
                        type: 'Value',
                        value: 'com.test.app',
                    },
                    exception: false,
                },
                // ~third-party
                {
                    type: 'Modifier',
                    name: {
                        type: 'Value',
                        value: 'third-party',
                    },
                    exception: true,
                },
            ];
            test.each(supportedModifiers)('%s', (modifierName) => {
                expect(modifierValidator.exists(modifierName as Modifier)).toBeTruthy();
            });

            const unsupportedModifiers = [
                {
                    type: 'Modifier',
                    name: {
                        type: 'Value',
                        value: 'protobuf',
                    },
                    exception: false,
                },
            ];
            test.each(unsupportedModifiers)('$modifier.value', (modifierName) => {
                expect(modifierValidator.exists(modifierName as Modifier)).toBeFalsy();
            });
        });
    });

    describe('validate for AdGuard', () => {
        describe('fully supported', () => {
            const supportedModifiers = [
                'all',
                'app=com.test.app',
                '~third-party',
                'badfilter',
                // valid noop modifiers may be used like this:
                '____',
            ];
            test.each(supportedModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('deprecated but still supported', () => {
            const supportedModifiers = [
                'empty',
                'mp4',
            ];
            test.each(supportedModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                expect(validationResult.valid).toBeTruthy();
                expect(validationResult.error).toBeUndefined();
                expect(validationResult.warn?.includes('support shall be removed in the future')).toBeTruthy();
            });
        });

        describe('invalid', () => {
            const unsupportedModifiersCases = [
                {
                    actual: 'not-existent',
                    expected: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
                },
                {
                    actual: 'protobuf',
                    expected: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
                },
                {
                    actual: 'popunder',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.AdgOsWindows)),
                },
                {
                    actual: 'object-subrequest',
                    expected: VALIDATION_ERROR_PREFIX.REMOVED,
                },
                {
                    actual: 'webrtc',
                    expected: VALIDATION_ERROR_PREFIX.REMOVED,
                },
                {
                    actual: '~popup',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: '~domain=example.com',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: '~app',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: 'domain',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                },
                {
                    actual: 'denyallow',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                },
                {
                    actual: 'network=8.8.8.8',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
                },
                {
                    actual: 'third-party=true',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
                },
                {
                    actual: '__noop__',
                    expected: VALIDATION_ERROR_PREFIX.INVALID_NOOP,
                },
            ];
            test.each(unsupportedModifiersCases)('$actual', ({ actual, expected }) => {
                const modifier = getModifier(actual);
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(expected)).toBeTruthy();
            });
        });

        describe('only for blocking rules', () => {
            // allowed only for exception rules
            const invalidForBlockingRuleModifiers = [
                'content',
                'extension',
                'elemhide',
                'genericblock',
                'generichide',
                'jsinject',
                'specifichide',
                'stealth',
                'urlblock',
            ];
            test.each(invalidForBlockingRuleModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'false' for blocking rules
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier, false);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY)).toBeTruthy();
            });

            const validForBlockingModifiers = [
                'important',
                'script',
                'image',
                // no problem with 'all' modifier for blocking rules
                'all',
            ];
            test.each(validForBlockingModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'false' for blocking rules
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier, false);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('only for exception rules', () => {
            const invalidForExceptionRuleModifiers = [
                {
                    actual: 'all',
                    expected: VALIDATION_ERROR_PREFIX.BLOCK_ONLY,
                },
            ];
            test.each(invalidForExceptionRuleModifiers)('$actual', ({ actual, expected }) => {
                const modifier = getModifier(actual);
                // third argument is 'true' for exception rules
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier, true);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(expected)).toBeTruthy();
            });

            const validForExceptionRuleModifiers = [
                'important',
                'jsinject',
                'stealth',
            ];
            test.each(validForExceptionRuleModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'true' for exception rules
                const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier, true);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('value validation', () => {
            describe('optional value', () => {
                const validModifiers = [
                    'cookie',
                    'hls',
                    'jsonprune',
                    'removeparam',
                ];
                test.each(validModifiers)('%s', (rawModifier) => {
                    const modifier = getModifier(rawModifier);
                    const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                    expect(validationResult.valid).toBeTruthy();
                });
            });

            describe('optional value only for exception rules', () => {
                const exceptionOnlyOptionalValueModifiers = [
                    'csp',
                    'permissions',
                    'redirect',
                    'redirect-rule',
                    'removeheader',
                    'replace',
                    'urltransform',
                ];

                test.each(
                    exceptionOnlyOptionalValueModifiers,
                )('%s without value is invalid in blocking rules', (rawModifier) => {
                    const modifier = getModifier(rawModifier);
                    // third argument is 'false' for blocking rules
                    const validationResult = modifierValidator.validate(
                        SpecificPlatform.AdgOsWindows,
                        modifier,
                        false,
                    );
                    expect(validationResult.valid).toBeFalsy();
                    expect(
                        validationResult.error?.startsWith(VALIDATION_ERROR_PREFIX.VALUE_REQUIRED),
                    ).toBeTruthy();
                });

                test.each(
                    exceptionOnlyOptionalValueModifiers,
                )('%s without value is valid in exception rules', (rawModifier) => {
                    const modifier = getModifier(rawModifier);
                    // third argument is 'true' for exception rules
                    const validationResult = modifierValidator.validate(
                        SpecificPlatform.AdgOsWindows,
                        modifier,
                        true,
                    );
                    expect(validationResult.valid).toBeTruthy();
                });

                test('urltransform with value is valid in blocking rules', () => {
                    const modifier = getModifier('urltransform=/a/b/');
                    const validationResult = modifierValidator.validate(
                        SpecificPlatform.AdgOsWindows,
                        modifier,
                        false,
                    );
                    expect(validationResult.valid).toBeTruthy();
                });
            });

            describe('required value - validate by regular expression', () => {
                describe('regexp valid', () => {
                    test.each([
                        'cookie=ABC',
                        'cookie=/zmFQeXtI|JPIqApiY/',
                        'csp=style-src *',
                        "csp=worker-src 'none'",
                        "csp=script-src 'self' * 'unsafe-inline'",
                        "csp=script-src 'self' 'unsafe-inline' http: https: blob:",
                        "csp=script-src 'self' * 'sha256-0McqMM66/wAVZmxF6zXpjNsb1UMbTl4LXBXdhqPKxws='",
                        "csp=script-src-attr 'none'",
                        'header=set-cookie',
                        'header=set-cookie:foo',
                        'header=set-cookie:/foo\\, bar\\$/',
                        'hls=\\/video^?*&source=video_ads',
                        'hls=/\\/video\\/?\\?.*\\&source=video_ads/i',
                        'hls=/#UPLYNK-SEGMENT:.*\\,ad/t',
                        'jsonprune=\\$..[one\\, "two three"]',
                        'jsonprune=\\$.a[?(has ad_origin)]',
                        "jsonprune=\\$.*.*[?(key-eq 'Some key' 'Some value')]",
                        'jsonprune=\\$.elements[?(has "\\$.a.b.c")]',
                        'jsonprune=\\$.elements[?(key-eq "\\$.a.b.c" "abc")]',
                        'redirect=noopjs',
                        'redirect=noopmp4-1s',
                        'redirect=googletagmanager-gtm',
                        'redirect-rule=noopjs',
                        'redirect-rule=noopmp4-1s',
                        'redirect-rule=googletagmanager-gtm',
                        'removeheader=link',
                        'removeheader=request:user-agent',
                        'removeparam=cb',
                        'removeparam=~red',
                        'removeparam=/^__s=[A-Za-z0-9]{6\\,}/',
                        'replace=/("ad":{).+"(\\}\\,"(?:log|watermark)")/\\$1\\$2/',
                        'replace=/(<VAST[\\s\\S]*?>)[\\s\\S]*<\\/VAST>/\\$1<\\/VAST>/',
                        'replace=/\\,this\\.createAdDisplayContainer\\(\\)\\,this\\.setUpIMA\\(\\)//',
                        'replace=/fourthColumnWrapper//',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeTruthy();
                    });
                });
            });

            describe('required value - validate by pipe_separated_domains', () => {
                describe('pipe_separated_domains valid', () => {
                    test.each([
                        'domain=example.com',
                        'domain=~example.com',
                        'domain=example.com|example.org',
                        'domain=example.com|example.org|test-example.*',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('pipe_separated_domains invalid', () => {
                    test.each([
                        {
                            actual: 'domain=|example.com|example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                        },
                        {
                            actual: 'domain=example.com||example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'domain=example.com| |example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'domain=example.com|example.org|',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                        },
                        {
                            actual: 'domain=~~example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                        },
                        {
                            actual: 'domain=example.org|~|example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                        },
                        {
                            actual: 'domain=~ example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                        },
                        {
                            actual: 'domain=example.com|example..org',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'example..org'`,
                        },
                        {
                            actual: 'domain=exam[le.org|example.com|example,org|example or',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'exam[le.org', 'example,org', 'example or'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error?.startsWith(expected)).toBeTruthy();
                    });
                });
            });

            describe('required value - validate by pipe_separated_denyallow_domains', () => {
                describe('pipe_separated_denyallow_domains valid', () => {
                    test.each([
                        'denyallow=example.com',
                        'denyallow=example.com|example.org',
                        'denyallow=example.com|example.org|test-example.com',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('pipe_separated_denyallow_domains invalid', () => {
                    test.each([
                        {
                            actual: 'denyallow=|example.com|example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                        },
                        {
                            actual: 'denyallow=example.com||example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'denyallow=example.com| |example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'denyallow=example.com|example.org|',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                        },
                        {
                            actual: 'denyallow=~~example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                        },
                        {
                            actual: 'denyallow=example.org|~|example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                        },
                        {
                            actual: 'denyallow=~ example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                        },
                        {
                            actual: 'denyallow=example.com|example..org',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'example..org'`,
                        },
                        {
                            actual: 'denyallow=exam[le.org|example.com|example,org|example or',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'exam[le.org', 'example,org', 'example or'`,
                        },
                        // due to $denyallow restrictions: no wildcard tld, no negation
                        {
                            actual: 'denyallow=example.*',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'example.*'`,
                        },
                        {
                            actual: 'denyallow=example.org|test-example.*',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'test-example.*'`,
                        },
                        {
                            actual: 'denyallow=~example.com',
                            expected: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'denyallow': 'example.com'`,
                        },
                        {
                            actual: 'denyallow=example.com|~example.org',
                            expected: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'denyallow': 'example.org'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error?.startsWith(expected)).toBeTruthy();
                    });
                });
            });

            describe('required value - validate by pipe_separated_apps', () => {
                describe('pipe_separated_apps valid', () => {
                    test.each([
                        'app=Example.exe',
                        'app=Example2.exe',
                        'app=com.test_example.app',
                        'app=~com.test_example.app',
                        'app=Example.exe|com.example.app',
                        'app=Example.exe|~com.example.app|com.example.osx',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('pipe_separated_apps invalid', () => {
                    test.each([
                        {
                            actual: 'app=|Example.exe|com.example.app',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                        },
                        {
                            actual: 'app=Example.exe||com.example.app',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'app=Example.exe| |com.example.app',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'app=Example.exe|com.example.app|',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                        },
                        {
                            actual: 'app=~~Example.exe',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                        },
                        {
                            actual: 'app=Example.exe|~|com.example.app',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                        },
                        {
                            actual: 'app=~ Example.exe',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                        },
                        {
                            actual: 'app=Example.exe|com.example..app',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'com.example..app'`,
                        },
                        {
                            actual: 'app=Exam[le.exe|com.example.app|Example,exe|Example exe',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'Exam[le.exe', 'Example,exe', 'Example exe'`,
                        },
                        // due to $app restrictions: no wildcard tld
                        {
                            actual: 'app=Example.*',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'Example.*'`,
                        },
                        {
                            actual: 'app=Example.exe|com.example.*',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'com.example.*'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error?.startsWith(expected)).toBeTruthy();
                    });
                });
            });

            describe('required value - validate by pipe_separated_methods', () => {
                describe('pipe_separated_methods valid', () => {
                    test.each([
                        'method=get',
                        'method=~head',
                        'method=post|put',
                        'method=get|post|put',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('pipe_separated_methods invalid', () => {
                    test.each([
                        {
                            actual: 'method=|get|post',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                        },
                        {
                            actual: 'method=get||post',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'method=get| |post',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'method=get|post|',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                        },
                        {
                            actual: 'method=~~get',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                        },
                        {
                            actual: 'method=get|~|put',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                        },
                        {
                            actual: 'method=~ get',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                        },
                        {
                            actual: 'method=get|connect|disconnect',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'method': 'disconnect'`,
                        },
                        {
                            // despite the method is matched case-insensitively, the value should be lowercased
                            actual: 'method=GET',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'method': 'GET'`,
                        },
                        // due to $method restrictions: no mixed negated and not negated values
                        {
                            actual: 'method=get|~post',
                            expected: `${VALIDATION_ERROR_PREFIX.MIXED_NEGATIONS}: 'method': 'post'`,
                        },
                        {
                            actual: 'method=~get|post|put',
                            expected: `${VALIDATION_ERROR_PREFIX.MIXED_NEGATIONS}: 'method': 'post', 'put'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error?.startsWith(expected)).toBeTruthy();
                    });
                });
            });

            describe('required value - validate by pipe_separated_stealth_options', () => {
                describe('pipe_separated_stealth_options valid', () => {
                    test.each([
                        'stealth',
                        'stealth=searchqueries',
                        'stealth=fingerprinting',
                        'stealth=referrer|fingerprinting',
                        'stealth=donottrack|3p-cookie|1p-cookie|3p-cache|3p-auth',
                        'stealth=webrtc|push|location|flash|java|referrer',
                        'stealth=useragent|ip|xclientdata|dpi',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(
                            SpecificPlatform.AdgOsWindows,
                            modifier,
                            true,
                        );
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('pipe_separated_stealth_options invalid', () => {
                    test.each([
                        {
                            actual: 'stealth=|donottrack|ip',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                        },
                        {
                            actual: 'stealth=ip||useragent',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'stealth=ip| |useragent',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'stealth=useragent|dpi|',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                        },
                        {
                            actual: 'stealth=~~searchqueries',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                        },
                        {
                            actual: 'stealth=useragent|~|dpi',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                        },
                        {
                            actual: 'stealth=~ dpi',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                        },
                        {
                            actual: 'stealth=3p-auth|mp3',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'stealth': 'mp3'`,
                        },
                        // due to $stealth restrictions: values should be lowercased, no negate values
                        {
                            actual: 'stealth=PUSH',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'stealth': 'PUSH'`,
                        },
                        {
                            actual: 'stealth=~ip',
                            expected: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'stealth': 'ip'`,
                        },
                        {
                            actual: 'stealth=~searchqueries|dpi',
                            expected: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'stealth': 'searchqueries'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(
                            SpecificPlatform.AdgOsWindows,
                            modifier,
                            true,
                        );
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error).toEqual(expected);
                    });
                });
            });

            describe('required value - validate by csp_value', () => {
                describe('csp_value valid', () => {
                    test.each([
                        'csp',
                        'csp=child-src *',
                        'csp=sandbox allow-same-origin;',
                        "csp=script-src 'self' '*' 'unsafe-inline' *.example.com *.example.org",
                        "csp=script-src 'self' 'unsafe-inline' https://example.com *.example.com",
                        "csp=default-src 'self' *.example.com fonts.example.org https://the-example.com https://the.example.com 'unsafe-inline' 'unsafe-eval' data: blob:",
                        "csp=script-src 'self' * 'sha256-0McqMM16/wAVZmxF6zXpjNsb1UM6Tl4LXBxdhqPKxws='",
                        // few directives
                        "csp=child-src 'none'; frame-src 'self' *; worker-src 'none'",
                        'csp=fenced-frame-src https://example.com/',
                        'csp=referrer "none"',
                        "csp=require-trusted-types-for 'script'",
                        "csp=script-src-attr 'none'",
                        'csp=script-src-elem https://example.com/',
                        "csp=style-src-attr 'none'",
                        'csp=style-src-elem https://example.com/',
                        "csp=trusted-types foo bar 'allow-duplicates'",
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(
                            SpecificPlatform.AdgOsWindows,
                            modifier,
                            true,
                        );
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('csp_value invalid', () => {
                    test.each([
                        {
                            actual: 'csp= ;',
                            // no space in error message
                            // because modifier value is trimmed during parsing into Modifier AST node
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'csp': ";"`,
                        },
                        {
                            actual: 'csp=none',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: 'csp': "none"`,
                        },
                        {
                            actual: 'csp=default',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: 'csp': "default"`,
                        },
                        {
                            actual: "csp='child-src' 'none'",
                            expected: `${VALIDATION_ERROR_PREFIX.NO_CSP_DIRECTIVE_QUOTE}: 'csp': 'child-src'`,
                        },
                        {
                            actual: "csp=child-src 'none'; frame src 'self' *; workers 'none'",
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: 'csp': "frame", "workers"`,
                        },
                        {
                            actual: "csp=child-src 'none'; ; worker-src 'none'",
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'csp': "child-src 'none'; ; worker-src 'none'"`,
                        },
                        {
                            actual: 'csp=script-src',
                            expected: `${VALIDATION_ERROR_PREFIX.NO_CSP_VALUE}: 'csp': 'script-src'`,
                        },
                        {
                            actual: "csp=child-src 'none'; frame-src; worker-src 'none'",
                            expected: `${VALIDATION_ERROR_PREFIX.NO_CSP_VALUE}: 'csp': 'frame-src'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error).toEqual(expected);
                    });
                });
            });

            describe('required value - validate by permissions_value', () => {
                describe('permissions_value valid', () => {
                    test.each([
                        'permissions',
                        'permissions=fullscreen=*',
                        'permissions=autoplay=()',
                        'permissions=geolocation=(self)',
                        'permissions=geolocation=(self "https://example.com")',
                        'permissions=geolocation=("https://example.com" "https://*.example.com")',
                        'permissions=geolocation=("https://example.com"  "https://*.example.com")',
                        // multiple permissions
                        'permissions=storage-access=()\\, camera=()',
                        'permissions=join-ad-interest-group=()\\, run-ad-auction=()\\, browsing-topics=()',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(
                            SpecificPlatform.AdgOsWindows,
                            modifier,
                            true,
                        );
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('permissions_value invalid', () => {
                    test.each([
                        {
                            actual: 'permissions=wi-fi=()',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_DIRECTIVE}: 'permissions': 'wi-fi'`,
                        },
                        {
                            actual: 'permissions=autoplay=self',
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                        },
                        {
                            actual: 'permissions=autoplay=none',
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                        },
                        // quotes are checked first
                        {
                            actual: "permissions=autoplay=('*')",
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '*'`,
                        },
                        // so after quotes are corrected, the origin is being validated
                        {
                            actual: 'permissions=autoplay=("*")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': '*'`,
                        },
                        {
                            actual: 'permissions=autoplay=(',
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                        },
                        {
                            actual: 'permissions=autoplay=)',
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                        },
                        {
                            actual: 'permissions=autoplay=())',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': ')'`,
                        },
                        {
                            actual: 'permissions=autoplay=(() "https://example.com")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '()'`,
                        },
                        {
                            actual: 'permissions=autoplay=(* "https://example.com")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '*'`,
                        },
                        {
                            actual: 'permissions=autoplay=(* self)',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '*'`,
                        },
                        {
                            actual: 'permissions=autoplay=(hello "https://example.com")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': 'hello'`,
                        },
                        {
                            actual: 'permissions=autoplay=("hello" "https://example.com")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': 'hello'`,
                        },
                        {
                            actual: 'permissions=autoplay=("hello" "world")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': 'hello', 'world'`,
                        },
                        {
                            actual: 'permissions=geolocation=(https://example.com https://*.example.com)',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'geolocation': 'https://example.com'`,
                        },
                        {
                            actual: "permissions=geolocation=('https://example.com' 'https://*.example.com')",
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'geolocation': 'https://example.com'`,
                        },
                        {
                            actual: "permissions=autoplay=()\\, geolocation=('self')",
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'geolocation': 'self'`,
                        },
                        {
                            actual: 'permissions=autoplay=(() self))',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '()'`,
                        },
                        {
                            actual: 'permissions=autoplay=("()" self)',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': '()'`,
                        },
                        {
                            actual: 'permissions=geolocation=("https://example.com", "https://*.example.com")',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.NO_UNESCAPED_PERMISSION_COMMA}: 'permissions': 'geolocation=("https://example.com", "https://*.example.com")'`,
                        },
                        {
                            actual: 'permissions=storage-access=()\\, \\, camera=()',
                            expected: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                        },
                        // TODO: implement later
                        // {
                        //     actual: 'permissions',
                        //     expected: VALIDATION_ERROR_PREFIX.NO_VALUE_ONLY_FOR_EXCEPTION,
                        // },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error).toEqual(expected);
                    });
                });
            });

            describe('required value - validate by referrerpolicy_value', () => {
                describe('referrerpolicy_value valid', () => {
                    test.each([
                        'referrerpolicy=no-referrer',
                        'referrerpolicy=no-referrer-when-downgrade',
                        'referrerpolicy=origin',
                        'referrerpolicy=origin-when-cross-origin',
                        'referrerpolicy=same-origin',
                        'referrerpolicy=strict-origin',
                        'referrerpolicy=strict-origin-when-cross-origin',
                        'referrerpolicy=unsafe-url',
                        // value may be empty in unblocking rules
                        'referrerpolicy',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(
                            SpecificPlatform.AdgOsWindows,
                            modifier,
                            true,
                        );
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('referrerpolicy_value invalid', () => {
                    test.each([
                        {
                            actual: 'referrerpolicy=autoplay=self',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: 'referrerpolicy': 'autoplay=self'`,
                        },
                        {
                            actual: 'referrerpolicy=no-origin',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: 'referrerpolicy': 'no-origin'`,
                        },
                        {
                            // non-latin "o" in "origin"
                            actual: 'referrerpolicy=оrigin',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: 'referrerpolicy': 'оrigin'`,
                        },
                        {
                            actual: '~referrerpolicy=same-origin',
                            expected: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER}: 'referrerpolicy'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.AdgOsWindows, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error).toEqual(expected);
                    });
                });
            });
        });
    });

    describe('validate for UblockOrigin', () => {
        describe('valid', () => {
            const supportedModifiers = [
                'all',
                '~third-party',
                'badfilter',
                'popunder',
                '____',
            ];
            test.each(supportedModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('invalid', () => {
            const unsupportedModifiersCases = [
                {
                    actual: 'not-existent',
                    expected: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
                },
                {
                    actual: 'protobuf',
                    expected: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
                },
                {
                    actual: 'webrtc',
                    expected: VALIDATION_ERROR_PREFIX.REMOVED,
                },
                {
                    actual: 'genericblock',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.UboExtFirefox)),
                },
                {
                    actual: 'object-subrequest',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.UboExtFirefox)),
                },
                {
                    actual: 'app=com.test.app',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.UboExtFirefox)),
                },
                {
                    actual: 'jsinject',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.UboExtFirefox)),
                },
                {
                    actual: '~popup',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: '~domain=example.com',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: 'domain',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                },
                {
                    actual: 'denyallow',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                },
                {
                    actual: 'third-party=true',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
                },
                {
                    actual: '__-__',
                    expected: VALIDATION_ERROR_PREFIX.INVALID_NOOP,
                },
            ];
            test.each(unsupportedModifiersCases)('$actual', ({ actual, expected }) => {
                const modifier = getModifier(actual);
                const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(expected)).toBeTruthy();
            });
        });

        describe('only for blocking rules', () => {
            const invalidForBlockingRuleModifiers = [
                'cname',
                'ehide',
                'generichide',
                'specifichide',
            ];
            test.each(invalidForBlockingRuleModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'false' for blocking rules
                const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier, false);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY)).toBeTruthy();
            });

            const validForBlockingRuleModifiers = [
                // no problem with 'popunder' modifier for blocking rules
                'popunder',
            ];
            test.each(validForBlockingRuleModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'false' for blocking rules
                const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier, false);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('only for exception rules', () => {
            const invalidForExceptionRuleModifiers = [
                {
                    actual: 'popunder',
                    expected: VALIDATION_ERROR_PREFIX.BLOCK_ONLY,
                },
            ];
            test.each(invalidForExceptionRuleModifiers)('$actual', ({ actual, expected }) => {
                const modifier = getModifier(actual);
                // third argument is 'true' for exception rules
                const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier, true);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(expected)).toBeTruthy();
            });

            const validForExceptionRuleModifiers = [
                'important',
                'elemhide',
            ];
            test.each(validForExceptionRuleModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'true' for exception rules
                const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier, true);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('value validation', () => {
            describe('required value - validate by pipe_separated_domains', () => {
                describe('pipe_separated_domains valid', () => {
                    test.each([
                        'to=example.com',
                        'to=~example.com',
                        'to=example.com|example.org',
                        'to=example.com|example.org|test-example.*',
                    ])('%s', (rawModifier) => {
                        const modifier = getModifier(rawModifier);
                        const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier);
                        expect(validationResult.valid).toBeTruthy();
                    });
                });

                describe('pipe_separated_domains invalid', () => {
                    test.each([
                        {
                            actual: 'domain=|example.com|example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                        },
                        {
                            actual: 'domain=example.com||example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'domain=example.com| |example.org',
                            expected: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        },
                        {
                            actual: 'domain=example.com|example.org|',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                        },
                        {
                            actual: 'domain=~~example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                        },
                        {
                            actual: 'domain=example.org|~|example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                        },
                        {
                            actual: 'domain=~ example.com',
                            expected: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                        },
                        {
                            actual: 'domain=example.com|example..org',
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'example..org'`,
                        },
                        {
                            actual: 'domain=exam[le.org|example.com|example,org|example or',
                            // eslint-disable-next-line max-len
                            expected: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'exam[le.org', 'example,org', 'example or'`,
                        },
                    ])('$actual', ({ actual, expected }) => {
                        const modifier = getModifier(actual);
                        const validationResult = modifierValidator.validate(SpecificPlatform.UboExtFirefox, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error?.startsWith(expected)).toBeTruthy();
                    });
                });
            });
        });
    });

    describe('validate for AdblockPlus', () => {
        describe('valid', () => {
            const supportedModifiers = [
                'domain=example.com',
                'third-party',
                // 'webrtc' is fully supported by ABP, not deprecated
                'webrtc',
                'rewrite=abp-resource:blank-js',
            ];
            test.each(supportedModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                const validationResult = modifierValidator.validate(SpecificPlatform.AbpExtChrome, modifier);
                expect(validationResult.valid).toBeTruthy();
            });
        });

        describe('invalid', () => {
            const unsupportedModifiersCases = [
                {
                    actual: 'not-existent',
                    expected: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
                },
                {
                    actual: 'protobuf',
                    expected: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
                },
                {
                    actual: 'object-subrequest',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.AbpExtChrome)),
                },
                {
                    actual: 'app=com.test.app',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.AbpExtChrome)),
                },
                {
                    actual: 'jsinject',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.AbpExtChrome)),
                },
                {
                    actual: 'denyallow',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.AbpExtChrome)),
                },
                {
                    actual: '~popup',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: '~domain=example.com',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                {
                    actual: 'domain',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                },
                {
                    actual: 'third-party=true',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
                },
                {
                    actual: '___',
                    // eslint-disable-next-line max-len
                    expected: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, getHumanReadablePlatformName(SpecificPlatform.AbpExtChrome)),
                },
                {
                    actual: 'rewrite',
                    expected: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                },
                {
                    actual: '~rewrite=abp-resource:blank-js',
                    expected: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
                },
                // TODO: Validate value format
                // {
                //     actual: 'rewrite=abp-resource:protobuf',
                //     expected: INVALID_ERROR_PREFIX.VALUE_FORBIDDEN,
                // },
            ];
            test.each(unsupportedModifiersCases)('$actual', ({ actual, expected }) => {
                const modifier = getModifier(actual);
                const validationResult = modifierValidator.validate(SpecificPlatform.AbpExtChrome, modifier);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(expected)).toBeTruthy();
            });
        });

        describe('only for blocking rules', () => {
            const invalidForBlockingRuleModifiers = [
                'elemhide',
                'genericblock',
                'generichide',
            ];
            test.each(invalidForBlockingRuleModifiers)('%s', (rawModifier) => {
                const EXPECTED_ERROR = 'Only exception rules may contain the modifier';
                const modifier = getModifier(rawModifier);
                // third argument is 'false' for blocking rules
                const validationResult = modifierValidator.validate(SpecificPlatform.AbpExtChrome, modifier, false);
                expect(validationResult.valid).toBeFalsy();
                expect(validationResult.error?.startsWith(EXPECTED_ERROR)).toBeTruthy();
            });

            const validForBlockingRuleModifiers = [
                // no problem with 'media' modifier for blocking rules
                'media',
            ];
            test.each(validForBlockingRuleModifiers)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // third argument is 'false' for blocking rules
                const validationResult = modifierValidator.validate(SpecificPlatform.AbpExtChrome, modifier, false);
                expect(validationResult.valid).toBeTruthy();
            });
        });
    });

    /* eslint-disable no-bitwise */
    describe('skip validation for multiple products', () => {
        describe('valid - validation skipped', () => {
            const modifiersToTest = [
                // AdGuard-specific modifiers should pass with multiple products
                'app=com.test.app',
                'jsinject',
                'stealth',
                // uBlock-specific modifiers should pass with multiple products
                'popunder',
                // Removed modifiers should pass with multiple products
                'webrtc',
                'object-subrequest',
            ];
            test.each(modifiersToTest)('%s', (rawModifier) => {
                const modifier = getModifier(rawModifier);
                // Test AdgAny | UboAny combination
                const validationResult1 = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.UboAny) as GenericPlatform,
                    modifier,
                );
                expect(validationResult1.valid).toBeTruthy();
                expect(validationResult1.error).toBeUndefined();
                expect(validationResult1.warn).toBeUndefined();

                // Test AdgAny | AbpAny combination
                const validationResult2 = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.AbpAny) as GenericPlatform,
                    modifier,
                );
                expect(validationResult2.valid).toBeTruthy();
                expect(validationResult2.error).toBeUndefined();
                expect(validationResult2.warn).toBeUndefined();

                // Test UboAny | AbpAny combination
                const validationResult3 = modifierValidator.validate(
                    (GenericPlatform.UboAny | GenericPlatform.AbpAny) as GenericPlatform,
                    modifier,
                );
                expect(validationResult3.valid).toBeTruthy();
                expect(validationResult3.error).toBeUndefined();
                expect(validationResult3.warn).toBeUndefined();

                // Test all three products combined
                const validationResult4 = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.UboAny | GenericPlatform.AbpAny) as GenericPlatform,
                    modifier,
                );
                expect(validationResult4.valid).toBeTruthy();
                expect(validationResult4.error).toBeUndefined();
                expect(validationResult4.warn).toBeUndefined();
            });
        });

        describe('single product - validation not skipped', () => {
            // These modifiers would normally fail for specific products
            const adguardSpecificModifiers = [
                {
                    modifier: 'app=com.test.app',
                    invalidFor: [SpecificPlatform.UboExtFirefox, SpecificPlatform.AbpExtChrome],
                },
                {
                    modifier: 'jsinject',
                    invalidFor: [SpecificPlatform.UboExtFirefox, SpecificPlatform.AbpExtChrome],
                },
            ];

            test.each(adguardSpecificModifiers)(
                '$modifier should fail for non-AdGuard products',
                ({ modifier: rawModifier, invalidFor }) => {
                    const modifier = getModifier(rawModifier);
                    invalidFor.forEach((platform) => {
                        const validationResult = modifierValidator.validate(platform, modifier);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error).toBeDefined();
                    });
                },
            );

            const uboSpecificModifiers = [
                {
                    modifier: 'popunder',
                    invalidFor: [SpecificPlatform.AdgOsWindows],
                },
            ];

            test.each(uboSpecificModifiers)(
                '$modifier should fail for non-uBlock products',
                ({ modifier: rawModifier, invalidFor }) => {
                    const modifier = getModifier(rawModifier);
                    invalidFor.forEach((platform) => {
                        const validationResult = modifierValidator.validate(platform, modifier, false);
                        expect(validationResult.valid).toBeFalsy();
                        expect(validationResult.error).toBeDefined();
                    });
                },
            );
        });

        describe('edge cases', () => {
            test('deprecated modifiers should pass with multiple products', () => {
                const modifier = getModifier('empty');
                const validationResult = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.UboAny) as GenericPlatform,
                    modifier,
                );
                expect(validationResult.valid).toBeTruthy();
                // When validation is skipped, no warnings should be present
                expect(validationResult.warn).toBeUndefined();
            });

            test('value validation should be skipped with multiple products', () => {
                // Invalid domain value that would normally fail
                const modifier = getModifier('domain=~~example.com');
                const validationResult = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.UboAny) as GenericPlatform,
                    modifier,
                );
                expect(validationResult.valid).toBeTruthy();
                expect(validationResult.error).toBeUndefined();
            });

            test('exception-only modifiers should pass in blocking rules with multiple products', () => {
                const modifier = getModifier('elemhide');
                // Third argument is 'false' for blocking rules
                // This would normally fail because elemhide is exception-only for AdGuard
                const validationResult = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.UboAny) as GenericPlatform,
                    modifier,
                    false,
                );
                expect(validationResult.valid).toBeTruthy();
                expect(validationResult.error).toBeUndefined();
            });

            test('block-only modifiers should pass in exception rules with multiple products', () => {
                const modifier = getModifier('all');
                // Third argument is 'true' for exception rules
                // This would normally fail because 'all' is block-only for AdGuard
                const validationResult = modifierValidator.validate(
                    (GenericPlatform.AdgAny | GenericPlatform.UboAny) as GenericPlatform,
                    modifier,
                    true,
                );
                expect(validationResult.valid).toBeTruthy();
                expect(validationResult.error).toBeUndefined();
            });
        });
    });
    /* eslint-enable no-bitwise */

    describe('modifier names supported by the platform', () => {
        /**
         * Validation case.
         */
        type MembershipCase = {
            /**
             * Platform to validate the modifier for.
             */
            platform: AnyPlatform;

            /**
             * Raw modifier.
             */
            actual: string;

            /**
             * Whether the modifier is used in an exception rule.
             */
            isException?: boolean;
        };

        /**
         * Returns the expected error for a modifier which is not supported by the platform.
         *
         * @param platformName Platform name in the error message.
         *
         * @returns Expected error message.
         */
        const getNotSupportedError = (platformName: string): string => {
            return sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, platformName);
        };

        /**
         * Adds the rule kind to a case, so that test titles of blocking and exception rules differ.
         *
         * @param item Case with an optional `isException` flag.
         *
         * @returns Case with the `kind` of the rule: 'blocking' or 'exception'.
         */
        const withRuleKind = <T extends { isException?: boolean }>(item: T): T & { kind: string } => ({
            ...item,
            kind: item.isException ? 'exception' : 'blocking',
        });

        // eslint-disable-next-line no-bitwise
        const ADG_WINDOWS_AND_CHROME = SpecificPlatform.AdgOsWindows | SpecificPlatform.AdgExtChrome;

        // eslint-disable-next-line no-bitwise
        const ADG_CB_ANDROID_AND_IOS = SpecificPlatform.AdgCbAndroid | SpecificPlatform.AdgCbIos;

        const ABP_PLATFORMS: AnyPlatform[] = [
            SpecificPlatform.AbpExtChrome,
            SpecificPlatform.AbpExtFirefox,
            GenericPlatform.AbpExtChromium,
            GenericPlatform.AbpExtAny,
            GenericPlatform.AbpAny,
        ];

        const UBO_PLATFORMS: AnyPlatform[] = [
            SpecificPlatform.UboExtChrome,
            SpecificPlatform.UboExtFirefox,
            GenericPlatform.UboExtChromium,
            GenericPlatform.UboExtAny,
            GenericPlatform.UboAny,
        ];

        const ADG_REDIRECT_PLATFORMS: AnyPlatform[] = [
            SpecificPlatform.AdgOsWindows,
            SpecificPlatform.AdgOsAndroid,
            SpecificPlatform.AdgExtChrome,
            GenericPlatform.AdgOsAny,
            GenericPlatform.AdgExtChromium,
            GenericPlatform.AdgExtAny,
            GenericPlatform.AdgAny,
        ];

        /**
         * Short names which ABP does not support, while they share a row with an ABP modifier.
         * AdGuard and uBO support all of them.
         */
        const SHORT_NAMES_UNSUPPORTED_BY_ABP: MembershipCase[] = [
            { platform: 0, actual: 'doc' },
            { platform: 0, actual: 'css' },
            { platform: 0, actual: 'frame' },
            { platform: 0, actual: 'from=example.org' },
            { platform: 0, actual: '3p' },
            { platform: 0, actual: 'xhr' },
            { platform: 0, actual: 'ghide', isException: true },
        ];

        describe('rejects names absent from the selected platform', () => {
            const cases: MembershipCase[] = [
                // ABP name of the AdGuard $redirect
                ...ADG_REDIRECT_PLATFORMS.flatMap((platform) => [
                    { platform, actual: 'rewrite=noopjs' },
                    { platform, actual: 'rewrite=abp-resource:blank-js' },
                    // the support error comes before the value checks
                    { platform, actual: 'rewrite=unknown-resource-36.js' },
                    { platform, actual: 'rewrite' },
                    { platform, actual: 'rewrite', isException: true },
                ]),
                // AdGuard and uBO name of the ABP $rewrite
                ...ABP_PLATFORMS.flatMap((platform) => [
                    { platform, actual: 'redirect=abp-resource:blank-js' },
                    { platform, actual: 'redirect=noopjs' },
                    { platform, actual: 'redirect' },
                    { platform, actual: 'redirect', isException: true },
                ]),
                // AdGuard and uBO short names
                ...ABP_PLATFORMS.flatMap(
                    (platform) => SHORT_NAMES_UNSUPPORTED_BY_ABP.map((item) => ({ ...item, platform })),
                ),
                // AdGuard for Safari has no $redirect record
                { platform: GenericPlatform.AdgSafariAny, actual: 'rewrite=noopjs' },
                { platform: GenericPlatform.AdgSafariAny, actual: 'redirect=noopjs' },
            ];

            test.each(cases.map(withRuleKind))('$actual on $platform ($kind rule)', ({
                platform,
                actual,
                isException,
            }) => {
                expect(modifierValidator.validate(platform, getModifier(actual), isException)).toEqual({
                    valid: false,
                    error: getNotSupportedError(getHumanReadablePlatformName(platform)),
                });
            });

            test('error names the platforms of an unnamed union of one product', () => {
                const expected = {
                    valid: false,
                    error: getNotSupportedError('adg_os_windows|adg_ext_chrome'),
                };

                expect(modifierValidator.validate(ADG_WINDOWS_AND_CHROME, getModifier('rewrite=noopjs')))
                    .toEqual(expected);
                // the union has no record of the row
                expect(modifierValidator.validate(ADG_WINDOWS_AND_CHROME, getModifier('popunder')))
                    .toEqual(expected);
                expect(modifierValidator.validate(ADG_WINDOWS_AND_CHROME, getModifier('redirect=noopjs')))
                    .toEqual({ valid: true });
            });
        });

        describe('names of the platform are supported', () => {
            const validCases: MembershipCase[] = [
                ...UBO_PLATFORMS.flatMap((platform) => [
                    { platform, actual: 'rewrite=noop.js' },
                    { platform, actual: 'redirect=noop.js' },
                    ...SHORT_NAMES_UNSUPPORTED_BY_ABP.map((item) => ({ ...item, platform })),
                    { platform, actual: 'document' },
                    { platform, actual: 'stylesheet' },
                    { platform, actual: 'subdocument' },
                    { platform, actual: 'domain=example.org' },
                    { platform, actual: 'third-party' },
                    { platform, actual: 'xmlhttprequest' },
                    { platform, actual: 'generichide', isException: true },
                ]),
                ...ABP_PLATFORMS.flatMap((platform) => [
                    { platform, actual: 'rewrite=abp-resource:blank-js' },
                    { platform, actual: 'document', isException: true },
                    { platform, actual: 'stylesheet' },
                    { platform, actual: 'subdocument' },
                    { platform, actual: 'domain=example.org' },
                    { platform, actual: 'third-party' },
                    // parsed as the negated 'third-party'
                    { platform, actual: '~third-party' },
                    { platform, actual: 'xmlhttprequest' },
                    { platform, actual: 'generichide', isException: true },
                ]),
                ...ADG_REDIRECT_PLATFORMS.flatMap((platform) => [
                    { platform, actual: 'redirect=noopjs' },
                    { platform, actual: 'doc' },
                    { platform, actual: 'css' },
                    { platform, actual: 'frame' },
                    { platform, actual: 'from=example.org' },
                    { platform, actual: '3p' },
                    { platform, actual: 'xhr' },
                    { platform, actual: 'ghide', isException: true },
                ]),
                ...SHORT_NAMES_UNSUPPORTED_BY_ABP.map((item) => ({ ...item, platform: GenericPlatform.AdgSafariAny })),
            ];

            test.each(validCases)('$actual on $platform', ({ platform, actual, isException }) => {
                expect(modifierValidator.validate(platform, getModifier(actual), isException)).toEqual({ valid: true });
            });

            test('~third-party is parsed as the negated third-party', () => {
                const modifier = getModifier('~third-party');
                expect(modifier.name.value).toBe('third-party');
                expect(modifier.exception).toBe(true);
            });

            test.each(UBO_PLATFORMS)('uBO $rewrite still validates the value on %i', (platform) => {
                const result = modifierValidator.validate(platform, getModifier('rewrite=unknown-resource-36.js'));
                expect(result.valid).toBe(false);
                expect(result.error?.startsWith(`${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'rewrite'`)).toBe(true);
            });
        });

        describe('$subdocument and $frame on AdGuard Content Blocker for Android and AdGuard for Android', () => {
            test.each([
                { actual: 'subdocument', isException: false },
                { actual: 'subdocument', isException: true },
                { actual: 'frame', isException: false },
                { actual: 'frame', isException: true },
            ].map(withRuleKind))('$actual ($kind rule) is not supported by AdGuard Content Blocker for Android', ({
                actual,
                isException,
            }) => {
                const platform = SpecificPlatform.AdgCbAndroid;
                expect(modifierValidator.validate(platform, getModifier(actual), isException)).toEqual({
                    valid: false,
                    error: getNotSupportedError(getHumanReadablePlatformName(platform)),
                });
            });

            test.each([
                SpecificPlatform.AdgOsAndroid,
                GenericPlatform.AdgAny,
                ADG_CB_ANDROID_AND_IOS,
            ])('$subdocument and $frame are supported by %i', (platform) => {
                [false, true].forEach((isException) => {
                    ['subdocument', 'frame'].forEach((actual) => {
                        expect(modifierValidator.validate(platform, getModifier(actual), isException))
                            .toEqual({ valid: true });
                    });
                });
            });

            test('$css is supported by AdGuard Content Blocker for Android, $doc is not', () => {
                const platform = SpecificPlatform.AdgCbAndroid;
                expect(modifierValidator.validate(platform, getModifier('css'))).toEqual({ valid: true });
                expect(modifierValidator.validate(platform, getModifier('doc'))).toEqual({
                    valid: false,
                    error: getNotSupportedError(getHumanReadablePlatformName(platform)),
                });
            });
        });

        describe('other checks keep their results', () => {
            test.each([
                { actual: 'object-subrequest', expected: `${VALIDATION_ERROR_PREFIX.REMOVED}: 'object-subrequest'` },
                { actual: 'webrtc', expected: `${VALIDATION_ERROR_PREFIX.REMOVED}: 'webrtc'` },
                { actual: '__x', expected: `${VALIDATION_ERROR_PREFIX.INVALID_NOOP}: '__x'` },
                { actual: 'INVALID', expected: `${VALIDATION_ERROR_PREFIX.NOT_EXISTENT}: 'INVALID'` },
            ])('$actual', ({ actual, expected }) => {
                [SpecificPlatform.AdgOsWindows, GenericPlatform.AdgAny].forEach((platform) => {
                    expect(modifierValidator.validate(platform, getModifier(actual))).toEqual({
                        valid: false,
                        error: expected,
                    });
                });
            });

            test.each(['mp4', 'empty'])('deprecated $%s is valid with a warning', (actual) => {
                const result = modifierValidator.validate(GenericPlatform.AdgAny, getModifier(actual));
                expect(result.valid).toBe(true);
                expect(result.warn).toBeDefined();
            });

            test('noop modifier is valid', () => {
                expect(modifierValidator.validate(GenericPlatform.AdgAny, getModifier('___'))).toEqual({ valid: true });
            });

            test('removed and deprecated names belong to their platforms', () => {
                ['object-subrequest', 'webrtc', 'mp4', 'empty'].forEach((name) => {
                    expect(modifiersCompatibilityTable.exists(name, SpecificPlatform.AdgOsWindows)).toBe(true);
                    expect(modifiersCompatibilityTable.exists(name, GenericPlatform.AdgAny)).toBe(true);
                });
            });

            test('exists() checks all products', () => {
                ['rewrite=noopjs', 'redirect=noopjs', 'frame', 'doc', '3p'].forEach((actual) => {
                    expect(modifierValidator.exists(getModifier(actual))).toBe(true);
                });
            });

            test('throws when no platform is specified', () => {
                expect(() => modifierValidator.validate(0, getModifier('redirect=noopjs')))
                    .toThrow('No platforms specified');
            });

            test.each([
                GenericPlatform.Any,
                // eslint-disable-next-line no-bitwise
                GenericPlatform.AdgAny | GenericPlatform.AbpAny,
                // eslint-disable-next-line no-bitwise
                SpecificPlatform.AdgOsWindows | SpecificPlatform.AbpExtChrome,
            ])('multiple products %i check noop syntax and existence, then skip product checks', (platform) => {
                expect(modifierValidator.validate(platform, getModifier('rewrite=noopjs'))).toEqual({ valid: true });
                expect(modifierValidator.validate(platform, getModifier('redirect=abp-resource:blank-js')))
                    .toEqual({ valid: true });
                expect(modifierValidator.validate(platform, getModifier('INVALID'))).toEqual({
                    valid: false,
                    error: `${VALIDATION_ERROR_PREFIX.NOT_EXISTENT}: 'INVALID'`,
                });
                expect(modifierValidator.validate(platform, getModifier('__x'))).toEqual({
                    valid: false,
                    error: `${VALIDATION_ERROR_PREFIX.INVALID_NOOP}: '__x'`,
                });
            });
        });
    });

    describe('redirect values parity with the redirects compatibility table', () => {
        /**
         * Kind of platform, it defines which redirect values the platform accepts.
         */
        enum PlatformKind {
            AdgRedirects = 'AdGuard with redirects',
            AdgContentBlocker = 'AdGuard content blocker',
            Ubo = 'uBlock Origin',
            Abp = 'Adblock Plus',
        }

        /**
         * Alias which is accepted next to the primary names, while it is listed on its own active record.
         */
        type SelectedAlias = {
            /**
             * Accepted alias.
             */
            alias: string;

            /**
             * Name of the record which should list the alias.
             */
            recordName: string;

            /**
             * Kind of the platforms which accept the alias.
             */
            kind: PlatformKind;
        };

        const SELECTED_ALIASES: SelectedAlias[] = [
            { alias: 'googletagmanager-gtm', recordName: 'google-analytics', kind: PlatformKind.AdgRedirects },
            { alias: 'noopframe', recordName: 'noop.html', kind: PlatformKind.Ubo },
            {
                alias: 'googletagmanager_gtm.js',
                recordName: 'google-analytics_analytics.js',
                kind: PlatformKind.Ubo,
            },
        ];

        /**
         * Reserved uBO value which is not a redirect resource.
         */
        const UBO_RESERVED_VALUE = 'none';

        /**
         * Values AGTree excludes from uBO redirect validation.
         * For nobab.js and nowebrtc.js, uBO serves the scriptlet function without calling it.
         */
        const UBO_REJECTED_VALUES = [
            'addthis_widget.js',
            'monkeybroker.js',
            'doubleclick_instream_ad_status',
            'nobab.js',
            'nowebrtc.js',
        ];

        /**
         * AdGuard Scriptlets which are not redirect resources and must not be listed in the redirects table.
         */
        const ADG_REJECTED_VALUES = [
            'nowebrtc',
            'no-topics',
            'no-protected-audience',
        ];

        /**
         * Malformed names which must not match because of an unescaped dot in the value format.
         */
        const MALFORMED_NAMES = ['click2loadXhtml', 'noop-1sXmp4', '1x1Xgif', 'noopXjson'];

        const ABP_RESOURCE_PREFIX = 'abp-resource:';

        /* eslint-disable no-bitwise */
        /**
         * Returns the kind of a specific platform.
         *
         * @param platform Specific platform.
         *
         * @returns Platform kind.
         *
         * @throws If the platform does not belong to any known kind.
         */
        const getPlatformKind = (platform: SpecificPlatform): PlatformKind => {
            if (platform & (GenericPlatform.AdgOsAny | GenericPlatform.AdgExtAny)) {
                return PlatformKind.AdgRedirects;
            }

            if (platform & (GenericPlatform.AdgSafariAny | SpecificPlatform.AdgCbAndroid)) {
                return PlatformKind.AdgContentBlocker;
            }

            if (platform & GenericPlatform.UboAny) {
                return PlatformKind.Ubo;
            }

            if (platform & GenericPlatform.AbpAny) {
                return PlatformKind.Abp;
            }

            throw new Error(`Unknown platform: ${platform}`);
        };
        /* eslint-enable no-bitwise */

        /**
         * Returns the redirect records of a platform without duplicates.
         *
         * @param platform Specific or generic platform.
         *
         * @returns Redirect records.
         */
        const getRecords = (platform: AnyPlatform): RedirectDataSchema[] => {
            return Array.from(new Set(
                redirectsCompatibilityTable.getAllMultiple(platform).flatMap((records) => Object.values(records)),
            ));
        };

        /**
         * Returns the names and aliases of redirect records.
         *
         * @param records Redirect records.
         *
         * @returns Names and aliases.
         */
        const getSpellings = (records: RedirectDataSchema[]): Set<string> => {
            return new Set(records.flatMap(({ name, aliases }) => [name, ...(aliases ?? [])]));
        };

        /**
         * Every redirect spelling of every product, plus the values which are checked on purpose,
         * independently of the table.
         */
        const ALL_SPELLINGS = Array.from(new Set([
            ...getSpellings(getRecords(GenericPlatform.Any)),
            ...SELECTED_ALIASES.map(({ alias }) => alias),
            UBO_RESERVED_VALUE,
            ...UBO_REJECTED_VALUES,
            ...ADG_REJECTED_VALUES,
            ...MALFORMED_NAMES,
        ])).sort();

        /**
         * Platform under test.
         */
        type PlatformCase = {
            /**
             * Name of the `SpecificPlatform` member.
             */
            name: string;

            /**
             * Specific platform.
             */
            platform: SpecificPlatform;

            /**
             * Platform kind.
             */
            kind: PlatformKind;
        };

        const PLATFORMS: PlatformCase[] = Object.entries(SpecificPlatform).map(([name, platform]) => ({
            name,
            platform,
            kind: getPlatformKind(platform),
        }));

        /**
         * Validates a modifier and returns whether it is valid.
         *
         * @param platform Specific platform.
         * @param rawModifier Modifier text.
         * @param isException Whether the modifier is used in an exception rule.
         *
         * @returns True if the modifier is valid, false otherwise.
         */
        const isValid = (platform: SpecificPlatform, rawModifier: string, isException = false): boolean => {
            return modifierValidator.validate(platform, getModifier(rawModifier), isException).valid;
        };

        /**
         * Returns the values which the validator does not handle as expected.
         *
         * @param platformCase Platform under test.
         * @param modifierName Modifier name.
         * @param values Values to validate.
         * @param expectedValid Values which should be valid, all other values should be invalid.
         *
         * @returns Mismatch descriptions naming the platform, the modifier and the value.
         */
        const getMismatches = (
            platformCase: PlatformCase,
            modifierName: string,
            values: string[],
            expectedValid: Set<string>,
        ): string[] => {
            const mismatches: string[] = [];

            for (const value of values) {
                const rawModifier = `${modifierName}=${value}`;
                const expected = expectedValid.has(value);

                if (isValid(platformCase.platform, rawModifier) !== expected) {
                    mismatches.push(
                        `${platformCase.name}: '$${rawModifier}' should be ${expected ? 'valid' : 'invalid'}`,
                    );
                }
            }

            return mismatches;
        };

        /**
         * Returns the expected valid values of a platform: the primary names of the active records,
         * the selected aliases and the reserved uBO value, unless a removed record lists them.
         *
         * @param platform Specific platform.
         * @param kind Platform kind.
         *
         * @returns Expected valid values.
         */
        const getExpectedValues = (platform: SpecificPlatform, kind: PlatformKind): Set<string> => {
            const expected = new Set<string>();

            if (kind === PlatformKind.AdgContentBlocker) {
                return expected;
            }

            const records = getRecords(platform);
            const removedSpellings = getSpellings(records.filter(({ removed }) => removed));

            records.filter(({ removed }) => !removed).forEach(({ name }) => expected.add(name));

            const exceptions = SELECTED_ALIASES
                .filter((selectedAlias) => selectedAlias.kind === kind)
                .map(({ alias }) => alias);

            if (kind === PlatformKind.Ubo) {
                exceptions.push(UBO_RESERVED_VALUE);
            }

            exceptions
                .filter((value) => !removedSpellings.has(value))
                .forEach((value) => expected.add(value));

            return expected;
        };

        test('covers all 18 specific platforms', () => {
            expect(PLATFORMS).toHaveLength(18);
            expect(PLATFORMS.filter(({ kind }) => kind === PlatformKind.AdgRedirects)).toHaveLength(7);
            expect(PLATFORMS.filter(({ kind }) => kind === PlatformKind.AdgContentBlocker)).toHaveLength(3);
            expect(PLATFORMS.filter(({ kind }) => kind === PlatformKind.Ubo)).toHaveLength(4);
            expect(PLATFORMS.filter(({ kind }) => kind === PlatformKind.Abp)).toHaveLength(4);
        });

        describe.each(SELECTED_ALIASES)('selected alias $alias', ({ alias, recordName, kind }) => {
            test.each(PLATFORMS.filter((platformCase) => platformCase.kind === kind))(
                `is listed on the active ${recordName} record on $name`,
                ({ platform }) => {
                    expect(redirectsCompatibilityTable.exists(alias, platform)).toBe(true);

                    const record = redirectsCompatibilityTable.getSingle(alias, platform);

                    expect(record?.name).toBe(recordName);
                    expect(record?.removed).toBe(false);
                    expect(record?.aliases).toContain(alias);
                    expect(redirectsCompatibilityTable.getSingle(recordName, platform)).toBe(record);
                },
            );
        });

        describe.each(PLATFORMS)('$name ($kind)', (platformCase) => {
            const { platform, kind } = platformCase;
            const expectedValues = getExpectedValues(platform, kind);

            if (kind === PlatformKind.AdgRedirects || kind === PlatformKind.Ubo) {
                test.each(['redirect', 'redirect-rule'])(
                    '$%s checks sampled redirect spellings against platform names and selected aliases',
                    (modifierName) => {
                        expect(expectedValues.size).toBeGreaterThan(0);
                        expect(getMismatches(platformCase, modifierName, ALL_SPELLINGS, expectedValues)).toEqual([]);
                    },
                );

                test.each(['redirect', 'redirect-rule'])('$%s cannot be negated', (modifierName) => {
                    expect(isValid(platform, `~${modifierName}=noopjs`)).toBe(false);
                    expect(isValid(platform, `~${modifierName}=noop.js`)).toBe(false);
                });
            }

            if (kind === PlatformKind.AdgRedirects) {
                test.each(['redirect', 'redirect-rule'])('$%s without a value is valid only in exceptions', (name) => {
                    expect(isValid(platform, name, false)).toBe(false);
                    expect(isValid(platform, name, true)).toBe(true);
                });

                test.each(['redirect', 'redirect-rule'])(
                    '$%s rejects AdGuard Scriptlets which are not redirect resources',
                    (modifierName) => {
                        ADG_REJECTED_VALUES.forEach((value) => {
                            expect(isValid(platform, `${modifierName}=${value}`), value).toBe(false);
                        });
                    },
                );
            }

            if (kind === PlatformKind.Ubo) {
                test.each(['redirect', 'redirect-rule'])('$%s accepts the reserved uBO value none', (modifierName) => {
                    expect(redirectsCompatibilityTable.existsAny(UBO_RESERVED_VALUE)).toBe(false);
                    expect(isValid(platform, `${modifierName}=${UBO_RESERVED_VALUE}`)).toBe(true);
                    expect(isValid(platform, `${modifierName}=${UBO_RESERVED_VALUE}:10`)).toBe(true);
                });

                test.each(['redirect', 'redirect-rule'])(
                    '$%s rejects values that AGTree excludes from uBO redirect validation',
                    (modifierName) => {
                        UBO_REJECTED_VALUES.forEach((value) => {
                            expect(isValid(platform, `${modifierName}=${value}`), value).toBe(false);
                        });
                    },
                );

                test.each(['redirect', 'redirect-rule'])('$%s checks AGTree priority syntax for noop.js', (name) => {
                    expect(isValid(platform, `${name}=noop.js:0`)).toBe(true);
                    expect(isValid(platform, `${name}=noop.js:99`)).toBe(true);
                    expect(isValid(platform, `${name}=noop.js:-1`)).toBe(false);
                    expect(isValid(platform, `${name}=noop.js:+1`)).toBe(false);
                    expect(isValid(platform, `${name}=noop.js:`)).toBe(false);
                });

                test.each(['redirect', 'redirect-rule'])('$%s rejects an AdGuard name with a priority', (name) => {
                    expect(isValid(platform, `${name}=noopjs:99`)).toBe(false);
                });

                test('$redirect without a value is valid in blocking and exception rules', () => {
                    expect(isValid(platform, 'redirect', false)).toBe(true);
                    expect(isValid(platform, 'redirect', true)).toBe(true);
                });

                test('$redirect-rule without a value is invalid', () => {
                    expect(isValid(platform, 'redirect-rule', false)).toBe(false);
                    expect(isValid(platform, 'redirect-rule', true)).toBe(false);
                });
            }

            if (kind === PlatformKind.AdgContentBlocker) {
                test.each(['redirect', 'redirect-rule'])('$%s is not supported', (modifierName) => {
                    expect(isValid(platform, modifierName, false)).toBe(false);
                    expect(isValid(platform, modifierName, true)).toBe(false);
                    expect(getMismatches(platformCase, modifierName, ALL_SPELLINGS, new Set())).toEqual([]);
                });
            }

            if (kind === PlatformKind.Abp) {
                test('$rewrite checks prefixed and bare rewrite candidates', () => {
                    const prefixedValues = ALL_SPELLINGS.map((name) => `${ABP_RESOURCE_PREFIX}${name}`);
                    const expectedPrefixed = new Set(
                        Array.from(expectedValues).map((name) => `${ABP_RESOURCE_PREFIX}${name}`),
                    );

                    expect(expectedValues.size).toBeGreaterThan(0);
                    expect(getMismatches(platformCase, 'rewrite', prefixedValues, expectedPrefixed)).toEqual([]);
                    expect(getMismatches(platformCase, 'rewrite', ALL_SPELLINGS, new Set())).toEqual([]);
                });

                test('$rewrite accepts the prefixed blank-mp4 resource only', () => {
                    expect(isValid(platform, `rewrite=${ABP_RESOURCE_PREFIX}blank-mp4`)).toBe(true);
                    expect(isValid(platform, 'rewrite=blank-mp4')).toBe(false);
                });

                test('$rewrite requires a value and cannot be negated', () => {
                    expect(isValid(platform, 'rewrite', false)).toBe(false);
                    expect(isValid(platform, 'rewrite', true)).toBe(false);
                    expect(isValid(platform, `~rewrite=${ABP_RESOURCE_PREFIX}blank-js`)).toBe(false);
                });

                test('$redirect-rule is not supported', () => {
                    expect(isValid(platform, 'redirect-rule', false)).toBe(false);
                    expect(getMismatches(platformCase, 'redirect-rule', ALL_SPELLINGS, new Set())).toEqual([]);
                });
            }
        });
    });
});
