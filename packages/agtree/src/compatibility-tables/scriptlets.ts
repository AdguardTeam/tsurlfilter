/* eslint-disable no-bitwise */
/**
 * @file Compatibility tables for scriptlets.
 */

import { RuleParserPipeline } from '../ast-builder/rule-parser';
import { CosmeticRuleType, type Parameter, type ScriptletInjectionRuleBody } from '../nodes';
import { getErrorMessage } from '../utils/error';
import {
    hasProduct,
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_UBO,
} from '../utils/syntax-flags';

import { CompatibilityTableBase } from './base';
import { type Platform, Platform as PlatformClass, ProductCode } from './platform';
import { type ScriptletDataSchema } from './schemas';
import { scriptletsCompatibilityTableData } from './scriptlets-compatibility-table-data';
import { ValidationContext } from './validators/types';

/**
 * Parses a scriptlet call body string into a ScriptletInjectionRuleBody node.
 *
 * @param data Scriptlet call body string or full cosmetic rule.
 *
 * @returns Parsed scriptlet body node and the inferred platform.
 */
function parseScriptletBody(data: string): {
    body: ScriptletInjectionRuleBody;
    inferredPlatform: Platform;
} {
    let source = data;
    let inferredPlatform = PlatformClass.Any;

    if (data.startsWith('//scriptlet')) {
        source = `example.org#%#${data}`;
        inferredPlatform = PlatformClass.AdgAny;
    } else if (data.startsWith('+js') || data.startsWith('script:inject')) {
        source = `example.org##${data}`;
        inferredPlatform = PlatformClass.UboAny;
    }

    const rule = new RuleParserPipeline().parse(source);
    if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
        throw new Error('Expected a scriptlet injection rule');
    }

    if (inferredPlatform === PlatformClass.Any) {
        if (hasProduct(rule.syntax, SYNTAX_ADG)) {
            inferredPlatform = PlatformClass.AdgAny;
        } else if (hasProduct(rule.syntax, SYNTAX_UBO)) {
            inferredPlatform = PlatformClass.UboAny;
        } else if (hasProduct(rule.syntax, SYNTAX_ABP)) {
            inferredPlatform = PlatformClass.AbpAny;
        }
    }

    return { body: rule.body, inferredPlatform };
}

/**
 * Gets the value of a scriptlet parameter.
 *
 * @param parameter Parameter node or null for an empty argument.
 *
 * @returns Parameter value or empty string.
 */
function getParameterValue(parameter: Parameter | null): string {
    return parameter?.value ?? '';
}

/**
 * Checks whether the remaining arguments form a valid uBO token key/value suffix.
 *
 * @param args Parsed scriptlet arguments.
 * @param start Start index of the token suffix.
 * @param tokenMap Token metadata by name.
 *
 * @returns True when the suffix is a valid sequence of token key/value pairs.
 */
function isValidTokenSuffix(
    args: (Parameter | null)[],
    start: number,
    tokenMap: Map<string, NonNullable<ScriptletDataSchema['uboTokens']>[number]>,
): boolean {
    const remaining = args.length - start;
    if (remaining < 2 || remaining % 2 !== 0) {
        return false;
    }

    for (let i = start; i < args.length; i += 2) {
        const token = tokenMap.get(getParameterValue(args[i]));
        if (!token) {
            return false;
        }
        if (token.valueFormat) {
            try {
                if (!new RegExp(token.valueFormat).test(getParameterValue(args[i + 1]))) {
                    return false;
                }
            } catch {
                return false;
            }
        }
    }

    return true;
}

/**
 * Validates a single scriptlet call parameter list.
 *
 * @param parameterList Scriptlet call parameters.
 * @param data Compatibility data for the scriptlet.
 * @param platform Platform used to validate the call.
 * @param ctx Validation context to collect issues into.
 */
