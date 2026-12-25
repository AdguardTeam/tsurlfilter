/**
 * Committed own-key signatures for every produced AST node type.
 *
 * Location keys and the planned `raws` container are excluded by the checker.
 * Each signature lists the remaining own keys in their required order.
 */
export const NODE_SIGNATURES: Readonly<Record<string, readonly (readonly string[])[]>> = {
    Agent: [
        ['type', 'adblock', 'syntax'],
        ['type', 'adblock', 'syntax', 'version'],
        ['type', 'adblock', 'version', 'syntax'],
    ],
    AgentCommentRule: [['type', 'category', 'syntax', 'children']],
    App: [['type', 'value', 'exception']],
    AppList: [['type', 'separator', 'children']],
    AttributeSelector: [
        ['type', 'name'],
        ['type', 'name', 'operator', 'value'],
        ['type', 'name', 'operator', 'value', 'flag'],
        ['type', 'name', 'operator', 'value', 'quoteType'],
        ['type', 'name', 'operator', 'value', 'quoteType', 'flag'],
    ],
    ClassSelector: [['type', 'value']],
    CommentRule: [
        ['type', 'category', 'syntax', 'marker', 'text'],
        ['type', 'category', 'syntax', 'marker', 'text', 'markerSpacing'],
    ],
    ComplexSelector: [['type', 'children']],
    ConfigCommentRule: [
        ['type', 'category', 'syntax', 'marker', 'command'],
        ['type', 'category', 'syntax', 'marker', 'command', 'params'],
        ['type', 'category', 'syntax', 'marker', 'command', 'params', 'comment'],
        ['type', 'category', 'syntax', 'marker', 'command', 'comment'],
    ],
    ConfigNode: [['type', 'value']],
    CssAtRule: [['type', 'name', 'prelude', 'block']],
    CssAtRulePrelude: [['type', 'value']],
    CssBlock: [['type', 'declarationList']],
    CssDeclaration: [['type', 'property', 'value', 'important']],
    CssDeclarationList: [
        ['type', 'children'],
        ['type', 'children', 'trailingSemicolon'],
    ],
    CssInjectionRule: [
        ['category', 'type', 'syntax', 'exception', 'domains', 'separator', 'body'],
        ['category', 'type', 'syntax', 'exception', 'modifiers', 'domains', 'separator', 'body'],
    ],
    CssInjectionRuleBody: [
        ['type', 'selectorList', 'declarationList'],
        ['type', 'selectorList', 'declarationList', 'remove'],
        ['type', 'selectorList', 'mediaQueryList', 'declarationList'],
        ['type', 'selectorList', 'mediaQueryList', 'declarationList', 'remove'],
        ['type', 'selectorList', 'mediaQueryList', 'mediaQueryNegated', 'declarationList'],
        ['type', 'selectorList', 'mediaQueryList', 'mediaQueryNegated', 'remove'],
        ['type', 'selectorList', 'remove'],
    ],
    CssRule: [['type', 'prelude', 'block']],
    Domain: [['type', 'value', 'exception']],
    DomainList: [['type', 'separator', 'children']],
    ElementHidingRule: [
        ['category', 'type', 'syntax', 'exception', 'domains', 'separator', 'body'],
        ['category', 'type', 'syntax', 'exception', 'modifiers', 'domains', 'separator', 'body'],
    ],
    ElementHidingRuleBody: [['type', 'selectorList']],
    EmptyRule: [['type', 'category', 'syntax']],
    FilterList: [['type', 'children', 'byteOrderMark', 'trailingLineBreak']],
    Hint: [
        ['type', 'name'],
        ['type', 'name', 'params'],
    ],
    HintCommentRule: [['type', 'category', 'syntax', 'children']],
    HostRule: [
        ['type', 'category', 'syntax', 'ip', 'hostnames'],
        ['type', 'category', 'syntax', 'ip', 'hostnames', 'comment'],
    ],
    HostnameList: [['type', 'children']],
    HtmlFilteringRule: [
        ['category', 'type', 'syntax', 'exception', 'domains', 'separator', 'body'],
        ['category', 'type', 'syntax', 'exception', 'modifiers', 'domains', 'separator', 'body'],
    ],
    HtmlFilteringRuleBody: [['type', 'selectorList']],
    IdSelector: [['type', 'value']],
    InvalidRule: [['type', 'category', 'syntax', 'raw', 'error']],
    InvalidRuleError: [['type', 'name', 'message']],
    JsInjectionRule: [
        ['category', 'type', 'syntax', 'exception', 'domains', 'separator', 'body'],
        ['category', 'type', 'syntax', 'exception', 'modifiers', 'domains', 'separator', 'body'],
    ],
    MetadataCommentRule: [['type', 'category', 'syntax', 'marker', 'header', 'value']],
    Method: [['type', 'value', 'exception']],
    MethodList: [['type', 'separator', 'children']],
    Modifier: [
        ['type', 'name', 'exception'],
        ['type', 'name', 'exception', 'value'],
    ],
    ModifierList: [['type', 'children']],
    NetworkRule: [
        ['type', 'category', 'syntax', 'exception', 'pattern'],
        ['type', 'category', 'syntax', 'exception', 'pattern', 'modifiers'],
    ],
    Operator: [
        ['type', 'operator', 'left'],
        ['type', 'operator', 'left', 'right'],
    ],
    Parameter: [['type', 'value', 'quoteType']],
    ParameterList: [['type', 'children']],
    Parenthesis: [['type', 'expression']],
    PreProcessorCommentRule: [
        ['type', 'category', 'syntax', 'name'],
        ['type', 'category', 'syntax', 'name', 'params'],
    ],
    PseudoClassSelector: [
        ['type', 'name'],
        ['type', 'name', 'argument'],
    ],
    Raw: [
        ['type', 'value'],
        ['type', 'value', 'kind'],
        ['type', 'value', 'kind', 'raw'],
    ],
    RawRule: [
        ['type', 'category', 'syntax', 'raw'],
        ['type', 'category', 'syntax', 'raw', 'kind'],
    ],
    ScriptletInjectionRule: [
        ['category', 'type', 'syntax', 'exception', 'domains', 'separator', 'body'],
        ['category', 'type', 'syntax', 'exception', 'modifiers', 'domains', 'separator', 'body'],
    ],
    ScriptletInjectionRuleBody: [
        ['type', 'children'],
        ['type', 'children', 'trailingSemicolon'],
    ],
    SelectorCombinator: [['type', 'value']],
    SelectorList: [['type', 'children']],
    StealthOption: [['type', 'value', 'exception']],
    StealthOptionList: [['type', 'separator', 'children']],
    TypeSelector: [['type', 'value']],
    UboSelector: [
        ['type', 'selector'],
        ['type', 'selector', 'modifiers'],
    ],
    Value: [
        ['type', 'value'],
        ['type', 'value', 'kind'],
    ],
    Variable: [['type', 'name']],
};
