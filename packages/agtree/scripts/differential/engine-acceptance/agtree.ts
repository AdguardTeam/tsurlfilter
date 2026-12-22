import { NetworkRuleType, RuleCategory, RuleParserPipeline } from '../../../src';
import { modifiersCompatibilityTable } from '../../../src/compatibility-tables/modifiers';
import { modifiersCompatibilityTableData } from '../../../src/compatibility-tables/modifiers-compatibility-table-data';
import { Platform } from '../../../src/compatibility-tables/platform';
import type { ModifierDataSchema } from '../../../src/compatibility-tables/schemas';
import { ValidationContext } from '../../../src/compatibility-tables/validators/validation-context';
import type { NetworkRule } from '../../../src/nodes';
import { modifierValidator } from '../../../src/validator';

import {
    AcceptanceStatus,
    type AgTreeAcceptanceAdapter,
    type AgTreeDataDecision,
    AgTreeValidatorKind,
    type EngineAcceptanceCase,
    type EngineAcceptanceModifierData,
    EngineAcceptanceProduct,
} from './types';

/**
 * Issue types of the AGTree validation context.
 */
enum IssueType {
    Error = 'error',
    Warning = 'warn',
}

/**
 * Platforms that match the released engine's MV2 and MV3 extension targets.
 */
const PRODUCT_PLATFORMS: Readonly<Record<EngineAcceptanceProduct, Platform>> = {
    [EngineAcceptanceProduct.Mv2]: Platform.AdgExtChrome,
    [EngineAcceptanceProduct.Mv3]: Platform.AdgExtChromeMv3,
};

/**
 * Current AGTree parser, public validator, and compatibility-table adapter.
 */
export class CurrentAgTreeAcceptanceAdapter implements AgTreeAcceptanceAdapter {
    /**
     * Reused current-source parser.
     */
    private readonly parser = new RuleParserPipeline();

    /**
     * Validates one input for one target product.
     *
     * @param testCase Generated input and its primary modifier.
     * @param product Target product.
     *
     * @returns Public and table validator decisions with their source data.
     */
    public evaluate(
        testCase: EngineAcceptanceCase,
        product: EngineAcceptanceProduct,
    ): Readonly<Record<AgTreeValidatorKind, AgTreeDataDecision>> {
        const platform = PRODUCT_PLATFORMS[product];
        const details = CurrentAgTreeAcceptanceAdapter.modifierDetails(testCase.modifier, platform);
        let node: NetworkRule;
        try {
            const parsed = this.parser.parse(testCase.input);
            if (parsed.category !== RuleCategory.Network || parsed.type !== NetworkRuleType.NetworkRule) {
                const decision = CurrentAgTreeAcceptanceAdapter.decision(
                    AcceptanceStatus.Rejected,
                    `Expected a network rule, received ${parsed.type}`,
                    details,
                );
                return {
                    [AgTreeValidatorKind.Public]: decision,
                    [AgTreeValidatorKind.Table]: decision,
                };
            }
            node = parsed as NetworkRule;
        } catch (error) {
            const decision = CurrentAgTreeAcceptanceAdapter.decision(
                AcceptanceStatus.Rejected,
                `parse: ${error instanceof Error ? error.message : String(error)}`,
                details,
            );
            return {
                [AgTreeValidatorKind.Public]: decision,
                [AgTreeValidatorKind.Table]: decision,
            };
        }

        const modifiers = node.modifiers?.children ?? [];
        const names = new Set(modifiers.map(({ name }) => name.value));
        let publicDecision = CurrentAgTreeAcceptanceAdapter.decision(AcceptanceStatus.Accepted, null, details);
        for (const modifier of modifiers) {
            const result = modifierValidator.validate([platform], modifier, node.exception);
            if (!result.valid) {
                publicDecision = CurrentAgTreeAcceptanceAdapter.decision(
                    AcceptanceStatus.Rejected,
                    result.error ?? 'Invalid modifier',
                    details,
                );
                break;
            }
        }

        const context = new ValidationContext();
        for (const modifier of modifiers) {
            modifiersCompatibilityTable.validate(modifier, context, platform, node.exception, names);
        }
        const errors = (context.issues ?? []).filter(({ type }) => type === IssueType.Error);
        const tableDecision = CurrentAgTreeAcceptanceAdapter.decision(
            errors.length > 0 ? AcceptanceStatus.Rejected : AcceptanceStatus.Accepted,
            errors.length > 0 ? errors.map(({ messageId }) => messageId).join(' | ') : null,
            details,
        );
        return {
            [AgTreeValidatorKind.Public]: publicDecision,
            [AgTreeValidatorKind.Table]: tableDecision,
        };
    }

    /**
     * Creates one verdict with shared KB and modifier details.
     *
     * @param status Acceptance status.
     * @param error Rejection detail, if present.
     * @param details KB statement and product-specific modifier data.
     *
     * @returns Complete AGTree data decision.
     */
    private static decision(
        status: AcceptanceStatus,
        error: string | null,
        details: Pick<AgTreeDataDecision, 'kbStatement' | 'modifierData'>,
    ): AgTreeDataDecision {
        return {
            status,
            error,
            ...details,
        };
    }

    /**
     * Reads the KB statement and product-specific data for one spelling.
     *
     * @param modifier Primary modifier spelling.
     * @param platform Target platform.
     *
     * @returns KB statement and product data, or null product data.
     */
    private static modifierDetails(
        modifier: string,
        platform: Platform,
    ): Pick<AgTreeDataDecision, 'kbStatement' | 'modifierData'> {
        const rows = modifiersCompatibilityTableData.rows.get(modifier) ?? [];
        const data = modifiersCompatibilityTable.query(modifier, platform);
        const reference = data
            ?? rows.flatMap((row) => row.shared).find((entry) => entry.description || entry.docs)
            ?? null;
        const description = reference?.description?.replace(/\s+/gu, ' ').trim() ?? null;
        const docs = reference?.docs ?? null;
        const kbStatement = description || docs
            ? `${description ?? 'No recorded description.'}${docs ? ` KB reference: ${docs}` : ''}`
            : 'No KB statement is recorded in AGTree compatibility data.';
        return {
            kbStatement,
            modifierData: data ? CurrentAgTreeAcceptanceAdapter.dataDecision(data) : null,
        };
    }

    /**
     * Selects register fields from one product-specific modifier row.
     *
     * @param data Modifier compatibility data.
     *
     * @returns Data decision fields.
     */
    private static dataDecision(data: ModifierDataSchema): EngineAcceptanceModifierData {
        return {
            name: data.name,
            blockOnly: data.blockOnly,
            exceptionOnly: data.exceptionOnly,
            negatable: data.negatable,
            assignable: data.assignable,
            valueOptional: data.valueOptional,
            valueOptionalExceptionOnly: data.valueOptionalExceptionOnly,
            deprecated: data.deprecated,
            removed: data.removed,
            valueFormat: data.valueFormat,
            conflicts: data.conflicts ?? [],
            inverseConflicts: data.inverseConflicts,
        };
    }
}
