/**
 * @file AST node clone functions with a precise type for every node.
 */

import {
    type AgentCommentRule,
    type AnyExpressionNode,
    type AnyRule,
    type AppList,
    type CommentRule,
    type ConfigCommentRule,
    type CssAtRule,
    type CssAtRulePrelude,
    type CssBlock,
    type CssInjectionRule,
    type CssInjectionRuleBody,
    type CssRule,
    type DomainList,
    type ElementHidingRule,
    type ElementHidingRuleBody,
    type EmptyRule,
    type FilterList,
    type HintCommentRule,
    type HostRule,
    type HtmlFilteringRule,
    type HtmlFilteringRuleBody,
    type InvalidRule,
    type JsInjectionRule,
    type ListItem,
    type ListItemNodeType,
    type MetadataCommentRule,
    type MethodList,
    type Modifier,
    type ModifierList,
    type NetworkRule,
    type Parameter,
    type ParameterList,
    type PreProcessorCommentRule,
    type Raw,
    type RawRule,
    type ScriptletInjectionRule,
    type ScriptletInjectionRuleBody,
    type SelectorList,
    type StealthOptionList,
    type UboSelector,
    type Value,
} from '../nodes';

/**
 * Deep-clones a JSON-like structure: a node, a list of nodes, or a primitive
 * value.
 *
 * It copies every own property, so a clone cannot lose a property that a new
 * version adds to a node.
 *
 * @param value Value to clone.
 *
 * @returns Clone without shared references.
 */
function cloneStructure<T>(value: T): T {
    if (value === null || typeof value !== 'object') {
        return value;
    }

    if (Array.isArray(value)) {
        const items = new Array(value.length);
        for (let i = 0; i < value.length; i += 1) {
            items[i] = cloneStructure(value[i]);
        }
        return items as T;
    }

    const result = {} as T;
    const keys = Object.keys(value) as (keyof T)[];
    for (let i = 0; i < keys.length; i += 1) {
        result[keys[i]] = cloneStructure(value[keys[i]]);
    }
    return result;
}

/**
 * Clones a `Value` node.
 *
 * @param node Value node to clone.
 *
 * @returns Cloned Value node.
 */
export function cloneValue<T = string>(node: Value<T>): Value<T> {
    return cloneStructure(node);
}

/**
 * Clones a `Raw` node.
 *
 * @param node Raw node to clone.
 *
 * @returns Cloned Raw node.
 */
export function cloneRaw(node: Raw): Raw {
    return cloneStructure(node);
}

/**
 * Clones a `Parameter` node.
 *
 * @param node Parameter node to clone.
 *
 * @returns Cloned Parameter node.
 */
export function cloneParameter(node: Parameter): Parameter {
    return cloneStructure(node);
}

/**
 * Clones a `ListItem` node (`Domain`, `App`, `Method`, or `StealthOption`).
 *
 * @param node ListItem node to clone.
 *
 * @returns Cloned ListItem node.
 */
export function cloneListItem<T extends ListItemNodeType>(node: ListItem<T>): ListItem<T> {
    return cloneStructure(node);
}

/**
 * Clones a `ParameterList` node, preserving `null` entries in children.
 *
 * @param node ParameterList node to clone.
 *
 * @returns Cloned ParameterList node.
 */
export function cloneParameterList(node: ParameterList): ParameterList {
    return cloneStructure(node);
}

/**
 * Clones a `Modifier` node.
 *
 * @param node Modifier node to clone.
 *
 * @returns Cloned Modifier node.
 */
export function cloneModifier(node: Modifier): Modifier {
    return cloneStructure(node);
}

/**
 * Clones a `ModifierList` node.
 *
 * @param node ModifierList node to clone.
 *
 * @returns Cloned ModifierList node.
 */
export function cloneModifierList(node: ModifierList): ModifierList {
    return cloneStructure(node);
}

/**
 * Clones a `DomainList` node.
 *
 * @param node DomainList node to clone.
 *
 * @returns Cloned DomainList node.
 */
export function cloneDomainList(node: DomainList): DomainList {
    return cloneStructure(node);
}

/**
 * Clones an `AppList` node.
 *
 * @param node AppList node to clone.
 *
 * @returns Cloned AppList node.
 */
export function cloneAppList(node: AppList): AppList {
    return cloneStructure(node);
}

/**
 * Clones a `MethodList` node.
 *
 * @param node MethodList node to clone.
 *
 * @returns Cloned MethodList node.
 */
export function cloneMethodList(node: MethodList): MethodList {
    return cloneStructure(node);
}

/**
 * Clones a `StealthOptionList` node.
 *
 * @param node StealthOptionList node to clone.
 *
 * @returns Cloned StealthOptionList node.
 */
export function cloneStealthOptionList(node: StealthOptionList): StealthOptionList {
    return cloneStructure(node);
}

