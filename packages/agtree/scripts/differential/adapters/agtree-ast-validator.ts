import {
    modifierValidator,
    type NetworkRule,
    NetworkRuleType,
    RuleCategory,
    RuleParserPipeline,
} from '../../../src';
import { Platform } from '../../../src/compatibility-tables';
import {
    AdapterAspect,
    type AdapterCapabilities,
    type AdapterOptions,
    type CanonicalAdapter,
    ValidatorProduct,
} from '../adapter';
import { CanonicalClass, type CanonicalRecord } from '../canon';

import { agtreeAstAdapter } from './agtree-ast';

/**
 * Workspace platforms of the validator products.
 */
export const VALIDATOR_PRODUCT_PLATFORMS: Readonly<Record<ValidatorProduct, Platform>> = {
    [ValidatorProduct.AdguardForWindows]: Platform.AdgOsWindows,
    [ValidatorProduct.UboForFirefox]: Platform.UboExtFirefox,
};

/**
 * Current AST adapter with modifier validation for the reference product.
 */
export class AgTreeAstValidatorAdapter implements CanonicalAdapter {
    /**
     * Static adapter capabilities.
     */
    public static readonly capabilities: AdapterCapabilities = {
        ...agtreeAstAdapter.capabilities,
        aspects: [AdapterAspect.Canonical, AdapterAspect.Verdict],
    };

    /**
     * Adapter capabilities.
     */
    public readonly capabilities = AgTreeAstValidatorAdapter.capabilities;

    /**
     * Reused parser pipeline.
     */
    private readonly parser = new RuleParserPipeline();

    /**
     * Converts lines and validates network modifiers for the selected product.
     *
     * @param lines Input lines.
     * @param options Validator options.
     *
     * @returns One canonical record per input line.
     */
    public toCanonical(lines: readonly string[], options: AdapterOptions = {}): CanonicalRecord[] {
        const platforms = [...options.platforms ?? [Platform.UboExtFirefox]];
        return agtreeAstAdapter.toCanonical(lines).map((record, index) => {
            if (record.cls !== CanonicalClass.Network || record.accepted !== true) {
                return record;
            }
            const node = this.parser.parse(lines[index]);
            if (node.category !== RuleCategory.Network || node.type !== NetworkRuleType.NetworkRule) {
                return record;
            }
            const output = { ...record };
            for (const modifier of (node as NetworkRule).modifiers?.children ?? []) {
                try {
                    const validation = modifierValidator.validate(platforms, modifier, node.exception);
                    if (!validation.valid) {
                        output.accepted = false;
                        output.error = `validator: ${modifier.name.value}: ${validation.error ?? 'invalid modifier'}`;
                        break;
                    }
                } catch (error) {
                    output.accepted = false;
                    output.error = `validator: ${error instanceof Error ? error.message : String(error)}`;
                    break;
                }
            }
            return output;
        });
    }
}

/**
 * Shared current AST and validator adapter.
 */
export const agtreeAstValidatorAdapter = new AgTreeAstValidatorAdapter();
