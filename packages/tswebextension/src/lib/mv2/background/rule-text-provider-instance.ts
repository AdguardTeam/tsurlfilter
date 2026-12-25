import { type RuleTextProvider } from '../../common/utils/rule-text-provider';

/**
 * Lazy RuleTextProvider implementation that can be initialized after EngineApi is created.
 * This breaks the circular dependency between StealthApi and EngineApi. Both methods return `null` until it is
 * initialized.
 */
class LazyRuleTextProvider implements RuleTextProvider {
    private delegate: RuleTextProvider | null = null;

    /**
     * Initializes the provider with the actual EngineApi implementation.
     *
     * @param provider The actual RuleTextProvider implementation (typically EngineApi).
     */
    public initialize(provider: RuleTextProvider): void {
        this.delegate = provider;
    }

    /** @inheritdoc */
    public retrieveRuleText(filterId: number, ruleIndex: number): string | null {
        return this.delegate?.retrieveRuleText(filterId, ruleIndex) ?? null;
    }

    /** @inheritdoc */
    public retrieveOriginalRuleText(filterId: number, ruleIndex: number): string | null {
        return this.delegate?.retrieveOriginalRuleText(filterId, ruleIndex) ?? null;
    }
}

/**
 * Shared lazy rule text provider instance.
 * This is initialized after EngineApi is created to avoid circular dependencies.
 */
export const ruleTextProvider = new LazyRuleTextProvider();
