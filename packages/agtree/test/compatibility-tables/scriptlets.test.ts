import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { Platform } from '../../src/compatibility-tables';
import { scriptletsCompatibilityTable } from '../../src/compatibility-tables/scriptlets';
import { ValidationContext } from '../../src/compatibility-tables/validators/validation-context';
import { CosmeticRuleType } from '../../src/nodes';

const baseAbortCurrentInlineScriptData = {
    name: 'abort-current-inline-script',
    // ...
};

const basePreventInnerHTMLAdgData = {
    name: 'prevent-innerHTML',
    aliases: [
        'prevent-innerHTML.js',
        'ubo-prevent-innerHTML.js',
        'ubo-prevent-innerHTML',
    ],
};

const basePreventInnerHTMLUboData = {
    name: 'prevent-innerHTML.js',
    aliases: [
        'prevent-innerHTML',
    ],
};

describe('Scriptlets Compatibility Table', () => {
    it('scriptletsCompatibilityTable.existsAny', () => {
        expect(scriptletsCompatibilityTable.has('abort-current-inline-script')).toBeTruthy();
        expect(scriptletsCompatibilityTable.has('abort-on-property-read')).toBeTruthy();

        // prevent-innerHTML scriptlet
        expect(scriptletsCompatibilityTable.has('prevent-innerHTML')).toBeTruthy();
        expect(scriptletsCompatibilityTable.has('prevent-innerHTML.js')).toBeTruthy();

        expect(scriptletsCompatibilityTable.has('nonexistent')).toBeFalsy();
    });

    it('scriptletsCompatibilityTable.exists', () => {
        expect(
            scriptletsCompatibilityTable.supports('abort-current-inline-script', Platform.AdgExtChrome),
        ).toBeTruthy();
        expect(
            scriptletsCompatibilityTable.supports('nonexistent', Platform.AbpExtChrome),
        ).toBeFalsy();

        expect(
            scriptletsCompatibilityTable.supports('abort-current-inline-script', Platform.AdgExtAny),
        ).toBeTruthy();
        expect(
            scriptletsCompatibilityTable.supports('nonexistent', Platform.AbpExtAny),
        ).toBeFalsy();

        // prevent-innerHTML - AdGuard platforms
        expect(
            scriptletsCompatibilityTable.supports('prevent-innerHTML', Platform.AdgExtAny),
        ).toBeTruthy();
        expect(
            scriptletsCompatibilityTable.supports('prevent-innerHTML', Platform.AdgOsAny),
        ).toBeTruthy();

        // prevent-innerHTML - uBlock Origin platforms
        expect(
            scriptletsCompatibilityTable.supports('prevent-innerHTML.js', Platform.UboExtAny),
        ).toBeTruthy();

        // prevent-innerHTML - should not exist on ABP
        expect(
            scriptletsCompatibilityTable.supports('prevent-innerHTML', Platform.AbpExtChrome),
        ).toBeFalsy();
    });

    it('scriptletsCompatibilityTable.getSingle', () => {
        expect(
            scriptletsCompatibilityTable.get('abort-current-inline-script', Platform.AdgExtChrome),
        ).toMatchObject(baseAbortCurrentInlineScriptData);

        expect(scriptletsCompatibilityTable.get('nonexistent', Platform.AbpExtChrome)).toBeNull();

        // prevent-innerHTML - AdGuard
        expect(
            scriptletsCompatibilityTable.get('prevent-innerHTML', Platform.AdgExtChrome),
        ).toMatchObject(basePreventInnerHTMLAdgData);

        // prevent-innerHTML - uBlock Origin
        expect(
            scriptletsCompatibilityTable.get('prevent-innerHTML.js', Platform.UboExtChrome),
        ).toMatchObject(basePreventInnerHTMLUboData);

        // prevent-innerHTML - should return null for ABP
        expect(
            scriptletsCompatibilityTable.get('prevent-innerHTML', Platform.AbpExtChrome),
        ).toBeNull();
    });

    it('scriptletsCompatibilityTable.getMultiple', () => {
        expect(
            scriptletsCompatibilityTable.queryAll('abort-current-inline-script', Platform.AdgExtAny),
        ).toMatchObject([baseAbortCurrentInlineScriptData]);

        expect(scriptletsCompatibilityTable.queryAll('nonexistent', Platform.AdgExtAny)).toEqual([]);

        // prevent-innerHTML - AdGuard extensions
        expect(
            scriptletsCompatibilityTable.queryAll('prevent-innerHTML', Platform.AdgExtAny),
        ).toMatchObject([basePreventInnerHTMLAdgData]);

        // prevent-innerHTML - uBlock Origin extensions
        expect(
            scriptletsCompatibilityTable.queryAll('prevent-innerHTML.js', Platform.UboExtAny),
        ).toMatchObject([basePreventInnerHTMLUboData]);

        // prevent-innerHTML - should return empty object for ABP (not supported)
        expect(
            scriptletsCompatibilityTable.queryAll('prevent-innerHTML', Platform.AbpExtAny),
        ).toEqual([]);
    });

    it('scriptletsCompatibilityTable.get - isTrusted defaults to false for regular scriptlets', () => {
        const data = scriptletsCompatibilityTable.get(
            'abort-current-inline-script',
            Platform.AdgExtChrome,
        );
        expect(data).not.toBeNull();
        expect(data!.isTrusted).toBe(false);
    });

    it('scriptletsCompatibilityTable.get - isTrusted is true for trusted scriptlets', () => {
        const cases: Array<[string, Platform]> = [
            ['trusted-click-element', Platform.AdgExtChrome],
            ['trusted-set-local-storage-item', Platform.AdgExtChrome],
            ['trusted-set-session-storage-item', Platform.AdgExtChrome],
            ['trusted-set-session-storage-item.js', Platform.UboExtChrome],
        ];

        for (const [name, platform] of cases) {
            const data = scriptletsCompatibilityTable.get(name, platform);
            expect(data, `${name} on ${platform}`).not.toBeNull();
            expect(data!.isTrusted, `${name} on ${platform}`).toBe(true);
        }
    });

    it('scriptletsCompatibilityTable.get - platform entries keep common parameters', () => {
        // Platform-specific `parameters` replace the `common` list, so every
        // parameter must be listed in the platform entry.
        const cases: Array<{
            /**
             * Item name.
             */
            name: string;
            /**
             * The platform value.
             */
            platform: Platform;
            /**
             * The parameters value.
             */
            parameters: string[];
        }> = [
            {
                name: 'set-cookie-reload',
                platform: Platform.AdgExtChrome,
                parameters: ['name*', 'value*', 'path', 'domain'],
            },
            {
                name: 'trusted-set-cookie-reload',
                platform: Platform.AdgExtChrome,
                parameters: ['name*', 'value*', 'offsetExpiresSec', 'path', 'domain'],
            },
            {
                name: 'trusted-suppress-native-method',
                platform: Platform.AdgExtChrome,
                parameters: ['methodPath*', 'signatureStr*', 'how', 'stack'],
            },
            {
                name: 'set-cookie.js',
                platform: Platform.UboExtChrome,
                parameters: ['name*', 'value*', 'path'],
            },
            {
                name: 'trusted-set-cookie.js',
                platform: Platform.UboExtChrome,
                parameters: ['name*', 'value*', 'offsetExpiresSec', 'path'],
            },
            {
                name: 'trusted-suppress-native-method.js',
                platform: Platform.UboExtChrome,
                parameters: ['methodPath*', 'signature', 'how', 'stack'],
            },
        ];

        for (const testCase of cases) {
            const data = scriptletsCompatibilityTable.get(testCase.name, testCase.platform);

            expect(data, `${testCase.name} on ${testCase.platform}`).not.toBeNull();
            expect(
                data!.parameters!.map((parameter) => `${parameter.name}${parameter.required ? '*' : ''}`),
                `${testCase.name} on ${testCase.platform}`,
            ).toEqual(testCase.parameters);
        }
    });

    it('resolves set-cookie.js to the base scriptlet', () => {
        const data = scriptletsCompatibilityTable.get('set-cookie.js', Platform.UboExtChrome);
        expect(data?.description).toBe('Sets a cookie with the specified name, value, path, and domain.');
        expect(scriptletsCompatibilityTable.queryAll('set-cookie.js', Platform.UboAny)).toHaveLength(1);
    });

    describe('upstream scriptlet metadata updates', () => {
        it('preserves the debug flag from YAML data', () => {
            for (const name of ['debug', 'profile', 'race', 'trace']) {
                const data = scriptletsCompatibilityTable.get(name, Platform.AbpExtChrome);
                expect(data, name).not.toBeNull();
                expect(data!.debug, name).toBe(true);
            }
        });

        it('uses the description field instead of a dropped descriptions field', () => {
            const pardot = scriptletsCompatibilityTable.get('pardot-1.0', Platform.AdgExtChrome);
            expect(pardot?.description).toContain('Salesforce');

            const clickElement = scriptletsCompatibilityTable.get(
                'trusted-click-element',
                Platform.AdgExtChrome,
            );
            expect(clickElement?.description).toContain('Clicks selected elements');
        });

        it('resolves cookie scriptlet names without collisions', () => {
            expect(scriptletsCompatibilityTable.get('set-cookie', Platform.UboExtChrome)?.name)
                .toBe('set-cookie.js');
            expect(scriptletsCompatibilityTable.get('set-cookie-reload', Platform.UboExtChrome)?.name)
                .toBe('set-cookie-reload.js');
            expect(scriptletsCompatibilityTable.get('trusted-set-cookie', Platform.UboExtChrome)?.name)
                .toBe('trusted-set-cookie.js');
            expect(
                scriptletsCompatibilityTable.get('trusted-set-cookie-reload', Platform.UboExtChrome)?.name,
            ).toBe('trusted-set-cookie-reload.js');
        });

        it('resolves product-specific aliases of json-prune and json-edit independently', () => {
            expect(scriptletsCompatibilityTable.get('json-edit', Platform.AdgExtChrome)?.name)
                .toBe('json-prune');
            expect(scriptletsCompatibilityTable.get('json-edit', Platform.UboExtChrome)?.name)
                .toBe('json-edit.js');
            expect(
                scriptletsCompatibilityTable.get('json-edit-fetch-response', Platform.AdgExtChrome)?.name,
            ).toBe('json-prune-fetch-response');
            expect(
                scriptletsCompatibilityTable.get('json-edit-fetch-response', Platform.UboExtChrome)?.name,
            ).toBe('json-edit-fetch-response.js');
        });

        it('uses current upstream canonical names and .js-free aliases', () => {
            const cases: Array<[string, Platform, string, string]> = [
                ['set', Platform.UboExtChrome, 'set-constant.js', 'set'],
                ['prevent-setTimeout', Platform.UboExtChrome, 'prevent-setTimeout.js', 'prevent-setTimeout'],
                [
                    'prevent-addEventListener',
                    Platform.UboExtChrome,
                    'prevent-addEventListener.js',
                    'prevent-addEventListener',
                ],
                ['prevent-window-open', Platform.UboExtChrome, 'prevent-window-open.js', 'prevent-window-open'],
                ['prevent-xhr', Platform.UboExtChrome, 'prevent-xhr.js', 'prevent-xhr'],
                ['prevent-bab', Platform.UboExtChrome, 'prevent-bab.js', 'prevent-bab'],
                [
                    'prevent-requestAnimationFrame',
                    Platform.UboExtChrome,
                    'prevent-requestAnimationFrame.js',
                    'prevent-requestAnimationFrame',
                ],
                ['trusted-create-html', Platform.UboExtChrome, 'trusted-create-html.js', 'trusted-create-html'],
            ];

            for (const [query, platform, expectedName, expectedAlias] of cases) {
                const data = scriptletsCompatibilityTable.get(query, platform);
                expect(data, query).not.toBeNull();
                expect(data!.name, query).toBe(expectedName);
                expect(data!.aliases, query).toContain(expectedAlias);
            }
        });

        it('exposes new scriptlets and trusted variants on the supported platforms', () => {
            const cases: Array<[string, Platform, string]> = [
                ['remove-request-query-parameter', Platform.AdgExtChrome, 'remove-request-query-parameter'],
                ['strip-fetch-query-parameter', Platform.AbpExtChrome, 'strip-fetch-query-parameter'],
                ['trusted-json-set', Platform.AdgExtChrome, 'trusted-json-set'],
                ['trusted-json-set-fetch-response', Platform.AdgExtChrome, 'trusted-json-set-fetch-response'],
                ['trusted-json-set-xhr-response', Platform.AdgExtChrome, 'trusted-json-set-xhr-response'],
                ['prevent-navigation', Platform.AdgExtChrome, 'prevent-navigation'],
                ['prevent-navigation.js', Platform.UboExtChrome, 'prevent-navigation.js'],
                ['prevent-clipboard-write.js', Platform.UboExtChrome, 'prevent-clipboard-write.js'],
                ['trusted-prevent-fetch.js', Platform.UboExtChrome, 'trusted-prevent-fetch.js'],
                ['trusted-prevent-xhr', Platform.AdgExtChrome, 'trusted-prevent-xhr'],
                ['trusted-prevent-xhr.js', Platform.UboExtChrome, 'trusted-prevent-xhr.js'],
                ['replace-argument', Platform.AbpExtChrome, 'replace-argument'],
                ['replace-fetch-request', Platform.AbpExtChrome, 'replace-fetch-request'],
                ['replace-xhr-request', Platform.AbpExtChrome, 'replace-xhr-request'],
                ['timer-override', Platform.AbpExtChrome, 'timer-override'],
                ['log-if-selector-exists', Platform.AbpExtChrome, 'log-if-selector-exists'],
                ['hide-if-contains-image-hash', Platform.AbpExtChrome, 'hide-if-contains-image-hash'],
                ['hide-if-matches-xpath3', Platform.AbpExtChrome, 'hide-if-matches-xpath3'],
            ];

            for (const [query, platform, expectedName] of cases) {
                expect(scriptletsCompatibilityTable.get(query, platform)?.name, query).toBe(expectedName);
            }

            expect(
                scriptletsCompatibilityTable.get('prevent-clipboard-write.js', Platform.UboExtChrome)?.isTrusted,
            ).toBe(true);
            expect(
                scriptletsCompatibilityTable.get('trusted-prevent-xhr', Platform.AdgExtChrome)?.isTrusted,
            ).toBe(true);
        });

        it('maps JSON edit variants for uBO and their AdGuard equivalents', () => {
            const names = [
                'json-edit-fetch-request',
                'json-edit-fetch-response',
                'json-edit-xhr-request',
                'json-edit-xhr-response',
                'jsonl-edit-fetch-response',
                'jsonl-edit-xhr-response',
            ];
            for (const name of names) {
                expect(scriptletsCompatibilityTable.get(`${name}.js`, Platform.UboExtChrome)?.name, name)
                    .toBe(`${name}.js`);
                expect(scriptletsCompatibilityTable.get(name, Platform.UboExtChrome)?.name, name)
                    .toBe(`${name}.js`);
            }

            expect(
                scriptletsCompatibilityTable.get(
                    'trusted-json-edit-fetch-request.js',
                    Platform.UboExtChrome,
                )?.isTrusted,
            ).toBe(true);
            expect(
                scriptletsCompatibilityTable.get(
                    'trusted-jsonl-edit-xhr-response.js',
                    Platform.UboExtChrome,
                )?.isTrusted,
            ).toBe(true);
        });

        it('stores uBO key-value token metadata including shared pruning tokens', () => {
            const tokenNames = (name: string): string[] => {
                const data = scriptletsCompatibilityTable.get(name, Platform.UboExtChrome);
                expect(data, name).not.toBeNull();
                return data!.uboTokens?.map((token) => token.name) ?? [];
            };

            expect(tokenNames('json-prune.js')).toEqual(['logstack']);
            expect(tokenNames('json-prune-fetch-response.js')).toEqual([
                'propsToMatch',
                'stackToMatch',
                'logstack',
            ]);
            expect(tokenNames('json-prune-xhr-response.js')).toEqual([
                'propsToMatch',
                'stackToMatch',
                'logstack',
            ]);
            expect(tokenNames('json-edit.js')).toEqual(['matches']);
            expect(tokenNames('trusted-json-edit.js')).toEqual(['matches']);
            expect(tokenNames('json-edit-fetch-request.js')).toEqual(['propsToMatch']);
            expect(tokenNames('jsonl-edit-fetch-response.js')).toEqual(['propsToMatch', 'jsonExtract']);
            expect(tokenNames('prevent-clipboard-write.js')).toEqual([
                'excludeMatches',
                'domAlert',
                'selectable',
            ]);
        });

        it('keeps abort-current-inline-script positional parameters instead of an obsolete debug token', () => {
            const data = scriptletsCompatibilityTable.get(
                'abort-current-script.js',
                Platform.UboExtChrome,
            );
            expect(data).not.toBeNull();
            expect(data!.parameters?.map((parameter) => parameter.name)).toEqual([
                'property',
                'search',
                'context',
            ]);
            expect(data!.uboTokens).toBeUndefined();
        });
    });

    describe('scriptletsCompatibilityTable.validate', () => {
        it('validates required positional parameters', () => {
            const missingCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                "//scriptlet('set-constant', 'foo')",
                missingCtx,
                Platform.AdgExtChrome,
            );
            expect(missingCtx.valid).toBe(false);
            expect(missingCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_MISSING_REQUIRED_PARAMETERS');

            const validCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                "//scriptlet('set-constant', 'foo', 'true')",
                validCtx,
                Platform.AdgExtChrome,
            );
            expect(validCtx.valid).toBe(true);

            const emptyStringCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                "//scriptlet('set-constant', 'foo', '')",
                emptyStringCtx,
                Platform.AdgExtChrome,
            );
            expect(emptyStringCtx.valid).toBe(true);
        });

        it('rejects unsupported scriptlets and accepts variadic calls', () => {
            const unsupportedCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                "//scriptlet('nonexistent', 'x')",
                unsupportedCtx,
                Platform.AdgExtChrome,
            );
            expect(unsupportedCtx.valid).toBe(false);
            expect(unsupportedCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_NOT_SUPPORTED');

            const variadicCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                "//scriptlet('log', 'one', 'two', 'three')",
                variadicCtx,
                Platform.AdgExtChrome,
            );
            expect(variadicCtx.valid).toBe(true);
        });

        it('validates uBO token pairs', () => {
            const validCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(json-prune, a, , , logstack, all)',
                validCtx,
                Platform.UboExtChrome,
            );
            expect(validCtx.valid).toBe(true);

            const invalidCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(json-prune, a, , , logstack, invalid)',
                invalidCtx,
                Platform.UboExtChrome,
            );
            expect(invalidCtx.valid).toBe(false);
            expect(invalidCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_INVALID_TOKEN_VALUE');

            const unknownCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(json-edit, foo, unknown, value)',
                unknownCtx,
                Platform.UboExtChrome,
            );
            expect(unknownCtx.valid).toBe(false);
            expect(unknownCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_UNKNOWN_TOKEN');
        });

        it('infers the platform from the scriptlet body string', () => {
            const ctx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                "+js(trusted-prevent-fetch, '' )",
                ctx,
            );
            expect(ctx.valid).toBe(true);
        });

        it('enforces required variadic arguments when no variadic values are supplied', () => {
            const iframeCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                'example.org#$#abort-on-iframe-property-read',
                iframeCtx,
                Platform.AbpExtChrome,
            );
            expect(iframeCtx.valid).toBe(false);
            expect(iframeCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_TOO_FEW_PARAMETERS');

            const computedStyleCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                'example.org#$#log-if-computed-style-matches type specifier',
                computedStyleCtx,
                Platform.AbpExtChrome,
            );
            expect(computedStyleCtx.valid).toBe(false);
            expect(computedStyleCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_TOO_FEW_PARAMETERS');
        });

        it('keeps optional positional arguments equal to token names', () => {
            const positionalCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(set-cookie, a, b, reload)',
                positionalCtx,
                Platform.UboExtChrome,
            );
            expect(positionalCtx.valid).toBe(true);

            const tokenCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(set-cookie, a, b, , reload, 1)',
                tokenCtx,
                Platform.UboExtChrome,
            );
            expect(tokenCtx.valid).toBe(true);

            const multipleOptionalCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(prevent-addEventListener, runAt, click)',
                multipleOptionalCtx,
                Platform.UboExtChrome,
            );
            expect(multipleOptionalCtx.valid).toBe(true);

            const threePositionalCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(json-prune, a, logstack, b)',
                threePositionalCtx,
                Platform.UboExtChrome,
            );
            expect(threePositionalCtx.valid).toBe(true);
        });

        it('validates wildcard and node input without selecting an arbitrary variant', () => {
            const anyCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                'example.org##+js(set-cookie, a, b, , reload, 2)',
                anyCtx,
                Platform.Any,
            );
            expect(anyCtx.valid).toBe(false);
            expect(anyCtx.issues?.[0]?.messageId).toBe('SCRIPTLET_INVALID_TOKEN_VALUE');

            const uboRule = new RuleParserPipeline().parse(
                'example.org##+js(json-prune, a, , , logstack, all)',
            );
            expect(uboRule.type).toBe(CosmeticRuleType.ScriptletInjectionRule);
            if (uboRule.type === CosmeticRuleType.ScriptletInjectionRule) {
                const nodeCtx = new ValidationContext();
                scriptletsCompatibilityTable.validate(uboRule.body, nodeCtx);
                expect(nodeCtx.valid).toBe(true);

                const anyNodeCtx = new ValidationContext();
                scriptletsCompatibilityTable.validate(uboRule.body, anyNodeCtx, Platform.Any);
                expect(anyNodeCtx.valid).toBe(true);
            }

            const adgRule = new RuleParserPipeline().parse(
                "example.org#%#//scriptlet('set-cookie', 'a', 'b', '/', '.example.org')",
            );
            expect(adgRule.type).toBe(CosmeticRuleType.ScriptletInjectionRule);
            if (adgRule.type === CosmeticRuleType.ScriptletInjectionRule) {
                const nodeCtx = new ValidationContext();
                scriptletsCompatibilityTable.validate(adgRule.body, nodeCtx);
                expect(nodeCtx.valid).toBe(true);
            }
        });

        it('reports the issues of every product if none accepts the scriptlet', () => {
            const rule = new RuleParserPipeline().parse("example.org#%#//scriptlet('set-cookie')");
            if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
                throw new Error('Expected a scriptlet rule');
            }
            const ctx = new ValidationContext();
            scriptletsCompatibilityTable.validate(rule.body, ctx, Platform.Any);

            expect(ctx.valid).toBe(false);
            expect(ctx.issues).toMatchObject([
                { messageId: 'SCRIPTLET_MISSING_REQUIRED_PARAMETERS', data: { scriptlet: 'set-cookie' } },
                { messageId: 'SCRIPTLET_MISSING_REQUIRED_PARAMETERS', data: { scriptlet: 'set-cookie.js' } },
            ]);
        });

        it('treats empty required parameter slots as missing', () => {
            const ctx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(set-constant, , true)',
                ctx,
                Platform.UboExtChrome,
            );
            expect(ctx.valid).toBe(false);
            expect(ctx.issues?.[0]?.messageId).toBe('SCRIPTLET_MISSING_REQUIRED_PARAMETERS');
        });

        it('accepts uBO scriptlets without the .js suffix', () => {
            const calls = [
                '+js(close-window)',
                '+js(disable-newtab-links)',
                '+js(google-ima)',
                '+js(googletagservices_gpt)',
                '+js(nofab)',
                '+js(prevent-refresh)',
                '+js(spoof-css, div, color, red)',
                '+js(trusted-replace-node-text, div, a, b)',
            ];

            for (const call of calls) {
                const ctx = new ValidationContext();
                scriptletsCompatibilityTable.validate(call, ctx, Platform.UboExtChrome);
                expect(ctx.valid, call).toBe(true);
            }

            const inferredCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate('+js(close-window)', inferredCtx);
            expect(inferredCtx.valid).toBe(true);
        });

        it('validates the condition token for node text scriptlets', () => {
            const replaceCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(rpnt, script, a, b, condition, c)',
                replaceCtx,
                Platform.UboExtChrome,
            );
            expect(replaceCtx.valid).toBe(true);

            const removeCtx = new ValidationContext();
            scriptletsCompatibilityTable.validate(
                '+js(rmnt, script, a, condition, c)',
                removeCtx,
                Platform.UboExtChrome,
            );
            expect(removeCtx.valid).toBe(true);
        });

        it('validates uBO scriptlets backed by redirect resources', () => {
            const calls = [
                '+js(popads-dummy)',
                '+js(popads-dummy.js)',
                '+js(popads.net)',
                '+js(popads.net.js)',
                '+js(popads)',
                '+js(prevent-popads-net)',
            ];

            for (const call of calls) {
                const ctx = new ValidationContext();
                scriptletsCompatibilityTable.validate(call, ctx, Platform.UboExtChrome);
                expect(ctx.valid, call).toBe(true);
            }
        });
    });

    // TODO: Add more tests
});