/**
 * Clones a `SelectorList` node.
 *
 * @param node SelectorList to clone.
 *
 * @returns Cloned SelectorList.
 */
export function cloneSelectorList(node: SelectorList): SelectorList {
    return cloneStructure(node);
}

/**
 * Clones a `CssBlock` node.
 *
 * @param node CssBlock to clone.
 *
 * @returns Cloned CssBlock.
 */
export function cloneCssBlock(node: CssBlock): CssBlock {
    return cloneStructure(node);
}

/**
 * Clones a `CssAtRulePrelude` node.
 *
 * @param node CssAtRulePrelude to clone.
 *
 * @returns Cloned CssAtRulePrelude.
 */
export function cloneCssAtRulePrelude(node: CssAtRulePrelude): CssAtRulePrelude {
    return cloneStructure(node);
}

/**
 * Clones a `CssRule` node (a CSS qualified rule with selector prelude and block).
 *
 * Both `prelude` (`SelectorList | Raw`) and `block` (`CssBlock | Raw`) are
 * dispatched to the appropriate clone function based on their type.
 *
 * @param node CssRule to clone.
 *
 * @returns Cloned CssRule.
 */
export function cloneCssRule(node: CssRule): CssRule {
    return cloneStructure(node);
}

/**
 * Clones a `CssAtRule` node (e.g., `@media`, `@supports`, `@charset`).
 *
 * Handles `null` as well as `CssAtRulePrelude | Raw` for `prelude`, and
 * `null` as well as `CssBlock | Raw` for `block`.
 *
 * @param node CssAtRule to clone.
 *
 * @returns Cloned CssAtRule.
 */
export function cloneCssAtRule(node: CssAtRule): CssAtRule {
    return cloneStructure(node);
}

/**
 * Clones a `UboSelector` node.
 *
 * @param node UboSelector to clone.
 *
 * @returns Cloned UboSelector.
 */
export function cloneUboSelector(node: UboSelector): UboSelector {
    return cloneStructure(node);
}

/**
 * Clones an `ElementHidingRuleBody` node.
 *
 * @param node ElementHidingRuleBody to clone.
 *
 * @returns Cloned ElementHidingRuleBody.
 */
export function cloneElementHidingRuleBody(node: ElementHidingRuleBody): ElementHidingRuleBody {
    return cloneStructure(node);
}

/**
 * Clones a `ScriptletInjectionRuleBody` node.
 *
 * @param node ScriptletInjectionRuleBody to clone.
 *
 * @returns Cloned ScriptletInjectionRuleBody.
 */
export function cloneScriptletInjectionRuleBody(
    node: ScriptletInjectionRuleBody,
): ScriptletInjectionRuleBody {
    return cloneStructure(node);
}

/**
 * Clones a `CssInjectionRuleBody` node.
 *
 * Handles both `Raw` and `SelectorList` variants for `selectorList` and
 * `declarationList`.
 *
 * @param node CssInjectionRuleBody to clone.
 *
 * @returns Cloned CssInjectionRuleBody.
 */
export function cloneCssInjectionRuleBody(node: CssInjectionRuleBody): CssInjectionRuleBody {
    return cloneStructure(node);
}

/**
 * Clones an `HtmlFilteringRuleBody` node.
 *
 * @param node HtmlFilteringRuleBody to clone.
 *
 * @returns Cloned HtmlFilteringRuleBody.
 */
export function cloneHtmlFilteringRuleBody(node: HtmlFilteringRuleBody): HtmlFilteringRuleBody {
    return cloneStructure(node);
}

/**
 * Clones an expression node recursively.
 *
 * Handles `Variable`, `Operator` (with recursive `left`/`right`), and
 * `Parenthesis` (with recursive `expression`).
 *
 * @param node Expression node to clone.
 *
 * @returns Cloned expression node.
 */
export function cloneExpression(node: AnyExpressionNode): AnyExpressionNode {
    return cloneStructure(node);
}

/**
 * Clones a `CommentRule` node.
 *
 * @param node CommentRule to clone.
 *
 * @returns Cloned CommentRule.
 */
export function cloneCommentRule(node: CommentRule): CommentRule {
    return cloneStructure(node);
}

/**
 * Clones a `MetadataCommentRule` node.
 *
 * @param node MetadataCommentRule to clone.
 *
 * @returns Cloned MetadataCommentRule.
 */
export function cloneMetadataCommentRule(node: MetadataCommentRule): MetadataCommentRule {
    return cloneStructure(node);
}

/**
 * Clones a `ConfigCommentRule` node.
 *
 * The `params.value` of a `ConfigNode` is a plain JSON-compatible object;
 * it is deep-cloned via {@link clonePlainObject}, which explicitly handles
 * JSON primitives, arrays, and plain objects without serialisation overhead.
 *
 * @param node ConfigCommentRule to clone.
 *
 * @returns Cloned ConfigCommentRule.
 */