function validateParameterList(
    parameterList: ScriptletInjectionRuleBody['children'][number],
    data: ScriptletDataSchema,
    platform: Platform,
    ctx: ValidationContext,
): void {
    const { children } = parameterList;
    const args = children.slice(1);
    const parameters = data.parameters ?? [];
    const variadic = data.variadicParameters;
    const tokens = data.uboTokens ?? [];
    const isUbo = platform.product === ProductCode.Ubo;

    const tokenMap = new Map(tokens.map((token) => [token.name, token]));
    let tokenStart = args.length;
    if (isUbo && tokens.length > 0) {
        if (variadic) {
            const minTokenStart = parameters.length + variadic.minCount;
            for (let i = minTokenStart; i <= args.length; i += 1) {
                if (isValidTokenSuffix(args, i, tokenMap)) {
                    tokenStart = i;
                    break;
                }
            }
        } else {
            tokenStart = Math.min(args.length, parameters.length);
        }
    }

    const positionalArgs = args.slice(0, tokenStart);
    const tokenArgs = args.slice(tokenStart);

    const requiredCount = parameters.filter((parameter) => parameter.required).length;
    const missingRequired = positionalArgs.length < requiredCount
        || positionalArgs.slice(0, requiredCount).some((parameter) => parameter === null);
    if (missingRequired) {
        ctx.addError('SCRIPTLET_MISSING_REQUIRED_PARAMETERS', {
            scriptlet: data.name,
            expected: requiredCount,
            actual: positionalArgs.length,
        });
        return;
    }

    const maxFixed = parameters.length;
    if (positionalArgs.length > maxFixed && !variadic) {
        ctx.addError('SCRIPTLET_TOO_MANY_PARAMETERS', {
            scriptlet: data.name,
            maximum: maxFixed,
            actual: positionalArgs.length,
        });
    }

    for (let i = 0; i < Math.min(positionalArgs.length, maxFixed); i += 1) {
        const parameter = parameters[i];
        const value = getParameterValue(positionalArgs[i]);
        if (parameter.pattern) {
            try {
                if (!new RegExp(parameter.pattern).test(value)) {
                    ctx.addError('SCRIPTLET_INVALID_PARAMETER', {
                        scriptlet: data.name,
                        parameter: parameter.name,
                        value,
                    });
                }
            } catch {
                ctx.addError('SCRIPTLET_INVALID_PARAMETER_PATTERN', {
                    scriptlet: data.name,
                    parameter: parameter.name,
                });
            }
        }
    }

    if (variadic) {
        const variadicArgs = positionalArgs.slice(maxFixed);
        if (variadicArgs.length < variadic.minCount) {
            ctx.addError('SCRIPTLET_TOO_FEW_PARAMETERS', {
                scriptlet: data.name,
                minimum: maxFixed + variadic.minCount,
                actual: positionalArgs.length,
            });
        }
        if (variadic.maxCount !== null && variadicArgs.length > variadic.maxCount) {
            ctx.addError('SCRIPTLET_TOO_MANY_PARAMETERS', {
                scriptlet: data.name,
                maximum: maxFixed + variadic.maxCount,
                actual: positionalArgs.length,
            });
        }

        for (let i = 0; i < variadicArgs.length; i += 1) {
            const rule = variadic.parameters?.[`${i}`] ?? variadic.allParameters;
            if (rule?.pattern) {
                const value = getParameterValue(variadicArgs[i]);
                try {
                    if (!new RegExp(rule.pattern).test(value)) {
                        ctx.addError('SCRIPTLET_INVALID_PARAMETER', {
                            scriptlet: data.name,
                            parameter: rule.name,
                            value,
                        });
                    }
                } catch {
                    ctx.addError('SCRIPTLET_INVALID_PARAMETER_PATTERN', {
                        scriptlet: data.name,
                        parameter: rule.name,
                    });
                }
            }
        }
    }

    if (isUbo && tokens.length > 0 && tokenStart < args.length) {
        if (tokenArgs.length % 2 !== 0) {
            ctx.addError('SCRIPTLET_INVALID_TOKEN_PAIR', { scriptlet: data.name });
            return;
        }

        for (let i = 0; i < tokenArgs.length; i += 2) {
            const tokenName = getParameterValue(tokenArgs[i]);
            const tokenValue = getParameterValue(tokenArgs[i + 1]);
            const token = tokenMap.get(tokenName);
            if (!token) {
                ctx.addError('SCRIPTLET_UNKNOWN_TOKEN', {
                    scriptlet: data.name,
                    token: tokenName,
                });
                continue;
            }
            if (token.valueFormat) {
                try {
                    if (!new RegExp(token.valueFormat).test(tokenValue)) {
                        ctx.addError('SCRIPTLET_INVALID_TOKEN_VALUE', {
                            scriptlet: data.name,
                            token: tokenName,
                            value: tokenValue,
                        });
                    }
                } catch {
                    ctx.addError('SCRIPTLET_INVALID_TOKEN_VALUE_FORMAT', {
                        scriptlet: data.name,
                        token: tokenName,
                    });
                }
            }
        }
    }
}