export function cloneConfigCommentRule(node: ConfigCommentRule): ConfigCommentRule {
    return cloneStructure(node);
}

/**
 * Clones a `PreProcessorCommentRule` node.
 *
 * The `params` field can be a `Value`, `ParameterList`, or any expression
 * node tree — each is handled accordingly.
 *
 * @param node PreProcessorCommentRule to clone.
 *
 * @returns Cloned PreProcessorCommentRule.
 */
export function clonePreProcessorCommentRule(
    node: PreProcessorCommentRule,
): PreProcessorCommentRule {
    return cloneStructure(node);
}

/**
 * Clones an `AgentCommentRule` node.
 *
 * @param node AgentCommentRule to clone.
 *
 * @returns Cloned AgentCommentRule.
 */
export function cloneAgentCommentRule(node: AgentCommentRule): AgentCommentRule {
    return cloneStructure(node);
}

/**
 * Clones a `HintCommentRule` node.
 *
 * @param node HintCommentRule to clone.
 *
 * @returns Cloned HintCommentRule.
 */
export function cloneHintCommentRule(node: HintCommentRule): HintCommentRule {
    return cloneStructure(node);
}

/**
 * Clones an `ElementHidingRule` node.
 *
 * @param node ElementHidingRule to clone.
 *
 * @returns Cloned ElementHidingRule.
 */
export function cloneElementHidingRule(node: ElementHidingRule): ElementHidingRule {
    return cloneStructure(node);
}

/**
 * Clones a `CssInjectionRule` node.
 *
 * @param node CssInjectionRule to clone.
 *
 * @returns Cloned CssInjectionRule.
 */
export function cloneCssInjectionRule(node: CssInjectionRule): CssInjectionRule {
    return cloneStructure(node);
}

/**
 * Clones a `ScriptletInjectionRule` node.
 *
 * @param node ScriptletInjectionRule to clone.
 *
 * @returns Cloned ScriptletInjectionRule.
 */
export function cloneScriptletInjectionRule(
    node: ScriptletInjectionRule,
): ScriptletInjectionRule {
    return cloneStructure(node);
}

/**
 * Clones an `HtmlFilteringRule` node.
 *
 * The body can be either a `Raw` (raw unparsed body) or a
 * `HtmlFilteringRuleBody` (fully parsed CSS selector list).
 *
 * @param node HtmlFilteringRule to clone.
 *
 * @returns Cloned HtmlFilteringRule.
 */
export function cloneHtmlFilteringRule(node: HtmlFilteringRule): HtmlFilteringRule {
    return cloneStructure(node);
}

/**
 * Clones a `JsInjectionRule` node.
 *
 * @param node JsInjectionRule to clone.
 *
 * @returns Cloned JsInjectionRule.
 */
export function cloneJsInjectionRule(node: JsInjectionRule): JsInjectionRule {
    return cloneStructure(node);
}

/**
 * Clones a `RawRule` node.
 *
 * @param node RawRule to clone.
 *
 * @returns Cloned RawRule.
 */
export function cloneRawRule(node: RawRule): RawRule {
    return cloneStructure(node);
}

/**
 * Clones an `EmptyRule` node.
 *
 * @param node EmptyRule to clone.
 *
 * @returns Cloned EmptyRule.
 */
export function cloneEmptyRule(node: EmptyRule): EmptyRule {
    return cloneStructure(node);
}

/**
 * Clones an `InvalidRule` node.
 *
 * @param node InvalidRule to clone.
 *
 * @returns Cloned InvalidRule.
 */
export function cloneInvalidRule(node: InvalidRule): InvalidRule {
    return cloneStructure(node);
}

/**
 * Clones a `NetworkRule` node.
 *
 * @param node NetworkRule to clone.
 *
 * @returns Cloned NetworkRule.
 */
export function cloneNetworkRule(node: NetworkRule): NetworkRule {
    return cloneStructure(node);
}

/**
 * Clones a `HostRule` node.
 *
 * @param node HostRule to clone.
 *
 * @returns Cloned HostRule.
 */
export function cloneHostRule(node: HostRule): HostRule {
    return cloneStructure(node);
}

/**
 * Clones any rule node.
 *
 * @param rule Any rule node to clone.
 *
 * @returns Cloned rule node.
 */
export function cloneRule(rule: AnyRule): AnyRule {
    return cloneStructure(rule);
}

/**
 * Clones a `FilterList` node (top-level filter list / document node).
 *
 * @param node FilterList node to clone.
 *
 * @returns Cloned FilterList node.
 */
export function cloneFilterList(node: FilterList): FilterList {
    return cloneStructure(node);
}