/**
 * Compatibility table for scriptlets.
 */
class ScriptletsCompatibilityTable extends CompatibilityTableBase<ScriptletDataSchema> {
    /**
     * Queries scriptlet data for validation.
     *
     * The lookup adds the `.js` suffix that uBlock Origin appends to scriptlet
     * names when the plain name does not resolve.
     *
     * @param name Scriptlet name as written in the rule.
     * @param platform Platform to validate against.
     *
     * @returns Compatibility data for the scriptlet or null.
     */
    public queryForValidation(name: string, platform: Platform): ScriptletDataSchema | null {
        const data = this.query(name, platform);
        const isAny = platform.product === ProductCode.Any;
        if (data || (platform.product !== ProductCode.Ubo && !isAny) || name.endsWith('.js')) {
            return data;
        }

        return this.query(`${name}.js`, isAny ? PlatformClass.UboAny : platform);
    }

    /**
     * Validates a scriptlet against the compatibility table.
     *
     * @param data Scriptlet as string (to be parsed) or already parsed ScriptletInjectionRuleBody node.
     * @param ctx Validation context to collect issues into.
     * @param platform Optional platform to validate against.
     */
    public validate(
        data: string | ScriptletInjectionRuleBody,
        ctx: ValidationContext,
        platform?: Platform,
    ): void {
        let body: ScriptletInjectionRuleBody;
        let resolvedPlatform = platform;

        if (typeof data === 'string') {
            try {
                const parsed = parseScriptletBody(data);
                body = parsed.body;
                if (parsed.inferredPlatform.product !== ProductCode.Any
                    && (platform === undefined || platform.product === ProductCode.Any)) {
                    resolvedPlatform = parsed.inferredPlatform;
                }
            } catch (error) {
                ctx.addError(getErrorMessage(error));
                return;
            }
        } else {
            body = data;
        }

        const productPlatforms = [
            PlatformClass.AdgAny,
            PlatformClass.UboAny,
            PlatformClass.AbpAny,
        ];

        for (const parameterList of body.children) {
            const nameNode = parameterList.children[0];
            const name = getParameterValue(nameNode);
            if (!name) {
                ctx.addError('SCRIPTLET_NAME_MISSING');
                continue;
            }

            if (resolvedPlatform !== undefined && resolvedPlatform.product !== ProductCode.Any) {
                const supported = this.queryForValidation(name, resolvedPlatform);
                if (!supported) {
                    ctx.addError('SCRIPTLET_NOT_SUPPORTED', {
                        scriptlet: name,
                        platform: resolvedPlatform.toHumanReadable(),
                    });
                    continue;
                }
                validateParameterList(parameterList, supported, resolvedPlatform, ctx);
                continue;
            }

            let validated = false;
            let hasValidVariant = false;
            const failedContexts: ValidationContext[] = [];
            for (const productPlatform of productPlatforms) {
                const supported = this.queryForValidation(name, productPlatform);
                if (!supported) {
                    continue;
                }
                validated = true;
                const variantCtx = new ValidationContext(ctx.baseOffset);
                validateParameterList(parameterList, supported, productPlatform, variantCtx);
                if (variantCtx.valid) {
                    hasValidVariant = true;
                    break;
                }
                failedContexts.push(variantCtx);
            }

            if (!validated) {
                ctx.addError('SCRIPTLET_NOT_FOUND', { scriptlet: name });
                continue;
            }

            if (!hasValidVariant) {
                for (const variantCtx of failedContexts) {
                    for (const issue of variantCtx.issues ?? []) {
                        if (issue.type === 'error') {
                            ctx.addError(issue.messageId, issue.data, issue.start, issue.end);
                        } else {
                            ctx.addWarning(issue.messageId, issue.data, issue.start, issue.end);
                        }
                    }
                }
            }
        }
    }
}

/**
 * Compatibility table instance for scriptlets.
 */
export const scriptletsCompatibilityTable = new ScriptletsCompatibilityTable(scriptletsCompatibilityTableData);
